/* Thợ đọc mã vạch (chạy nền): tem TOTY (EAN-13), mã QR và mã vạch gốc trên hộp. */
import { prepareZXingModule, readBarcodes } from '../zxing/es/reader/index.js';
prepareZXingModule({ overrides: { locateFile: (p, goc) => p.endsWith('.wasm') ? new URL('../zxing/zxing_reader.wasm', import.meta.url).href : goc + p } });
const TUY = { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE', 'Code128', 'Code39', 'ITF', 'QRCode', 'DataMatrix'], tryHarder: true, tryRotate: true, tryInvert: false, tryDownscale: true, maxNumberOfSymbols: 4 };
const NHE = { ...TUY, tryHarder: false };           // hai lượt nhẹ xen một lượt kỹ (tem nghiêng, mờ)
onmessage = async e => {
  const d = e.data, t = performance.now();
  try {
    const r = await readBarcodes(new ImageData(d.rgba, d.w, d.h), d.nhe ? NHE : TUY);
    postMessage({ lan: d.lan, ma: r.filter(x => x.isValid !== false && x.text).map(x => ({ t: x.text, f: x.format })), ms: performance.now() - t });
  } catch (err) { postMessage({ lan: d.lan, ma: [], loi: String(err && err.message || err) }); }
};
