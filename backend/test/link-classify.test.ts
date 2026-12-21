import { describe, expect, it } from 'vitest';
import { classify, type FetchOutcome } from '../src/utils/link-classify.js';

// D33: decides from one fetched page whether a shop link is alive and looks like a product page.

const URL1 = 'https://shop.example/p/1';
type Response = Extract<FetchOutcome, { kind: 'response' }>;
const page = (html: string, over: Partial<Response> = {}): FetchOutcome => ({
  kind: 'response',
  status: 200,
  finalUrl: URL1,
  contentType: 'text/html; charset=utf-8',
  body: new Uint8Array(Buffer.from(html)),
  complete: true,
  retryAfter: null,
  ...over,
});
const ld = (o: unknown) => `<title>Mouse</title><script type="application/ld+json">${JSON.stringify(o)}</script>`;
const statusOf = (o: FetchOutcome) => classify(o).status;

describe('classify', () => {
  it.each([
    ['JSON-LD Product', ld({ '@type': 'Product' })],
    ['@type array', ld({ '@type': ['Thing', 'Product'] })],
    ['a list at the top', ld([{ '@type': 'WebSite' }, { '@type': 'Product' }])],
    ['@graph', ld({ '@graph': [{ '@type': 'BreadcrumbList' }, { '@type': 'ProductGroup' }] })],
    ['the second script', '<script>var a = "<b>";</script>' + ld({ '@type': 'WebSite' }) + ld({ '@type': 'Product' })],
    ['og:type', `<meta content="product" property="og:type">`],
    ['og:type product.item', `<meta property="og:type" content="product.item" />`],
    ['one microdata item', `<div itemscope itemtype="https://schema.org/Product">`],
  ])('PRODUCT: %s', (_n, html) => expect(statusOf(page(html))).toBe('PRODUCT'));

  it.each([
    ['no data', '<title>Shop</title>'],
    ['a list of products', ld({ '@type': 'ItemList', itemListElement: [{ item: { '@type': 'Product' } }] })],
    ['two microdata items', '<i itemtype="http://schema.org/Product"></i>'.repeat(2)],
    ['og:type of another kind', '<meta property="og:type" content="products">'],
    ['broken JSON-LD', '<script type="application/ld+json">{oops</script>'],
    ['JSON-LD null', ld(null)],
    ['soft 404', '<title>ไม่พบสินค้า</title><meta property="og:type" content="product">'],
  ])('UNSURE: %s', (_n, html) => expect(statusOf(page(html))).toBe('UNSURE'));

  it('home page is never a product page', () =>
    expect(statusOf(page(ld({ '@type': 'Product' }), { finalUrl: 'https://shop.example/' }))).toBe('UNSURE'));

  it('a PDF is UNSURE without a title', () =>
    expect(classify(page('<title>x</title>', { contentType: 'application/pdf' }))).toEqual({ status: 'UNSURE', title: null }));

  it.each([
    [404, 'BROKEN'],
    [410, 'BROKEN'],
    [403, 'BLOCKED'],
    [429, 'BLOCKED'],
    [400, 'BLOCKED'],
    [500, 'UNREACHABLE'],
    [503, 'UNREACHABLE'],
  ])('HTTP %i is %s, and an error page gives no title', (status, want) =>
    expect(classify(page('<title>Error</title>', { status }))).toEqual({ status: want, title: null }));

  it.each([
    ['not-found', 'BROKEN'],
    ['unreachable', 'UNREACHABLE'],
    ['forbidden', 'BLOCKED'],
  ] as const)('%s is %s', (kind, want) => expect(classify({ kind })).toEqual({ status: want, title: null }));

  it('a page cut off half way proves a product, or nothing', () => {
    const cut = { complete: false };
    expect(classify(page(ld({ '@type': 'Product' }), cut))).toEqual({ status: 'PRODUCT', title: 'Mouse' });
    expect(classify(page('<title>Shop</title>', cut))).toEqual({ status: 'UNREACHABLE', title: null });
    expect(classify(page('', { ...cut, contentType: 'application/pdf' }))).toEqual({ status: 'UNREACHABLE', title: null });
    expect(classify(page('', { ...cut, status: 404 })).status).toBe('BROKEN');
  });

  it('cleans the title', () => {
    const t = (html: string) => classify(page(html)).title;
    expect(t('<title>\n A &amp; B&#39;s\u0000  &#xE01; </title>')).toBe("A & B's ก");
    expect([...t(`<title>${'😀'.repeat(300)}</title>`)!]).toHaveLength(200);
    expect(t('<title>&#0;&#x110000;&#xD800;x</title>')).toBe('x');
    expect(t('<title data-a="1">x</title>')).toBe('x');
    expect(t('<title> </title>')).toBeNull();
    expect(t('<title>cut off')).toBeNull();
  });

  it('reads Thai windows-874 from the header or the meta tag', () => {
    const body = Uint8Array.from([...Buffer.from('<meta charset="tis-620"><title>'), 0xa1, ...Buffer.from('</title>')]);
    for (const contentType of ['text/html; charset=windows-874', 'text/html']) {
      expect(classify(page('', { body, contentType })).title).toBe('ก');
    }
    expect(classify(page('<title>ก</title>', { contentType: 'text/html; charset=nonsense' })).title).toBe('ก');
  });

  it.each(['<title', '<title>', '<meta property', '<script type="application/ld+json">', '<script', '&#', ' itemtype', ' '])(
    'a hostile megabyte of "%s" takes no time',
    (s) => {
      const started = Date.now();
      classify(page(s.repeat(Math.floor(1_000_000 / s.length))));
      classify(page(`<meta ${s.repeat(Math.floor(1_000_000 / s.length))}>`));
      classify(page(`<title>${s.repeat(Math.floor(1_000_000 / s.length))}</title>`));
      expect(Date.now() - started).toBeLessThan(2000);
    },
  );
});
