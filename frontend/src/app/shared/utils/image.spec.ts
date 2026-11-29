import { fitRect, shrinkImage } from './image';

describe('fitRect (contain, centred)', () => {
  it('fits a wide photo with white bars top and bottom', () => {
    expect(fitRect(1600, 400, 800)).toEqual({ x: 0, y: 300, width: 800, height: 200 });
  });

  it('fits a tall photo with white bars left and right', () => {
    expect(fitRect(300, 600, 800)).toEqual({ x: 200, y: 0, width: 400, height: 800 });
  });

  it('leaves a square photo filling the frame', () => {
    expect(fitRect(800, 800, 800)).toEqual({ x: 0, y: 0, width: 800, height: 800 });
  });
});

describe('shrinkImage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('rejects with a Thai message when the browser cannot read the file', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('decode')));
    await expect(shrinkImage(new Blob(['x']))).rejects.toThrow(
      'อ่านไฟล์รูปนี้ไม่ได้ ลองใช้ JPG หรือ PNG',
    );
  });
});
