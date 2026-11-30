import { WithdrawalRequest } from '../../shared/models/request';
import { awaitsReceipt, canSignReceipt, receiptMethod } from './request-receipt';

const transaction = { id: 't', referenceNo: 'TXN-1', reversedBy: null };
const request = (changes: Partial<WithdrawalRequest> = {}) =>
  ({
    status: 'APPROVED',
    signedByProxy: true,
    createdBy: { id: 'creator', fullName: 'ผู้ส่ง' },
    requester: { id: 'requester', fullName: 'ผู้เบิก' },
    receivedAt: null,
    receivedBy: null,
    transaction,
    ...changes,
  }) as WithdrawalRequest;

describe('request receipt (D25)', () => {
  it('awaits a receipt only while the issued proxy withdrawal is unsigned', () => {
    expect(awaitsReceipt(request())).toBe(true);
    const changes: Partial<WithdrawalRequest>[] = [
      { status: 'PENDING' },
      { signedByProxy: false },
      { receivedAt: '2026-11-30T10:00:00Z' },
      { transaction: null },
      { transaction: { ...transaction, reversedBy: { id: 'r', referenceNo: 'TXN-2' } } },
    ];
    for (const change of changes) expect(awaitsReceipt(request(change))).toBe(false);
  });

  it('lets staff or the requester sign, but not a creator who is now a USER', () => {
    expect(canSignReceipt(request(), { id: 'x', role: 'STAFF' })).toBe(true);
    expect(canSignReceipt(request(), { id: 'x', role: 'ADMIN' })).toBe(true);
    expect(canSignReceipt(request(), { id: 'requester', role: 'USER' })).toBe(true);
    expect(canSignReceipt(request(), { id: 'creator', role: 'USER' })).toBe(false);
    expect(canSignReceipt(request({ requester: null }), { id: 'creator', role: 'USER' })).toBe(false);
    expect(canSignReceipt(request(), null)).toBe(false);
    expect(canSignReceipt(request({ receivedAt: '2026-11-30T10:00:00Z' }), { id: 'x', role: 'STAFF' })).toBe(false);
  });

  it('says how the goods were signed for', () => {
    const requester = { id: 'requester', fullName: 'ผู้เบิก' };
    const somsri = { id: 's', fullName: 'สมศรี' };
    expect(receiptMethod({ requester, receivedBy: requester })).toBe('เซ็นผ่านบัญชีผู้เบิก');
    expect(receiptMethod({ requester, receivedBy: somsri })).toBe('เซ็นบนเครื่องเจ้าหน้าที่ (สมศรี)');
    expect(receiptMethod({ requester: null, receivedBy: somsri })).toBe('เซ็นบนเครื่องเจ้าหน้าที่ (สมศรี)');
    expect(receiptMethod({ requester, receivedBy: null })).toBe('');
  });
});
