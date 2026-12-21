import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { linkView, linkViews, processNext, queueAfterSave, requestCheck, startLinkWorker } from '../src/services/link-check.service.js';
import type { FetchOutcome } from '../src/utils/link-classify.js';
import { resetDb } from './helpers.js';

// D33: the queue and its waiting times. The fetcher is always a stand-in, so nothing leaves this machine.

const T0 = Date.parse('2026-12-21T03:00:00Z');
const SECOND = 1000;
const HOUR = 3_600_000;
const at = (ms: number) => new Date(T0 + ms);

type Reply = Partial<Extract<FetchOutcome, { kind: 'response' }>> | { kind: 'not-found' | 'unreachable' | 'forbidden' };
const PRODUCT_PAGE = '<title>เมาส์ M190</title><meta property="og:type" content="product">';
const outcome = (url: string, r: Reply = {}): FetchOutcome =>
  'kind' in r && r.kind !== 'response'
    ? { kind: r.kind as 'not-found' }
    : ({
        kind: 'response',
        status: 200,
        finalUrl: url,
        contentType: 'text/html',
        body: new Uint8Array(Buffer.from(PRODUCT_PAGE)),
        complete: true,
        retryAfter: null,
        ...r,
      } as FetchOutcome);

/** Links opened so far, in order. */
let opened: string[] = [];
const run = (ms: number, reply: Reply = {}) =>
  processNext(
    async (url) => {
      opened.push(url);
      return outcome(url, reply);
    },
    () => at(ms),
  );
const status = async (url: string) => (await linkView(url))?.status;

const A = 'https://a.example/1';

beforeEach(async () => {
  opened = [];
  await resetDb();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('one link', () => {
  it('is checked once and the result is stored', async () => {
    expect(await linkView(A)).toBeNull();
    expect(await requestCheck(A, at(0))).toEqual({ status: 'PENDING', title: null, checkedAt: null, nextCheckAt: null });
    expect(await run(0)).toBe(true);
    expect(await linkView(A)).toEqual({ status: 'PRODUCT', title: 'เมาส์ M190', checkedAt: at(0), nextCheckAt: at(24 * HOUR) });
    expect(await run(HOUR)).toBe(false);
    expect(opened).toEqual([A]);
  });

  it.each<[string, Reply, number]>([
    ['PRODUCT', {}, 24],
    ['UNSURE', { body: new Uint8Array() }, 24],
    ['BLOCKED', { status: 403 }, 24],
    ['BROKEN', { status: 404 }, 1],
    ['UNREACHABLE', { kind: 'unreachable' }, 1],
  ])('%s can be checked again after its wait', async (want, reply, hours) => {
    await requestCheck(A, at(0));
    await run(0, reply);
    expect(await status(A)).toBe(want);
    await expect(requestCheck(A, at(hours * HOUR - 1))).rejects.toMatchObject({ status: 429, code: 'TOO_MANY_REQUESTS' });
    expect(await status(A)).toBe(want);
    expect((await requestCheck(A, at(hours * HOUR))).status).toBe('PENDING');
  });

  it('the refusal says when, in Thai time', async () => {
    await requestCheck(A, at(0));
    await run(0);
    await expect(requestCheck(A, at(1))).rejects.toThrow('ตรวจได้อีกครั้ง 22 ธ.ค. 2026 10:00');
  });

  it('shares one wait however it is written', async () => {
    await requestCheck(A, at(0));
    await requestCheck('https://A.example:443/1#top', at(0));
    expect(await prisma.linkCheck.count()).toBe(1);
    const views = await linkViews([A, 'https://a.example/1#top', 'https://a.example/other']);
    expect([...views.keys()]).toEqual([A, 'https://a.example/1#top']);
  });

  it('ten clicks at once queue it once', async () => {
    const clicks = (ms: number) => Promise.all(Array.from({ length: 10 }, () => requestCheck(A, at(ms))));
    expect((await clicks(0)).every((v) => v.status === 'PENDING')).toBe(true);
    await run(0);
    expect((await clicks(24 * HOUR)).every((v) => v.status === 'PENDING')).toBe(true);
    await run(24 * HOUR);
    expect(await run(24 * HOUR + 60 * SECOND)).toBe(false);
    expect(opened).toHaveLength(2);
  });

  it('1000 Thai characters fit', async () => {
    // Varied text: the database would compress a repeated letter and hide an index that is too small.
    const path = Array.from({ length: 980 }, (_, i) => String.fromCharCode(0xe01 + ((i * i * 7 + i * 13) % 46))).join('');
    await requestCheck(`https://a.example/${path}`, at(0));
    expect(await run(0)).toBe(true);
    expect(await status(`https://a.example/${path}`)).toBe('PRODUCT');
  });

  it('a crashing fetcher does not block the queue', async () => {
    await requestCheck(A, at(0));
    await processNext(() => Promise.reject(new Error('boom')), () => at(0));
    expect(await status(A)).toBe('UNREACHABLE');
  });
});

describe('one site', () => {
  it('leaves a minute between its links while other sites go on', async () => {
    const links = [A, 'https://www.a.example/2', 'https://b.example/1'];
    for (const [i, url] of links.entries()) await requestCheck(url, at(i));
    expect([await run(10), await run(10), await run(10)]).toEqual([true, true, false]);
    expect(opened).toEqual([links[0], links[2]]);
    expect(await run(10 + 60 * SECOND - 1)).toBe(false);
    expect(await run(10 + 60 * SECOND)).toBe(true);
    expect(opened[2]).toBe(links[1]);
  });

  it('counts the site a short link led to', async () => {
    await requestCheck('https://short.example/x', at(0));
    await run(0, { finalUrl: A });
    await requestCheck('https://a.example/2', at(1));
    expect(await run(30 * SECOND)).toBe(false);
    expect(await run(60 * SECOND)).toBe(true);
  });

  it.each<[string, string | null, number]>([
    ['no Retry-After', null, 24 * HOUR],
    ['48 hours', '172800', 48 * HOUR],
    ['a date', new Date(T0 + 48 * HOUR).toUTCString(), 48 * HOUR],
    ['too short', '5', 24 * HOUR],
    ['nonsense', 'soon', 24 * HOUR],
    ['absurdly long', '99999999999', 30 * 24 * HOUR],
  ])('429 pauses all its links: %s', async (_name, retryAfter, pause) => {
    const other = 'https://a.example/2';
    await requestCheck(A, at(0));
    await requestCheck(other, at(1));
    await run(2, { status: 429, retryAfter });
    // Retry-After dates have whole seconds, so compare from the first link's own result.
    const until = (await linkView(A))!.nextCheckAt!;
    expect(Math.abs(until.getTime() - T0 - pause)).toBeLessThan(10);
    await run(3 * 60 * SECOND);
    expect(await linkView(other)).toEqual({ status: 'BLOCKED', title: null, checkedAt: null, nextCheckAt: until });

    await requestCheck('https://www.a.example/new', new Date(until.getTime() - 60 * SECOND));
    await run(until.getTime() - T0 - 59 * SECOND);
    expect(await status('https://www.a.example/new')).toBe('BLOCKED');
    expect(opened).toEqual([A]);

    await requestCheck(other, until);
    await run(until.getTime() - T0);
    expect(await status(other)).toBe('PRODUCT');
  });
});

describe('queueAfterSave', () => {
  it('queues a new link and leaves a fresh result alone', async () => {
    await queueAfterSave(A);
    expect(await status(A)).toBe('PENDING');
    await processNext(async (url) => outcome(url));
    await queueAfterSave(A);
    expect(await status(A)).toBe('PRODUCT');
  });

  it('never throws', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(prisma.linkCheck, 'createMany').mockRejectedValueOnce(new Error('db down'));
    await expect(queueAfterSave(A)).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledOnce();
  });
});

describe('worker', () => {
  it('never overlaps, survives errors, and stop waits for the running check', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let running = 0;
    let calls = 0;
    const stop = startLinkWorker(async () => {
      expect(++running).toBe(1);
      await new Promise((r) => setTimeout(r, 20));
      running--;
      if (++calls === 1) throw new Error('db down');
      return false;
    }, 1);
    await vi.waitFor(() => expect(calls).toBeGreaterThan(2));
    await vi.waitFor(() => expect(running).toBe(1), { interval: 1 });
    await stop();
    expect(running).toBe(0);
    const after = calls;
    await new Promise((r) => setTimeout(r, 60));
    expect(calls).toBe(after);
    expect(log).toHaveBeenCalledOnce();
  });
});
