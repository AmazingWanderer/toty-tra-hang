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
let nhoZ = [];                          // mỗi khung cắt (đầy, cận, sát) nhớ riêng: { v: vector làm mượt, diem, totV, totK, totT }. Điểm của một mã là điểm cao nhất trong các khung cắt
let loc = null;                         // Uint8Array theo mã: 1 = được xét. null = xét tất cả
let NC = { canh: .62, thuoc: .94, chu: .55, cu: .7 };    // các mức "cùng một cảnh" của mô hình đang dùng
let vat = null;                         // phân biệt khung có hàng / khung trống: { w, b } trên vector
let mauGoc = null, tam = null;          // vector từng góc của ảnh mẫu; vector trung bình của từng mã
let mauTrong = null;                    // món bên trong hộp (nhân vật hộp mù, con quay…): { mau, cua: món của từng vector, dau, ma: các mã có món đó }
let soNgoai = 0;                        // số dòng hàng TOTY chưa có mã: chỉ số soMa, soMa + 1… Chỉ xét khi soi nguyên món và không chọn phạm vi
let totV = null, totK = null, totT = null;   // của lần so gần nhất, theo mã: vector mẫu cho điểm cao nhất nằm ở đâu, và món bên trong (-1 = không phải món bên trong)
let hcManh = { tau: .06, san: 1e-3, tam: .3, k: 7, nen: .3, a: 2.55, giam: .66, chu: .15 };     // hệ số gộp nhiều mảnh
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
  nhoZ = []; mau = d.mau; mauCua = d.mauCua; soMa = d.soMa; D = d.chieu; tam = null; NC = { ...NC, ...(d.nc || {}) }; vat = d.vat && { w: Float32Array.from(d.vat.w), b: d.vat.b };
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

/** Điểm hình cao nhất của từng mã. Vector mẫu lưu Int8 với hệ số 127. goc: tính cả vector từng góc của ảnh mẫu (dùng khi soi mảnh) */
function diemHinh(v, lo = loc, goc = false) {
  const tong = soMa + soNgoai, het = goc ? soMa : tong, diem = new Float32Array(tong).fill(-1); totV = new Int32Array(tong).fill(-1); totK = new Uint8Array(tong); totT = new Int32Array(tong).fill(-1);
  for (const [M, C, k] of goc && mauGoc ? [[mau, mauCua, 0], [mauGoc.mau, mauGoc.cua, 1]] : [[mau, mauCua, 0]])
    for (let r = 0, p = 0, n = C.length; r < n; r++, p += D) {
      const m = C[r]; if (lo && !lo[m]) continue;
      let s = 0;
      for (let i = 0; i < D; i += 4) s += v[i] * M[p + i] + v[i + 1] * M[p + i + 1] + v[i + 2] * M[p + i + 2] + v[i + 3] * M[p + i + 3];
      s /= 127;
      if (s > diem[m]) { diem[m] = s; totV[m] = r; totK[m] = k; }
    }
  if (mauTrong) {
    const { mau: M, cua, dau, ma } = mauTrong;
    for (let r = 0, p = 0, n = cua.length; r < n; r++, p += D) {
      let s = 0;
      for (let i = 0; i < D; i += 4) s += v[i] * M[p + i] + v[i + 1] * M[p + i + 1] + v[i + 2] * M[p + i + 2] + v[i + 3] * M[p + i + 3];
      s /= 127; if (s < .2) continue;
      for (let j = dau[cua[r]], e = dau[cua[r] + 1]; j < e; j++, s -= 4e-4) { const m = ma[j]; if (m < het && s > diem[m] && !(lo && !lo[m])) { diem[m] = s; totV[m] = r; totK[m] = 2; totT[m] = cua[r]; } }      // món có trong nhiều mã: mã bán lẻ xếp trước mã cả lốc
    }
  }
  for (const x of day) { if ((lo && !lo[x.sp]) || (x.m && !goc)) continue; const s = cham(v, x.v) / 127; if (s > diem[x.sp]) { diem[x.sp] = s; totV[x.sp] = -1; totT[x.sp] = -1; } }
  return diem;
}
/** Gộp bảng điểm của các khung cắt: mỗi mã lấy khung nào thấy giống nhất. Món nhỏ cầm xa thì khung sát ăn điểm, hộp to thì khung đầy. */
function gopKhung() {
  const ds = nhoZ.filter(Boolean), a = ds[0]; if (ds.length < 2) { ({ totV, totK, totT } = a); return a.diem; }
  const n = a.diem.length, d = Float32Array.from(a.diem); totV = Int32Array.from(a.totV); totK = Uint8Array.from(a.totK); totT = Int32Array.from(a.totT);
  for (const x of ds.slice(1)) for (let m = 0; m < n; m++) if (x.diem[m] > d[m]) { d[m] = x.diem[m]; totV[m] = x.totV[m]; totK[m] = x.totK[m]; totT[m] = x.totT[m]; }
  return d;
}
/** Hai vector mẫu vừa cho điểm cao nhất của hai mã giống nhau tới đâu: hai hộp mù khác nhau có thể có cùng một nhân vật */
function giongTot(a, b) {
  if (totV[a] < 0 || totV[b] < 0) return 0; if (totT[a] >= 0 && totT[a] === totT[b]) return 1;
  const kho = k => k === 2 ? mauTrong.mau : k ? mauGoc.mau : mau, A = kho(totK[a]), B = kho(totK[b]); let s = 0;
  for (let i = 0, x = totV[a] * D, y = totV[b] * D; i < D; i++) s += A[x + i] * B[y + i]; return s / 16129;
}
/** Trả k mã cao nhất: [[mã, điểm hình + điểm chữ, điểm hình]] */
function xepHang(diem, k, chu, lo = loc) {
  const top = [];
  for (let m = 0; m < diem.length; m++) {
    if (lo && !lo[m]) continue;
    const h = diem[m], s = chu ? (m < soMa ? Math.max(h, hcChu.san) + chu[m] : h) : h;       // mã chưa có ảnh vẫn được xét nhờ chữ
    if (top.length < k || s > top[top.length - 1][1]) {
      let i = top.length; while (i > 0 && top[i - 1][1] < s) i--;
      top.splice(i, 0, [m, s, h]); if (top.length > k) top.pop();
    }
  }
  return top;
}
const so = (v, k, chu, lo = loc) => xepHang(diemHinh(v, lo), k, chu, lo);

/* ---------- soi vài mảnh: mỗi góc nhìn cho một bảng điểm, cộng dồn lại ---------- */
let manh = [];                          // { diem: Float32Array theo mã, chu: các dòng chữ đọc được }
/** Điểm một mảnh theo mã: góc giống nhất, pha thêm độ giống với vector trung bình của mã cho đỡ lệch vì một ảnh mẫu lạ */
function diemManh(v) {
  if (!tam) {
    tam = new Float32Array(soMa * D); const n = new Float32Array(soMa);
    for (let r = 0, p = 0; r < mauCua.length; r++, p += D) for (let i = 0, q = mauCua[r] * D; i < D; i++) tam[q + i] += mau[p + i];
    for (let m = 0; m < soMa; m++) { let t = 0; for (let i = m * D; i < m * D + D; i++) t += tam[i] * tam[i]; n[m] = t; if (t) { t = 1 / Math.sqrt(t); for (let i = m * D; i < m * D + D; i++) tam[i] *= t; } }
  }
  const d = diemHinh(v, null, true), w = hcManh.tam;
  for (let m = 0; m < soMa; m++) { if (d[m] <= -1) continue; let t = 0, co = 0; for (let i = 0, q = m * D; i < D; i++) { const x = tam[q + i]; t += v[i] * x; co += x * x; } if (co > .5) d[m] = (d[m] + w * t) / (1 + w); }
  return d;
}
function gopManh(k) {
  if (!manh.length) return { top: [], n: 0 };
  const T = new Float32Array(soMa), n = manh.length, h = hcManh; let W = 0;
  for (const x of manh) {
    // mảnh nào chỉ rõ một mã (bỏ xa mã đứng thứ ba) thì nặng cân hơn mảnh trơn, mảnh nào cũng có
    let a = -2, b = -2, c = -2; for (let m = 0; m < soMa; m++) { if (loc && !loc[m]) continue; const s = x.diem[m]; if (s > a) { c = b; b = a; a = s; } else if (s > b) { c = b; b = s; } else if (s > c) c = s; }
    const w = h.nen + Math.min(1, h.k * (a - Math.max(c, .35))); if (!x.lp) x.lp = logP(x.diem, h.tau); W += w; for (let m = 0; m < soMa; m++) T[m] += w * x.lp[m];
  }
  const dong = manh.flatMap(x => x.chu || []), chu = dong.length && traChu ? traChu.tra(dong).diem : null, nhan = (h.a - h.giam / n) / W;
  // đang tìm trong một phạm vi thì mã ngoài phạm vi vẫn được xét nhưng bị trừ nặng: chỉ nổi lên khi giống hơn hẳn (khách trả nhầm hàng, chọn nhầm hãng)
  let trong = 0; if (loc) for (let m = 0; m < soMa; m++) trong += loc[m];
  const phat = loc ? Math.log(.04 / Math.max(1, soMa - trong) / (.96 / Math.max(1, trong))) : 0, F = new Float32Array(soMa);
  for (let m = 0; m < soMa; m++) F[m] = nhan * T[m] + (chu ? h.chu * chu[m] : 0) + (loc && !loc[m] ? phat : 0);
  let max = -1e9; for (let m = 0; m < soMa; m++) if (F[m] > max) max = F[m];
  let t = 0; for (let m = 0; m < soMa; m++) t += Math.exp(F[m] - max);
  const top = []; for (let m = 0; m < soMa; m++) { const s = F[m]; if (s < max - 14) continue; let i = top.length; while (i > 0 && top[i - 1][1] < s) i--; top.splice(i, 0, [m, s]); if (top.length > k) top.pop(); }
  return { top: top.map(([m, s]) => [m, Math.exp(s - max) / t, !loc || !!loc[m]]), n };
}
/** Điểm giống → log xác suất (softmax theo mọi mã), có sàn để một mảnh lạ không loại hẳn mã đúng */
function logP(d, tau) {
  let max = -2, t = 0; for (let m = 0; m < soMa; m++) if (d[m] > max) max = d[m];
  const r = new Float32Array(soMa); for (let m = 0; m < soMa; m++) t += r[m] = Math.exp((d[m] - max) / tau);
  for (let m = 0; m < soMa; m++) r[m] = Math.log(r[m] / t + hcManh.san); return r;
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
  const t = performance.now(), v0 = nho && nho.slice(), dong = await docChu.doc(d.rgba, d.w, d.h, d.tuy || {}), cu = !!v0 && !!nho && cham(v0, nho) < NC.cu, r = traChu.tra(dong), T = r.diem, h = hcChu;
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
      // cùng một cảnh thì trộn với các khung trước (cùng cỡ cắt) cho đỡ nhiễu; đổi món thì làm lại từ đầu
      const z = d.z || 0, cu = nhoZ[z], giong = cu ? cham(v, cu.v) : nho ? 1 : 0, tron = (a, b, cuNang = .6) => { if (!a) return b.slice(); for (let i = 0; i < D; i++) a[i] = a[i] * cuNang + b[i] * (1 - cuNang); return chuan(a); };
      if (d.moi || !nho || giong < NC.canh) { nhoZ = []; nho = v.slice(); } else if (z < 2) nho = tron(nho, v);      // nho: để dạy máy, giữ món và biết đã đổi cảnh, chỉ tính khung đầy và khung cận
      if (d.moi || (chuV && cham(nho, chuV) < NC.chu)) { chuD = null; chuV = null; }      // đã sang món khác, bỏ chữ vừa đọc
      vuaRoi = v;
      const x = nhoZ[z] || (nhoZ[z] = {}); x.v = tron(x.v, v, .4); x.diem = diemHinh(x.v, null); x.totV = totV; x.totK = totK; x.totT = totT;
      const bang = (diem, chu) => { const top = xepHang(diem, d.k || 12, chu); return { top, na: top.map((x, i) => i ? Math.max(giongMa(top[0][0], x[0]), giongTot(top[0][0], x[0])) : 1), tr: top.map(x => totT[x[0]]) }; };
      const diem = gopKhung(), { top, na, tr } = bang(diem, chuD);
      // độ chắc tính trong đúng khung cắt thấy rõ món đứng đầu: mã khác nổi lên ở khung cắt khác (thường là do cảnh nền) thì không kéo độ chắc xuống
      let rieng = null; if (!chuD && top.length && nhoZ.filter(Boolean).length > 1) { const m = top[0][0], x = nhoZ.reduce((a, b) => !b ? a : !a || b.diem[m] > a.diem[m] ? b : a, null), giu = [totV, totK, totT]; ({ totV, totK, totT } = x); rieng = bang(x.diem, null); [totV, totK, totT] = giu; }
      const coMon = u => vat ? 1 / (1 + Math.exp(-cham(u, vat.w) - vat.b)) : 1, mon = coMon(nho), monZ = Math.max(...nhoZ.map(x => x ? coMon(x.v) : 0));      // monZ: khung thấy rõ có món nhất. Món nhỏ ở khung đầy hay bị coi là khung trống
      let ngoai = null; if (loc) for (let m = 0; m < soMa; m++) if (!loc[m] && (!ngoai || diem[m] > ngoai[1])) ngoai = [m, diem[m]];      // món ngoài phạm vi đang chọn giống nhất
      postMessage({ viec: 'soi', lan: d.lan, top, na, tr, rieng, mon, monZ, ngoai, so: chuD && top.map(x => chuSo[x[0]] || 0), v: nen(nho), giong, coChu: !!chuD, ms: performance.now() - t });
    }
    else if (d.viec === 'moChu') { await moChu(d); postMessage({ viec: 'moChu', lan: d.lan, ok: 1 }); }
    else if (d.viec === 'chu') { if (!docChu) throw new Error('Chưa có bộ đọc chữ'); postMessage({ viec: 'chu', lan: d.lan, ...await docHop(d) }); }
    else if (d.viec === 'mauGoc') { mauGoc = { mau: d.mau, cua: d.cua }; postMessage({ viec: 'mauGoc', lan: d.lan }); }
    else if (d.viec === 'mauTrong') { mauTrong = { mau: d.mau, cua: d.cua, dau: d.dau, ma: d.ma }; soNgoai = d.soNgoai || 0; nhoZ = []; postMessage({ viec: 'mauTrong', lan: d.lan }); }
    else if (d.viec === 'manh') {                         // thêm một góc nhìn (v), gắn chữ (chu) cho góc cuối, hoặc xoá hết
      if (d.hc) hcManh = { ...hcManh, ...d.hc };
      if (d.xoa) manh = []; else if (d.v) { const f = Float32Array.from(d.v, x => x / 127); manh.push({ diem: diemManh(chuan(f)), chu: [] }); if (manh.length > 14) manh.shift(); }
      if (d.chu && manh.length) manh[manh.length - 1].chu.push(...d.chu);
      postMessage({ viec: 'manh', lan: d.lan, ...gopManh(d.k || 12) });
    }
    else if (d.viec === 'xep') { postMessage({ viec: 'xep', lan: d.lan, top: so(nho || new Float32Array(D), d.k, chuD, d.loc) }); }
    else if (d.viec === 'loc') { loc = d.loc || null; postMessage({ viec: 'loc', lan: d.lan }); }
    else if (d.viec === 'anh') {
      const v = await vector(d.rgba); if (d.quenChu) { chuD = null; chuV = null; }
      const top = so(v, d.k || 12, d.chu ? chuD : null); postMessage({ viec: 'anh', lan: d.lan, top, tr: top.map(x => totT[x[0]]), v: nen(v) });
    }
    else if (d.viec === 'day') {
      const v = d.v || nen(nho || vuaRoi); let quen = -1;                       // góc này máy đã thuộc tới đâu
      for (let r = 0; r < mauCua.length; r++) if (mauCua[r] === d.sp) quen = Math.max(quen, cham(v, mau.subarray(r * D, r * D + D)) / 16129);
      for (const x of day) if (x.sp === d.sp) quen = Math.max(quen, cham(v, x.v) / 16129);
      if (quen < NC.thuoc) day.push({ id: d.id, sp: d.sp, v, m: d.m });
      postMessage({ viec: 'day', lan: d.lan, id: d.id, v, thuoc: quen >= NC.thuoc });
    }
    else if (d.viec === 'napDay') { day = d.ds; postMessage({ viec: 'napDay', lan: d.lan, n: day.length }); }
  } catch (err) { postMessage({ viec: d.viec, lan: d.lan, loi: String(err && err.message || err) }); }
};
