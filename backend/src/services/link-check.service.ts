import { createHash } from 'node:crypto';
import type { LinkCheck, LinkCheckStatus } from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../utils/app-error.js';
import { classify, type FetchOutcome } from '../utils/link-classify.js';
import { fetchLink } from '../utils/link-fetch.js';

// D33: is a shop link alive, and does it look like a product page? One row per link, shared by every
// record that uses it, so waiting times hold for everyone. PENDING rows are the queue: it survives a
// restart. One API process per database works through it, one link at a time.

const HOUR = 3_600_000;
/** How long a result stands before the link may be opened again. */
const WAIT: Record<Exclude<LinkCheckStatus, 'PENDING'>, number> = {
  PRODUCT: 24 * HOUR,
  UNSURE: 24 * HOUR,
  BLOCKED: 24 * HOUR,
  BROKEN: HOUR,
  UNREACHABLE: HOUR,
};
/** Between two links of one site */
const SITE_GAP = 60_000;
const PAUSE_MIN = 24 * HOUR;
const PAUSE_MAX = 30 * 24 * HOUR;

export type LinkCheckView = Pick<LinkCheck, 'status' | 'title' | 'checkedAt' | 'nextCheckAt'>;

const view = ({ status, title, checkedAt, nextCheckAt }: LinkCheck): LinkCheckView => ({ status, title, checkedAt, nextCheckAt });
const plus = (d: Date, ms: number) => new Date(d.getTime() + ms);
const siteOf = (url: string) => new URL(url).hostname.replace(/^www\./, '');

function normalize(link: string): { urlHash: string; url: string } {
  const u = new URL(link);
  u.hash = '';
  return { urlHash: createHash('sha256').update(u.href).digest('hex'), url: u.href };
}

/** Latest results by link, as the links were given; links never checked are left out. */
export async function linkViews(links: string[]): Promise<Map<string, LinkCheckView>> {
  const hashes = new Map(links.map((l) => [l, normalize(l).urlHash]));
  const rows = await prisma.linkCheck.findMany({ where: { urlHash: { in: [...hashes.values()] } } });
  const byHash = new Map(rows.map((r) => [r.urlHash, view(r)]));
  return new Map([...hashes].flatMap(([link, hash]) => (byHash.has(hash) ? [[link, byHash.get(hash)!] as const] : [])));
}

export async function linkView(link: string): Promise<LinkCheckView | null> {
  return (await linkViews([link])).get(link) ?? null;
}

/** For answers about the record itself, which must not fail because its link check could not be read. */
export async function linkViewOrNull(link: string): Promise<LinkCheckView | null> {
  return linkView(link).catch((error: unknown) => {
    logError(error);
    return null;
  });
}

const thaiTime = new Intl.DateTimeFormat('th-TH-u-ca-gregory', {
  timeZone: 'Asia/Bangkok',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** Puts the link in the queue, once however many people ask; 429 while its last result still stands. */
export async function requestCheck(link: string, now = new Date()): Promise<LinkCheckView> {
  const { urlHash, url } = normalize(link);
  await prisma.linkCheck.createMany({ data: { urlHash, url, host: siteOf(url), requestedAt: now }, skipDuplicates: true });
  await prisma.linkCheck.updateMany({
    where: { urlHash, status: { not: 'PENDING' }, nextCheckAt: { lte: now } },
    data: { status: 'PENDING', requestedAt: now },
  });
  const row = await prisma.linkCheck.findUniqueOrThrow({ where: { urlHash } });
  if (row.status !== 'PENDING') {
    throw new AppError(429, 'TOO_MANY_REQUESTS', `เพิ่งตรวจลิงก์นี้ไป ตรวจได้อีกครั้ง ${thaiTime.format(row.nextCheckAt!)}`);
  }
  return view(row);
}

/** For after a record was saved: the link is extra, so nothing here may fail the save. */
export async function queueAfterSave(link: string): Promise<void> {
  try {
    await requestCheck(link);
  } catch (error) {
    if (error instanceof AppError) return; // checked recently: that result stands
    logError(error);
  }
}

/** Checks the oldest waiting link whose site may be opened now. False = nothing to do. */
export async function processNext(
  fetcher: (url: string) => Promise<FetchOutcome> = fetchLink,
  now: () => Date = () => new Date(),
): Promise<boolean> {
  const started = now();
  for (const { host, pausedUntil } of await prisma.linkHost.findMany({ where: { pausedUntil: { gt: started } } })) {
    await prisma.linkCheck.updateMany({ where: { host, status: 'PENDING' }, data: { status: 'BLOCKED', nextCheckAt: pausedUntil } });
  }
  const busy = await prisma.linkHost.findMany({ where: { lastRequestAt: { gt: plus(started, -SITE_GAP) } }, select: { host: true } });
  const next = await prisma.linkCheck.findFirst({
    where: { status: 'PENDING', host: { notIn: busy.map((h) => h.host) } },
    orderBy: [{ requestedAt: 'asc' }, { urlHash: 'asc' }],
  });
  if (!next) return false;

  // Before opening it, so a crash or restart cannot make us ask the same site again at once.
  await touchSite(next.host, { lastRequestAt: started });
  const outcome = await fetcher(next.url).catch((): FetchOutcome => ({ kind: 'unreachable' }));
  const done = now();
  const { status, title } = classify(outcome);
  let nextCheckAt = plus(done, WAIT[status]);

  if (outcome.kind === 'response') {
    const pausedUntil = outcome.status === 429 ? plus(done, pauseFor(outcome.retryAfter, done)) : undefined;
    if (pausedUntil) nextCheckAt = pausedUntil;
    // A short link ends at another site, which was opened just as much.
    for (const host of new Set([next.host, siteOf(outcome.finalUrl)])) {
      await touchSite(host, { lastRequestAt: started, pausedUntil });
    }
  }
  await prisma.linkCheck.updateMany({
    where: { urlHash: next.urlHash, status: 'PENDING' },
    data: { status, title, checkedAt: done, nextCheckAt },
  });
  return true;
}

const touchSite = (host: string, data: { lastRequestAt: Date; pausedUntil?: Date }) =>
  prisma.linkHost.upsert({ where: { host }, create: { host, ...data }, update: data });

/** Retry-After is seconds or a date. We wait at least a day whatever it says. */
function pauseFor(retryAfter: string | null, now: Date): number {
  const text = retryAfter?.trim() ?? '';
  const asked = /^\d+$/.test(text) ? Number(text) * 1000 : Date.parse(text) - now.getTime();
  return Math.min(Math.max(Number.isNaN(asked) ? 0 : asked, PAUSE_MIN), PAUSE_MAX);
}

function logError(error: unknown): void {
  console.error('Link check failed:', error instanceof Error ? error.message : 'unknown error');
}

/** Started by server.ts only. Returns a stop function that waits for the check in progress. */
export function startLinkWorker(step: () => Promise<boolean> = () => processNext(), everyMs = 3_000): () => Promise<void> {
  let stopped = false;
  let current: Promise<void> = Promise.resolve();
  let timer: NodeJS.Timeout;
  const schedule = () => {
    timer = setTimeout(() => {
      current = step()
        .then(() => undefined, logError)
        .then(() => {
          if (!stopped) schedule();
        });
    }, everyMs);
    timer.unref();
  };
  schedule();
  return () => {
    stopped = true;
    clearTimeout(timer);
    return current;
  };
}
