/* Thợ đọc mã (chạy nền): tem TOTY (EAN-13), QR, mã vạch gốc trên hộp, mã trên vận đơn. */
import { prepareZXingModule, readBarcodes } from '../zxing/es/reader/index.js';
prepareZXingModule({ overrides: { locateFile: (p, goc) => p.endsWith('.wasm') ? new URL('../zxing/zxing_reader.wasm', import.meta.url).href : goc + p } });
const TUY = { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE', 'Code128', 'Code39', 'ITF', 'QRCode', 'DataMatrix'], tryHarder: true, tryRotate: true, tryInvert: false, tryDownscale: true, maxNumberOfSymbols: 4 };
const NHE = { ...TUY, tryHarder: false };           // hai lượt nhẹ xen một lượt kỹ (tem nghiêng, mờ)
// chế độ Quét mã: đọc thêm vài loại nữa; mức 2 thử cả mã in ngược màu (nền đen chữ trắng)
const DU = [...TUY.formats, 'Code93', 'MicroQRCode', 'PDF417', 'Aztec'], MUC = [0, 1, 2].map(m => ({ ...TUY, formats: DU, tryHarder: m > 0, tryInvert: m > 1, maxNumberOfSymbols: 8 }));
onmessage = async e => {
  const d = e.data, t = performance.now();
  try {
    const r = await readBarcodes(new ImageData(d.rgba, d.w, d.h), d.muc != null ? MUC[d.muc] : d.nhe ? NHE : TUY);
    postMessage({ lan: d.lan, ma: r.filter(x => x.isValid !== false && x.text).map(x => ({ t: x.text, f: x.format, g: ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'].map(k => [x.position[k].x, x.position[k].y]) })), ms: performance.now() - t });
  } catch (err) { postMessage({ lan: d.lan, ma: [], loi: String(err && err.message || err) }); }
};
