/* LÕI NHẬN DIỆN HÀNG TOTY – dùng lại được cho máy quét ra/vào sau này.
 *
 *   import { NhanDien } from './loi/nhan-dien.js';
 *   const nd = new NhanDien();
 *   await nd.mo('MA-TRUY-CAP', p => console.log(p.phanTram));
 *   nd.addEventListener('nhan', e => console.log(e.detail));    // chắc chắn là món gì: { ma, nguon, doTin, luc, sp }
 *   nd.addEventListener('ma', e => ...);                        // chế độ quét mã (nd.cheDoMa(true)): mỗi QR / barcode đọc được { t, f, kieu, sp }
 *   nd.addEventListener('trangthai', e => ...);                 // từng khung: { tt, ung, sang, dong }
 *   nd.batDau(video, () => ({ x, y, w, h }));                   // khung ngắm, toạ độ theo điểm ảnh của video
 *
 * Ảnh camera chỉ xử lý trên máy, không gửi đi đâu. Dữ liệu danh mục tải về ở dạng mã hoá, mở bằng mã truy cập.
 */
const GOC = new URL('../', import.meta.url);
const DL = new URL('du-lieu/', GOC);
const KHO = 'toty-nd-dulieu';
const N = 224;

/* ---------- mở khoá dữ liệu ---------- */
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const chuanMa = s => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
async function taoKhoa(ma, kdf) {
  const g = await crypto.subtle.importKey('raw', new TextEncoder().encode(chuanMa(ma)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b64(kdf.muoi), iterations: kdf.vong }, g, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}
const giaiMa = (khoa, buf) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(buf, 0, 12) }, khoa, new Uint8Array(buf, 12));
const giaiNen = async buf => new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();

/* ---------- tải tệp, có nhớ sẵn trên máy ---------- */
async function kho() { try { return await caches.open(KHO); } catch (e) { return null; } }
async function layTep(ten, bao) {
  const url = new URL(ten, DL).href, k = await kho();
  const co = k && await k.match(url).catch(() => null);
  if (co) { const b = await co.arrayBuffer(); bao && bao(b.byteLength, true); return b; }
  const r = await fetch(url);
  if (!r.ok) throw new Error('Không tải được dữ liệu (' + r.status + '). Kiểm tra mạng rồi thử lại.');
  const doc = r.body.getReader(), khuc = []; let n = 0;
  for (;;) { const { done, value } = await doc.read(); if (done) break; khuc.push(value); n += value.length; bao && bao(n); }
  const b = new Uint8Array(n); let o = 0; for (const x of khuc) { b.set(x, o); o += x.length; }
  if (k) await k.put(url, new Response(b, { headers: { 'Content-Type': 'application/octet-stream' } })).catch(() => {});
  return b.buffer;
}
/** Hỏi máy chủ đang có bản dữ liệu nào. nho() ghi nhận bản đó trên máy, chỉ gọi khi các tệp của nó đã nằm trọn trên máy. */
async function hoiBan() {
  const url = new URL('phien-ban.json', DL).href, k = await kho(), r = await fetch(url + '?t=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined });
  if (!r.ok) throw new Error('Máy chủ trả lời ' + r.status);
  const t = await r.text(); return { j: JSON.parse(t), nho: async () => { if (k) await k.put(url, new Response(t)).catch(() => {}); } };
}
/** Máy đã có dữ liệu thì mở ngay bằng bản đó (kho hàng mạng yếu vẫn dùng được), việc hỏi bản mới do kiemBanMoi() lo. */
async function docPhienBan() {
  const url = new URL('phien-ban.json', DL).href, k = await kho(), c = k && await k.match(url).catch(() => null), cu = c ? await c.json().catch(() => null) : null;
  if (cu) return { j: cu };
  try { return await hoiBan(); } catch (e) { throw new Error('Lần đầu mở app cần có mạng để tải dữ liệu.'); }
}
/** Các tệp này đã nằm trọn trên máy chưa (đủ số byte). Máy hết chỗ trống thì trình duyệt bỏ tệp mà không báo lỗi. */
async function duTep(ds) {
  const k = await kho(); if (!k) return false;
  for (const x of ds) { const u = new URL(x.f, DL).href, r = await k.match(u).catch(() => null); if (!r) return false; if (x.b && (await r.blob()).size !== x.b) { await k.delete(u); return false; } }
  return true;
}
/** Khoá giải mã tính rất lâu trên máy yếu nên tính một lần rồi cất trong máy (dạng không xuất ra được) */
async function layKhoa(ma, kdf) {
  const hop = viec => new Promise((ok, no) => { const r = indexedDB.open('toty-nd-khoa', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onerror = () => no(r.error); r.onsuccess = () => { const db = r.result, t = db.transaction('k', viec.ghi ? 'readwrite' : 'readonly'), q = viec.ghi ? t.objectStore('k').put(viec.ghi, 'khoa') : t.objectStore('k').get('khoa'); t.oncomplete = () => { db.close(); ok(q.result); }; t.onerror = () => { db.close(); no(t.error); }; }; });
  const m = chuanMa(ma), cu = await hop({}).catch(() => null);
  if (cu && cu.ma === m && cu.muoi === kdf.muoi && cu.vong === kdf.vong) return cu.khoa;
  const khoa = await taoKhoa(ma, kdf); hop({ ghi: { ma: m, muoi: kdf.muoi, vong: kdf.vong, khoa } }).catch(() => {}); return khoa;
}

/* ---------- sổ nhỏ trên máy (IndexedDB): góc nhìn đã dạy ('day') và mã vạch gốc đã học ('vach') ---------- */
function moSo() {
  return new Promise((ok, no) => {
    const r = indexedDB.open('toty-nd', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('day', { keyPath: 'id' }); r.result.createObjectStore('vach', { keyPath: 'v' }); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
}
async function so(che, viec, bang = 'day') {
  const db = await moSo();
  try { return await new Promise((ok, no) => { const t = db.transaction(bang, che), r = viec(t.objectStore(bang)); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error); }); }
  finally { db.close(); }
}

/** Bỏ phần chung chung ở đầu tên (loại hàng, brand, IP) để tên ngắn còn đúng phần phân biệt các mã cùng dòng */
function rutTen(ten, brand, ip) {
  const bo = s => String(s || '').toLowerCase().trim(), chung = /^(mô hình( trang trí| lắp ráp| siêu xe)?|bộ xếp hình|đồ chơi( sưu tầm)?|thú bông|tấm trang trí|con quay|thẻ bài|hộp mù|marvel)$/i;
  const khuc = ten.split(/\s+[-–]\s+/).map((x, i) => i === 0 ? x.replace(/^(mô hình trang trí|mô hình|bộ xếp hình|đồ chơi sưu tầm|thú bông)(\s+|$)/i, '') : x), giu = khuc.filter(x => x && !chung.test(x.trim()) && bo(x) !== bo(brand) && bo(x) !== bo(ip) && bo(x) !== bo(ip) + ' characters');
  return giu.join(' – ') || ten;
}

const boDau = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
/** Hai vector có cùng một cảnh không (cosin) */
function giong(p, q) { if (!p || !q) return 0; let a = 0, b = 0, c = 0; for (let i = 0; i < p.length; i++) { a += p[i] * q[i]; b += p[i] * p[i]; c += q[i] * q[i]; } return a / Math.sqrt(b * c || 1); }

export class NhanDien extends EventTarget {
  constructor() {
    super();
    this.sp = []; this.chiSo = new Map(); this.vach = new Map(); this.pb = null;
    this._cho = new Map(); this._choMa = new Map(); this._lan = 0; this._loiLien = 0; this.trong = []; this.ngoaiDM = []; this._anhT = new Map(); this._goiT = new Map(); this.quetMa = false; this._chay = false; this._anh = new Map(); this._goi = new Map();
    this._xoa();
  }

  /** Tải + mở dữ liệu, dựng mô hình. tien({ phanTram, buoc }) để vẽ thanh tiến độ. Mã sai thì ném lỗi có .saiMa = true */
  async mo(ma, tien = () => {}) {
    if (!('DecompressionStream' in self) || !crypto.subtle) throw new Error('Trình duyệt quá cũ. Cần iOS 16.4 trở lên hoặc Chrome mới, cập nhật máy rồi mở lại.');
    const doc = await docPhienBan(), pb = this.pb = doc.j; this.vuaTai = !!doc.nho; if (!doc.nho) this.kiemBanMoi();      // máy có sẵn dữ liệu: mở ngay, đồng thời hỏi máy chủ
    if (pb.dinhDang > 1) throw new Error('App có bản mới. Đóng hẳn app rồi mở lại để cập nhật.');
    const khoa = await layKhoa(ma, pb.kdf);
    try { await giaiMa(khoa, b64(pb.kdf.thu).buffer); } catch (e) { const l = new Error('Mã truy cập không đúng'); l.saiMa = true; throw l; }
    this._khoa = khoa;
    const tong = pb.mucLuc.b + pb.moHinh.b, da = [0, 0], bao = i => n => { da[i] = n; tien({ phanTram: Math.min(97, Math.round(97 * (da[0] + da[1]) / tong)), buoc: 'tai', mb: (da[0] + da[1]) / 1e6, tongMb: tong / 1e6 }); };
    // dựng mô hình và mở danh mục cùng lúc cho nhanh
    const mhP = layTep(pb.moHinh.f, bao(1)), thoP = mhP.then(mh => this._moTho(mh)); thoP.catch(() => {});
    const goi = await giaiNen(await giaiMa(khoa, await layTep(pb.mucLuc.f, bao(0))));
    const dv = new DataView(goi), lj = dv.getUint32(0, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(goi, 4, lj)));
    let p = 4 + lj; p += (4 - p % 4) % 4;
    const mauCua = new Uint16Array(goi.slice(p, p + 2 * J.soMau)); p += 2 * J.soMau; p += (4 - p % 4) % 4;
    const mau = new Int8Array(goi.slice(p, p + J.soMau * J.chieu));
    this.J = J; this.hc = J.hc;
    this.sp = J.sp.map((r, i) => ({ i, ma: r[0], vach: r[1], ten: r[2], brand: J.brand[r[3]] || '', ip: J.ip[r[4]] || '', dm: J.dm[r[5]] || '', ngan: rutTen(r[2], J.brand[r[3]], J.ip[r[4]]), model: r[6] || '', goiAnh: r[7], viTri: r[8], coAnh: r[8] >= 0, moi: !!r[9] }));
    this.chiSo = new Map(this.sp.map(s => [s.ma, s.i]));
    this.vach.clear();
    for (const s of this.sp) { if (s.vach) this._vach(s.vach, s.i); if (/^\d{8,14}$/.test(s.model)) this._vach(s.model, s.i); }
    for (const [v, m] of Object.entries(J.vachPhu || {})) if (!this.vach.has(v)) this._vach(v, this.chiSo.get(m));
    this.nhom = new Int32Array(this.sp.length).fill(-1); (J.sinhDoi || []).forEach((g, k) => g.forEach(i => { this.nhom[i] = k; }));
    tien({ phanTram: 98, buoc: 'mo' });
    await thoP; const mh = await mhP; this._mauGoi = { viec: 'mau', mau, mauCua, soMa: J.sp.length, chieu: J.chieu, vat: J.hc.vat, nc: J.hc.nc }; this.thoHinh.postMessage(this._mauGoi);
    this._moThoVach(); this._loc = null;
    const het = (await so('readonly', s => s.getAll()).catch(() => [])) || [];
    this.daDay = het.filter(x => x.ban === pb.moHinh.f);
    this.vachHoc = new Map(((await so('readonly', s => s.getAll(), 'vach').catch(() => [])) || []).map(x => [x.v, x.ma]));
    await this._napDay();
    if (doc.nho && await duTep([pb.mucLuc, pb.moHinh])) await doc.nho();
    tien({ phanTram: 100, buoc: 'xong' }); this._don(); this._chuyenDay(het.filter(x => x.ban !== pb.moHinh.f)).catch(() => {});
    this._nen = (async () => { await this._taiTrong(); await this._moChu().catch(e => { this.loiChu = e.message; }); await this._thuGpu(mh).catch(() => {}); })();
    return this;
  }
  async _don() {
    const k = await kho(); if (!k) return; const giu = new Set(['phien-ban.json', this.pb.mucLuc.f, this.pb.moHinh.f, ...this.pb.anh.map(a => a.f), ...(this.pb.chu ? [this.pb.chu.do.f, this.pb.chu.doc.f] : []), ...(this.pb.goc ? [this.pb.goc.f] : []), ...(this.pb.trong ? [this.pb.trong.f, ...this.pb.anhTrong.map(a => a.f)] : []), ...(this.pb.ngoai ? [this.pb.ngoai.f, ...this.pb.anhNgoai.map(a => a.f)] : []), ...(this._giuThem || [])]);
    for (const q of await k.keys()) if (!giu.has(q.url.split('/').pop())) await k.delete(q);
  }
  _vach(v, i) { this.vach.set(v, i); if (/^0\d{12}$/.test(v)) this.vach.set(v.slice(1), i); if (/^\d{12}$/.test(v)) this.vach.set('0' + v, i); }
  /** Hỏi máy chủ có bản dữ liệu khác không, có thì tải ngầm cho đủ. Sự kiện: 'taiban' { ban, phanTram } trong lúc tải, 'banmoi' khi bản mới đã nằm trọn trên máy,
   *  'hoiban' { tt } lúc xong: 'moi' đang là bản mới nhất, 'cho' đã tải xong bản mới, 'khongmang' không hỏi được, 'hong' tải dở hoặc máy hết chỗ */
  async kiemBanMoi() {
    if (this.dangTaiBan || !this.pb) return; this.dangTaiBan = true; let tt = 'khongmang';
    try { const m = await hoiBan(); if (m.j.ban === this.pb.ban) tt = 'moi'; else if (m.j.ban === this.banCho) tt = 'cho'; else { tt = 'hong'; if (await this._taiBanMoi(m)) tt = 'cho'; } }
    catch (e) {} finally { this.dangTaiBan = false; this.dispatchEvent(new CustomEvent('hoiban', { detail: { tt } })); }
  }
  /** Tải đủ tệp của bản mới, soát lại rồi mới ghi nhận. Trả về true khi lần mở sau dùng được bản đó. */
  async _taiBanMoi(m) {
    const j = m.j; if (j.dinhDang > 1) return false;
    const ds = [j.mucLuc, j.moHinh, j.trong, j.ngoai, j.chu && j.chu.do, j.chu && j.chu.doc].filter(Boolean), tong = ds.reduce((a, x) => a + (x.b || 0), 0) || 1, da = new Map(); let truoc = -1;
    this._giuThem = ds.map(x => x.f);      // ghi trước khi tải để _don() không xoá tệp vừa tải xong
    const bao = (x, n) => { da.set(x.f, n); const p = Math.min(99, Math.round(100 * [...da.values()].reduce((a, b) => a + b, 0) / tong)); if (p !== truoc) { truoc = p; this.dispatchEvent(new CustomEvent('taiban', { detail: { ban: j.ban, phanTram: p } })); } };
    await Promise.all(ds.map(async x => { if (await duTep([x])) bao(x, x.b || 0); else await layTep(x.f, n => bao(x, n)); }));
    if (!await duTep(ds)) return false;
    await m.nho(); this.banCho = j.ban; this.dispatchEvent(new CustomEvent('banmoi', { detail: j })); return true;
  }
  /** Thợ nhận hình: thử nhiều luồng trước, không được thì một luồng */
  async _moTho(mh) {
    let motLuong = false; try { motLuong = !!localStorage.getItem('nd_motLuong'); } catch (e) {}
    const luong = self.crossOriginIsolated && !motLuong ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1, dat = (r, n) => { this.thoHinh = r.w; this._mauThu = r.v; this.soLuong = n; this.may = 'cpu'; this.coChu = false; r.w.onmessage = q => this._nhanTho(q.data); };
    this.thoHinh && this.thoHinh.terminate();
    try { dat(await this._dungTho({ luong, gpu: false }, mh, luong > 1 ? 25000 : 90000), luong); }
    catch (e) { if (luong === 1) throw e; try { localStorage.setItem('nd_motLuong', '1'); } catch (q) {} dat(await this._dungTho({ luong: 1, gpu: false }, mh, 90000), 1); }
  }
  _dungTho(kieu, mh, hanMs) {
    const w = new Worker(new URL('tho-hinh.js', import.meta.url), { type: 'module' });
    return new Promise((ok, no) => {
      const hong = l => { clearTimeout(han); w.terminate(); no(l); }, han = setTimeout(() => hong(new Error('Máy không dựng được bộ nhận diện (quá thời gian)')), hanMs);
      w.onerror = e => hong(new Error(e.message || 'Trình duyệt này không chạy được bộ nhận diện'));
      w.onmessage = e => { const d = e.data; if (d.viec !== 'mo') return; if (d.loi) return hong(new Error(d.loi)); clearTimeout(han); w.onerror = () => this._thoChet(w); ok({ w, v: d.v, ms: d.ms }); };
      w.postMessage({ viec: 'mo', ...kieu, moHinh: new Uint8Array(mh) });
    });
  }
  /** Bộ đọc chữ trên hộp: tải và dựng ngầm sau khi app đã soi được */
  async _moChu(w = this.thoHinh) {
    const c = this.pb.chu, J = this.J; if (!c || !J.chu) return;
    if (!this._tepChu) this._tepChu = Promise.all([layTep(c.do.f), layTep(c.doc.f)]).catch(e => { this._tepChu = null; throw e; });
    const [a, b] = await this._tepChu;
    if (!this._dsChu) this._dsChu = this.sp.map((s, i) => ({ ma: s.ma, ten: s.ten, brand: s.brand, ip: s.ip, model: s.model, chu: J.chu[i] || '' }));
    await this._hoi({ viec: 'moChu', do: new Uint8Array(a), doc: new Uint8Array(b), chu: J.kyTu, ds: this._dsChu, khac: J.khac, hc: J.hc.chu }, [], w);
    if (w === this.thoHinh) this.coChu = true;
  }
  /** Thử chạy bằng chip đồ hoạ (WebGPU). Chỉ chuyển sang khi ra đúng kết quả như cũ và nhanh hơn rõ. Lần thử làm sập trang thì lần sau không thử nữa. */
  async _thuGpu(mh) {
    const kho = { doc: () => { try { return localStorage.getItem('nd_gpu') || ''; } catch (e) { return ''; } }, ghi: v => { try { localStorage.setItem('nd_gpu', v); } catch (e) {} } }, cu = kho.doc(), dau = this.pb.moHinh.f;
    if (!navigator.gpu || cu === 'thu2' || cu === 'khong:' + dau) return;
    if (!await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null)) return;
    if (!cu.startsWith('co:')) await new Promise(s => setTimeout(s, 2500));       // lần đầu: để app soi êm một lúc rồi mới thử
    kho.ghi(cu === 'thu' ? 'thu2' : 'thu'); let r;
    try { r = await this._dungTho({ luong: this.soLuong, gpu: true }, mh, 40000); }
    catch (e) { kho.ghi('khong:' + dau); return; }
    const cpu = this._msCpu || 1e9;
    if (giong(r.v, this._mauThu) < .995 || r.ms > cpu * .8) { r.w.terminate(); kho.ghi('khong:' + dau); return; }
    const w = r.w; w.onmessage = q => this._nhanTho(q.data); w.postMessage(this._mauGoi);
    if (this.coChu) await this._moChu(w).catch(() => { this.coChu = false; });
    if (this._trongGoi) await this._hoi(this._trongGoi, [], w).catch(() => {});
    if (this._gocGoi) await this._hoi(this._gocGoi, [], w).catch(() => {});
    while (this._banHinh || this._banChu) await new Promise(s => setTimeout(s, 15));      // đợi khung đang xét xong rồi mới đổi
    const cuTho = this.thoHinh; this.thoHinh = w; this.may = 'gpu'; this._moi = true;
    await this._napDay(); if (this._loc) this._hoi({ viec: 'loc', loc: this._loc }).catch(() => {});
    setTimeout(() => cuTho.terminate(), 500); kho.ghi('co:' + dau); this.dispatchEvent(new CustomEvent('doimay', { detail: { may: 'gpu', ms: r.ms, truoc: cpu } }));
  }
  _hoi(d, chuyen, w = this.thoHinh) {
    return new Promise((ok, no) => {
      const lan = ++this._lan; let han = 0; this._cho.set(lan, { ok: v => { clearTimeout(han); ok(v); }, no: l => { clearTimeout(han); no(l); } });
      // khung hình nào quá 20 giây không trả lời thì coi như thợ đã chết (đợi thêm 4 giây, phòng khi máy vừa mở khoá màn hình)
      if (d.viec === 'soi') han = setTimeout(() => { han = setTimeout(() => this._thoChet(w), 4000); }, 20000);
      w.postMessage({ ...d, lan }, chuyen || []);
    });
  }
  /** Thợ nhận hình chết giữa chừng (hết bộ nhớ, mất chip đồ hoạ): trả lỗi cho mọi lời hỏi đang chờ rồi dựng lại bằng CPU */
  async _thoChet(w) {
    if (w !== this.thoHinh || this._dungLai) return; this._dungLai = true;
    const nay = performance.now(); this._chetLan = nay - (this._chetLuc || -1e9) > 300000 ? 1 : this._chetLan + 1; this._chetLuc = nay;      // chỉ bỏ cuộc khi chết hơn 3 lần liền nhau
    const cho = [...this._cho.values()]; this._cho.clear(); for (const c of cho) c.no(new Error('Bộ nhận hình vừa dừng'));
    try {
      if (this._chetLan > 3) throw new Error('chết nhiều lần');
      if (this.may === 'gpu') try { localStorage.setItem('nd_gpu', 'khong:' + this.pb.moHinh.f); } catch (e) {}
      await this._moTho(await layTep(this.pb.moHinh.f)); this.thoHinh.postMessage(this._mauGoi); await this._napDay();
      if (this._trongGoi) await this._hoi(this._trongGoi); if (this._gocGoi) await this._hoi(this._gocGoi); if (this._loc) await this._hoi({ viec: 'loc', loc: this._loc });
      this._moi = true; this._moChu().catch(() => {});
    } catch (e) { this.dispatchEvent(new CustomEvent('chettho')); }
    this._dungLai = false;
  }
  _nhanTho(d) { const c = this._cho.get(d.lan); if (c) { this._cho.delete(d.lan); d.loi ? c.no(new Error(d.loi)) : c.ok(d); } }

  /* ---------- tra cứu ---------- */
  mon(ma) { const i = this.chiSo.get(String(ma).toUpperCase()); return i == null ? null : this.sp[i]; }
  timVach(v) { v = String(v).trim(); const i = this.vach.get(v); return i != null ? this.sp[i] : this.vachHoc.has(v) ? this.mon(this.vachHoc.get(v)) : null; }
  tim(q, toiDa = 60) {
    const bo = boDau;
    if (!this._chu) {
      const t = new Map(); for (const x of this.trong) if (x.ten) for (const i of x.ma) t.set(i, (t.get(i) || new Set()).add(x.ten));      // tìm được cả theo tên nhân vật bên trong hộp mù
      this._chu = this.sp.map((s, i) => bo([s.ma, s.ten, s.brand, s.ip, s.model, s.vach, s.dm, ...(t.get(i) || [])].join(' ')));
    }
    const tu = bo(q).split(/\s+/).filter(Boolean); if (!tu.length) return [];
    const ra = [];
    this._chu.forEach((c, i) => { if (tu.every(t => c.includes(t))) { const s = this.sp[i], m = bo(s.ma); ra.push([(m === tu[0] ? 100 : m.startsWith(tu[0]) ? 50 : 0) + (s.model && bo(s.model) === tu[0] ? 80 : 0) + (s.coAnh ? 1 : 0), s]); } });
    return ra.sort((a, b) => b[0] - a[0]).slice(0, toiDa).map(x => x[1]);
  }

  /** Các dòng hàng mà TOTY chưa có mã, khớp chữ đang tìm (bỏ trống thì đưa hết) */
  timNgoai(q = '') {
    const tu = boDau(q).split(/\s+/).filter(Boolean); if (!tu.length) return this.ngoaiDM;
    return this.ngoaiDM.filter(d => { const c = boDau([d.ten, d.brand, d.ip, d.ghi, ...this.monTrong(d).map(x => x.ten)].join(' ')); return tu.every(t => c.includes(t)); });
  }

  /** Chỉ tìm trong một hãng (khoa = 'brand'), một IP (khoa = 'ip') hoặc một danh sách mã (khoa = 'ma', ten = mảng mã). Bỏ trống là tìm tất cả. */
  async datLoc(khoa, ten) {
    const ds = khoa === 'ma' ? new Set(ten) : null; this.loc = khoa ? { khoa, ten } : null;
    this._loc = khoa ? Uint8Array.from(this.sp, x => (ds ? ds.has(x.ma) : x[khoa] === ten) ? 1 : 0) : null;
    await this._hoi({ viec: 'loc', loc: this._loc }); this._xoa();
    if (this.manh && this.manh.length) this._kqManh = await this._hoi({ viec: 'manh', k: 12 });      // các mảnh đã soi thì xếp hạng lại trong phạm vi mới
  }
  /** Mọi mã của dòng hàng { ip, brand } (có IP thì theo IP), mã giống món đang soi nhất đứng trước */
  async xepDong(dg, toiDa = 200) {
    const khoa = dg.ip ? 'ip' : 'brand', r = await this._hoi({ viec: 'xep', loc: Uint8Array.from(this.sp, x => x[khoa] === dg[khoa] ? 1 : 0), k: toiDa });
    return r.top.map(x => this.sp[x[0]]);
  }
  soMaDong(dg) { const khoa = dg.ip ? 'ip' : 'brand'; if (!this._demDong) this._demDong = new Map(); const kk = khoa + ':' + dg[khoa]; if (!this._demDong.has(kk)) this._demDong.set(kk, this.sp.reduce((a, x) => a + (x[khoa] === dg[khoa]), 0)); return this._demDong.get(kk); }

  /** Ảnh mẫu của một mã (blob URL). Ảnh nằm trong các gói mã hoá ~1 MB, tải khi cần rồi nhớ trên máy. */
  async anh(sp) {
    if (!sp || !sp.coAnh) return '';
    if (this._anh.has(sp.i)) return this._anh.get(sp.i);
    const g = await this._goiAnh(sp.goiAnh), n = new DataView(g).getUint32(sp.viTri, true);
    const u = URL.createObjectURL(new Blob([new Uint8Array(g, sp.viTri + 4, n)], { type: 'image/webp' }));
    this._anh.set(sp.i, u); return u;
  }
  _goiAnh(k) {
    if (!this._goi.has(k)) this._goi.set(k, layTep(this.pb.anh[k].f).then(b => giaiMa(this._khoa, b)).catch(e => { this._goi.delete(k); throw e; }));
    return this._goi.get(k);
  }
  /** Tải sẵn mọi ảnh mẫu để dùng khi mất mạng */
  async taiHetAnh(tien = () => {}) { const ds = [...this.pb.anh, ...(this.pb.anhTrong || []), ...(this.pb.anhNgoai || [])], n = ds.length; for (let k = 0; k < n; k++) { await layTep(ds[k].f); tien((k + 1) / n); } }

  /* ---------- món bên trong: từng nhân vật của hộp mù, từng con quay, tay phóng… ---------- */
  /** Vector của các món bên trong: tải ngầm ngay sau khi app soi được. Mỗi món: { k, ma: [chỉ số mã], ten, goi, viTri, hop: đây là vỏ hộp chứ không phải món, tc: ảnh tham chiếu lấy từ nguồn ngoài } */
  async _taiTrong(lan = 0) {
    if (!this.pb.trong) return;
    const lai = l => { this.loiTrong = l; if (!lan) this.dispatchEvent(new CustomEvent('thieutrong')); if (lan < 12) setTimeout(() => this._taiTrong(lan + 1), Math.min(60000, 3000 * 2 ** lan)); };
    const doc = async f => {
      const b = await giaiNen(await giaiMa(this._khoa, await layTep(f))), dv = new DataView(b), lj = dv.getUint32(0, true), T = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, lj)));
      let p = 4 + lj; p += (4 - p % 4) % 4; const cua = new Uint16Array(b.slice(p, p + 2 * T.n)); p += 2 * T.n; p += (4 - p % 4) % 4; return { T, cua, mau: new Int8Array(b.slice(p, p + T.n * this.J.chieu)) };
    };
    try {
      let { T, cua, mau } = await doc(this.pb.trong.f), soNgoai = 0; const N0 = this.sp.length;
      const trong = T.mon.map((x, k) => ({ k, ma: x[0], ten: T.ten[x[1]], goi: x[2], viTri: x[3], hop: x[2] < 0, tc: !!x[4] }));
      // mẫu cùng dòng mà TOTY chưa có mã: nối vào sau, mỗi dòng coi như một "mã" có chỉ số từ N0 trở đi
      const X = this.pb.ngoai && await doc(this.pb.ngoai.f).catch(() => null); this.loiTrong = '';
      if (X) {
        const g0 = this.pb.anhTrong.length, k0 = trong.length; soNgoai = X.T.dong.length;
        this.ngoaiDM = X.T.dong.map((d, j) => ({ i: N0 + j, chua: true, ma: 'Chưa có mã', ten: d[0], ngan: d[0], brand: d[1], ip: d[2], ghi: d[3], dm: '', model: '', vach: '', coAnh: false, coTrong: true }));
        X.T.mon.forEach((x, j) => trong.push({ k: k0 + j, ma: x[0].map(d => N0 + d), ten: X.T.ten[x[1]], goi: x[2] < 0 ? x[2] : g0 + x[2], viTri: x[3], hop: x[2] < 0, tc: true, chua: true }));
        const c = new Uint16Array(cua.length + X.cua.length); c.set(cua); X.cua.forEach((v, j) => { c[cua.length + j] = v + k0; }); const m = new Int8Array(mau.length + X.mau.length); m.set(mau); m.set(X.mau, mau.length); cua = c; mau = m;
      }
      this.trong = trong;
      const dau = new Uint32Array(trong.length + 1), ds = []; trong.forEach((x, k) => { ds.push(...x.ma); dau[k + 1] = ds.length; });
      this._trongGoi = { viec: 'mauTrong', mau, cua, dau, ma: Uint16Array.from(ds), soNgoai }; for (const x of trong) if (!x.hop) for (const i of x.ma) this._mon(i).coTrong = true;
      await this._hoi(this._trongGoi); this._chu = null; this.dispatchEvent(new CustomEvent('cotrong', { detail: this.trong.length }));
      if (this.pb.ngoai && !X) lai('thiếu gói mẫu chưa có mã');
    } catch (e) { lai(e.message); }
  }
  /** Các món bên trong của một mã, mỗi tên một hình */
  monTrong(sp) { const co = new Set(); return sp ? this.trong.filter(x => !x.hop && x.ma.includes(sp.i) && !(x.ten && (co.has(x.ten) || !co.add(x.ten)))) : []; }
  /** Ảnh của một món bên trong (blob URL) */
  async anhTrong(x) {
    if (this._anhT.has(x.k)) return this._anhT.get(x.k);
    if (!this._goiT.has(x.goi)) this._goiT.set(x.goi, layTep([...this.pb.anhTrong, ...(this.pb.anhNgoai || [])][x.goi].f).then(b => giaiMa(this._khoa, b)).catch(e => { this._goiT.delete(x.goi); throw e; }));
    const g = await this._goiT.get(x.goi), n = new DataView(g).getUint32(x.viTri, true), u = URL.createObjectURL(new Blob([new Uint8Array(g, x.viTri + 4, n)], { type: 'image/webp' }));
    this._anhT.set(x.k, u); return u;
  }

  /* ---------- dạy máy ---------- */
  /** Ảnh JPEG 224×224 của đúng khung vừa xét. Gọi ngay trong lúc nhận sự kiện 'trangthai'. Ảnh này giữ kèm góc đã dạy, để đổi mô hình thì tính lại được. */
  chup() { try { return this._cHinh ? this._cHinh.toDataURL('image/jpeg', .85) : ''; } catch (e) { return ''; } }
  async _vectorAnh(u) {
    const i = new Image(); i.src = u; await i.decode();
    const g = this._ve('Day', N, N); g.drawImage(i, 0, 0, N, N); const im = g.getImageData(0, 0, N, N);
    return (await this._hoi({ viec: 'anh', rgba: im.data, k: 1 }, [im.data.buffer])).v;
  }
  /** Mô hình vừa đổi: tính lại vector các góc đã dạy từ ảnh kèm theo, góc nào không có ảnh thì bỏ */
  async _chuyenDay(cu) {
    if (!cu.length) return;
    for (const x of cu) {
      try { if (!x.anh) throw 0; x.v = await this._vectorAnh(x.anh); x.ban = this.pb.moHinh.f; this.daDay.push(x); await so('readwrite', s => s.put(x)); }
      catch (e) { await so('readwrite', s => s.delete(x.id)).catch(() => {}); }
    }
    await this._napDay();
  }
  async _napDay() { await this._hoi({ viec: 'napDay', ds: this.daDay.filter(x => this.chiSo.has(x.ma)).map(x => ({ id: x.id, sp: this.chiSo.get(x.ma), v: x.v, m: !!x.m })) }); }
  /** Ghi nhớ một góc nhìn là mã này (v, anh: vector trong sự kiện 'trangthai' và ảnh từ chup(); bỏ trống = góc camera đang thấy). Tối đa 24 góc mỗi mã. manh: góc này là mảnh rời, chỉ dùng khi soi mảnh.
   *  Nếu vừa thấy một mã vạch lạ trên hộp thì học luôn mã vạch đó. Trả về { thuoc, soGoc, vach } */
  async day(ma, v, anh, manh = false) {
    if (!v) anh = this.chup();
    const sp = this.mon(ma); if (!sp) throw new Error('Không có mã ' + ma);
    let vach = '';
    if (this._la && performance.now() - this._laLuc < 3000) { vach = this._la; this._la = ''; this.vachHoc.set(vach, sp.ma); await so('readwrite', s => s.put({ v: vach, ma: sp.ma, luc: Date.now() }), 'vach').catch(() => {}); }
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), r = await this._hoi({ viec: 'day', id, sp: sp.i, v, m: manh });
    if (r.thuoc) return { thuoc: true, vach, soGoc: this.daDay.filter(y => y.ma === sp.ma).length };
    const x = { id, ma: sp.ma, v: r.v, luc: Date.now(), ban: this.pb.moHinh.f, anh: anh || '', ...(manh ? { m: 1 } : {}) };
    this.daDay.push(x); await so('readwrite', s => s.put(x)).catch(() => {});
    const cua = this.daDay.filter(y => y.ma === sp.ma);
    if (cua.length > 24) await this._bo(cua.slice(0, cua.length - 24).map(y => y.id));
    return { thuoc: false, vach, soGoc: this.daDay.filter(y => y.ma === sp.ma).length };
  }
  async _bo(ids) { this.daDay = this.daDay.filter(x => !ids.includes(x.id)); for (const i of ids) await so('readwrite', s => s.delete(i)).catch(() => {}); await this._napDay(); }
  async quen(ma) {
    for (const [v, m] of [...this.vachHoc]) if (!ma || m === ma) { this.vachHoc.delete(v); await so('readwrite', s => s.delete(v), 'vach').catch(() => {}); }
    await this._bo(this.daDay.filter(x => !ma || x.ma === ma).map(x => x.id));
  }
  xuatDay() { return JSON.stringify({ kieu: 'toty-nd-day', moHinh: this.pb.moHinh.f, vach: [...this.vachHoc], ds: this.daDay.map(x => ({ id: x.id, ma: x.ma, luc: x.luc, ...(x.m ? { m: 1 } : {}), a: x.anh || '', v: btoa(String.fromCharCode(...new Uint8Array(x.v.buffer, x.v.byteOffset, x.v.length))) })) }); }
  async nhapDay(chuoi) {
    const j = JSON.parse(chuoi); if (j.kieu !== 'toty-nd-day') throw new Error('Không phải tệp dạy máy của app này');
    const cung = j.moHinh === this.pb.moHinh.f, ds = j.ds.filter(x => cung || x.a);
    if (j.ds.length && !ds.length) throw new Error('Tệp này của bản nhận diện cũ và không kèm ảnh, không dùng được');
    for (const [v, m] of j.vach || []) if (this.chiSo.has(m)) { this.vachHoc.set(v, m); await so('readwrite', s => s.put({ v, ma: m, luc: Date.now() }), 'vach').catch(() => {}); }
    let n = 0; for (const x of ds) if (this.chiSo.has(x.ma) && !this.daDay.some(y => y.id === x.id)) { const y = { id: x.id, ma: x.ma, luc: x.luc, ban: this.pb.moHinh.f, anh: x.a || '', ...(x.m ? { m: 1 } : {}), v: cung ? new Int8Array(b64(x.v).buffer) : await this._vectorAnh(x.a) }; this.daDay.push(y); await so('readwrite', s => s.put(y)).catch(() => {}); n++; }
    await this._napDay(); return n;
  }

  /* ---------- soi liên tục ---------- */
  batDau(video, khung) {
    this.video = video; this.khung = khung; this._chay = true; this._xoa(); this._vong();
  }
  dung() { this._chay = false; clearTimeout(this._hen); }
  /** Bỏ món đang giữ để soi món khác ngay */
  _xoa() { this.giu = null; this._vatLuc = 0; this._thayLuc = 0; this._chuoi = 0; this._truoc = -1; this._mat = 0; this._moi = true; this._vachTruoc = ''; this._vachLan = 0; this._bo1 = 0; this._canhMoi(); }
  /** Sang một món khác: quên chữ đã đọc, tính lại thời gian đứng yên */
  _canhMoi() { this._canh = (this._canh || 0) + 1; this._canhLuc = performance.now(); this._la = ''; this._lanChu = 0; this._chuLuc = 0; this._chu1 = null; this._yen = 0; }
  boQua() { this._xoa(); }

  /* ---------- soi vài mảnh: mỗi góc nhìn khác nhau được cộng dồn, càng nhiều mảnh càng chắc ---------- */
  /** Bật / tắt chế độ soi mảnh. Bật thì không tự chốt, chỉ xếp hạng dần các mã. */
  async cheDoManh(bat) { this.manh = bat ? [] : null; this._xoa(); await this._hoi({ viec: 'manh', xoa: true, hc: this.hc && this.hc.manh }).catch(() => {}); if (bat) this._taiGoc(); }
  /** Bỏ các mảnh đã soi, làm lại từ đầu */
  lamLaiManh() { return this.cheDoManh(true); }
  /** Vector từng góc của ảnh mẫu: chỉ tải khi có người dùng chế độ soi mảnh */
  _taiGoc() {
    if (!this.pb.goc || this._gocTai) return this._gocTai; const J = this.J;
    return this._gocTai = layTep(this.pb.goc.f).then(b => giaiMa(this._khoa, b)).then(giaiNen).then(b => { const n = new DataView(b).getUint32(0, true), cua = new Uint16Array(b.slice(4, 4 + 2 * n)), mau = new Int8Array(b.slice(4 + 2 * n, 4 + 2 * n + n * J.chieu)); this._gocGoi = { viec: 'mauGoc', mau, cua }; return this._hoi(this._gocGoi); }).catch(() => { this._gocTai = null; });
  }
  async _quyetManh(r, d) {
    const h = this.hc.manh || {}, toi = d.sang < 38, mon = r.mon ?? 1, chung = { d, toi, ms: r.ms, v: r.v, manh: this.manh };
    // một góc mới: máy đứng yên, trong khung có hàng, và khác các góc đã soi
    const moi = !this._banManh && !toi && this._yen >= 2 && d.dong < 20 && mon >= (h.mon || .35) && !this.manh.some(x => giong(x.v, r.v) > (h.trung || .9));
    if (moi) {
      this._banManh = true; const g = { v: r.v, anh: this.chup() }, canh = this._canh;
      try {
        const q = await this._hoi({ viec: 'manh', v: r.v, k: 12 }); if (!this.manh) return; this.manh.push(g); if (this.manh.length > 14) this.manh.shift(); this._kqManh = q;
        this.dispatchEvent(new CustomEvent('manh', { detail: { n: q.n } }));
        if (this.coChu && !this._banChu) {               // chữ trên mảnh (số model, tên hãng) giúp rất nhiều
          this._banChu = true; const c = await this._docKhung({ canh: 640, toi: 9 }).catch(() => null); this._banChu = false;
          if (c && c.dong.length && this.manh && canh === this._canh) this._kqManh = await this._hoi({ viec: 'manh', chu: c.dong, k: 12 });
        }
      } catch (e) {} finally { this._banManh = false; }
    }
    if (!this.manh) return; const q = this._kqManh, ung = q && this.manh.length ? q.top.map(([m, p, trong]) => ({ ...this._ra(m), p, ngoai: !trong })).filter(x => !x.ngoai || x.p >= .05).slice(0, 8) : [];
    this._phat({ tt: 'manh', ung, doc: !!this._banChu, trung: !moi && this._yen >= 3 && mon >= .35, ...chung });
  }

  _vong() {
    if (!this._chay) return;
    const v = this.video;
    if (v.readyState >= 2 && v.videoWidth && !document.hidden) {
      try { if (!this._banHinh && !this.quetMa) this._guiHinh(); if (!this._banVach) this._guiVach(); } catch (e) { this.dispatchEvent(new CustomEvent('loi', { detail: e })); }
    }
    this._hen = setTimeout(() => this._vong(), 30);
  }
  _ve(ten, w, h) {
    const c = this['_c' + ten] || (this['_c' + ten] = document.createElement('canvas')); if (c.width !== w) c.width = w; if (c.height !== h) c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; return g;
  }
  /** Đo độ sáng và chuyển động trên ảnh thu nhỏ 24×24 */
  _do(px) {
    const B = 16, o = N / B, xam = new Float32Array(B * B); let tong = 0;      // ảnh xám 16×16, mỗi ô lấy trung bình
    for (let y = 0; y < N; y += 2) { const h = (y / o | 0) * B; for (let x = 0; x < N; x += 2) { const j = 4 * (y * N + x); xam[h + (x / o | 0)] += .3 * px[j] + .59 * px[j + 1] + .11 * px[j + 2]; } }
    const m = (o / 2) * (o / 2); for (let i = 0; i < xam.length; i++) { xam[i] /= m; tong += xam[i]; }
    const o2 = '_xam' + this._kz, cu = this[o2]; let lech = 0; if (cu) for (let i = 0; i < xam.length; i++) lech += Math.abs(xam[i] - cu[i]);
    this[o2] = xam; return { sang: tong / (B * B), dong: cu ? lech / (B * B) : 99 };
  }
  async _guiHinh() {
    const k = this.khung(); if (!k || k.w < 20 || this._dungLai) return;
    this._banHinh = true;
    try {
      // lần lượt khung đầy, khung cận, khung sát để nhận được cả khi đưa hàng xa hoặc gần; soi mảnh thì chỉ hai khung đầu
      const g = this._ve('Hinh', N, N); this._kz = ((this._kz ?? -1) + 1) % (this.manh ? 2 : 3); const z = [1, .78, .55][this._kz], w = k.w * z, h = k.h * z;
      g.drawImage(this.video, k.x + (k.w - w) / 2, k.y + (k.h - h) / 2, w, h, 0, 0, N, N);
      const im = g.getImageData(0, 0, N, N), d = this._do(im.data), moi = this._moi; this._moi = false;
      const r = await this._hoi({ viec: 'soi', rgba: im.data, moi, k: 14, z: this._kz }, [im.data.buffer]); this._loiLien = 0;
      if (this.may !== 'gpu') this._msCpu = this._msCpu ? this._msCpu * .8 + r.ms * .2 : r.ms;
      if (r.giong < ((this.hc.nc && this.hc.nc.canh) || .62) && !moi) { this._canhMoi(); this._chuoi = 0; } else if (d.dong < 26) this._yen++;
      if (this._chay && !this.quetMa) { if (this.manh && !this.giu) await this._quyetManh(r, d); else this._quyet(r, d); }
    } catch (e) {
      this.dispatchEvent(new CustomEvent('loi', { detail: e })); await new Promise(s => setTimeout(s, 400));
      if (!this._dungLai && ++this._loiLien >= 4) { this._loiLien = 0; this._thoChet(this.thoHinh); }      // lỗi liền bốn khung (hay gặp khi máy thu lại chip đồ hoạ): dựng lại bằng CPU
    }
    this._banHinh = false;
  }
  /** Khung ảnh lớn trong khung ngắm → các dòng chữ đọc được */
  _docKhung(tuy) {
    const v = this.video, k = this.khung(), s = Math.min(1, 1000 / Math.max(k.w, k.h)), w = Math.round(k.w * s), h = Math.round(k.h * s), g = this._ve('Chu', w, h); g.drawImage(v, k.x, k.y, k.w, k.h, 0, 0, w, h);
    const im = g.getImageData(0, 0, w, h); return this._hoi({ viec: 'chu', rgba: im.data, w, h, tuy }, [im.data.buffer]);
  }
  /** Đọc chữ trên hộp (hãng, IP, tên dòng, số model). Chỉ chạy khi hình chưa đủ chắc. */
  async _guiChu() {
    const k = this.khung(); if (!k || k.w < 60) return;
    this._banChu = true; this._lanChu++; const canh = this._canh;
    try {
      const r = await this._docKhung(this._lanChu === 1 ? { canh: 640, toi: 9 } : { canh: 800, toi: 14 });
      if (canh === this._canh && !r.cu) { this._chu1 = r; this._chuLuc = performance.now(); this.dispatchEvent(new CustomEvent('chu', { detail: r })); }
    } catch (e) { this._lanChu = 9; }
    this._banChu = false;
  }
  /** Hãng / IP thấy trên hộp: ưu tiên chữ đọc được, không có chữ thì theo các mã giống nhất về hình */
  _dong(top) {
    const c = this._chu1, h = this.hc, ra = { ip: '', brand: '', nguon: '' };
    if (c && c.ip && c.ip.diem >= .9 && c.ip.cach >= .35) { ra.ip = c.ip.ten; ra.nguon = 'chu'; }
    if (c && c.brand && c.brand.diem >= .9 && c.brand.cach >= .35) { ra.brand = c.brand.ten; ra.nguon = 'chu'; }
    if (!ra.nguon && top.length && top[0][1] >= h.nguong - .08) {
      const gom = khoa => { const m = new Map(); let t = 0; for (const x of top) { const w = Math.exp((x[1] - top[0][1]) / .05), g = this._mon(x[0])[khoa]; t += w; m.set(g, (m.get(g) || 0) + w); } const [g, w] = [...m].sort((p, q) => q[1] - p[1])[0]; return w / t > .8 ? g : ''; };
      ra.ip = gom('ip'); ra.brand = gom('brand'); if (ra.ip || ra.brand) ra.nguon = 'hinh';
    }
    return ra;
  }
  /** Xác suất đúng của mã đứng đầu, hiệu chỉnh từ bài đo lúc huấn luyện (có chữ thì dùng bộ số riêng) */
  /** trs: món bên trong khớp nhất của từng mã trong top (-1 là khớp với ảnh cả hộp) */
  _tin(top, coChu, trs = []) {
    const tr = trs[0] ?? -1, T = this._laMon(tr) && this.hc.tinTrong, h = coChu && this.hc.tinChu ? this.hc.tinChu : T || this.hc, [m, s1] = top[0], n1 = this._nhom(m); let s2 = -1;      // khớp với món bên trong hộp thì dùng bộ số riêng
    for (let i = 1; i < top.length; i++) if ((n1 < 0 || this._nhom(top[i][0]) !== n1) && !(tr >= 0 && trs[i] === tr)) { s2 = top[i][1]; break; }      // mã khác cũng có đúng món này thì không phải đối thủ, để người chọn
    s2 = Math.max(s2, this.hc.san2 || .35);                  // lọc còn ít mã thì khoảng cách điểm không còn nói lên gì
    return { p: 1 / (1 + Math.exp(-(h.a * s1 + h.b * (s1 - s2) + h.c))), co: s1 >= ((T && T.nguong) || this.hc.nguong), s1, s2 };
  }
  _quyet(r, d) {
    const top = r.top, tr = r.tr || [], m = top[0][0], g = r.rieng && r.rieng.top.length && r.rieng.top[0][0] === m ? r.rieng : r, t = this._tin(g.top, r.coChu, g.tr || []), h = this.hc, na = r.na || [], mon = r.mon ?? 1;
    if (mon < .3 && !r.coChu && !(top[0][2] >= (h.vatBo || 2)) && !((r.monZ ?? 0) >= .5 && t.p >= .35)) t.co = false;      // khung trống: cảnh nền giống mã nào cũng bỏ qua, trừ khi giống hẳn một mẫu, hoặc một khung cắt thấy rõ có món và mã đứng đầu bỏ xa mã sau
    // đang tìm trong một phạm vi mà món này giống hẳn một mã ở ngoài: không chốt, báo ra (khách trả nhầm hàng, chọn nhầm hãng)
    const ng = r.ngoai && mon >= .5 && r.ngoai[1] >= h.nguong + .05 && r.ngoai[1] > top[0][2] + .08 && !(r.coChu && t.co) ? { ...this._ra(r.ngoai[0]), diem: r.ngoai[1], ngoai: true } : null; if (ng) t.co = false;
    // mã đứng đầu có mã khác na ná (cùng dòng, chỉ khác số trên hộp) bám sát điểm hình thì không tự chốt mà để người chọn,
    // trừ khi đọc được đúng con số của mã này trên hộp
    const nguongSo = (h.chu && h.chu.hon) || 3, hon = i => !!r.so && r.so[0] - r.so[i] >= nguongSo, satTrong = (b, naB) => (x, i) => i > 0 && (naB[i] >= h.naNa || (this._nhom(m) >= 0 && this._nhom(x[0]) === this._nhom(m))) && x[2] > b[0][2] - h.cachNa && !hon(i), sat = satTrong(top, na);
    const chua = m >= this.sp.length;      // giống một mẫu mà TOTY chưa có mã: chỉ báo, không bao giờ tự chốt
    const sinhDoi = g.top.some(satTrong(g.top, g.na || [])) || (this._nhom(m) >= 0 && !(r.so && r.so[0] >= nguongSo));
    const ung = top.map((x, i) => [x, i]).filter(([x, i]) => x[1] > t.s1 - h.bien || sat(x, i)).slice(0, 8).map(([x, i]) => ({ ...this._ra(x[0], tr[i]), diem: x[1] }));
    const toi = d.sang < 38, nay = performance.now();
    // có món trong khung bao lâu rồi mà chưa chốt: tay rung hay xoay liên tục cũng vẫn đếm, để app không im lặng
    if (mon >= .4) this._vatLuc = this._vatLuc || nay; else if (mon < .3) this._vatLuc = 0;
    const lau = this._vatLuc ? nay - this._vatLuc : 0;
    if (this.giu) {
      // đang giữ một món: chỉ nhả khi món đó rời khung
      const g = this.giu, vach = g.nguon === 'vach'; if (!g.vd) g.vd = g.v || r.v;
      const con = giong(g.vd, r.v) > ((h.nc && h.nc.giu) || .86) || top.some(x => x[0] === g.i && x[1] > h.giu && (vach || x[1] > t.s1 - h.bien)) || (vach && performance.now() - this._vachLuc < 1600);
      if (con || !this._thayLuc) this._thayLuc = performance.now(); this._mat = con ? 0 : this._mat + 1;
      const khac = m !== this.giu.i && t.co && t.p > .9; this._bo1 = khac ? this._bo1 + 1 : 0;
      if ((this._mat >= 2 && performance.now() - this._thayLuc > 700) || (this._bo1 >= 3 && this.giu.nguon !== 'vach')) { this._xoa(); this._phat({ tt: 'soi', ung: [], d, toi, mon, ms: r.ms }); return; }
      this._phat({ tt: 'giu', giu: this.giu, ung, d, toi, ms: r.ms, v: r.v }); return;
    }
    this._chuoi = t.co && m === this._truoc ? this._chuoi + 1 : t.co ? 1 : 0; this._truoc = t.co ? m : -1;
    // càng chắc thì càng ít phải nhìn lại
    if (t.co && !sinhDoi && !chua && d.dong < 34 && ((this._laMon(tr[0]) && h.tinTrong && h.tinTrong.bac) || h.bac || [[3, h.chac]]).some(([n, p]) => this._chuoi >= n && t.p >= p && (n > 1 || d.dong < 20))) { this._chot(m, r.coChu ? 'chu' : 'hinh', t.p, ung, d, r, tr[0]); return; }
    // hình chưa đủ chắc và máy đã đứng yên: đọc chữ trên hộp
    if (this.coChu && !this._banChu && !toi && this._yen >= 2 && this._lanChu < 3 && performance.now() - this._canhLuc > (t.co ? 250 : mon > .3 ? 500 : 1500) && performance.now() - this._chuLuc > 900 * this._lanChu) this._guiChu();
    const chung = { d, toi, mon, lau, ms: r.ms, s1: t.s1, s2: t.s2, chuoi: this._chuoi, v: r.v, dong: this._dong(top), doc: !!this._banChu, coChu: !!r.coChu };
    if (t.co) { this._phat({ tt: 'doan', ung, p: t.p, sinhDoi, ...chung }); return; }
    // chưa đủ giống mã nào: có món trong khung thì vẫn đưa các mã gần nhất, ghi rõ là chưa chắc
    const gan = h.vat && (this._yen >= 3 && mon >= .7 || lau > 2500 && mon >= .4) || r.coChu || (ng && this._yen >= 2) ? [...(ng ? [ng] : []), ...top.slice(0, 6).map((x, i) => ({ ...this._ra(x[0], tr[i]), diem: x[1] }))] : [];
    this._phat({ tt: gan.length ? 'la' : 'trong', ung: gan, ...chung });
  }
  /** Món thứ i: mã trong danh mục, hoặc (từ chỉ số sp.length trở đi) dòng hàng TOTY chưa có mã */
  _mon(i) { return i < this.sp.length ? this.sp[i] : this.ngoaiDM[i - this.sp.length]; }
  _nhom(i) { return i < this.nhom.length ? this.nhom[i] : -1; }
  _ra(i, t = -1) { const sp = this._mon(i); return { i, ma: sp.ma, sp, ...(sp.chua ? { chua: true } : {}), ...(this._laMon(t) ? { trong: this.trong[t] } : {}) }; }
  _laMon(t) { return t >= 0 && !!this.trong[t] && !this.trong[t].hop; }
  _chot(i, nguon, p, ung, d, r, tr) {
    this.giu = { ...this._ra(i, tr), nguon, p, luc: Date.now(), v: r && r.v, anh: r && r.v ? this.chup() : '', ung: ung || [] }; this._thayLuc = performance.now(); this._mat = 0; this._bo1 = 0;
    this.dispatchEvent(new CustomEvent('nhan', { detail: { ma: this.sp[i].ma, sp: this.sp[i], nguon, doTin: p, luc: this.giu.luc, trong: this.giu.trong } }));
    this._phat({ tt: 'giu', giu: this.giu, ung: ung || [], d: d || {}, ms: r && r.ms });
  }
  _phat(x) { this.dispatchEvent(new CustomEvent('trangthai', { detail: x })); }

  _guiVach() {
    const v = this.video, k = this.khung(), qm = this.quetMa; if (!k) return;
    // lấy dải rộng hơn khung ngắm để tem lệch vẫn đọc được
    const w0 = Math.min(v.videoWidth, k.w * 1.25), h0 = Math.min(v.videoHeight, k.h * (qm ? 1.25 : 1.05)), x0 = Math.max(0, Math.min(v.videoWidth - w0, k.x + (k.w - w0) / 2)), y0 = Math.max(0, Math.min(v.videoHeight - h0, k.y + (k.h - h0) / 2));
    const s = Math.min(1, (qm ? 1400 : 1000) / Math.max(w0, h0)), w = Math.round(w0 * s), h = Math.round(h0 * s), g = this._ve('Vach', w, h);
    g.drawImage(v, x0, y0, w0, h0, 0, 0, w, h);
    this._ngam = { x0: (k.x - x0) * s, x1: (k.x + k.w - x0) * s, y0: (k.y - y0) * s, y1: (k.y + k.h - y0) * s };      // khung ngắm nằm ở đâu trong dải vừa cắt
    const im = g.getImageData(0, 0, w, h); this._banVach = true; this._luotVach = (this._luotVach || 0) + 1;
    if (qm) { let t = 0, n = 0; for (let i = 0; i < im.data.length; i += 4 * 997) { t += .3 * im.data[i] + .59 * im.data[i + 1] + .11 * im.data[i + 2]; n++; } this._vung = { x0, y0, s, k, sang: t / n }; }
    this.thoVach.postMessage({ lan: ++this._lan, rgba: im.data, w, h, nhe: this._luotVach % 3 !== 0, muc: qm ? [0, 1, 0, 2][this._luotVach % 4] : null, qm }, [im.data.buffer]);
  }
  /** Thợ đọc mã vạch hỏng (thường do rớt mạng lúc tải) thì tự dựng lại, tối đa 3 lần */
  _moThoVach() {
    const w = this.thoVach = new Worker(new URL('tho-ma-vach.js', import.meta.url), { type: 'module' });
    w.onmessage = e => { const c = this._choMa.get(e.data.lan); if (c) { this._choMa.delete(e.data.lan); c(e.data); } else this._nhanVach(e.data); };
    w.onerror = () => {
      w.terminate(); this._banVach = true; this._vachHong = (this._vachHong || 0) + 1;
      if (this._vachHong <= 3) setTimeout(() => { this._moThoVach(); this._banVach = false; }, 2500 * this._vachHong);
      else this.dispatchEvent(new CustomEvent('hongvach'));
    };
  }
  _nhanVach(d) {
    setTimeout(() => { this._banVach = false; }, this.quetMa ? 35 : d.ma.length ? 40 : Math.max(60, Math.min(400, 1.3 * (d.ms || 0))));
    if (!this._chay) return; if (this.quetMa) { this._nhanMa(d); return; }
    let hit = null, la = '';
    for (const x of d.ma) { const s = this.traMa(x.t); if (s) { hit = s; break; } if (/^\d{8,14}$/.test(x.t) && this._trongNgam(x.g)) la = x.t; }
    if (hit) {
      this._vachLan = hit.ma === this._vachTruoc ? this._vachLan + 1 : 1; this._vachTruoc = hit.ma; this._vachLuc = performance.now();
      if (this._vachLan >= 2 && (!this.giu || this.giu.i !== hit.i)) this._chot(hit.i, 'vach', 1);
      else if (this.giu && this.giu.i === hit.i && this.giu.nguon !== 'vach') { this.giu.nguon = 'vach'; this.giu.p = 1; }
    } else if (la) {
      const n = performance.now(), cu = la === this._laBao && n - (this._laThay || 0) < 15000; this._laLuc = this._laThay = n; this._la = la;
      if (!cu) { this._laBao = la; this.dispatchEvent(new CustomEvent('vachla', { detail: la })); }      // cùng một mã lạ thì chỉ báo một lần
    }
  }
  /** Tâm mã vạch có nằm trong khung ngắm không (dải đọc rộng hơn khung nên có thể dính mã của hộp bên cạnh) */
  _trongNgam(g) { const u = this._ngam; if (!u || !g || !g.length) return true; const [cx, cy] = [0, 1].map(j => g.reduce((a, p) => a + p[j], 0) / g.length); return cx >= u.x0 && cx <= u.x1 && cy >= u.y0 && cy <= u.y1; }
  /** Nội dung một QR hoặc barcode → món hàng: barcode tem, mã vạch gốc đã học, mã TOTY viết trong QR, số GTIN nằm trong link */
  traMa(t) {
    t = String(t).trim(); let s = this.timVach(t); if (s) return s;
    for (const x of t.match(/\d{12,40}/g) || []) for (const n of [13, 12]) for (let i = 0; i + n <= x.length; i++) if ((s = this.timVach(x.slice(i, i + n)))) return s;      // GTIN trong link hoặc trong mã GS1
    // link của nơi khác hay có đoạn 2 chữ 2 số ngẫu nhiên, chỉ tin link của TOTY
    if (/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^https?:\/\/[^/]*toty/i.test(t)) return null;
    const m = t.toUpperCase().match(/(?:^|[^A-Z0-9])([A-Z]{2}\d{2})(?:$|[^A-Z0-9])/); return m && this.mon(m[1]);
  }

  /* ---------- chỉ quét mã: QR, barcode trên tem, hộp, vận đơn ---------- */
  /** Bật thì nghỉ phần nhận hình, dồn sức máy cho việc đọc mã. Mỗi mã đọc được phát sự kiện 'ma'; mã của hàng trong danh mục phát thêm 'nhan'. */
  cheDoMa(bat) { this.quetMa = !!bat; this._maThay = new Map(); this._xoa(); }
  /** { t: nội dung, f: loại mã, hai: mã hai chiều, sp: món hàng hoặc null, kieu: 'hang' | 'link' | 'vandon' | 'rieng' | 'chu', link } */
  phanMa(t, f) {
    t = String(t).trim(); const hai = /QR|Matrix|Aztec|PDF/i.test(f), ra = { t, f, hai, sp: null, kieu: 'chu', link: '' };
    // mã cài đặt của app trả hàng và mã mở app này có khoá bên trong: không hiện, không ghi lại
    if (/#caidat=/i.test(t) || /(toty-nhan-dien[^#]*|\/nhan-dien\/[^#]*)#./i.test(t)) return { ...ra, t: '', kieu: 'rieng' };
    ra.sp = this.traMa(t); if (ra.sp) { ra.kieu = 'hang'; return ra; }
    if (/^https?:\/\//i.test(t)) { try { ra.link = new URL(t).href; ra.kieu = 'link'; } catch (e) {} } else if (/^www\.[^\s]+$/i.test(t)) { ra.link = 'https://' + t; ra.kieu = 'link'; }
    else if (/^(?=[A-Z0-9-]{10,30}$)[A-Z]{2,6}[A-Z0-9-]*\d{6,}[A-Z0-9-]*$/.test(t) && !/^\d+$/.test(t)) ra.kieu = 'vandon';      // SPXVN…, kiểu chữ đầu số sau của hãng vận chuyển
    return ra;
  }
  _nhanMa(d) {
    const luc = performance.now(), z = this._vung; if (!z || !this._maThay) return;
    // nhiều mã cùng lúc: mã của hàng trong danh mục trước, rồi tới mã gần giữa khung nhất
    const cx = z.k.x + z.k.w / 2, cy = z.k.y + z.k.h / 2, tb = (g, i) => (g[0][i] + g[1][i] + g[2][i] + g[3][i]) / 4;
    const ds = d.ma.map(x => ({ ...x, g: x.g.map(([a, b]) => [z.x0 + a / z.s, z.y0 + b / z.s]) })).map(x => ({ ...x, dx: Math.abs(tb(x.g, 0) - cx), dy: Math.abs(tb(x.g, 1) - cy) })).filter(x => x.dx < z.k.w * .6 && x.dy < z.k.h * .6).map(x => ({ ...x, hang: !!this.traMa(x.t) })).sort((a, b) => b.hang - a.hang || a.dx + a.dy - b.dx - b.dy), x = ds[0];
    if (x) {
      const kd = x.f + ' ' + x.t, hai = /QR|Matrix|Aztec|PDF/i.test(x.f), c = this._maThay.get(kd) || { n: 0, cuoi: -1e9, da: false };
      if (luc - c.cuoi > 1200) { c.n = 0; c.da = false; }                      // rời khung đủ lâu rồi quay lại thì tính là một lần quét mới
      c.n++; c.cuoi = luc; this._maThay.set(kd, c);
      if (!c.da && c.n >= (hai ? 1 : /ITF/.test(x.f) ? 3 : 2)) {               // barcode một chiều phải đọc ra giống nhau ít nhất hai lần
        c.da = true; const m = { ...this.phanMa(x.t, x.f), luc: Date.now() }; this.dispatchEvent(new CustomEvent('ma', { detail: m }));
        if (m.sp) this.dispatchEvent(new CustomEvent('nhan', { detail: { ma: m.sp.ma, sp: m.sp, nguon: 'vach', doTin: 1, luc: m.luc } }));
      }
    }
    this._toiTu = z.sang >= 38 ? 0 : this._toiTu || luc;                       // tối liền gần một giây mới báo (camera vừa mở thì vài khung đầu luôn tối)
    this._phat({ tt: 'ma', goc: x ? x.g : null, toi: !!this._toiTu && luc - this._toiTu > 900, d: { sang: z.sang, dong: 0 }, ms: d.ms });
  }
  /** Ghi nhớ: mã vạch này là của món nào. Lần sau quét là ra ngay. */
  async hocVach(v, ma) { const s = this.mon(ma); if (!s) throw new Error('Không có mã ' + ma); v = String(v).trim(); this.vachHoc.set(v, s.ma); await so('readwrite', x => x.put({ v, ma: s.ma, luc: Date.now() }), 'vach').catch(() => {}); return s; }
  /** Đọc mọi QR, barcode trong một ảnh có sẵn */
  async docMaAnh(nguon) {
    const bm = nguon instanceof Blob ? await createImageBitmap(nguon) : nguon, W = bm.width || bm.videoWidth, H = bm.height || bm.videoHeight, s = Math.min(1, 2200 / Math.max(W, H)), w = Math.round(W * s), h = Math.round(H * s), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.drawImage(bm, 0, 0, w, h); const im = g.getImageData(0, 0, w, h), lan = ++this._lan;
    const r = await new Promise(ok => { this._choMa.set(lan, ok); setTimeout(() => { if (this._choMa.delete(lan)) ok({ ma: [] }); }, 15000); this.thoVach.postMessage({ lan, rgba: im.data, w, h, muc: 2 }, [im.data.buffer]); });
    return [...new Map(r.ma.map(x => [x.t, x])).values()].map(x => this.phanMa(x.t, x.f));
  }

  /** Nhận diện một ảnh tĩnh (chọn từ thư viện máy). Trả về danh sách ứng viên. */
  async nhanAnh(nguon) {
    const bm = nguon instanceof Blob ? await createImageBitmap(nguon) : nguon, W = bm.width || bm.videoWidth, H = bm.height || bm.videoHeight, gop = new Map();
    for (const z of [1, .72]) {
      const c = Math.max(W, H) * z, g = this._ve('Tinh', N, N); g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
      const s = N / c; g.drawImage(bm, (N - W * s) / 2, (N - H * s) / 2, W * s, H * s);
      const im = g.getImageData(0, 0, N, N), r = await this._hoi({ viec: 'anh', rgba: im.data, k: 14 }, [im.data.buffer]);
      r.top.forEach(([m, d], i) => { const c = gop.get(m); if (!c || d > c[0]) gop.set(m, [d, r.tr ? r.tr[i] : -1]); });
    }
    const top = [...gop].map(([m, [d, k]]) => [m, d, k]).sort((a, b) => b[1] - a[1]), t = this._tin(top, false, top.map(x => x[2]));
    return { ung: top.slice(0, 8).map(x => ({ ...this._ra(x[0], x[2]), diem: x[1] })), p: t.p, co: t.co };
  }
}
