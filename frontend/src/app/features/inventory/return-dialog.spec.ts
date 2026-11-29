import { ReturnLine } from '../../shared/models/transaction';
import { commonRoom, returnPayload } from './return-dialog';

const line = (extra: Partial<ReturnLine>): ReturnLine => ({
  materialId: 'm',
  code: 'C',
  name: 'n',
  unit: 'ชิ้น',
  trackingType: 'QUANTITY',
  issued: 5,
  returned: 0,
  units: [],
  ...extra,
});
const unit = (id: string, storageLocationId: string | null = null) => ({ id, serialNumber: id, storageLocationId });

describe('returnPayload', () => {
  it('drops lines with nothing coming back and counts ticked serials', () => {
    const lines = [
      line({ materialId: 'paper', issued: 5 }),
      line({ materialId: 'pens', issued: 2 }),
      line({ materialId: 'ram', trackingType: 'SERIAL', issued: 2, units: [unit('u1'), unit('u2')] }),
      line({ materialId: 'ssd', trackingType: 'SERIAL', issued: 1, units: [unit('u3')] }),
    ];
    const payload = returnPayload(lines, { paper: 2, pens: 0 }, new Set(['u2']), '  ไม่ตรงสเปก ');
    expect(payload).toEqual({
      note: 'ไม่ตรงสเปก',
      items: [
        { materialId: 'paper', quantity: 2 },
        { materialId: 'ram', quantity: 1, units: [{ unitId: 'u2' }] },
      ],
    });
  });

  it('sends the room picked for a serial line, none when it is left empty (D23)', () => {
    const lines = [
      line({ materialId: 'ram', trackingType: 'SERIAL', units: [unit('u1')] }),
      line({ materialId: 'ssd', trackingType: 'SERIAL', units: [unit('u2')] }),
    ];
    const payload = returnPayload(lines, {}, new Set(['u1', 'u2']), 'x', { ram: 'room-b', ssd: null });
    expect(payload.items).toEqual([
      { materialId: 'ram', quantity: 1, units: [{ unitId: 'u1' }], storageLocationId: 'room-b' },
      { materialId: 'ssd', quantity: 1, units: [{ unitId: 'u2' }] },
    ]);
  });
});

describe('commonRoom', () => {
  it('is the one room the units came from, else null', () => {
    expect(commonRoom(line({ units: [unit('a', 'r1'), unit('b', 'r1')] }))).toBe('r1');
    expect(commonRoom(line({ units: [unit('a', 'r1'), unit('b', 'r2')] }))).toBeNull();
    expect(commonRoom(line({ units: [] }))).toBeNull();
  });
});
