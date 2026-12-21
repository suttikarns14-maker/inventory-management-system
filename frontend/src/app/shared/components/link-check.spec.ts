import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LinkCheck, LinkCheckStatus } from '../models/link-check';
import { LinkCheckStatusView } from './link-check';

const NOW = new Date('2026-12-21T03:00:00Z');
const URL = '/api/v1/purchase-proposals/p1/link-check';
const check = (status: LinkCheckStatus, over: Partial<LinkCheck> = {}): LinkCheck => ({
  status,
  title: null,
  checkedAt: status === 'PENDING' ? null : '2026-12-21T02:00:00Z',
  nextCheckAt: status === 'PENDING' ? null : '2026-12-22T02:00:00Z',
  ...over,
});

describe('LinkCheckStatusView (D33)', () => {
  let fixture: ComponentFixture<LinkCheckStatusView>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const button = () => el().querySelector('button');
  const text = () => el().textContent ?? '';

  function show(value: LinkCheck | null, canCheck = true) {
    fixture = TestBed.createComponent(LinkCheckStatusView);
    fixture.componentRef.setInput('owner', { kind: 'purchase-proposals', id: 'p1' });
    fixture.componentRef.setInput('check', value);
    fixture.componentRef.setInput('canCheck', canCheck);
    fixture.detectChanges();
  }
  function pass(ms: number) {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    fixture.destroy();
    http.verify();
    vi.useRealTimers();
  });

  it.each<[LinkCheckStatus | null, string]>([
    [null, 'ยังไม่เคยตรวจ'],
    ['PENDING', 'กำลังรอตรวจ'],
    ['PRODUCT', 'พบหน้าสินค้า'],
    ['UNSURE', 'เปิดได้ แต่ไม่แน่ใจว่าเป็นหน้าสินค้า'],
    ['BROKEN', 'ลิงก์เสีย'],
    ['UNREACHABLE', 'เว็บไม่ตอบ ลองใหม่ภายหลัง'],
    ['BLOCKED', 'ตรวจไม่ได้ กรุณาเปิดดูเอง'],
  ])('%s reads "%s"', (status, label) => {
    show(status && check(status));
    expect(text()).toContain(label);
  });

  it('shows the page title as plain text', () => {
    show(check('PRODUCT', { title: '<b>เมาส์</b>' }));
    expect(text()).toContain('<b>เมาส์</b>');
    expect(el().querySelector('b')).toBeNull();
  });

  it('the button waits for nextCheckAt, then works without reloading', () => {
    show(check('BROKEN', { nextCheckAt: '2026-12-21T03:30:00Z' }));
    expect(button()!.disabled).toBe(true);
    expect(text()).toContain('ตรวจได้อีกครั้ง');
    pass(30 * 60_000);
    expect(button()!.disabled).toBe(false);
    expect(text()).not.toContain('ตรวจได้อีกครั้ง');
  });

  it('a wait longer than a browser timer can hold does not enable the button', () => {
    show(check('BLOCKED', { nextCheckAt: '2027-01-20T03:00:00Z' }));
    pass(2 * 86_400_000);
    expect(button()!.disabled).toBe(true);
  });

  it('has no button for people who may only read', () => {
    show(null, false);
    expect(button()).toBeNull();
  });

  it('asks once, then shows the result when it arrives', () => {
    show(null);
    button()!.click();
    fixture.detectChanges();
    expect(button()!.disabled).toBe(true);
    button()!.click();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === URL);
    req.flush({ success: true, data: check('PENDING') });
    fixture.detectChanges();
    expect(text()).toContain('กำลังรอตรวจ');

    pass(5000);
    http.expectOne(URL).flush({ success: true, data: check('PENDING') });
    pass(5000);
    http.expectOne(URL).flush({ success: true, data: check('PRODUCT', { title: 'M190' }) });
    fixture.detectChanges();
    expect(text()).toContain('M190');
    pass(20_000);
    http.expectNone(URL);
  });

  it('someone else just checked: says so and shows their result', () => {
    show(null);
    button()!.click();
    http
      .expectOne((r) => r.method === 'POST')
      .flush({ success: false, error: { code: 'TOO_MANY_REQUESTS', message: 'เพิ่งตรวจ' } }, { status: 429, statusText: 'x' });
    http.expectOne((r) => r.method === 'GET').flush({ success: true, data: check('UNSURE') });
    fixture.detectChanges();
    expect(document.body.textContent).toContain('เพิ่งตรวจ');
    expect(text()).toContain('ไม่แน่ใจ');
  });

  it('stops asking after 2 minutes, or when the page closes', () => {
    show(check('PENDING'));
    for (let i = 0; i < 24; i++) {
      pass(5000);
      http.expectOne(URL).flush({ success: true, data: check('PENDING') });
    }
    pass(60_000);
    http.expectNone(URL);
    expect(text()).toContain('ยังอยู่ในคิว กลับมาดูภายหลังได้');

    fixture.destroy();
    show(check('PENDING'));
    fixture.destroy();
    vi.advanceTimersByTime(10_000);
    http.expectNone(URL);
  });

  it('one failed poll does not stop the next', () => {
    show(check('PENDING'));
    pass(5000);
    http.expectOne(URL).error(new ProgressEvent('offline'));
    pass(5000);
    http.expectOne(URL).flush({ success: true, data: check('BROKEN') });
    fixture.detectChanges();
    expect(text()).toContain('ลิงก์เสีย');
  });
});
