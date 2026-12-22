import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MaterialLinkSummary } from '../../shared/models/link-check';
import { checkAllMessage, MaterialLinksPage } from './material-links-page';

const COUNTS = { PENDING: 1, PRODUCT: 2, UNSURE: 0, BROKEN: 1, UNREACHABLE: 3, BLOCKED: 0, UNCHECKED: 1 };
const SUMMARY: MaterialLinkSummary = {
  items: [
    { id: 'm1', code: 'OFF-001', name: 'กระดาษ', shopUrl: 'https://a.example/p', linkCheck: { status: 'BROKEN', title: null, checkedAt: '2026-12-21T02:00:00Z', nextCheckAt: null } },
    { id: 'm2', code: 'OFF-002', name: 'ปากกา', shopUrl: 'https://b.example/p', linkCheck: null },
    { id: 'm3', code: 'OFF-003', name: 'ดินสอ', shopUrl: 'https://c.example/p', linkCheck: { status: 'PENDING', title: null, checkedAt: null, nextCheckAt: null } },
  ],
  counts: COUNTS,
  total: 8,
  withoutLink: 162,
  lastCheckedAt: '2026-12-21T02:00:00Z',
};
const META = { page: 1, limit: 20, total: 3, totalPages: 1 };

describe('MaterialLinksPage (D35)', () => {
  let fixture: ComponentFixture<MaterialLinksPage>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const card = (label: string) => [...el().querySelectorAll<HTMLButtonElement>('button.count')].find((b) => b.textContent?.includes(label))!;

  async function open(summary = SUMMARY) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MaterialLinksPage);
    http.expectOne((r) => r.url === '/api/v1/materials/links' && !r.params.has('status')).flush({ success: true, data: summary, meta: META });
    await fixture.whenStable();
  }
  afterEach(() => http.verify());

  it('shows the counts, the last check and the materials with no link', async () => {
    await open();
    expect(card('มีลิงก์ทั้งหมด').textContent).toContain('8');
    expect(card('ลิงก์เสีย').textContent).toContain('1');
    expect(card('ลิงก์เสีย').classList).toContain('danger');
    expect(card('เว็บไม่ตอบ').textContent).toContain('3');
    expect(card('ยังไม่เคยตรวจ').textContent).toContain('1');
    expect(text()).toContain('วัสดุที่ยังไม่ใส่ลิงก์ 162 รายการ');
    expect(text()).toContain('ตรวจล่าสุด 21');
    const rows = el().querySelectorAll('tbody tr');
    expect(rows).toHaveLength(3);
    expect(rows[0]!.textContent).toContain('ลิงก์เสีย');
    expect(rows[1]!.textContent).toContain('ยังไม่เคยตรวจ');
    expect(rows[0]!.querySelector('a.name-link')!.getAttribute('href')).toBe('/materials/m1');
    const shop = rows[0]!.querySelector('a[target=_blank]')!;
    expect(shop.getAttribute('rel')).toContain('noopener');
    expect(shop.getAttribute('href')).toBe('https://a.example/p');
    expect(shop.getAttribute('aria-label')).toBe('เปิดเว็บที่ขาย');
    expect(text()).not.toContain('https://a.example/p'); // an icon, not the long link text
  });

  it('a card filters the list; the total card clears it', async () => {
    await open();
    card('ลิงก์เสีย').click();
    http.expectOne((r) => r.params.get('status') === 'BROKEN' && r.params.get('page') === '1').flush({ success: true, data: SUMMARY, meta: META });
    await fixture.whenStable();
    expect(card('ลิงก์เสีย').getAttribute('aria-pressed')).toBe('true');
    card('มีลิงก์ทั้งหมด').click();
    http.expectOne((r) => !r.params.has('status')).flush({ success: true, data: SUMMARY, meta: META });
    await fixture.whenStable();
    expect(card('มีลิงก์ทั้งหมด').getAttribute('aria-pressed')).toBe('true');
  });

  it('a PENDING row does not ask the API per row', async () => {
    await open();
    // <app-link-check> asks the API every 5 s per PENDING row; the table draws its own badges.
    expect(el().querySelector('app-link-check')).toBeNull();
    await new Promise((r) => setTimeout(r, 50));
    http.expectNone(() => true);
  });

  it('says so when no material has a link', async () => {
    await open({ ...SUMMARY, items: [], counts: { ...COUNTS, PENDING: 0, PRODUCT: 0, BROKEN: 0, UNREACHABLE: 0, UNCHECKED: 0 }, total: 0 });
    expect(text()).toContain('ยังไม่มีวัสดุที่ใส่ลิงก์ตัวอย่าง');
  });

  it('check all queues, tells what happened and reloads', async () => {
    await open();
    const button = [...el().querySelectorAll('button')].find((b) => b.textContent?.includes('ตรวจลิงก์ทั้งหมด'))!;
    button.click();
    const post = http.expectOne('/api/v1/materials/links/check');
    expect(post.request.method).toBe('POST');
    post.flush({ success: true, data: { queued: 2, alreadyQueued: 0, waiting: 0, nextCheckAt: null } });
    http.expectOne((r) => r.url === '/api/v1/materials/links').flush({ success: true, data: SUMMARY, meta: META });
    await fixture.whenStable();
    expect(document.body.textContent).toContain('เข้าคิวตรวจ 2 รายการ');
  });

  it('check all is off when no material has a link', async () => {
    await open({ ...SUMMARY, items: [], total: 0 });
    const button = [...el().querySelectorAll('button')].find((b) => b.textContent?.includes('ตรวจลิงก์ทั้งหมด'))!;
    expect(button.disabled).toBe(true);
  });

  it('reloads by itself while links wait in the queue, and stops after', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await open(); // PENDING: 1
      vi.advanceTimersByTime(15_000);
      const done = { ...SUMMARY, counts: { ...COUNTS, PENDING: 0, PRODUCT: 3 } };
      http.expectOne((r) => r.url === '/api/v1/materials/links').flush({ success: true, data: done, meta: META });
      vi.advanceTimersByTime(60_000);
      http.expectNone(() => true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says how many were queued, already queued and still waiting', () => {
    expect(checkAllMessage({ queued: 0, alreadyQueued: 0, waiting: 0, nextCheckAt: null })).toBe('ยังไม่มีวัสดุที่ใส่ลิงก์ตัวอย่าง');
    expect(checkAllMessage({ queued: 3, alreadyQueued: 1, waiting: 0, nextCheckAt: null })).toBe('เข้าคิวตรวจ 3 รายการ · อยู่ในคิวแล้ว 1 รายการ');
    const msg = checkAllMessage({ queued: 0, alreadyQueued: 0, waiting: 2, nextCheckAt: '2026-12-22T05:00:00Z' });
    expect(msg).toMatch(/^ไม่มีลิงก์ที่ครบเวลาตรวจ · เพิ่งตรวจไป 2 รายการ \(ตรวจได้อีกครั้งตั้งแต่ 22 ธ\.ค\. 12:00\)$/);
  });
});
