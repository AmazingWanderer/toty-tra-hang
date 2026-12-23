/* LÕI NHẬN DIỆN HÀNG TOTY – dùng lại được cho máy quét ra/vào sau này.
 *
 *   import { NhanDien } from './loi/nhan-dien.js';
 *   const nd = new NhanDien();
 *   await nd.mo('MA-TRUY-CAP', p => console.log(p.phanTram));
 *   nd.addEventListener('nhan', e => console.log(e.detail));    // chắc chắn là món gì: { ma, nguon, doTin, luc, sp }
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
async function docPhienBan() {
  const url = new URL('phien-ban.json', DL).href, k = await kho();
  try {
    const r = await fetch(url + '?t=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout ? AbortSignal.timeout(7000) : undefined });
    if (!r.ok) throw 0;
    const t = await r.text(), j = JSON.parse(t);
    if (k) await k.put(url, new Response(t)).catch(() => {});
    return j;
  } catch (e) {
    const c = k && await k.match(url).catch(() => null);
    if (c) return c.json();
    throw new Error('Lần đầu mở app cần có mạng để tải dữ liệu.');
  }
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

/** Hai vector có cùng một cảnh không (cosin) */
function giong(p, q) { if (!p || !q) return 0; let a = 0, b = 0, c = 0; for (let i = 0; i < p.length; i++) { a += p[i] * q[i]; b += p[i] * p[i]; c += q[i] * q[i]; } return a / Math.sqrt(b * c || 1); }

export class NhanDien extends EventTarget {
  constructor() {
    super();
    this.sp = []; this.chiSo = new Map(); this.vach = new Map(); this.pb = null;
    this._cho = new Map(); this._lan = 0; this._chay = false; this._anh = new Map(); this._goi = new Map();
    this._xoa();
  }

  /** Tải + mở dữ liệu, dựng mô hình. tien({ phanTram, buoc }) để vẽ thanh tiến độ. Mã sai thì ném lỗi có .saiMa = true */
  async mo(ma, tien = () => {}) {
    if (!('DecompressionStream' in self) || !crypto.subtle) throw new Error('Trình duyệt quá cũ. Cần iOS 16.4 trở lên hoặc Chrome mới, cập nhật máy rồi mở lại.');
    const pb = this.pb = await docPhienBan();
    if (pb.dinhDang > 1) throw new Error('App có bản mới. Đóng hẳn app rồi mở lại để cập nhật.');
    const khoa = await taoKhoa(ma, pb.kdf);
    try { await giaiMa(khoa, b64(pb.kdf.thu).buffer); } catch (e) { const l = new Error('Mã truy cập không đúng'); l.saiMa = true; throw l; }
    this._khoa = khoa;
    const tong = pb.mucLuc.b + pb.moHinh.b, da = [0, 0], bao = i => n => { da[i] = n; tien({ phanTram: Math.min(97, Math.round(97 * (da[0] + da[1]) / tong)), buoc: 'tai', mb: (da[0] + da[1]) / 1e6, tongMb: tong / 1e6 }); };
    const [ml, mh] = await Promise.all([layTep(pb.mucLuc.f, bao(0)), layTep(pb.moHinh.f, bao(1))]);
    const goi = await giaiNen(await giaiMa(khoa, ml));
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
    // thợ nhận hình: thử nhiều luồng trước, không được thì một luồng
    let motLuong = false; try { motLuong = !!localStorage.getItem('nd_motLuong'); } catch (e) {}
    const luong = self.crossOriginIsolated && !motLuong ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
    try { await this._moTho(luong, mh, mau, mauCua, J); }
    catch (e) { if (luong === 1) throw e; try { localStorage.setItem('nd_motLuong', '1'); } catch (q) {} await this._moTho(1, mh, mau, mauCua, J); }
    this._moThoVach();
    const het = (await so('readonly', s => s.getAll()).catch(() => [])) || [];
    this.daDay = het.filter(x => x.ban === pb.moHinh.f);
    this.vachHoc = new Map(((await so('readonly', s => s.getAll(), 'vach').catch(() => [])) || []).map(x => [x.v, x.ma]));
    await this._napDay();
    tien({ phanTram: 100, buoc: 'xong' }); this._don(); this._chuyenDay(het.filter(x => x.ban !== pb.moHinh.f)).catch(() => {});
    return this;
  }
  async _don() {
    const k = await kho(); if (!k) return; const giu = new Set(['phien-ban.json', this.pb.mucLuc.f, this.pb.moHinh.f, ...this.pb.anh.map(a => a.f)]);
    for (const q of await k.keys()) if (!giu.has(q.url.split('/').pop())) await k.delete(q);
  }
  _vach(v, i) { this.vach.set(v, i); if (/^0\d{12}$/.test(v)) this.vach.set(v.slice(1), i); if (/^\d{12}$/.test(v)) this.vach.set('0' + v, i); }
  _moTho(luong, mh, mau, mauCua, J) {
    this.thoHinh && this.thoHinh.terminate();
    const w = this.thoHinh = new Worker(new URL('tho-hinh.js', import.meta.url), { type: 'module' });
    this.soLuong = luong;
    return new Promise((ok, no) => {
      const han = setTimeout(() => no(new Error('Máy không dựng được bộ nhận diện (quá thời gian)')), luong > 1 ? 25000 : 90000);
      w.onerror = e => { clearTimeout(han); no(new Error(e.message || 'Trình duyệt này không chạy được bộ nhận diện')); };
      w.onmessage = e => {
        const d = e.data;
        if (d.viec === 'mo') { clearTimeout(han); if (d.loi) no(new Error(d.loi)); else { w.onerror = null; w.onmessage = q => this._nhanTho(q.data); ok(); } }
      };
      w.postMessage({ viec: 'mo', luong, moHinh: new Uint8Array(mh), mau, mauCua, soMa: J.sp.length, chieu: J.chieu });
    });
  }
  _hoi(d, chuyen) { return new Promise((ok, no) => { const lan = ++this._lan; this._cho.set(lan, { ok, no }); this.thoHinh.postMessage({ ...d, lan }, chuyen || []); }); }
  _nhanTho(d) { const c = this._cho.get(d.lan); if (c) { this._cho.delete(d.lan); d.loi ? c.no(new Error(d.loi)) : c.ok(d); } }

  /* ---------- tra cứu ---------- */
  mon(ma) { const i = this.chiSo.get(String(ma).toUpperCase()); return i == null ? null : this.sp[i]; }
  timVach(v) { v = String(v).trim(); const i = this.vach.get(v); return i != null ? this.sp[i] : this.vachHoc.has(v) ? this.mon(this.vachHoc.get(v)) : null; }
  tim(q, toiDa = 60) {
    const bo = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
    if (!this._chu) this._chu = this.sp.map(s => bo([s.ma, s.ten, s.brand, s.ip, s.model, s.vach, s.dm].join(' ')));
    const tu = bo(q).split(/\s+/).filter(Boolean); if (!tu.length) return [];
    const ra = [];
    this._chu.forEach((c, i) => { if (tu.every(t => c.includes(t))) { const s = this.sp[i], m = bo(s.ma); ra.push([(m === tu[0] ? 100 : m.startsWith(tu[0]) ? 50 : 0) + (s.model && bo(s.model) === tu[0] ? 80 : 0) + (s.coAnh ? 1 : 0), s]); } });
    return ra.sort((a, b) => b[0] - a[0]).slice(0, toiDa).map(x => x[1]);
  }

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
  async taiHetAnh(tien = () => {}) { const n = this.pb.anh.length; for (let k = 0; k < n; k++) { await layTep(this.pb.anh[k].f); tien((k + 1) / n); } }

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
  async _napDay() { await this._hoi({ viec: 'napDay', ds: this.daDay.filter(x => this.chiSo.has(x.ma)).map(x => ({ id: x.id, sp: this.chiSo.get(x.ma), v: x.v })) }); }
  /** Ghi nhớ một góc nhìn là mã này (v, anh: vector trong sự kiện 'trangthai' và ảnh từ chup(); bỏ trống = góc camera đang thấy). Tối đa 12 góc mỗi mã.
   *  Nếu vừa thấy một mã vạch lạ trên hộp thì học luôn mã vạch đó. Trả về { thuoc, soGoc, vach } */
  async day(ma, v, anh) {
    if (!v) anh = this.chup();
    const sp = this.mon(ma); if (!sp) throw new Error('Không có mã ' + ma);
    let vach = '';
    if (this._la && performance.now() - this._laLuc < 6000) { vach = this._la; this._la = ''; this.vachHoc.set(vach, sp.ma); await so('readwrite', s => s.put({ v: vach, ma: sp.ma, luc: Date.now() }), 'vach').catch(() => {}); }
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), r = await this._hoi({ viec: 'day', id, sp: sp.i, v });
    if (r.thuoc) return { thuoc: true, vach, soGoc: this.daDay.filter(y => y.ma === sp.ma).length };
    const x = { id, ma: sp.ma, v: r.v, luc: Date.now(), ban: this.pb.moHinh.f, anh: anh || '' };
    this.daDay.push(x); await so('readwrite', s => s.put(x)).catch(() => {});
    const cua = this.daDay.filter(y => y.ma === sp.ma);
    if (cua.length > 12) await this._bo(cua.slice(0, cua.length - 12).map(y => y.id));
    return { thuoc: false, vach, soGoc: this.daDay.filter(y => y.ma === sp.ma).length };
  }
  async _bo(ids) { this.daDay = this.daDay.filter(x => !ids.includes(x.id)); for (const i of ids) await so('readwrite', s => s.delete(i)).catch(() => {}); await this._napDay(); }
  async quen(ma) {
    for (const [v, m] of [...this.vachHoc]) if (!ma || m === ma) { this.vachHoc.delete(v); await so('readwrite', s => s.delete(v), 'vach').catch(() => {}); }
    await this._bo(this.daDay.filter(x => !ma || x.ma === ma).map(x => x.id));
  }
  xuatDay() { return JSON.stringify({ kieu: 'toty-nd-day', moHinh: this.pb.moHinh.f, vach: [...this.vachHoc], ds: this.daDay.map(x => ({ id: x.id, ma: x.ma, luc: x.luc, a: x.anh || '', v: btoa(String.fromCharCode(...new Uint8Array(x.v.buffer, x.v.byteOffset, x.v.length))) })) }); }
  async nhapDay(chuoi) {
    const j = JSON.parse(chuoi); if (j.kieu !== 'toty-nd-day') throw new Error('Không phải tệp dạy máy của app này');
    const cung = j.moHinh === this.pb.moHinh.f, ds = j.ds.filter(x => cung || x.a);
    if (j.ds.length && !ds.length) throw new Error('Tệp này của bản nhận diện cũ và không kèm ảnh, không dùng được');
    for (const [v, m] of j.vach || []) if (this.chiSo.has(m)) { this.vachHoc.set(v, m); await so('readwrite', s => s.put({ v, ma: m, luc: Date.now() }), 'vach').catch(() => {}); }
    let n = 0; for (const x of ds) if (this.chiSo.has(x.ma) && !this.daDay.some(y => y.id === x.id)) { const y = { id: x.id, ma: x.ma, luc: x.luc, ban: this.pb.moHinh.f, anh: x.a || '', v: cung ? new Int8Array(b64(x.v).buffer) : await this._vectorAnh(x.a) }; this.daDay.push(y); await so('readwrite', s => s.put(y)).catch(() => {}); n++; }
    await this._napDay(); return n;
  }

  /* ---------- soi liên tục ---------- */
  batDau(video, khung) {
    this.video = video; this.khung = khung; this._chay = true; this._xoa(); this._vong();
  }
  dung() { this._chay = false; clearTimeout(this._hen); }
  /** Bỏ món đang giữ để soi món khác ngay */
  _xoa() { this.giu = null; this._thayLuc = 0; this._chuoi = 0; this._truoc = -1; this._mat = 0; this._moi = true; this._vachTruoc = ''; this._vachLan = 0; this._bo1 = 0; }
  boQua() { this._xoa(); }

  _vong() {
    if (!this._chay) return;
    const v = this.video;
    if (v.readyState >= 2 && v.videoWidth && !document.hidden) {
      try { if (!this._banHinh) this._guiHinh(); if (!this._banVach) this._guiVach(); } catch (e) { this.dispatchEvent(new CustomEvent('loi', { detail: e })); }
    }
    this._hen = setTimeout(() => this._vong(), 45);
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
    const o2 = this._can ? '_xamCan' : '_xamDay', cu = this[o2]; let lech = 0; if (cu) for (let i = 0; i < xam.length; i++) lech += Math.abs(xam[i] - cu[i]);
    this[o2] = xam; return { sang: tong / (B * B), dong: cu ? lech / (B * B) : 99 };
  }
  async _guiHinh() {
    const k = this.khung(); if (!k || k.w < 20) return;
    this._banHinh = true;
    try {
      // xen kẽ khung đầy và khung cận để nhận được cả khi đưa hàng xa hoặc gần
      const g = this._ve('Hinh', N, N); this._can = !this._can; const z = this._can ? .78 : 1, w = k.w * z, h = k.h * z;
      g.drawImage(this.video, k.x + (k.w - w) / 2, k.y + (k.h - h) / 2, w, h, 0, 0, N, N);
      const im = g.getImageData(0, 0, N, N), d = this._do(im.data), moi = this._moi; this._moi = false;
      const r = await this._hoi({ viec: 'soi', rgba: im.data, moi, k: 14 }, [im.data.buffer]);
      if (this._chay) this._quyet(r, d);
    } catch (e) { this.dispatchEvent(new CustomEvent('loi', { detail: e })); await new Promise(s => setTimeout(s, 400)); }
    this._banHinh = false;
  }
  /** Xác suất đúng của mã đứng đầu, hiệu chỉnh từ bài đo lúc huấn luyện */
  _tin(top) {
    const h = this.hc, [m, s1] = top[0], n1 = this.nhom[m]; let s2 = -1;
    for (let i = 1; i < top.length; i++) if (n1 < 0 || this.nhom[top[i][0]] !== n1) { s2 = top[i][1]; break; }
    return { p: 1 / (1 + Math.exp(-(h.a * s1 + h.b * (s1 - s2) + h.c))), co: s1 >= h.nguong, s1, s2 };
  }
  _quyet(r, d) {
    const top = r.top, t = this._tin(top), m = top[0][0], h = this.hc, na = r.na || [];
    // mã đứng đầu có mã khác na ná (cùng dòng, chỉ khác số trên hộp) bám sát điểm thì không tự chốt mà để người chọn
    const sinhDoi = this.nhom[m] >= 0 || top.some((x, i) => i > 0 && na[i] >= h.naNa && x[1] > t.s1 - h.cachNa);
    const ung = top.filter((x, i) => x[1] > t.s1 - h.bien || (na[i] >= h.naNa && x[1] > t.s1 - h.cachNa)).slice(0, 8).map(x => ({ ...this._ra(x[0]), diem: x[1] }));
    const toi = d.sang < 38;
    if (this.giu) {
      // đang giữ một món: chỉ nhả khi món đó rời khung
      const g = this.giu, vach = g.nguon === 'vach'; if (!g.vd) g.vd = g.v || r.v;
      const con = giong(g.vd, r.v) > .86 || top.some(x => x[0] === g.i && x[1] > h.giu && (vach || x[1] > t.s1 - h.bien)) || (vach && performance.now() - this._vachLuc < 1600);
      if (con || !this._thayLuc) this._thayLuc = performance.now(); this._mat = con ? 0 : this._mat + 1;
      const khac = m !== this.giu.i && t.co && t.p > .9; this._bo1 = khac ? this._bo1 + 1 : 0;
      if ((this._mat >= 2 && performance.now() - this._thayLuc > 700) || (this._bo1 >= 3 && this.giu.nguon !== 'vach')) { this._xoa(); this._phat({ tt: 'soi', ung: [], d, toi, ms: r.ms }); return; }
      this._phat({ tt: 'giu', giu: this.giu, ung, d, toi, ms: r.ms, v: r.v }); return;
    }
    if (!t.co) { this._chuoi = 0; this._truoc = -1; this._phat({ tt: 'trong', ung: [], d, toi, ms: r.ms, s1: t.s1 }); return; }
    this._chuoi = m === this._truoc ? this._chuoi + 1 : 1; this._truoc = m;
    if (!sinhDoi && t.p >= h.chac && this._chuoi >= 3 && d.dong < 34) { this._chot(m, 'hinh', t.p, ung, d, r); return; }
    this._phat({ tt: 'doan', ung, p: t.p, sinhDoi, d, toi, ms: r.ms, s1: t.s1, v: r.v });
  }
  _ra(i) { return { i, ma: this.sp[i].ma, sp: this.sp[i] }; }
  _chot(i, nguon, p, ung, d, r) {
    this.giu = { ...this._ra(i), nguon, p, luc: Date.now(), v: r && r.v, anh: r && r.v ? this.chup() : '', ung: ung || [] }; this._thayLuc = performance.now(); this._mat = 0; this._bo1 = 0;
    this.dispatchEvent(new CustomEvent('nhan', { detail: { ma: this.sp[i].ma, sp: this.sp[i], nguon, doTin: p, luc: this.giu.luc } }));
    this._phat({ tt: 'giu', giu: this.giu, ung: ung || [], d: d || {}, ms: r && r.ms });
  }
  _phat(x) { this.dispatchEvent(new CustomEvent('trangthai', { detail: x })); }

  _guiVach() {
    const v = this.video, k = this.khung(); if (!k) return;
    // lấy dải rộng hơn khung ngắm để tem lệch vẫn đọc được
    const w0 = Math.min(v.videoWidth, k.w * 1.25), h0 = Math.min(v.videoHeight, k.h * 1.05), x0 = Math.max(0, Math.min(v.videoWidth - w0, k.x + (k.w - w0) / 2)), y0 = Math.max(0, Math.min(v.videoHeight - h0, k.y + (k.h - h0) / 2));
    const s = Math.min(1, 1000 / Math.max(w0, h0)), w = Math.round(w0 * s), h = Math.round(h0 * s), g = this._ve('Vach', w, h);
    g.drawImage(v, x0, y0, w0, h0, 0, 0, w, h);
    const im = g.getImageData(0, 0, w, h); this._banVach = true; this.thoVach.postMessage({ lan: ++this._lan, rgba: im.data, w, h }, [im.data.buffer]);
  }
  /** Thợ đọc mã vạch hỏng (thường do rớt mạng lúc tải) thì tự dựng lại, tối đa 3 lần */
  _moThoVach() {
    const w = this.thoVach = new Worker(new URL('tho-ma-vach.js', import.meta.url), { type: 'module' });
    w.onmessage = e => this._nhanVach(e.data);
    w.onerror = () => {
      w.terminate(); this._banVach = true; this._vachHong = (this._vachHong || 0) + 1;
      if (this._vachHong <= 3) setTimeout(() => { this._moThoVach(); this._banVach = false; }, 2500 * this._vachHong);
      else this.dispatchEvent(new CustomEvent('hongvach'));
    };
  }
  _nhanVach(d) {
    setTimeout(() => { this._banVach = false; }, 60);
    if (!this._chay) return;
    let hit = null, la = '';
    for (const x of d.ma) { const s = this.timVach(x.t) || this._maTrongQr(x.t); if (s) { hit = s; break; } if (/^\d{8,14}$/.test(x.t)) la = x.t; }
    if (hit) {
      this._vachLan = hit.ma === this._vachTruoc ? this._vachLan + 1 : 1; this._vachTruoc = hit.ma; this._vachLuc = performance.now();
      if (this._vachLan >= 2 && (!this.giu || this.giu.i !== hit.i)) this._chot(hit.i, 'vach', 1);
      else if (this.giu && this.giu.i === hit.i && this.giu.nguon !== 'vach') { this.giu.nguon = 'vach'; this.giu.p = 1; }
    } else if (la) { this._laLuc = performance.now(); if (la === this._la) return; this._la = la; this.dispatchEvent(new CustomEvent('vachla', { detail: la })); }
  }
  _maTrongQr(t) { const m = String(t).toUpperCase().match(/(?:^|[^A-Z0-9])([A-Z]{2}\d{2})(?:$|[^A-Z0-9])/); return m && this.mon(m[1]); }

  /** Nhận diện một ảnh tĩnh (chọn từ thư viện máy). Trả về danh sách ứng viên. */
  async nhanAnh(nguon) {
    const bm = nguon instanceof Blob ? await createImageBitmap(nguon) : nguon, W = bm.width || bm.videoWidth, H = bm.height || bm.videoHeight, gop = new Map();
    for (const z of [1, .72]) {
      const c = Math.max(W, H) * z, g = this._ve('Tinh', N, N); g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
      const s = N / c; g.drawImage(bm, (N - W * s) / 2, (N - H * s) / 2, W * s, H * s);
      const im = g.getImageData(0, 0, N, N), r = await this._hoi({ viec: 'anh', rgba: im.data, k: 14 }, [im.data.buffer]);
      for (const [m, d] of r.top) gop.set(m, Math.max(gop.get(m) || -1, d));
    }
    const top = [...gop].sort((a, b) => b[1] - a[1]), t = this._tin(top);
    return { ung: top.slice(0, 8).map(x => ({ ...this._ra(x[0]), diem: x[1] })), p: t.p, co: t.co };
  }
}
