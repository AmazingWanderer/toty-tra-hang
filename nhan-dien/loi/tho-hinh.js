/* Thợ nhận hình (chạy nền). Mô hình nằm trên máy: ảnh camera KHÔNG gửi đi đâu.
 * Nhận khung 224×224 → vector → so với vector mẫu của mọi mã → trả về các mã giống nhất.
 * Khi hình chưa đủ chắc thì đọc thêm chữ trên vỏ hộp (tên hãng, IP, tên dòng, số model) rồi cộng vào điểm. */
import { DocChu } from './doc-chu.js';
import { TraChu } from './tra-chu.js';

const N = 224, TB = [123.675, 116.28, 103.53], DL = [58.395, 57.12, 57.375], ORT = new URL('../ort/', import.meta.url).href;
let ort = null, ses = null, D = 256, soMa = 0;
let mau = null, mauCua = null;          // vector mẫu (Int8) và mã của từng vector
let day = [];                           // vector đã dạy trên máy này: { id, sp, v: Int8Array }
let doan = new Map();                   // đoạn vector mẫu của từng mã: [đầu, cuối)
let nho = null, vuaRoi = null;          // vector làm mượt qua nhiều khung, vector khung gần nhất
let loc = null;                         // Uint8Array theo mã: 1 = được xét. null = xét tất cả
let vat = null;                         // phân biệt khung có hàng / khung trống: { w, b } trên vector
let docChu = null, traChu = null, hcChu = null;       // bộ đọc chữ, bộ tra chữ, hệ số cộng điểm chữ
let chuD = null, chuSo = null, chuV = null;   // điểm chữ theo mã của món đang soi (chuSo: riêng các con số), và vector lúc đọc chữ
const dauVao = new Float32Array(3 * N * N);

/* Mỗi lúc chỉ chạy một mô hình; việc đọc chữ chia nhỏ để khung hình chen vào được */
let duoi = Promise.resolve();
const xep = f => { const p = duoi.then(f); duoi = p.catch(() => {}); return p; };

async function mo(d) {
  ort = await import(ORT + (d.gpu ? 'ort.webgpu.min.mjs' : 'ort.wasm.min.mjs'));
  ort.env.wasm.wasmPaths = ORT; ort.env.logLevel = 'error'; ort.env.wasm.numThreads = d.luong;
  if (d.gpu && ort.env.webgpu) ort.env.webgpu.powerPreference = 'high-performance';
  ses = await ort.InferenceSession.create(d.moHinh, { executionProviders: [d.gpu ? 'webgpu' : 'wasm'], graphOptimizationLevel: 'all' });
  // ảnh thử cố định: vừa làm nóng, vừa để đối chiếu hai cách chạy cho ra cùng một kết quả
  for (let i = 0; i < dauVao.length; i++) dauVao[i] = Math.sin(i * .0131) + Math.cos((i % N) * .11) * .8;
  let v = await chay(), ms = 0; if (d.gpu) { await chay(); const t = performance.now(); for (let i = 0; i < 3; i++) v = await chay(); ms = (performance.now() - t) / 3; }
  return { v, ms };
}
/** Nạp vector mẫu của danh mục */
function napMau(d) {
  mau = d.mau; mauCua = d.mauCua; soMa = d.soMa; D = d.chieu; vat = d.vat && { w: Float32Array.from(d.vat.w), b: d.vat.b };
  doan = new Map(); for (let r = 0; r < mauCua.length; r++) { const x = doan.get(mauCua[r]); if (x) x[1] = r + 1; else doan.set(mauCua[r], [r, r + 1]); }
}
async function chay() { const o = await ses.run({ x: new ort.Tensor('float32', dauVao, [1, 3, N, N]) }); return Float32Array.from(o.y.data); }
const vector = rgba => xep(() => {
  const S = N * N;
  for (let i = 0, j = 0; i < S; i++, j += 4) {
    dauVao[i] = (rgba[j] - TB[0]) / DL[0];
    dauVao[S + i] = (rgba[j + 1] - TB[1]) / DL[1];
    dauVao[2 * S + i] = (rgba[j + 2] - TB[2]) / DL[2];
  }
  return chay();
});

/** Bộ đọc chữ: hai mô hình nhỏ chạy bằng bộ xử lý thường, cùng một lần nạp thư viện với mô hình nhận hình */
async function moChu(d) {
  const tuy = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }, a = await xep(() => ort.InferenceSession.create(d.do, tuy)), b = await xep(() => ort.InferenceSession.create(d.doc, tuy));
  const boc = s => ({ outputNames: s.outputNames, run: x => xep(() => s.run(x)) });
  docChu = new DocChu(ort, boc(a), boc(b), d.chu); traChu = new TraChu(d.ds, d.khac, d.hc.nangSo || 1); hcChu = d.hc;
}

function chuan(v) { let s = 0; for (let i = 0; i < v.length; i++) s += v[i] * v[i]; s = 1 / Math.sqrt(s || 1); for (let i = 0; i < v.length; i++) v[i] *= s; return v; }
function cham(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

/** Điểm cao nhất của từng mã. Vector mẫu lưu Int8 với hệ số 127. Trả [[mã, điểm hình + điểm chữ, điểm hình]] */
function so(v, k, chu, lo = loc) {
  const diem = new Float32Array(soMa).fill(-1), n = mauCua.length;
  for (let r = 0, p = 0; r < n; r++, p += D) {
    const m = mauCua[r]; if (lo && !lo[m]) continue;
    let s = 0;
    for (let i = 0; i < D; i += 4) s += v[i] * mau[p + i] + v[i + 1] * mau[p + i + 1] + v[i + 2] * mau[p + i + 2] + v[i + 3] * mau[p + i + 3];
    s /= 127;
    if (s > diem[m]) diem[m] = s;
  }
  for (const x of day) { if (lo && !lo[x.sp]) continue; const s = cham(v, x.v) / 127; if (s > diem[x.sp]) diem[x.sp] = s; }
  const top = [];
  for (let m = 0; m < soMa; m++) {
    if (lo && !lo[m]) continue;
    const h = diem[m], s = chu ? Math.max(h, hcChu.san) + chu[m] : h;       // mã chưa có ảnh vẫn được xét nhờ chữ
    if (top.length < k || s > top[top.length - 1][1]) {
      let i = top.length; while (i > 0 && top[i - 1][1] < s) i--;
      top.splice(i, 0, [m, s, h]); if (top.length > k) top.pop();
    }
  }
  return top;
}
/** Ảnh mẫu của hai mã na ná nhau tới đâu (cosin lớn nhất). Hộp cùng dòng chỉ khác con số thì rất cao. */
function giongMa(a, b) {
  const p = doan.get(a), q = doan.get(b); let max = 0; if (!p || !q) return 0;
  for (let i = p[0]; i < p[1]; i++) for (let j = q[0]; j < q[1]; j++) { let s = 0; for (let k = 0, x = i * D, y = j * D; k < D; k++) s += mau[x + k] * mau[y + k]; if (s > max) max = s; }
  return max / 16129;
}
const nen = v => { const q = new Int8Array(D); for (let i = 0; i < D; i++) q[i] = Math.max(-127, Math.min(127, Math.round(v[i] * 127))); return q; };

/** Đọc chữ trên khung ảnh lớn → điểm chữ theo mã, đoán hãng/IP */
async function docHop(d) {
  const t = performance.now(), v0 = nho && nho.slice(), dong = await docChu.doc(d.rgba, d.w, d.h, d.tuy || {}), cu = !!v0 && !!nho && cham(v0, nho) < .7, r = traChu.tra(dong), T = r.diem, h = hcChu;
  let max = 0; for (let i = 0; i < T.length; i++) if (T[i] > max) max = T[i];
  const co = max >= h.it; if (co && !cu) { const x = new Float32Array(soMa); for (let i = 0; i < soMa; i++) x[i] = h.nang * T[i] / (T[i] + h.nua); chuD = x; chuSo = r.so; chuV = nho && nho.slice(); }
  return { dong, ip: r.ip, brand: r.brand, max, co, cu, ms: performance.now() - t };
}

onmessage = async e => {
  const d = e.data;
  try {
    if (d.viec === 'mo') { const r = await mo(d); postMessage({ viec: 'mo', ok: 1, ...r }); }
    else if (d.viec === 'mau') napMau(d);
    else if (d.viec === 'soi') {
      const t = performance.now(), v = await vector(d.rgba);
      // cùng một cảnh thì trộn với các khung trước cho đỡ nhiễu; đổi món thì làm lại từ đầu
      const giong = nho ? cham(v, nho) : 0;
      if (d.moi || !nho || giong < 0.62) nho = v.slice(); else { for (let i = 0; i < D; i++) nho[i] = nho[i] * 0.6 + v[i] * 0.4; chuan(nho); }
      if (d.moi || (chuV && cham(nho, chuV) < .55)) { chuD = null; chuV = null; }      // đã sang món khác, bỏ chữ vừa đọc
      vuaRoi = v;
      const top = so(nho, d.k || 12, chuD), na = top.map((x, i) => i ? giongMa(top[0][0], x[0]) : 1);
      const mon = vat ? 1 / (1 + Math.exp(-cham(nho, vat.w) - vat.b)) : 1;
      postMessage({ viec: 'soi', lan: d.lan, top, na, mon, so: chuD && top.map(x => chuSo[x[0]]), v: nen(nho), giong, coChu: !!chuD, ms: performance.now() - t });
    }
    else if (d.viec === 'moChu') { await moChu(d); postMessage({ viec: 'moChu', lan: d.lan, ok: 1 }); }
    else if (d.viec === 'chu') { if (!docChu) throw new Error('Chưa có bộ đọc chữ'); postMessage({ viec: 'chu', lan: d.lan, ...await docHop(d) }); }
    else if (d.viec === 'xep') { postMessage({ viec: 'xep', lan: d.lan, top: so(nho || new Float32Array(D), d.k, chuD, d.loc) }); }
    else if (d.viec === 'loc') { loc = d.loc || null; postMessage({ viec: 'loc', lan: d.lan }); }
    else if (d.viec === 'anh') {
      const v = await vector(d.rgba); if (d.quenChu) { chuD = null; chuV = null; }
      postMessage({ viec: 'anh', lan: d.lan, top: so(v, d.k || 12, d.chu ? chuD : null), v: nen(v) });
    }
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
