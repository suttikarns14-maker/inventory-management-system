import { createServer, type IncomingMessage, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { networkInterfaces } from 'node:os';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { fetchLink, isAllowedUrl, isPublicAddress, type FetchOptions } from '../src/utils/link-fetch.js';

// D33: opening a link a user typed must never reach the hospital's own network. No test leaves this machine.

describe('isPublicAddress', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
    '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fc00::1', '::ffff:10.0.0.1', '64:ff9b::a00:1', '2002:a00:1::',
    '2001:db8::1', '2001::1', 'junk', '',
  ])('%s is not public', (ip) => expect(isPublicAddress(ip)).toBe(false));

  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700::1111'])('%s is public', (ip) => expect(isPublicAddress(ip)).toBe(true));

  it("refuses this machine's own addresses", () => {
    for (const { address } of Object.values(networkInterfaces()).flatMap((x) => x ?? [])) {
      expect(isPublicAddress(address), address).toBe(false);
    }
  });
});

describe('isAllowedUrl', () => {
  it.each([
    'http://localhost/', 'http://a.localhost/', 'http://printer.local/', 'http://nas.internal/', 'https://vhwp.vajira.ac.th/',
    'https://VAJIRA.ac.th./', 'https://x.nmu.ac.th/', 'http://127.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/',
    'http://[::ffff:10.0.0.1]/', 'http://shop.example:8080/', 'https://u:p@shop.example/', 'https://u@shop.example/',
    'ftp://shop.example/', 'http://intranet/', 'http://intranet./',
  ])('refuses %s', (u) => expect(isAllowedUrl(new URL(u))).toBe(false));

  it.each([
    'https://shop.example/a', 'http://shop.example:80/', 'https://shop.example:443/', 'https://notvajira.ac.th.example/',
    'https://myvajira.ac.th/', 'http://8.8.8.8/', 'https://ร้านค้า.example/',
  ])('allows %s', (u) => expect(isAllowedUrl(new URL(u))).toBe(true));
});

describe('fetchLink', () => {
  let server: Server | undefined;
  let requests: IncomingMessage[] = [];
  /** Starts a site on this machine and returns its base URL. */
  async function site(handler: RequestListener): Promise<string> {
    requests = [];
    server = createServer((req, res) => {
      requests.push(req);
      res.on('error', () => undefined);
      handler(req, res);
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }
  afterEach(() => {
    server?.closeAllConnections();
    server?.close();
    server = undefined;
  });

  const open: Partial<FetchOptions> = { allowUrl: () => true, allowAddress: () => true };
  const resolvesTo =
    (...ips: string[]): FetchOptions['lookup'] =>
    (_host, cb) =>
      cb(null, ips.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })));
  const failsWith =
    (code: string): FetchOptions['lookup'] =>
    (_host, cb) =>
      cb(Object.assign(new Error(code), { code }), []);
  const text = (o: Awaited<ReturnType<typeof fetchLink>>) => (o.kind === 'response' ? Buffer.from(o.body).toString() : o.kind);

  it('returns the page', async () => {
    const base = await site((_q, r) => r.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>x</title>'));
    const out = await fetchLink(`${base}/p?id=1#top`, open);
    expect(out).toMatchObject({ kind: 'response', status: 200, contentType: 'text/html', finalUrl: `${base}/p?id=1`, retryAfter: null, complete: true });
    expect(text(out)).toBe('<title>x</title>');
  });

  it('refuses the address in the link itself by default', async () => {
    const base = await site((_q, r) => r.end('secret'));
    expect(await fetchLink(base)).toEqual({ kind: 'forbidden' });
    expect(requests).toHaveLength(0);
  });

  it.each([[['127.0.0.1']], [['8.8.8.8', '127.0.0.1']]])('a public name that resolves to %s never connects', async (ips) => {
    const base = await site((_q, r) => r.end('secret'));
    const url = base.replace('127.0.0.1', 'shop.example');
    expect(await fetchLink(url, { allowUrl: () => true, lookup: resolvesTo(...ips) })).toEqual({ kind: 'forbidden' });
    expect(requests).toHaveLength(0);
  });

  it('connects to exactly the address it checked', async () => {
    const base = await site((q, r) => r.end(q.headers.host));
    const url = base.replace('127.0.0.1', 'shop.example');
    expect(text(await fetchLink(url, { ...open, lookup: resolvesTo('127.0.0.1') }))).toBe(new URL(url).host);
  });

  it('checks every redirect', async () => {
    const base = await site((_q, r) => r.writeHead(302, { Location: 'http://10.0.0.1/' }).end());
    const host = new URL(base).host;
    expect(await fetchLink(base, { ...open, allowUrl: (u) => u.host === host })).toEqual({ kind: 'forbidden' });
  });

  it('follows a relative redirect', async () => {
    const base = await site((q, r) => (q.url === '/a/x' ? r.writeHead(301, { Location: 'b' }).end() : r.end('ok')));
    expect(await fetchLink(`${base}/a/x`, open)).toMatchObject({ kind: 'response', status: 200, finalUrl: `${base}/a/b` });
  });

  it('a redirect to nonsense is unreachable', async () => {
    const base = await site((_q, r) => r.writeHead(302, { Location: 'http://' }).end());
    expect(await fetchLink(base, open)).toEqual({ kind: 'unreachable' });
  });

  it('stops after 5 redirects', async () => {
    const base = await site((_q, r) => r.writeHead(302, { Location: '/' }).end());
    expect(await fetchLink(base, open)).toEqual({ kind: 'unreachable' });
    expect(requests).toHaveLength(6);
  });

  it('stops reading at the limit', async () => {
    const base = await site((_q, r) => {
      const more = () => {
        while (!r.destroyed && r.write('x'.repeat(5000)));
      };
      r.on('drain', more);
      more();
    });
    const out = await fetchLink(base, { ...open, maxBytes: 1000 });
    expect(text(out)).toBe('x'.repeat(1000));
    expect(out).toMatchObject({ complete: true });
  });

  it('times out before headers', async () => {
    const base = await site(() => undefined);
    const started = Date.now();
    expect(await fetchLink(base, { ...open, timeoutMs: 200 })).toEqual({ kind: 'unreachable' });
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('one time limit covers all redirects', async () => {
    const base = await site((_q, r) => void setTimeout(() => r.writeHead(302, { Location: '/' }).end(), 120));
    expect(await fetchLink(base, { ...open, timeoutMs: 300 })).toEqual({ kind: 'unreachable' });
    expect(requests.length).toBeLessThan(4);
  });

  it('keeps what was read when the body stalls', async () => {
    const base = await site((_q, r) => void r.writeHead(200, { 'Content-Type': 'text/html' }).write('<title>x</title>'));
    const out = await fetchLink(base, { ...open, timeoutMs: 300 });
    expect(text(out)).toBe('<title>x</title>');
    expect(out).toMatchObject({ complete: false });
  });

  it('says so when the connection drops half way', async () => {
    const base = await site((_q, r) => {
      r.writeHead(200, { 'Content-Length': '100' }).write('half');
      setTimeout(() => r.destroy(), 50);
    });
    expect(await fetchLink(base, open)).toMatchObject({ kind: 'response', complete: false });
  });

  // Node then closes the request with no response and no error, which once left the queue waiting for ever.
  it('a site that answers 101 Switching Protocols is unreachable', async () => {
    const base = await site((_q, r) => void r.socket!.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: x\r\n\r\n'));
    const late = new Promise((r) => setTimeout(() => r('never settled'), 4000));
    expect(await Promise.race([fetchLink(base, { ...open, timeoutMs: 300 }), late])).toEqual({ kind: 'unreachable' });
  });

  it('gives up even when nothing below it ever answers', async () => {
    const late = new Promise((r) => setTimeout(() => r('never settled'), 4000));
    const lookup: FetchOptions['lookup'] = () => undefined;
    expect(await Promise.race([fetchLink('http://shop.example/', { lookup, timeoutMs: 300 }), late])).toEqual({ kind: 'unreachable' });
  });

  it('follows a redirect written in raw Thai', async () => {
    const base = await site((q, r) =>
      q.url === '/' ? void r.socket!.end(Buffer.from('HTTP/1.1 302 Found\r\nLocation: /สินค้า\r\nContent-Length: 0\r\n\r\n')) : r.end('ok'),
    );
    expect(await fetchLink(base, open)).toMatchObject({ status: 200, finalUrl: `${base}/${encodeURIComponent('สินค้า')}` });
  });

  it.each([
    ['gzip', gzipSync],
    ['br', brotliCompressSync],
  ])('reads %s pages, limited after unpacking', async (encoding, pack) => {
    const base = await site((_q, r) => r.writeHead(200, { 'Content-Encoding': encoding }).end(pack('y'.repeat(100_000))));
    expect(text(await fetchLink(base, open))).toHaveLength(100_000);
    expect(text(await fetchLink(base, { ...open, maxBytes: 1000 }))).toBe('y'.repeat(1000));
  });

  it('a broken compressed page is still an answer', async () => {
    const base = await site((_q, r) => r.writeHead(200, { 'Content-Encoding': 'gzip' }).end('not gzip'));
    expect(await fetchLink(base, open)).toMatchObject({ kind: 'response', status: 200 });
  });

  it.each([
    ['ENOTFOUND', 'not-found'],
    ['EAI_AGAIN', 'unreachable'],
  ])('a name lookup that fails with %s is %s', async (code, kind) => {
    expect(await fetchLink('http://shop.example/', { lookup: failsWith(code) })).toEqual({ kind });
  });

  it('text that is not a link never throws', async () => {
    expect(await fetchLink('nonsense')).toEqual({ kind: 'forbidden' });
  });

  it('a refused connection is unreachable', async () => {
    const base = await site(() => undefined);
    await new Promise((r) => server!.close(r));
    expect(await fetchLink(base, open)).toEqual({ kind: 'unreachable' });
  });

  it('sends only GET, no cookie, and the agreed User-Agent', async () => {
    const base = await site((q, r) =>
      q.url === '/' ? r.writeHead(302, { Location: '/2', 'Set-Cookie': 'a=1' }).end() : r.writeHead(429, { 'Retry-After': '60' }).end(),
    );
    expect(await fetchLink(base, open)).toMatchObject({ status: 429, retryAfter: '60' });
    expect(requests).toHaveLength(2);
    for (const q of requests) {
      expect(q.method).toBe('GET');
      expect(q.headers).not.toHaveProperty('cookie');
      expect(q.headers).not.toHaveProperty('referer');
      expect(q.headers['user-agent']).toBe('Mozilla/5.0 (compatible; LinkCheck/1.0)');
    }
  });
});
