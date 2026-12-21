import dns from 'node:dns';
import http, { type IncomingMessage } from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { networkInterfaces } from 'node:os';
import type { Readable } from 'node:stream';
import { createBrotliDecompress, createGunzip } from 'node:zlib';
import type { FetchOutcome } from './link-classify.js';

// D33: opens a link that a user typed. This server sits inside the hospital network, so every hop is
// checked twice: the URL before connecting, and the resolved address inside the connection's own lookup
// (checking earlier and connecting later would let a name change its address in between).
// fetch() is not used because it cannot take that lookup without another dependency.

const USER_AGENT = 'Mozilla/5.0 (compatible; LinkCheck/1.0)';
const MAX_REDIRECTS = 5;

type Address = { address: string; family: number };
export interface FetchOptions {
  allowUrl: (url: URL) => boolean;
  allowAddress: (ip: string) => boolean;
  lookup: (host: string, cb: (error: NodeJS.ErrnoException | null, addresses: Address[]) => void) => void;
  /** For everything together: redirects, headers and body */
  timeoutMs: number;
  /** Counted after unpacking */
  maxBytes: number;
}

const privateV4 = new BlockList();
for (const range of [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24',
  '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/4', '240.0.0.0/4',
]) {
  const [net, bits] = range.split('/') as [string, string];
  privateV4.addSubnet(net, Number(bits), 'ipv4');
}
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
const specialV6 = new BlockList(); // inside 2000::/3 but can carry a private IPv4 address, or is not routed
specialV6.addSubnet('2001::', 23, 'ipv6');
specialV6.addSubnet('2001:db8::', 32, 'ipv6');
specialV6.addSubnet('2002::', 16, 'ipv6');

export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  if (!family) return false;
  if (Object.values(networkInterfaces()).some((list) => list?.some((i) => i.address === ip))) return false;
  if (family === 4) return !privateV4.check(ip, 'ipv4');
  return globalV6.check(ip, 'ipv6') && !specialV6.check(ip, 'ipv6');
}

/** Names of this network; the hospital's own sites are never shops. */
const INTERNAL_NAME = /(?:^|\.)(?:localhost|local|internal|lan|vajira\.ac\.th|nmu\.ac\.th)$/;

export function isAllowedUrl(url: URL): boolean {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  if (!['', '80', '443'].includes(url.port) || url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (isIP(host)) return isPublicAddress(host);
  return host.includes('.') && !INTERNAL_NAME.test(host);
}

const defaults: FetchOptions = {
  allowUrl: isAllowedUrl,
  allowAddress: isPublicAddress,
  lookup: (host, cb) => dns.lookup(host, { all: true }, cb),
  timeoutMs: 8_000,
  maxBytes: 1_048_576,
};

class ForbiddenAddress extends Error {}

/** One GET (plus redirects). Never throws: every failure is an outcome. */
export async function fetchLink(link: string, options: Partial<FetchOptions> = {}): Promise<FetchOutcome> {
  const o = { ...defaults, ...options };
  // The queue waits for this promise, so it must settle even if a socket never reports its end.
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<FetchOutcome>((resolve) => {
    timer = setTimeout(() => resolve({ kind: 'unreachable' }), o.timeoutMs + 1_000);
  });
  return Promise.race([follow(link, o), deadline]).finally(() => clearTimeout(timer));
}

async function follow(link: string, o: FetchOptions): Promise<FetchOutcome> {
  const signal = AbortSignal.timeout(o.timeoutMs);
  try {
    if (!URL.canParse(link)) return { kind: 'forbidden' };
    let url = new URL(link);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      url.hash = '';
      if (!o.allowUrl(url)) return { kind: 'forbidden' };
      const res = await get(url, o, signal);
      const status = res.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
        res.destroy();
        // Node reads headers as latin1, but shops send Thai paths as raw UTF-8.
        url = new URL(Buffer.from(res.headers.location, 'latin1').toString(), url);
        continue;
      }
      return {
        kind: 'response',
        status,
        finalUrl: url.href,
        contentType: res.headers['content-type'] ?? '',
        ...(await readBody(res, o.maxBytes)),
        retryAfter: res.headers['retry-after'] ?? null,
      };
    }
    return { kind: 'unreachable' };
  } catch (error) {
    if (error instanceof ForbiddenAddress) return { kind: 'forbidden' };
    return { kind: (error as NodeJS.ErrnoException).code === 'ENOTFOUND' ? 'not-found' : 'unreachable' };
  }
}

function get(url: URL, o: FetchOptions, signal: AbortSignal): Promise<IncomingMessage> {
  const lookup: LookupFunction = (host, wanted, cb) =>
    o.lookup(host, (error, found) => {
      if (error) return cb(error, '', 0);
      // One private address among public ones is enough to refuse: the socket may try any of them.
      const first = found[0];
      if (!first || !found.every((a) => o.allowAddress(a.address))) return cb(new ForbiddenAddress(), '', 0);
      if (wanted.all) cb(null, found);
      else cb(null, first.address, first.family);
    });
  return new Promise((resolve, reject) => {
    const request = (url.protocol === 'https:' ? https : http).get(
      url,
      {
        agent: false,
        lookup,
        signal,
        maxHeaderSize: 65_536, // shops send many cookies
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'th,en',
          'Accept-Encoding': 'gzip, br',
        },
      },
      resolve,
    );
    request.on('error', reject);
    // After a 101 reply Node only closes the request: no response, no error. Harmless once resolved.
    request.on('close', () => reject(new Error('closed without a response')));
  });
}

/** Up to maxBytes; a body that stalls or breaks gives what arrived before that. */
function readBody(res: IncomingMessage, maxBytes: number): Promise<{ body: Uint8Array; complete: boolean }> {
  const encoding = res.headers['content-encoding']?.trim().toLowerCase();
  const unpack = encoding === 'gzip' ? createGunzip() : encoding === 'br' ? createBrotliDecompress() : null;
  const body: Readable = unpack ? res.pipe(unpack) : res;
  return new Promise((resolve) => {
    const chunks: Uint8Array[] = [];
    let size = 0;
    const finish = (complete: boolean) => {
      resolve({ body: new Uint8Array(Buffer.concat(chunks).subarray(0, maxBytes)), complete });
      res.destroy();
      unpack?.destroy();
    };
    body.on('data', (chunk: Uint8Array) => {
      chunks.push(chunk);
      size += chunk.length;
      if (size >= maxBytes) finish(true);
    });
    const broken = () => finish(false);
    body.on('end', () => finish(true));
    body.on('error', broken);
    // pipe() does not pass on errors of its source
    res.on('error', broken);
    res.on('aborted', broken);
  });
}
