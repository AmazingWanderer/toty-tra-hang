/* Thợ nhận hình (chạy nền). Mô hình nằm trên máy: ảnh camera KHÔNG gửi đi đâu.
 * Nhận khung 224×224 → vector → so với vector mẫu của mọi mã → trả về các mã giống nhất. */
import * as ort from '../ort/ort.wasm.min.mjs';

const N = 224, TB = [123.675, 116.28, 103.53], DL = [58.395, 57.12, 57.375];
let ses = null, D = 256, soMa = 0;
let mau = null, mauCua = null;          // vector mẫu (Int8) và mã của từng vector
let day = [];                           // vector đã dạy trên máy này: { id, sp, v: Int8Array }
let nho = null, vuaRoi = null;          // vector làm mượt qua nhiều khung, vector khung gần nhất
const dauVao = new Float32Array(3 * N * N);

async function mo(d) {
  ort.env.wasm.wasmPaths = new URL('../ort/', import.meta.url).href;
  ort.env.logLevel = 'error';
  const thu = async luong => {
    ort.env.wasm.numThreads = luong;
    const s = await ort.InferenceSession.create(d.moHinh, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    await s.run({ x: new ort.Tensor('float32', dauVao, [1, 3, N, N]) });
    return s;
  };
  ses = await thu(d.luong);
  mau = d.mau; mauCua = d.mauCua; soMa = d.soMa; D = d.chieu;
}

async function vector(rgba) {
  const S = N * N;
  for (let i = 0, j = 0; i < S; i++, j += 4) {
    dauVao[i] = (rgba[j] - TB[0]) / DL[0];
    dauVao[S + i] = (rgba[j + 1] - TB[1]) / DL[1];
    dauVao[2 * S + i] = (rgba[j + 2] - TB[2]) / DL[2];
  }
  const o = await ses.run({ x: new ort.Tensor('float32', dauVao, [1, 3, N, N]) });
  return Float32Array.from(o.y.data);
}

function chuan(v) { let s = 0; for (let i = 0; i < v.length; i++) s += v[i] * v[i]; s = 1 / Math.sqrt(s || 1); for (let i = 0; i < v.length; i++) v[i] *= s; return v; }
function cham(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

/** Điểm cao nhất của từng mã. Vector mẫu lưu Int8 với hệ số 127. */
function so(v, k) {
  const diem = new Float32Array(soMa).fill(-1), n = mauCua.length;
  for (let r = 0, p = 0; r < n; r++, p += D) {
    let s = 0;
    for (let i = 0; i < D; i += 4) s += v[i] * mau[p + i] + v[i + 1] * mau[p + i + 1] + v[i + 2] * mau[p + i + 2] + v[i + 3] * mau[p + i + 3];
    s /= 127;
    const m = mauCua[r];
    if (s > diem[m]) diem[m] = s;
  }
  for (const x of day) { const s = cham(v, x.v) / 127; if (s > diem[x.sp]) diem[x.sp] = s; }
  const top = [];
  for (let m = 0; m < soMa; m++) {
    const s = diem[m];
    if (top.length < k || s > top[top.length - 1][1]) {
      let i = top.length; while (i > 0 && top[i - 1][1] < s) i--;
      top.splice(i, 0, [m, s]); if (top.length > k) top.pop();
    }
  }
  return top;
}
const nen = v => { const q = new Int8Array(D); for (let i = 0; i < D; i++) q[i] = Math.max(-127, Math.min(127, Math.round(v[i] * 127))); return q; };

onmessage = async e => {
  const d = e.data;
  try {
    if (d.viec === 'mo') { await mo(d); postMessage({ viec: 'mo', ok: 1 }); }
    else if (d.viec === 'soi') {
      const t = performance.now(), v = await vector(d.rgba);
      // cùng một cảnh thì trộn với các khung trước cho đỡ nhiễu; đổi món thì làm lại từ đầu
      const giong = nho ? cham(v, nho) : 0;
      if (d.moi || !nho || giong < 0.62) nho = v.slice(); else { for (let i = 0; i < D; i++) nho[i] = nho[i] * 0.6 + v[i] * 0.4; chuan(nho); }
      vuaRoi = v;
      postMessage({ viec: 'soi', lan: d.lan, top: so(nho, d.k || 12), v: nen(nho), giong, ms: performance.now() - t });
    }
    else if (d.viec === 'anh') { const v = await vector(d.rgba); postMessage({ viec: 'anh', lan: d.lan, top: so(v, d.k || 12), v: nen(v) }); }
    else if (d.viec === 'day') {
      const v = d.v || nen(nho || vuaRoi); let quen = -1;                       // góc này máy đã thuộc tới đâu
      for (let r = 0; r < mauCua.length; r++) if (mauCua[r] === d.sp) quen = Math.max(quen, cham(v, mau.subarray(r * D, r * D + D)) / 16129);
      for (const x of day) if (x.sp === d.sp) quen = Math.max(quen, cham(v, x.v) / 16129);
      if (quen < 0.94) day.push({ id: d.id, sp: d.sp, v });
      postMessage({ viec: 'day', lan: d.lan, id: d.id, v, thuoc: quen >= 0.94 });
    }
    else if (d.viec === 'napDay') { day = d.ds; postMessage({ viec: 'napDay', lan: d.lan, n: day.length }); }
  } catch (err) { postMessage({ viec: d.viec, lan: d.lan, loi: String(err && err.message || err) }); }
};
