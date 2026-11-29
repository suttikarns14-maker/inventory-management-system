import { serialPayload } from './receive-page';

describe('serialPayload (D23: every piece gets a serial)', () => {
  it('keeps typed serials and fills the rest with "-" so the server makes temporary ones', () => {
    expect(serialPayload('A\nB', 4)).toEqual(['A', 'B', '-', '-']);
  });

  it('makes all of them temporary when no serial was typed', () => {
    expect(serialPayload('', 2)).toEqual(['-', '-']);
  });

  it('sends exactly the typed serials when they cover the quantity', () => {
    expect(serialPayload('A, B\tC', 3)).toEqual(['A', 'B', 'C']);
  });
});
