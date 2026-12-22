import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Proposal } from '../../shared/models/proposal';
import { ProposalForm } from './proposal-form';

const proposal: Proposal = {
  id: 'p1',
  fiscalYear: 2570,
  proposerName: 'สมชาย',
  name: 'เมาส์',
  brand: null,
  model: null,
  estimatedUnitPrice: null,
  shopUrl: 'https://shop.example/1',
  purpose: 'ใช้ที่ห้องประชุม',
  linkCheck: null,
  status: 'PENDING',
  createdAt: '2026-12-01T01:00:00.000Z',
  updatedAt: '2026-12-01T02:00:00.000Z',
  createdBy: { id: 'u1', fullName: 'สมชาย' },
  imageUpdatedAt: null,
  lastReason: null,
};

describe('ProposalForm (D29)', () => {
  async function saveAndFail(code: string) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(ProposalForm);
    fixture.componentRef.setInput('proposal', proposal);
    let closed = false;
    fixture.componentInstance.stale.subscribe(() => (closed = true));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const name = el.querySelector<HTMLInputElement>('input[formControlName=name]')!;
    name.value = 'ข้อความที่พิมพ์ไว้';
    name.dispatchEvent(new Event('input'));
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    const req = TestBed.inject(HttpTestingController).expectOne((r) => r.method === 'PUT');
    const body = req.request.body as Record<string, unknown>;
    req.flush({ success: false, error: { code, message: 'x' } }, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();
    return { el, name, body, isClosed: () => closed };
  }

  it('sends the updatedAt it was opened with; on PROPOSAL_CHANGED keeps the typed text and blocks saving', async () => {
    const { el, name, body, isClosed } = await saveAndFail('PROPOSAL_CHANGED');
    expect(body['updatedAt']).toBe(proposal.updatedAt);
    expect(isClosed()).toBe(false);
    expect(name.value).toBe('ข้อความที่พิมพ์ไว้');
    expect(el.querySelector('[role=alert]')?.textContent).toContain('ยังไม่ถูกบันทึก');
    expect(el.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
  });

  it('still closes when the proposal was already decided', async () => {
    expect((await saveAndFail('PROPOSAL_DECIDED')).isClosed()).toBe(true);
  });
});
