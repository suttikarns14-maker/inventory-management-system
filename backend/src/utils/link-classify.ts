/** D33: what one fetched page says about a shop link. Pure: no network, no database. */
export type LinkResult = 'PRODUCT' | 'UNSURE' | 'BROKEN' | 'UNREACHABLE' | 'BLOCKED';

export type FetchOutcome =
  | {
      kind: 'response';
      status: number;
      finalUrl: string;
      contentType: string;
      body: Uint8Array;
      /** false = the connection stalled or broke before the page (or our size limit) was reached */
      complete: boolean;
      retryAfter: string | null;
    }
  /** not-found = no such site; forbidden = an address this server must not open. */
  | { kind: 'not-found' | 'unreachable' | 'forbidden' };

const FAILED = { 'not-found': 'BROKEN', unreachable: 'UNREACHABLE', forbidden: 'BLOCKED' } as const;
const TITLE_MAX = 200;

export function classify(o: FetchOutcome): { status: LinkResult; title: string | null } {
  if (o.kind !== 'response') return { status: FAILED[o.kind], title: null };
  if (o.status === 404 || o.status === 410) return { status: 'BROKEN', title: null };
  if (o.status >= 500) return { status: 'UNREACHABLE', title: null };
  if (o.status < 200 || o.status >= 300) return { status: 'BLOCKED', title: null };
  const page = readPage(o);
  // Half a page can prove a product, but its silence proves nothing.
  return o.complete || page.status === 'PRODUCT' ? page : { status: 'UNREACHABLE', title: null };
}

function readPage(o: Extract<FetchOutcome, { kind: 'response' }>): { status: 'PRODUCT' | 'UNSURE'; title: string | null } {
  if (!/^\s*(?:text\/html|application\/xhtml\+xml)\b/i.test(o.contentType)) return { status: 'UNSURE', title: null };

  const html = decode(o.body, o.contentType);
  const title = pageTitle(html);
  const notFoundPage = title !== null && /\b404\b|not found|ไม่พบ/i.test(title);
  const homePage = new URL(o.finalUrl).pathname === '/';
  return { status: !notFoundPage && !homePage && hasProduct(html) ? 'PRODUCT' : 'UNSURE', title };
}

function decode(body: Uint8Array, contentType: string): string {
  const head = Buffer.from(body.subarray(0, 2048)).toString('latin1');
  const charset =
    /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1] ?? /<meta[^<>]*charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1];
  try {
    return new TextDecoder(charset ?? 'utf-8').decode(body);
  } catch {
    return new TextDecoder().decode(body); // a charset name nobody knows
  }
}

// The page is untrusted and up to 1 MB. Tag patterns use [^<>]{0,2000} and spaces are collapsed first,
// so no pattern can rescan a long run of text from every position in it.

const collapse = (s: string) => s.replace(/\s+/g, ' ');

function pageTitle(html: string): string | null {
  const open = /<title(?:\s[^<>]{0,2000})?>/i.exec(html);
  if (!open) return null;
  const rest = html.slice(open.index + open[0].length);
  const end = rest.search(/<\/title/i);
  if (end < 0) return null;
  const text = collapse(
    // Control characters (PostgreSQL refuses NUL) and marks that reverse the text around them
    decodeEntities(rest.slice(0, end)).replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' '),
  ).trim();
  return [...text].slice(0, TITLE_MAX).join('').trim() || null;
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(s: string): string {
  return s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]{2,6}));/gi, (all, hex?: string, dec?: string, name?: string) => {
    if (name) return NAMED[name.toLowerCase()] ?? all;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    const valid = code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
    return valid ? String.fromCodePoint(code) : '';
  });
}

/** The page describes one product itself; a list of products does not count. */
function hasProduct(raw: string): boolean {
  const html = collapse(raw);
  for (const [tag] of html.matchAll(/<meta [^<>]{0,2000}>/gi)) {
    if (
      / (?:property|name) ?= ?["']?og:type["' />]/i.test(tag) &&
      / content ?= ?["']?(?:og:)?product(?:\.(?:item|group))?["' />]/i.test(tag)
    ) {
      return true;
    }
  }
  if (html.match(/ itemtype ?= ?["']?https?:\/\/schema\.org\/Product["' />]/gi)?.length === 1) return true;
  return jsonLd(html).some(isProduct);
}

/** Every top-level JSON-LD object of the page, including those inside @graph. */
function jsonLd(html: string): unknown[] {
  const found: unknown[] = [];
  const open = /<script(?: [^<>]{0,2000})?>/gi;
  const close = /<\/script/gi;
  for (let m = open.exec(html); m; m = open.exec(html)) {
    close.lastIndex = open.lastIndex;
    const end = close.exec(html);
    if (!end) break;
    if (/application\/ld\+json/i.test(m[0])) {
      try {
        for (const o of [JSON.parse(html.slice(open.lastIndex, end.index)) as unknown].flat()) {
          found.push(o);
          const graph = (o as { '@graph'?: unknown } | null)?.['@graph'];
          if (Array.isArray(graph)) for (const g of graph as unknown[]) found.push(g);
        }
      } catch {
        // Shops do publish broken JSON-LD: it just proves nothing.
      }
    }
    open.lastIndex = close.lastIndex;
  }
  return found;
}

function isProduct(o: unknown): boolean {
  const type = (o as { '@type'?: unknown } | null)?.['@type'];
  return [type].flat().some((t) => t === 'Product' || t === 'ProductGroup');
}
