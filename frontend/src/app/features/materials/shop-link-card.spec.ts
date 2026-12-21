import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LinkCheck } from '../../shared/models/link-check';
import { ShopLink } from '../../shared/models/material';
import { ShopLinkCard } from './shop-link-card';

const NOTE =
  'ลิงก์นี้เป็นเพียงตัวอย่างเว็บที่ขาย ราคาในเว็บอาจต่างจากราคาในระบบ เพราะราคาที่ใช้ในรายการวัสดุมาจากใบเสนอราคาของบริษัทที่ทำสัญญาจัดซื้อไว้';
const LINK = 'https://www.shop.example/p/1';
const UNSURE: LinkCheck = { status: 'UNSURE', title: 'x', checkedAt: '2026-12-21T02:00:00Z', nextCheckAt: '2026-12-22T02:00:00Z' };

describe('ShopLinkCard (D33)', () => {
  let fixture: ComponentFixture<ShopLinkCard>;
  let http: HttpTestingController;
  let changed: ShopLink[];
  const el = () => fixture.nativeElement as HTMLElement;
  const button = (label: string) => [...el().querySelectorAll('button')].find((b) => b.textContent?.includes(label));

  async function show(shopUrl: string | null, canEdit: boolean) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ShopLinkCard);
    fixture.componentRef.setInput('material', { id: 'm1', shopUrl, linkCheck: shopUrl ? UNSURE : null });
    fixture.componentRef.setInput('canEdit', canEdit);
    changed = [];
    fixture.componentInstance.changed.subscribe((x) => changed.push(x));
    await fixture.whenStable();
  }
  async function type(value: string) {
    const input = el().querySelector('input')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    el().querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  }
  afterEach(() => vi.restoreAllMocks());

  it('shows the shop, its check and the price note to a reader', async () => {
    await show(LINK, false);
    const a = el().querySelector<HTMLAnchorElement>('a')!;
    expect([a.href, a.target, a.rel]).toEqual([LINK, '_blank', 'noopener noreferrer']);
    expect(a.textContent).toContain('shop.example');
    expect(el().textContent).toContain(NOTE);
    expect(el().textContent).toContain('ไม่แน่ใจ');
    expect(el().querySelector('button')).toBeNull();
  });

  it('is not there for a reader when there is no link', async () => {
    await show(null, false);
    expect(el().textContent?.trim()).toBe('');
  });

  it('saves a new link, with the note already in view', async () => {
    await show(null, true);
    expect(el().textContent).toContain(NOTE);
    await type(` ${LINK} `);
    const req = http.expectOne('/api/v1/materials/m1/shop-link');
    expect([req.request.method, req.request.body]).toEqual(['PUT', { shopUrl: LINK }]);
    const saved = { shopUrl: LINK, linkCheck: { ...UNSURE, status: 'PENDING' } };
    req.flush({ success: true, data: saved });
    expect(changed).toEqual([saved]);
  });

  it.each(['javascript:alert(1)', 'shop.example', ''])('does not send "%s"', async (value) => {
    await show(null, true);
    await type(value);
    http.expectNone(() => true);
    expect(el().querySelector('mat-error')?.textContent).toContain('http://');
  });

  it("shows the server's answer under the field", async () => {
    await show(null, true);
    await type('https://x');
    http.expectOne(() => true).flush(
      { success: false, error: { code: 'VALIDATION_ERROR', message: 'x', details: [{ field: 'shopUrl', message: 'ลิงก์ใช้ไม่ได้' }] } },
      { status: 400, statusText: 'x' },
    );
    await fixture.whenStable();
    expect(el().querySelector('mat-error')?.textContent).toContain('ลิงก์ใช้ไม่ได้');
    expect(changed).toEqual([]);
  });

  it('edits from the current link and can cancel', async () => {
    await show(LINK, true);
    button('แก้ไขลิงก์')!.click();
    await fixture.whenStable();
    expect(el().querySelector('input')!.value).toBe(LINK);
    button('ยกเลิก')!.click();
    await fixture.whenStable();
    expect(el().querySelector('input')).toBeNull();
    expect(el().querySelector('a')).not.toBeNull();
  });

  it('keeps a newer check result through edit and cancel', async () => {
    await show(LINK, true);
    fixture.componentRef.setInput('material', { id: 'm1', shopUrl: LINK, linkCheck: { ...UNSURE, status: 'BROKEN', nextCheckAt: null } });
    await fixture.whenStable();
    button('ตรวจสอบลิงก์')!.click();
    http.expectOne((r) => r.method === 'POST').flush({ success: true, data: { ...UNSURE, status: 'PRODUCT' } });
    await fixture.whenStable();
    button('แก้ไขลิงก์')!.click();
    await fixture.whenStable();
    expect(el().querySelector<HTMLElement>('app-link-check')?.style.display).toBe('none');
    button('ยกเลิก')!.click();
    await fixture.whenStable();
    expect(el().querySelector<HTMLElement>('app-link-check')!.style.display).toBe('');
    expect(el().textContent).toContain('พบหน้าสินค้า');
  });

  it('removes the link only after confirming', async () => {
    await show(LINK, true);
    const ask = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    button('ลบลิงก์')!.click();
    http.expectNone(() => true);
    button('ลบลิงก์')!.click();
    const req = http.expectOne('/api/v1/materials/m1/shop-link');
    expect(req.request.body).toEqual({ shopUrl: null });
    req.flush({ success: true, data: { shopUrl: null, linkCheck: null } });
    expect(ask).toHaveBeenCalledTimes(2);
    expect(changed).toEqual([{ shopUrl: null, linkCheck: null }]);
  });
});
