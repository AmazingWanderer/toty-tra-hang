/* TRA CHỮ: chữ đọc được trên vỏ hộp -> hãng / IP / mã hàng.
 * Không cần mã đó có ảnh hộp mẫu: khớp với tên hàng, số model, các cách viết khác của tên hãng/IP
 * và chữ đã đọc sẵn từ ảnh mẫu. Đọc sai vài chữ hoặc dính chữ vẫn khớp được. */
const HAN = '\\u3400-\\u9fff\\u3040-\\u30ff\\uac00-\\ud7af', LAHAN = new RegExp('^[' + HAN + ']');
const TACH = new RegExp("[A-Z0-9]+(?:['’`][A-Z]+)?|[" + HAN + ']+', 'g');
export const sach = t => String(t || '').normalize('NFKC').replace(/[đĐ]/g, 'D').normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toUpperCase();
/** Tách thành từ: chữ La-tinh từ 2 ký tự, số, từng cặp chữ Hán/Nhật/Hàn */
export function tu(t) {
  t = sach(t); const ra = [];
  for (let [w] of t.matchAll(TACH)) {
    w = w.replace(/['’`]/g, '');
    if (LAHAN.test(w)) { if (w.length === 1) ra.push(w); for (let i = 0; i + 1 < w.length; i++) ra.push(w.slice(i, i + 2)); continue; }
    const khuc = w.match(/\d+|[A-Z]+/g) || []; for (const x of khuc) if (x.length >= 2 || /^\d/.test(x)) ra.push(x);
    if (khuc.length > 1) ra.push(w);
  }
  for (const [w] of t.matchAll(/\d[\d\-–/.]{2,}\d/g)) { const s = w.replace(/\D/g, ''); if (s !== w) ra.push(s); }   // 1921-06 -> 192106
  return ra;
}
const BO = new Set('MO HINH TRANG TRI DO CHOI SUU TAM BO XEP CARD GOC HUY HIEU MOC KHOA TRO XE THE BAI GAU BONG BUP BE CO VA CHO CUA TRONG KHONG DIEU KHIEN DIEN PIN HOP TBC AND OF WITH FOR SET SERIES EDITION TM TY TTY NHUA GIAY'.split(' '));
const bacu = w => { w = '^' + w + '$'; const r = []; for (let i = 0; i + 3 <= w.length; i++) r.push(w.slice(i, i + 3)); return r; };
/** Khoảng cách sửa chữ, dừng sớm khi vượt mức */
function lech(a, b, mx) {
  if (Math.abs(a.length - b.length) > mx) return mx + 1;
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const q = [i]; let nho = i; for (let j = 1; j <= b.length; j++) { q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); if (q[j] < nho) nho = q[j]; } if (nho > mx) return mx + 1; p = q; }
  return p[b.length];
}
export class TraChu {
  /** ds: [{ ma, ten, brand, ip, model, chu }] với chu = 'TU:9 TU2:6 …' (chữ trên ảnh mẫu, 1–9 là độ chắc). khac: { ip: {tên:[cách viết]}, brand: {…} } */
  constructor(ds, khac = { ip: {}, brand: {} }, nangSo = 1) {
    this.nangSo = nangSo;                     // con số in trên hộp phân biệt các mã cùng dòng nên được tính nặng hơn
    const n = this.n = ds.length, W = ds.map(() => new Map()), dat = (i, w, x) => { if (!(W[i].get(w) >= x)) W[i].set(w, x); };
    this.ds = ds; this.cum = { ip: this._cum(ds.map(d => d.ip), khac.ip), brand: this._cum(ds.map(d => d.brand), khac.brand) };
    ds.forEach((d, i) => {
      for (const w of tu(d.ten)) if (!BO.has(w)) dat(i, w, 1);
      for (const w of tu(d.model)) if (w.length >= 2) dat(i, w, w.length >= 4 ? 1.5 : .5);
      for (const k of ['ip', 'brand']) for (const a of [d[k], ...(khac[k][d[k]] || [])]) for (const w of tu(a)) dat(i, w, .7);
      for (const x of String(d.chu || '').split(' ')) { const j = x.lastIndexOf(':'); if (j > 0 && !BO.has(x.slice(0, j))) dat(i, x.slice(0, j), .3 + .07 * x.slice(j + 1)); }
    });
    this.post = new Map(); W.forEach((m, i) => { for (const [w, x] of m) { let p = this.post.get(w); if (!p) this.post.set(w, p = { i: [], x: [], idf: 0 }); p.i.push(i); p.x.push(x); } });
    for (const p of this.post.values()) p.idf = Math.log(1 + (n - p.i.length + .5) / (p.i.length + .5));
    this.dai = W.map(m => m.size); const tb = this.dai.reduce((a, b) => a + b, 0) / n; this.nhe = this.dai.map(x => 1 / (.85 + .15 * x / tb));
    this.g3 = new Map(); for (const w of this.post.keys()) if (w.length >= 4 && !/^\d+$/.test(w) && !LAHAN.test(w)) for (const g of bacu(w)) { let s = this.g3.get(g); if (!s) this.g3.set(g, s = []); s.push(w); }
    this.nho = new Map();
  }
  _cum(cua, khac) {
    const ten = [...new Set(cua.filter(Boolean))], dem = new Map(); for (const x of cua) dem.set(x, (dem.get(x) || 0) + 1);
    return { ten, cua, dem, bi: ten.map(t => [...new Set([t, ...(khac[t] || [])])].map(a => [...new Set(tu(a))]).filter(a => a.length)) };
  }
  /** Từ đọc được -> [[từ có thật, độ khớp]] */
  khop(w) {
    if (this.nho.has(w)) return this.nho.get(w);
    const r = this._khop(w); if (this.nho.size > 4000) this.nho.clear(); this.nho.set(w, r); return r;
  }
  _khop(w) {
    if (this.post.has(w)) return [[w, 1]];
    const n = w.length; if (n < 4 || /^\d+$/.test(w) || LAHAN.test(w)) return [];
    if (n >= 7) {                                             // dính chữ: HATSUNEMIKU -> HATSUNE MIKU
      const b = Array(n + 1).fill(null); b[0] = [0, []];
      for (let i = 0; i < n; i++) { if (!b[i]) continue; const [d, l] = b[i]; if (!b[i + 1] || b[i + 1][0] < d) b[i + 1] = [d, l];
        for (let j = i + 3; j <= Math.min(n, i + 14); j++) { const x = w.slice(i, j), p = this.post.get(x); if (p && (x.length >= 4 || p.idf < 7)) { const v = d + (j - i) - .8; if (!b[j] || b[j][0] < v) b[j] = [v, [...l, x]]; } } }
      const l = b[n] && b[n][1]; if (l && l.length && l.reduce((a, x) => a + x.length, 0) >= .75 * n) return l.map(x => [x, .9]);
    }
    const dem = new Map(); for (const g of bacu(w)) for (const y of this.g3.get(g) || []) dem.set(y, (dem.get(y) || 0) + 1);
    const mx = n < 8 ? 1 : 2, ra = [];
    for (const [y] of [...dem].sort((a, b) => b[1] - a[1]).slice(0, 14)) { const d = lech(w, y, mx); if (d <= mx) ra.push([y, 1 - 1.3 * d / Math.max(n, y.length)]); }
    return ra.sort((a, b) => b[1] - a[1]).slice(0, 2);
  }
  /** chu: [{ t, p }] hoặc [[t, p]] -> { diem: Float32Array theo mã, so: như diem nhưng chỉ tính các con số, tu: Map(từ -> độ tin), ip, brand } */
  tra(chu) {
    const co = new Map(); for (const x of chu) { const t = x.t ?? x[0], p = x.p ?? x[1]; for (const w of tu(t)) if (!BO.has(w)) co.set(w, Math.max(co.get(w) || 0, p)); }
    const dung = new Map(); for (const [w, p] of co) for (const [y, k] of this.khop(w)) dung.set(y, Math.max(dung.get(y) || 0, p * k));
    const D = new Float32Array(this.n), So = new Float32Array(this.n);
    for (const [y, p] of dung) { const q = this.post.get(y), coSo = /\d/.test(y), f = q.idf * p * (coSo ? this.nangSo : 1); for (let k = 0; k < q.i.length; k++) { const v = f * q.x[k]; D[q.i[k]] += v; if (coSo) So[q.i[k]] += v; } }
    for (let i = 0; i < D.length; i++) D[i] *= this.nhe[i];
    return { diem: D, so: So, tu: dung, ip: this._doan('ip', co, dung), brand: this._doan('brand', co, dung) };
  }
  /** Đoán IP / hãng: khớp trọn một cách viết của tên, cộng các từ mà gần như chỉ hàng của IP đó mới có */
  _doan(k, co, dung) {
    const c = this.cum[k], d = new Map();
    c.bi.forEach((bi, j) => { let to = 0; for (const a of bi) { let s = 0, l = 0; for (const w of a) { const p = w.length <= 3 ? (co.get(w) || 0) * (co.get(w) >= .8) : dung.get(w) || 0; s += p * w.length; l += w.length; } const f = s / l; if (f >= .6) to = Math.max(to, f * Math.min(1, .35 + .12 * l)); } if (to) d.set(c.ten[j], 3 * to); });
    for (const [w, p] of dung) { const q = this.post.get(w); if (q.i.length < 3) continue; const m = new Map(); for (const i of q.i) { const g = c.cua[i]; if (g) m.set(g, (m.get(g) || 0) + 1); } for (const [g, x] of m) { const s = x / q.i.length; if (s >= .8) d.set(g, (d.get(g) || 0) + p * (s - .5) * Math.min(1, w.length / 6)); } }
    const s = [...d].sort((a, b) => b[1] - a[1]); if (!s.length) return null;
    return { ten: s[0][0], diem: s[0][1], cach: s[0][1] - (s[1] ? s[1][1] : 0), so: c.dem.get(s[0][0]), nhi: s[1] && s[1][0] };
  }
}
