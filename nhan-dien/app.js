/* TOTY Nhận diện hàng – phần giao diện. Phần nhận diện nằm ở loi/nhan-dien.js */
import { NhanDien, chuanMa } from './loi/nhan-dien.js';

const $ = id => document.getElementById(id);
const nho = { doc: (k, m) => { try { const v = localStorage.getItem('nd_' + k); return v == null ? m : JSON.parse(v); } catch (e) { return m; } }, ghi: (k, v) => { try { localStorage.setItem('nd_' + k, JSON.stringify(v)); } catch (e) {} } };
const phien = { doc: k => { try { return sessionStorage.getItem('nd_' + k) || ''; } catch (e) { return ''; } }, ghi: (k, v) => { try { v ? sessionStorage.setItem('nd_' + k, v) : sessionStorage.removeItem('nd_' + k); } catch (e) {} } };
const E = (the, thuoc = {}, ...con) => {
  const e = document.createElement(the);
  for (const [k, v] of Object.entries(thuoc)) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v); }
  con.flat().forEach(c => c != null && c !== false && e.append(c)); return e;
};
const nd = new NhanDien();
const caiDat = Object.assign({ am: true, rung: true, den: true }, nho.doc('cd', {}));
let so = nho.doc('so', []);                 // các món đã nhận: { id, ma, luc, nguon, sl, ok }
let hien = { kieu: '' }, dayMa = null, dong = null, cheDo = 'environment';

/* ---------- mở app ---------- */
/** Bật chế độ chạy nhiều luồng (nhanh hơn 2–3 lần): cần service worker và nạp lại trang đúng một lần. Trả về true nếu trang sắp nạp lại. */
async function batNhieuLuong(maCho) {
  if (!('serviceWorker' in navigator)) return false;
  const sw = navigator.serviceWorker, daCo = !!sw.controller, dk = sw.register('sw.js'); dk.then(theoDoiVo).catch(() => {});
  if (self.crossOriginIsolated || phien.doc('cl')) { dk.catch(() => {}); return false; }
  try {
    await Promise.race([dk.then(() => daCo || new Promise(ok => { if (sw.controller) ok(); sw.addEventListener('controllerchange', ok, { once: true }); })), new Promise((_, no) => setTimeout(no, 6000))]);
    phien.ghi('cl', '1'); if (maCho) phien.ghi('ma', maCho);
    location.reload(); return true;
  } catch (e) { return false; }
}
let sanSang = false;

/* ---------- tự chuyển sang bản mới ---------- */
/* Bản mới gồm hai phần tải riêng: vỏ app (sw.js lo) và dữ liệu nhận hình (nd.kiemBanMoi lo). Đủ cả hai rồi, lúc người dùng rảnh tay thì nạp lại trang đúng một lần. */
let dkSw = null, voMoi = false, duLieuMoi = '', hoiLuc = 0, henChuyen = 0, ttBan = { tt: '', ban: '', phanTram: 0 };
const tenBan = b => String(b || '').replace(/^\d{4}-\d\d-0?/, '');
function theoDoiVo(r) {
  dkSw = r; const xem = w => { if (!w) return; const x = () => { if (w.state === 'installed' && navigator.serviceWorker.controller) { voMoi = true; chuyenBan(); } }; w.addEventListener('statechange', x); x(); };
  xem(r.waiting); xem(r.installing); r.addEventListener('updatefound', () => xem(r.installing));
}
/** Đang mở hộp thoại, gõ chữ, dạy máy, soi dở vài mảnh hoặc vừa nhận xong một món thì chưa nạp lại */
const ranhTay = () => !$('hop').open && !dayMa && !giuTay && !$('tSoi').hidden && hien.kieu !== 'manh' && !(hien.kieu === 'giu' && Date.now() - cuoiGiu.luc < 4000) && !/^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '');
async function chuyenBan() {
  clearTimeout(henChuyen); if (!voMoi && !duLieuMoi) return;
  if (nd.dangTaiBan || (dkSw && dkSw.installing) || !sanSang || !ranhTay()) { henChuyen = setTimeout(chuyenBan, 600); return; }
  const dich = (duLieuMoi || nd.pb.ban) + (voMoi ? ' vo' : ''); if (phien.doc('daChuyen') === dich) { bao('Đóng app rồi mở lại để dùng bản mới'); return; }      // đã nạp lại vì bản này mà chưa đổi được: không lặp nữa
  phien.ghi('daChuyen', dich); phien.ghi('vuaChuyen', '1'); bao('Đang chuyển sang bản mới'); tatCamera(); sanSang = false;
  const w = dkSw && dkSw.waiting; if (w) await new Promise(ok => { navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }); setTimeout(ok, 3000); w.postMessage('nhay'); });
  location.reload();
}
function veBan() {
  if (!nd.pb) return; const b = 'Bản ' + tenBan(nd.pb.ban), t = ttBan;
  $('ban').textContent = t.tt === 'tai' ? `${b}, đang tải bản ${tenBan(t.ban)}: ${t.phanTram}%` : duLieuMoi || voMoi ? b + ', sắp chuyển sang bản mới' : t.tt === 'moi' ? b + ', mới nhất' : t.tt === 'khongmang' ? b + ', chưa hỏi được bản mới' : t.tt === 'hong' ? b + ', tải bản mới chưa xong' : b;
}
/** Hỏi bản mới: lúc mở app, lúc quay lại app, và mỗi 15 phút khi app mở liên tục */
function kiemBan(ep) { if (!sanSang || (!ep && Date.now() - hoiLuc < 60000)) return; hoiLuc = Date.now(); if (dkSw) dkSw.update().catch(() => {}); nd.kiemBanMoi(); }
nd.addEventListener('taiban', e => { ttBan = { tt: 'tai', ...e.detail }; veBan(); });
nd.addEventListener('banmoi', e => { duLieuMoi = e.detail.ban; veBan(); chuyenBan(); });
nd.addEventListener('hoiban', e => { ttBan = { tt: e.detail.tt }; veBan(); if (e.detail.tt === 'hong') setTimeout(() => kiemBan(true), 30000); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) kiemBan(); });
addEventListener('pageshow', e => { if (e.persisted) kiemBan(true); });
addEventListener('online', () => kiemBan(true));
setInterval(() => { if (!document.hidden) kiemBan(); }, 900000);
$('ban').onclick = () => { if (nd.dangTaiBan) return; kiemBan(true); bao('Đang hỏi bản mới'); };

async function moApp(ma) {
  // máy đã mở app này rồi: bật camera ngay, bộ nhận diện dựng xong thì soi luôn
  const nhanh = nho.doc('daMo', 0) && chuanMa(ma) === nho.doc('ma', '');
  if (nhanh) { $('cong').hidden = true; $('chinh').hidden = false; $('chinh').classList.add('dangMo'); $('phieu').replaceChildren(E('div', { class: 'trongRong' }, E('h2', {}, 'Đang mở bộ nhận diện'), E('p', { class: 'phu' }, 'Cứ đưa món hàng vào khung.'))); moCamera(); }
  $('congNhap').hidden = true; $('congTai').hidden = false; $('congLoi').classList.remove('loiChu');
  $('congLoi').textContent = 'Lần đầu phải tải dữ liệu, nên dùng Wi-Fi. Các lần sau mở ngay, mất mạng vẫn chạy.';
  try {
    await nd.mo(ma, t => {
      $('thanhB').style.width = t.phanTram + '%'; $('thanhB').parentElement.setAttribute('aria-valuenow', t.phanTram);
      $('congTien').textContent = t.buoc === 'tai' ? `Đang tải ${t.mb.toFixed(0)}/${t.tongMb.toFixed(0)} MB` : t.buoc === 'mo' ? 'Đang dựng bộ nhận diện' : 'Xong';
    });
    nho.ghi('ma', chuanMa(ma)); phien.ghi('ma', ''); nho.ghi('daMo', 1); sanSang = true;
    $('cong').hidden = true; $('chinh').hidden = false; $('chinh').classList.remove('dangMo');
    hoiLuc = Date.now(); if (nd.vuaTai) ttBan = { tt: 'moi' }; veBan(); if (phien.doc('vuaChuyen')) { phien.ghi('vuaChuyen', ''); bao('Đang dùng bản ' + tenBan(nd.pb.ban)); }
    veSo(); veTra(); hien = { kieu: '' }; veTrong(); if (!nhanh) moCamera(); else if (dong && !$('tSoi').hidden && $('video').videoWidth) nd.batDau($('video'), khungVideo);
    setTimeout(() => nd.taiHetAnh().then(() => nho.ghi('anhXong', nd.pb.ban)).catch(() => {}), 9000);
    if ('serviceWorker' in navigator) navigator.serviceWorker.ready.then(r => r.active && r.active.postMessage('giu')).catch(() => {});
  } catch (e) {
    tatCamera(); $('chinh').hidden = true; $('chinh').classList.remove('dangMo'); $('cong').hidden = false;
    $('congNhap').hidden = false; $('congTai').hidden = true; $('congLoi').textContent = e.message; $('congLoi').classList.add('loiChu');
    if (e.saiMa) { nho.ghi('ma', ''); phien.ghi('ma', ''); $('ma').select(); } else $('ma').value = ma;
  }
}
$('congForm').addEventListener('submit', e => { e.preventDefault(); if (chuanMa($('ma').value)) { batAm(); phien.ghi('ma', chuanMa($('ma').value)); moApp($('ma').value); } });      // nhớ tạm trong phiên: trang có thể nạp lại một lần ngay sau đó để bật chạy nhiều luồng

/* ---------- camera ---------- */
const trongApp = () => /Zalo|FBAN|FBAV|Instagram|Line\//i.test(navigator.userAgent);
async function moCamera() {
  $('mayLoi').hidden = true; $('nhac').textContent = 'Đang mở camera';
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error(), { name: 'KhongHoTro' });
    tatCamera();
    dong = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: cheDo }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    const v = $('video'); v.srcObject = dong; await v.play().catch(() => {});
    const t = dong.getVideoTracks()[0], cs = t.getSettings ? t.getSettings() : {}, kn = t.getCapabilities ? t.getCapabilities() : {};
    $('may').classList.toggle('guong', cs.facingMode === 'user');
    if (!sanSang) $('nhac').textContent = 'Đang mở bộ nhận diện';
    if (kn.focusMode && kn.focusMode.includes('continuous')) t.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    $('bDen').hidden = !kn.torch; datDen(false);
    phong = kn.zoom && kn.zoom.max >= 2 ? { co: 1, max: Math.min(3, kn.zoom.max) } : null; $('bPhong').hidden = !phong; $('bPhong').textContent = '1×';
    navigator.mediaDevices.enumerateDevices().then(d => { $('bDoi').hidden = d.filter(x => x.kind === 'videoinput').length < 2; }).catch(() => {});
    t.addEventListener('ended', () => { if (!document.hidden && !$('tSoi').hidden) loiCamera({ name: 'NgatCamera' }); });
    if (!$('tSoi').hidden && sanSang) nd.batDau(v, khungVideo);
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(k => { thuc = k; }).catch(() => {});      // đang soi thì màn hình không tự tắt
  } catch (e) { loiCamera(e); }
}
let thuc = null, caiApp = null, loiLien = 0, phong = null;
/** Phóng 2 lần: mã nhỏ thì đưa máy ra xa hơn một chút cho dễ nét */
$('bPhong').onclick = () => { const t = dong && dong.getVideoTracks()[0]; if (!t || !phong) return; phong.co = phong.co > 1 ? 1 : 2; t.applyConstraints({ advanced: [{ zoom: phong.co }] }).then(() => { $('bPhong').textContent = phong.co + '×'; $('bPhong').setAttribute('aria-pressed', String(phong.co > 1)); }).catch(() => { $('bPhong').hidden = true; }); };
nd.addEventListener('trangthai', () => { loiLien = 0; });
nd.addEventListener('loi', () => { if (++loiLien % 6 === 0) bao('Bộ nhận hình đang lỗi, đóng app rồi mở lại'); });
nd.addEventListener('chettho', () => bao('Bộ nhận hình đã dừng, đóng app rồi mở lại'));
nd.addEventListener('thieutrong', () => bao('Chưa tải đủ hình món rời, app đang tự tải lại'));
nd.addEventListener('doimay', () => { tocDo = 0; });
nd.addEventListener('cotrong', () => { if (sanSang && !$('q').value) veTra(); });
nd.addEventListener('hongvach', () => bao('Không đọc được mã vạch, vẫn nhận được bằng hình. Đóng app rồi mở lại để thử lại'));
addEventListener('beforeinstallprompt', e => { e.preventDefault(); caiApp = e; });
function tatCamera() { nd.dung(); if (thuc) { thuc.release().catch(() => {}); thuc = null; } if (dong) dong.getTracks().forEach(t => t.stop()); dong = null; $('video').srcObject = null; }
function loiCamera(e) {
  $('nhac').textContent = ''; $('mayLoi').hidden = false;
  $('mayLoiChu').textContent = trongApp() ? 'App đang mở bên trong Zalo hoặc Facebook nên không dùng được camera. Bấm dấu ⋯ ở góc màn hình, chọn mở bằng Safari hoặc Chrome.'
    : e.name === 'NotAllowedError' ? 'Chưa cho phép dùng camera. Vào cài đặt của trình duyệt cho trang này, bật Camera rồi bấm nút dưới.'
    : e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? 'Máy này không thấy camera. Có thể bấm nút ảnh ở góc trên để nhận diện từ ảnh có sẵn.'
    : e.name === 'KhongHoTro' ? 'Trình duyệt này không mở được camera. Hãy mở bằng Safari (iPhone) hoặc Chrome (Android, máy tính).'
    : e.name === 'NotReadableError' ? 'Camera đang bị app khác giữ. Đóng app đó rồi bấm nút dưới.' : 'Camera bị ngắt. Bấm nút dưới để mở lại.';
}
$('mayLai').onclick = moCamera;
$('bDoi').onclick = () => { cheDo = cheDo === 'environment' ? 'user' : 'environment'; moCamera(); };
let denTuDong = 0;
function datDen(bat, tay) { const t = dong && dong.getVideoTracks()[0]; $('bDen').setAttribute('aria-pressed', String(!!bat)); if (tay) denTuDong = -1; if (t && !$('bDen').hidden) t.applyConstraints({ advanced: [{ torch: !!bat }] }).catch(() => {}); }
$('bDen').onclick = () => datDen($('bDen').getAttribute('aria-pressed') !== 'true', true);
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (dong) tatCamera(); } else if (!$('chinh').hidden && !$('tSoi').hidden && !dong) moCamera(); });

/** Khung ngắm trên màn hình → toạ độ trong video (video phủ kín kiểu cover) */
function khungVideo() {
  const v = $('video'), a = $('may').getBoundingClientRect(), k = $('khungNgam').getBoundingClientRect(), vw = v.videoWidth, vh = v.videoHeight;
  const s = Math.max(a.width / vw, a.height / vh), ox = (a.width - vw * s) / 2, oy = (a.height - vh * s) / 2;
  let x = (k.left - a.left - ox) / s; const w = k.width / s, h = k.height / s, y = (k.top - a.top - oy) / s;
  if ($('may').classList.contains('guong')) x = vw - x - w;
  return { x: Math.max(0, Math.min(vw - w, x)), y: Math.max(0, Math.min(vh - h, y)), w: Math.min(w, vw), h: Math.min(h, vh) };
}

/* ---------- ảnh mẫu, thẻ món hàng ---------- */
/** trong: món bên trong hộp mà máy vừa thấy (một nhân vật, một con quay) thì hiện đúng hình món đó thay cho hình cả hộp */
function oAnh(sp, thuoc = {}, trong = null) {
  const o = E(thuoc.onclick ? 'button' : 'span', { class: 'anh', type: thuoc.onclick ? 'button' : null, ...thuoc });
  if (!trong && !sp.coAnh && sp.coTrong) trong = nd.monTrong(sp)[0];                 // mã chưa có ảnh riêng thì mượn hình một món bên trong
  if (!sp.coAnh && !trong) { o.textContent = 'Chưa có ảnh'; return o; }
  (trong ? nd.anhTrong(trong).catch(e => { trong = null; if (!sp.coAnh) throw e; return nd.anh(sp); }) : nd.anh(sp)).then(u => { o.replaceChildren(E('img', { src: u, alt: '', decoding: 'async' }), trong ? E('i', {}, trong.chua ? 'tham chiếu' : 'bên trong') : ''); }).catch(() => { o.textContent = 'Chưa tải được ảnh'; });
  return o;
}
const the = (sp, bam, soHop, pt, trong, chung) => E('button', { class: sp.chua ? 'the chua' : 'the', type: 'button', onclick: () => sp.chua ? moNgoai(sp, trong) : bam(sp) }, oAnh(sp, {}, trong), pt && E('em', {}, pt), E('b', {}, sp.ma), E('span', {}, sp.chua ? (trong && trong.ten ? trong.ten + ', ' : '') + sp.ten : soHop && sp.model ? 'Số trên hộp: ' + sp.model : trong && trong.ten && !chung ? trong.ten : sp.ngan || 'Chưa có tên'));
const nhan2 = sp => [sp.brand, sp.ip].filter(Boolean).join(', ') || sp.dm;

/* ---------- phiếu kết quả ---------- */
function veTrong() {
  if (dayMa) return veDay();
  if (hien.kieu === 'trong') return; hien = { kieu: 'trong' };
  if (quetMa) { $('phieu').replaceChildren(E('div', { class: 'trongRong' }, E('h2', {}, 'Đưa QR hoặc barcode vào khung'), E('p', { class: 'phu' }, 'Đọc được tem TOTY, mã vạch gốc trên hộp, vận đơn và mọi mã QR. Quét liên tục, không cần bấm.'))); return; }
  if (soiManh) { $('phieu').replaceChildren(E('div', { class: 'trongRong' }, E('h2', {}, 'Soi từng mảnh một'), E('p', { class: 'phu' }, 'Đặt mảnh lên nền trơn, mặt có hình hoặc chữ hướng lên. Càng nhiều mảnh càng chắc.'), !nd.loc && E('button', { class: 'nut', type: 'button', onclick: moLoc }, 'Chọn hãng hoặc dán mã chờ trả'))); return; }
  const cuoi = so[so.length - 1], sp = cuoi && nd.mon(cuoi.ma);
  $('phieu').replaceChildren(E('div', { class: 'trongRong' },
    E('h2', {}, 'Đưa món hàng vào khung'),
    E('p', { class: 'phu' }, 'Hộp, mô hình đã bóc hay tem đều nhận được. Giữ yên khoảng một giây.'),
    sp && E('button', { class: 'vua', type: 'button', onclick: () => moChiTiet(sp) }, oAnh(sp), E('span', {}, E('b', {}, sp.ma), 'vừa nhận: ' + sp.ten))));
}
/** Tên dòng hàng thấy được: { ip, brand, nguon } → chữ hiện trên phiếu */
const tenDong = dg => dg && (dg.ip || dg.brand) || '';
/** Chưa chốt được một mã: đưa các mã gần nhất, kèm tên hãng/IP nếu đã thấy */
/** Có gợi ý nhưng điểm thấp: ghi rõ là chưa chắc, để không ai tưởng máy đã nhận ra */
const chuaChac = x => x.tt === 'la' || (x.p < .35 && !x.coChu && !x.sinhDoi);
function veDoan(x) {
  const la = chuaChac(x), lau = x.lau > 8000, ng = x.ung[0] && x.ung[0].ngoai, dg = !ng && tenDong(x.dong) ? x.dong : null, khoa = [la, lau, tenDong(dg), dg && dg.nguon, ...x.ung.slice(0, 6).map((u, i) => u.ma + (!i && u.trong ? u.trong.k : ''))].join();
  if (hien.kieu === 'doan' && (hien.khoa === khoa || Date.now() - hien.luc < 700)) { hien.v = x.v; return; }
  hien = { kieu: 'doan', khoa, luc: Date.now(), ung: x.ung, v: x.v, anh: nd.chup(), dong: dg };
  const n = dg ? nd.soMaDong(dg) : 0, roi = x.ung[0] && x.ung[0].trong, chung = !!roi && x.ung.some((u, i) => i && u.trong && u.trong.k === roi.k), tua = ng ? 'Có vẻ ngoài phạm vi đang chọn' : x.ung[0].chua ? (la ? 'Chưa chắc, gần giống một mẫu chưa có mã' : 'Giống một mẫu TOTY chưa có mã') : x.sinhDoi ? (chung ? 'Nhiều mã có món này' : roi ? 'Nhiều mã giống nhau' : 'Nhiều mã giống nhau, xem số trên hộp') : dg ? (dg.nguon === 'chu' ? 'Trên hộp có tên ' : 'Giống dòng ') + tenDong(dg) : la ? 'Chưa chắc, gần giống nhất' : 'Có thể là một trong các mã này';
  const u0 = x.ung[0];
  if (u0.chua && !la && !ng && x.ung.every(u => u.chua)) {                    // đúng một mẫu chưa có mã: nói rõ là dòng gì, gần với mã nào
    const s = u0.sp; $('phieu').replaceChildren(E('div', { class: 'tem chua' }, oAnh(s, { onclick: () => moNgoai(s, u0.trong), 'aria-label': 'Xem dòng hàng này' }, u0.trong),
      E('div', {}, E('div', { class: 'ma' }, 'Chưa có mã TOTY'), E('div', { class: 'ten' }, (u0.trong && u0.trong.ten ? u0.trong.ten + ', ' : '') + s.ten), E('div', { class: 'cach' }, s.ghi || s.brand)),
      E('div', { class: 'hang' }, E('button', { class: 'nut', type: 'button', onclick: () => moNgoai(s, u0.trong) }, 'Xem dòng này'), E('button', { class: 'nut', type: 'button', onclick: moChon }, 'Mã khác')))); return;
  }
  $('phieu').replaceChildren(E('div', { class: 'doan' },
    E('p', {}, E('span', {}, tua), E('button', { class: 'lien', type: 'button', onclick: moChon }, n > 6 && !x.sinhDoi && (la || dg.nguon === 'chu') ? `Xem cả ${n} mã` : 'Mã khác')),
    E('div', { class: 'day' }, x.ung.slice(0, 6).map(u => the(u.sp, sp => chonDung(sp, 'chon'), x.sinhDoi && !roi, '', u.trong, chung))),
    lau && !x.sinhDoi && E('div', { class: 'phu' }, 'Không có? Bấm Mã khác, gõ mã để máy học.')));
}
/** Nhận ra chắc một món nhưng món đó nằm trong nhiều mã (con quay có trong gói một con lẫn gói hai con): báo là đã nhận ra, rồi mới hỏi mã */
let monGiu = { k: -1, dem: 0, luc: 0 };
function laMonChung(x) {
  const u0 = x.ung[0], t = u0 && u0.trong, k = t && !u0.chua && !u0.ngoai && x.tt === 'doan' && x.ung.some((u, i) => i && u.trong && u.trong.k === t.k) ? u0.sp.brand + '|' + (t.ten || t.k) : '', nay = Date.now();
  if (!k) return false; if (monGiu.k !== k || nay - monGiu.luc > 1500) monGiu = { k, dem: 0, luc: nay, chac: false };
  monGiu.luc = nay; if (x.p >= .9) monGiu.dem++; if (monGiu.dem < 2) return false;
  if (!monGiu.chac) { monGiu.chac = true; keu(false); if (caiDat.rung && navigator.vibrate) navigator.vibrate([30, 50, 30]); }
  return true;
}
function veMon(x) {
  const u0 = x.ung[0], t = u0.trong, ds = x.ung.filter(u => u.trong && !u.chua && (u.trong.k === t.k || (t.ten && u.trong.ten === t.ten))).sort((a, b) => a.sp.moi - b.sp.moi), khoa = 'mon' + monGiu.k + ds.map(u => u.ma).sort().join();
  if (hien.kieu === 'doan' && (hien.khoa === khoa || (hien.laMon === monGiu.k && Date.now() - hien.luc < 1500))) { hien.v = x.v; return; }
  const moi = hien.laMon !== monGiu.k; hien = { kieu: 'doan', khoa, laMon: monGiu.k, luc: Date.now(), ung: x.ung, v: x.v, anh: nd.chup() };
  $('phieu').replaceChildren(E('div', { class: 'tem nhieuMa' + (moi ? ' hien' : '') },
    oAnh(u0.sp, { onclick: () => moChiTiet(u0.sp), 'aria-label': 'Xem chi tiết món này' }, t),
    E('div', {}, E('div', { class: 'ma tenMon' }, t.ten || u0.sp.ngan), E('div', { class: 'cach' }, E('span', {}, E('b', {}, 'Đã nhận ra'), nhan2(u0.sp) && ' – ' + nhan2(u0.sp)), E('button', { class: 'lien', type: 'button', onclick: moChon }, 'Mã khác')), E('div', { class: 'phu' }, `Có trong ${ds.length} mã, bấm mã đúng:`)),
    E('div', { class: 'chonMa' }, ds.map(u => E('button', { class: 'nut', type: 'button', onclick: () => chonDung(u.sp, 'chon') }, E('b', {}, u.ma), E('span', {}, (u.sp.moi ? 'Mã chưa chốt. ' : '') + (u.sp.ngan || u.sp.ten)))))));
}
/* ---------- ba kiểu soi: 'mon' nguyên món, 'manh' vài mảnh, 'ma' chỉ đọc QR và barcode ---------- */
let soiManh = false, quetMa = false;
async function datKieu(k) {
  const cu = soiManh; soiManh = k === 'manh'; quetMa = k === 'ma'; if (k !== 'mon') dayMa = null;
  for (const [id, x] of [['cdMon', 'mon'], ['cdManh', 'manh'], ['cdMa', 'ma']]) $(id).setAttribute('aria-pressed', String(x === k));
  $('bLoc').hidden = quetMa; $('vienMa').classList.remove('hien'); $('khungNgam').dataset.tt = quetMa ? 'ma' : ''; dongCuoi = null; hien = { kieu: '' };
  if (nd.quetMa !== quetMa) nd.cheDoMa(quetMa);
  veTrong(); if (soiManh || cu) await nd.cheDoManh(soiManh);
}
$('cdMon').onclick = () => (soiManh || quetMa) && datKieu('mon');
$('cdManh').onclick = () => soiManh || datKieu('manh');
$('cdMa').onclick = () => quetMa || datKieu('ma');

/* ---------- soi vài mảnh ---------- */
/** Danh sách mã xếp theo xác suất cộng dồn từ các mảnh đã soi */
function veManh(x) {
  const n = x.manh.length; if (!n || !x.ung.length) return veTrong();
  const khoa = n + x.ung.slice(0, 6).map(u => u.ma + Math.round(u.p * 100)).join(); if (hien.kieu === 'manh' && hien.khoa === khoa) return;
  hien = { kieu: 'manh', khoa, ung: x.ung, manh: x.manh.slice() };
  $('phieu').replaceChildren(E('div', { class: 'doan' },
    E('p', {}, E('span', {}, `Đã soi ${n} góc, ` + (x.ung[0].ngoai ? 'có vẻ ngoài phạm vi đang chọn' : x.ung[0].p >= .8 ? 'khá chắc' : n < 5 ? 'soi thêm cho chắc' : 'chưa chắc')), E('span', { class: 'hai' }, E('button', { class: 'lien', type: 'button', onclick: moChon }, 'Mã khác'), E('button', { class: 'lien', type: 'button', onclick: () => datKieu('manh') }, 'Làm lại'))),
    E('div', { class: 'day' }, x.ung.slice(0, 6).map(u => the(u.sp, sp => chonDung(sp, 'chon'), false, u.p >= .01 ? Math.round(u.p * 100) + '%' : '')))));
}
nd.addEventListener('manh', () => { keu(true); if (caiDat.rung && navigator.vibrate) navigator.vibrate(25); $('khungNgam').classList.add('chop'); setTimeout(() => $('khungNgam').classList.remove('chop'), 260); });

function veGiu(g) {
  if (hien.kieu === 'giu' && hien.i === g.i && hien.nguon === g.nguon) return;
  const moi = !(hien.kieu === 'giu' && hien.i === g.i); hien = { kieu: 'giu', i: g.i, nguon: g.nguon, ung: g.ung || [], v: g.v, anh: g.anh };
  const sp = g.sp, cach = g.nguon === 'vach' ? 'Đọc từ mã vạch' : g.nguon === 'chon' ? 'Đã chọn tay' : g.nguon === 'gemini' ? 'Gemini gợi ý, đã chọn' : (g.nguon === 'chu' ? 'Nhận bằng hình và chữ trên hộp, chắc ' : 'Nhận bằng hình, chắc ') + Math.min(99, Math.floor(g.p * 100)) + '%';
  $('phieu').replaceChildren(E('div', { class: 'tem' + (moi ? ' hien' : '') },
    oAnh(sp, { onclick: () => moChiTiet(sp), 'aria-label': 'Xem chi tiết ' + sp.ma }, g.trong),
    E('div', {}, E('div', { class: 'ma' }, sp.ma), E('div', { class: 'ten' }, g.trong && g.trong.ten ? g.trong.ten + ', trong ' : '', sp.ten || 'Chưa có tên'), E('div', { class: 'cach' }, E('b', {}, cach), nhan2(sp) ? ' ' : '', nhan2(sp) && '– ' + nhan2(sp))),
    g.nguon === 'chon' || g.nguon === 'gemini'
      ? E('div', { class: 'hang' }, E('button', { class: 'nut chinh', type: 'button', onclick: tiep }, 'Soi món tiếp'), E('button', { class: 'nut', type: 'button', onclick: moChon }, 'Đổi mã'))
      : E('div', { class: 'hang' }, E('button', { class: 'nut dung', type: 'button', onclick: () => chonDung(sp, 'dung') }, 'Đúng'), E('button', { class: 'nut', type: 'button', onclick: moChon }, 'Sai mã'))));
}
/* ---------- quét mã: QR và barcode ---------- */
let soMa = nho.doc('soMa', []), vienHen = 0;      // soMa: các mã đã đọc không phải hàng trong danh mục { t, f, k, luc, n }
const TEN_MA = { EAN13: 'EAN-13', EAN8: 'EAN-8', UPCA: 'UPC-A', UPCE: 'UPC-E', CODE128: 'Code 128', CODE39: 'Code 39', CODE93: 'Code 93', DATAMATRIX: 'Data Matrix', QRCODE: '', MICROQRCODE: '', RMQRCODE: '' };
const tenMa = x => { const f = String(x.f).replace(/[^A-Z0-9]/gi, '').toUpperCase(), t = f in TEN_MA ? TEN_MA[f] : x.f; return /QR/.test(f) ? 'Mã QR' : x.hai || /MATRIX|AZTEC|PDF/.test(f) ? 'Mã ' + t : 'Barcode ' + t; };
/** Vẽ khung xanh quanh mã đang đọc: toạ độ trong video → trên màn hình */
function veVien(goc) {
  if (!goc) return; const v = $('video'), a = $('may').getBoundingClientRect(), s = Math.max(a.width / v.videoWidth, a.height / v.videoHeight), ox = (a.width - v.videoWidth * s) / 2, oy = (a.height - v.videoHeight * s) / 2, g = $('may').classList.contains('guong');
  $('vienMa').firstElementChild.setAttribute('points', goc.map(([x, y]) => { const X = x * s + ox; return (g ? a.width - X : X).toFixed(1) + ',' + (y * s + oy).toFixed(1); }).join(' '));
  $('vienMa').classList.add('hien'); clearTimeout(vienHen); vienHen = setTimeout(() => $('vienMa').classList.remove('hien'), 260);
}
const chepChu = t => navigator.clipboard.writeText(t).then(() => bao('Đã chép')).catch(() => bao('Máy không cho chép, giữ vào chữ để chọn'));
/** Nút dùng được với một mã không phải hàng trong danh mục */
const nutMa = x => E('div', { class: 'hang' }, x.link && E('a', { class: 'nut chinh', href: x.link, target: '_blank', rel: 'noopener noreferrer' }, 'Mở link'), E('button', { class: 'nut', type: 'button', onclick: () => chepChu(x.t) }, 'Chép'), !x.hai && x.kieu !== 'vandon' && x.k !== 'vandon' && E('button', { class: 'nut', type: 'button', onclick: () => ganMa(x) }, 'Gán cho mã hàng'));
const noiDung = t => E('div', { class: 'noiDung' + (t.length > 70 ? ' dai' : t.length > 22 ? ' vua1' : '') }, t);
function veMa(x) {
  hien = { kieu: 'ma' };
  if (x.kieu === 'rieng') { $('phieu').replaceChildren(E('div', { class: 'trongRong' }, E('h2', {}, 'Đây là mã cài app'), E('p', { class: 'phu' }, 'Bên trong có khóa riêng nên không hiện ra và không lưu lại. Dùng camera điện thoại quét mã này để mở app.'))); return; }
  if (x.sp) {
    const sp = x.sp, n = (gop().find(g => g.ma === sp.ma) || { sl: 0 }).sl;
    $('phieu').replaceChildren(E('div', { class: 'tem hien' }, oAnh(sp, { onclick: () => moChiTiet(sp), 'aria-label': 'Xem chi tiết ' + sp.ma }),
      E('div', {}, E('div', { class: 'ma' }, sp.ma), E('div', { class: 'ten' }, sp.ten || 'Chưa có tên'), E('div', { class: 'cach' }, E('b', {}, n ? 'Đã ghi ' + n + ' món' : 'Đã bỏ ra'), ' – ' + tenMa(x))),
      E('div', { class: 'hang' }, n > 0 && E('button', { class: 'nut', type: 'button', onclick: () => { doiSl(sp.ma, -1); veMa(x); } }, 'Bớt 1'), E('button', { class: 'nut', type: 'button', onclick: () => moChiTiet(sp) }, 'Xem chi tiết')))); return;
  }
  const host = x.link ? new URL(x.link).hostname.replace(/^www\./, '') : '';
  $('phieu').replaceChildren(E('div', { class: 'maDoc hien' }, E('p', { class: 'loai' }, E('b', {}, tenMa(x)), host ? 'Link tới ' + host : x.kieu === 'vandon' ? 'Có vẻ là mã vận đơn' : x.hai ? 'Không phải hàng trong danh mục' : 'Chưa có trong danh mục'), noiDung(x.t), nutMa(x)));
}
nd.addEventListener('ma', e => {
  const x = e.detail; if (dayMa) return; if (x.sp) ghiSo(x.sp.ma, 'vach');
  else if (x.kieu !== 'rieng') { const cu = soMa.find(y => y.t === x.t); if (cu) { cu.n++; cu.luc = x.luc; } else soMa.push({ t: x.t, f: x.f, hai: x.hai, link: x.link, k: x.kieu, luc: x.luc, n: 1 }); if (soMa.length > 2000) soMa = soMa.slice(-2000); luuMa(); }
  keu(true); if (caiDat.rung && navigator.vibrate) navigator.vibrate(x.sp ? 40 : [25, 40, 25]); $('khungNgam').classList.add('chop'); setTimeout(() => $('khungNgam').classList.remove('chop'), 260); veMa(x);
});
/** Mã vạch lạ trên hộp: chọn đúng món một lần, từ đó quét là ra */
function ganMa(x) {
  const gan = gop().slice(0, 12).map(g => nd.mon(g.ma)).filter(Boolean), kq = E('div', { class: 'luoi' }), o = E('input', { type: 'text', placeholder: 'Gõ mã, tên hoặc số model', 'aria-label': 'Tìm món hàng', autocomplete: 'off', autocapitalize: 'characters' });
  const chon = async sp => { await nd.hocVach(x.t, sp.ma); soMa = soMa.filter(y => y.t !== x.t); luuMa(); ghiSo(sp.ma, 'vach'); dongHop(); bao('Từ giờ quét mã này là ra ' + sp.ma); if (quetMa && !$('tSoi').hidden) veMa({ ...x, sp, kieu: 'hang' }); };
  const ve = () => { const q = o.value.trim(), ds = q ? nd.tim(q, 60) : gan; kq.replaceChildren(...ds.map(sp => the(sp, chon)), ds.length ? '' : E('p', { class: 'phu' }, q ? 'Không thấy mã nào khớp. Thử gõ ít chữ hơn.' : 'Gõ mã hoặc tên món đang cầm trên tay.')); };
  o.addEventListener('input', ve); ve(); moHop('Mã vạch này của món nào?', E('p', { class: 'phu' }, x.t), o, kq);
}
function luuMa() { nho.ghi('soMa', soMa); veSoMa(); }
function veSoMa() {
  if ($('tSo').hidden) return; if (!soMa.length) { $('maDs').replaceChildren(); return; }
  const ds = [...soMa].sort((a, b) => b.luc - a.luc), xem = x => moHop(tenMa(x), noiDung(x.t), nutMa(x), E('button', { class: 'nut nhe', type: 'button', onclick: () => { soMa = soMa.filter(y => y !== x); luuMa(); dongHop(); } }, 'Xóa khỏi danh sách'));
  $('maDs').replaceChildren(E('h3', {}, 'Mã khác đã quét'), ...ds.slice(0, 200).map(x => E('button', { class: 'dongMa', type: 'button', onclick: () => xem(x) }, E('b', {}, x.t), E('small', {}, [tenMa(x), x.n > 1 ? x.n + ' lần' : '', new Date(x.luc).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })].filter(Boolean).join(', ')))),
    E('div', { class: 'hang' }, E('button', { class: 'nut', type: 'button', onclick: () => navigator.clipboard.writeText([['Nội dung', 'Loại', 'Số lần', 'Lần cuối'], ...ds.map(x => [x.t.replace(/\s+/g, ' '), tenMa(x), x.n, new Date(x.luc).toLocaleString('vi-VN')])].map(r => r.join('\t')).join('\n')).then(() => bao('Đã chép, dán thẳng vào Google Sheet được')).catch(() => bao('Máy không cho chép')) }, 'Chép các mã này'), E('button', { class: 'nut nhe', type: 'button', onclick: () => moHop('Xóa hết mã khác đã quét?', E('p', {}, 'Danh sách hàng đã nhận vẫn giữ nguyên.'), E('div', { class: 'hang' }, E('button', { class: 'nut', type: 'button', onclick: dongHop }, 'Giữ lại'), E('button', { class: 'nut nhe', type: 'button', onclick: () => { soMa = []; luuMa(); dongHop(); } }, 'Xóa hết'))) }, 'Xóa hết')));
}

function tiep() { if (soiManh) return datKieu('manh'); nd.boQua(); hien = { kieu: '' }; veTrong(); }

let nhacTruoc = '', nhacLuc = 0;
function nhac(s) { if (s === nhacTruoc || (Date.now() - nhacLuc < 600 && s)) return; nhacTruoc = s; nhacLuc = Date.now(); $('nhac').textContent = s; }
nd.addEventListener('trangthai', e => {
  const x = xLuc = e.detail; $('khungNgam').dataset.tt = x.tt; if (x.mon < .3) cuoiGiu.roi = true;
  if (x.ms) tocDo = tocDo ? tocDo * .9 + x.ms * .1 : x.ms;
  if (caiDat.den && x.toi && denTuDong >= 0 && !$('bDen').hidden && $('bDen').getAttribute('aria-pressed') !== 'true') { if (++denTuDong > 6) { datDen(true); denTuDong = 0; } }
  if (dayMa) { nhac(x.d && x.d.dong > 34 ? 'Giữ yên máy' : ''); return; }
  if (giuTay) return;
  if (x.tt === 'ma') { veVien(x.goc); if (x.goc) lanCuoi = Date.now(); nhac(x.toi ? 'Tối quá, bật đèn hoặc ra chỗ sáng' : x.goc ? '' : Date.now() - lanCuoi > 7000 ? 'Đưa mã gần hơn, giữ thẳng và yên' : 'Đưa QR hoặc barcode vào khung'); if (!['ma', 'trong'].includes(hien.kieu)) veTrong(); return; }
  if (x.tt === 'manh') { nhac(x.toi ? 'Tối quá, bật đèn hoặc ra chỗ sáng' : x.doc ? 'Đang đọc chữ trên mảnh' : x.trung ? 'Đổi mảnh khác hoặc xoay mặt khác' : x.d.dong > 26 ? 'Giữ yên' : 'Đưa một mảnh vào khung'); if (x.manh.length) veManh(x); else veTrong(); return; }
  if (x.tt === 'giu') { nhac(''); veGiu(x.giu); cuoiGiu = { ma: x.giu.ma, luc: Date.now() }; }
  else if (laMonChung(x)) { $('khungNgam').dataset.tt = 'giu'; nhac(x.toi ? 'Tối quá, bật đèn hoặc ra chỗ sáng' : 'Đã nhận ra'); veMon(x); lanCuoi = Date.now(); }
  else if (x.tt === 'doan' || x.tt === 'la') { nhac(x.toi ? 'Tối quá, bật đèn hoặc ra chỗ sáng' : x.d.dong > 34 ? 'Giữ yên' : x.doc ? 'Đang đọc chữ trên hộp' : chuaChac(x) ? (x.mon >= .4 ? 'Chưa nhận ra, thử xoay mặt khác' : 'Đưa món hàng gần hơn') : 'Đang nhận'); veDoan(x); lanCuoi = Date.now(); }
  else { nhac(x.toi ? 'Tối quá, bật đèn hoặc ra chỗ sáng' : x.mon >= .4 ? 'Giữ yên một chút' : 'Đưa món hàng vào khung'); if (hien.kieu !== 'doan' || Date.now() - lanCuoi > 900) veTrong(); }
});
let cuoiGiu = { ma: '', luc: 0 }, lanCuoi = 0, tocDo = 0, giuTay = false, dongCuoi = null;
nd.addEventListener('nhan', e => {
  const n = e.detail; if (dayMa || giuTay || quetMa) return;      // đang quét mã thì sự kiện 'ma' lo phần ghi sổ
  if (n.ma === cuoiGiu.ma && !cuoiGiu.roi && Date.now() - cuoiGiu.luc < 2500) return;          // món cũ vừa lệch khung rồi quay lại, không ghi hai lần; khung đã trống hẳn thì là món khác cùng mã
  dongCuoi = ghiSo(n.ma, n.nguon); keu(n.nguon === 'vach'); if (caiDat.rung && navigator.vibrate) navigator.vibrate(n.nguon === 'vach' ? 40 : [30, 50, 30]);
});
nd.addEventListener('vachla', e => bao('Mã vạch ' + e.detail + ' không có trong danh mục, đang nhận bằng hình'));

/** Người dùng xác nhận mã đúng: ghi sổ và cho máy nhớ luôn góc nhìn này */
async function chonDung(sp, nguon) {
  if (hien.kieu === 'manh') {
    const ds = hien.manh; dongHop(); dongCuoi = ghiSo(sp.ma, nguon); so[so.length - 1].ok = 1; luuSo(); giuTay = true; hien = { kieu: '' }; veGiu({ i: sp.i, sp, nguon, p: 1 });
    for (const m of ds) await nd.day(sp.ma, m.v, m.anh, true).catch(() => {});
    bao(`Đã ghi ${sp.ma}, máy nhớ ${ds.length} mảnh này`); setTimeout(() => { giuTay = false; if (soiManh) datKieu('manh'); }, 1800); return;
  }
  const { v, anh } = hien; dongHop();
  const x = dongCuoi && so.find(y => y.id === dongCuoi);
  if (nguon === 'dung' && x && x.ma === sp.ma) x.ok = 1;
  else if (x && !x.ok && hien.kieu === 'giu') { x.ma = sp.ma; x.ok = 1; x.nguon = nguon; }      // sửa dòng vừa ghi nhầm
  else { dongCuoi = ghiSo(sp.ma, nguon); so[so.length - 1].ok = 1; }
  luuSo();
  try { const r = v ? await nd.day(sp.ma, v, anh) : { thuoc: true }; bao(`Đã ghi ${sp.ma}` + (r.vach ? ', máy học luôn mã vạch trên hộp' : r.thuoc ? '' : ', lần sau máy nhận chắc hơn')); } catch (e) { bao('Đã ghi ' + sp.ma); }
  if (nguon === 'dung') { hien = { kieu: '' }; veGiu({ i: sp.i, sp, nguon: 'chon', p: 1 }); giuTay = true; setTimeout(() => { giuTay = false; }, 900); return; }
  giuTay = true; hien = { kieu: '' }; veGiu({ i: sp.i, sp, nguon, p: 1 }); $('khungNgam').dataset.tt = 'giu'; nhac('');
  setTimeout(() => { giuTay = false; nd.boQua(); }, 2200);
}

/* ---------- báo sai ---------- */
let xLuc = null;      // trạng thái gần nhất của bộ nhận diện
/** Một tấm ảnh gồm đúng khung camera đang thấy và số liệu máy tính ra, để người sửa app biết vì sao sai. Ảnh chỉ rời máy khi người dùng bấm Gửi. */
function tamBaoSai() {
  const v = $('video'), x = xLuc; if (!v.videoWidth || !x || !nd.pb) return null;
  const k = khungVideo(), m = .14 * k.w, X = Math.max(0, k.x - m), Y = Math.max(0, k.y - m), w = Math.min(v.videoWidth - X, k.w + 2 * m), h = Math.min(v.videoHeight - Y, k.h + 2 * m), W = 900, H = Math.round(W * h / w), t = W / w, so2 = (n, c = 2) => n == null ? '-' : (+n).toFixed(c), z = x.d || {};
  const dong2 = [`Dữ liệu ${nd.pb.ban}, vỏ ${dkSw && dkSw.waiting ? 'đang chờ thay' : 'mới nhất'}, ${new Date().toLocaleString('vi-VN')}`, `Kiểu ${soiManh ? 'vài mảnh' : quetMa ? 'quét mã' : 'nguyên món'}, phạm vi ${$('bLoc').textContent}`,
    `Trạng thái ${x.tt}, chắc ${so2(x.p)}, điểm ${so2(x.s1)} và ${so2(x.s2)}, có món ${so2(x.mon)}, sáng ${so2(z.sang, 0)}, động ${so2(z.dong, 0)}`,
    ...(x.ung || []).slice(0, 6).map((u, i) => `${i + 1}. ${u.ma} ${so2(u.diem)} ${(u.trong && u.trong.ten) || u.sp.ngan || u.sp.ten || ''}`.slice(0, 62)),
    `Camera ${v.videoWidth}x${v.videoHeight}, khung ${Math.round(k.w)}, ${nd.may || 'cpu'} ${Math.round(tocDo)} ms, món rời ${nd.trong.length}${nd.loiTrong ? ' (' + nd.loiTrong + ')' : ''}`, navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 74)];
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W; c.height = H + 24 + 36 * dong2.length; g.fillStyle = '#fff'; g.fillRect(0, 0, W, c.height); g.drawImage(v, X, Y, w, h, 0, 0, W, H);
  g.strokeStyle = '#f28c00'; g.lineWidth = 4; g.strokeRect((k.x - X) * t, (k.y - Y) * t, k.w * t, k.h * t); g.fillStyle = '#0c2340'; g.font = '600 24px system-ui, sans-serif'; dong2.forEach((d, i) => g.fillText(d, 18, H + 36 + 36 * i, W - 36)); return c;
}
async function guiBaoSai(c) {
  const f = new File([await new Promise(r => c.toBlob(r, 'image/jpeg', .88))], 'toty-bao-sai-' + ngayTen() + '.jpg', { type: 'image/jpeg' });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = E('a', { href: URL.createObjectURL(f), download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); bao('Đã lưu ảnh báo sai vào máy');
}
function moBaoSai(c) { if (!c) return bao('Mở camera, soi món hàng rồi bấm lại'); c.className = 'toAnh'; moHop('Báo app nhận sai', E('p', { class: 'phu' }, 'Gửi tấm này cho người sửa app. Trong ảnh có khung camera và số liệu máy đang tính, không có mã truy cập.'), E('span', { class: 'anh toAnh' }, c), E('button', { class: 'nut chinh', type: 'button', onclick: () => guiBaoSai(c) }, 'Gửi ảnh này')); }

/* ---------- chọn mã khác ---------- */
async function moChon() {
  const tam = tamBaoSai();
  const ung = (hien.ung || []).map(u => u.sp).filter(s => !s.chua), dg = hien.dong; let ds0 = ung;
  if (dg) { const ca = await nd.xepDong(dg, 500).catch(() => []), co = new Set(ung.map(s => s.i)); if (ca.length) ds0 = [...ung.filter(s => dg.ip ? s.ip === dg.ip : s.brand === dg.brand), ...ca.filter(s => !co.has(s.i))]; }
  const kq = E('div', { class: 'luoi' }), o = E('input', { type: 'text', placeholder: 'Gõ mã, tên hoặc số model', 'aria-label': 'Tìm mã đúng', autocomplete: 'off', autocapitalize: 'characters' });
  const thay = new Map((hien.ung || []).filter(u => u.trong && !u.chua).map(u => [u.sp.i, u.trong]));      // mã nào vừa khớp với một món bên trong thì hiện đúng hình món đó
  const goi = gemini(); let toi = 60;
  const ve = () => {
    const q = o.value.trim(), ds = q ? nd.tim(q, 60) : ds0, cat = q ? ds : ds.slice(0, toi);
    kq.replaceChildren(...cat.map(sp => the(sp, s => chonDung(s, 'chon'), false, '', thay.get(sp.i) || null, true)), ds.length ? '' : E('p', { class: 'phu' }, q ? 'Không thấy mã nào khớp. Thử gõ ít chữ hơn.' : 'Gõ vài chữ trên hộp hoặc tên nhân vật để tìm.'), cat.length < ds.length ? E('button', { class: 'nut', type: 'button', onclick: () => { toi += 90; ve(); } }, `Hiện thêm (còn ${ds.length - cat.length})`) : '');
  };
  o.addEventListener('input', ve); ve();
  moHop(dg ? 'Chọn mã ' + tenDong(dg) : 'Chọn mã đúng', o, goi && E('button', { class: 'nut', type: 'button', onclick: ev => hoiGemini(ev.target, kq) }, 'Nhờ Gemini đọc hình này'), kq, tam && E('button', { class: 'nut nhe', type: 'button', onclick: () => moBaoSai(tam) }, 'App nhận sai? Gửi ảnh báo lỗi'));
}

/* ---------- chỉ tìm trong một hãng, một dòng hoặc một danh sách mã ---------- */
let dsLoc = null;
function moLoc() {
  if (!dsLoc) { const m = new Map(); for (const s of nd.sp) for (const k of ['ip', 'brand']) if (s[k]) { const kk = k + ':' + s[k]; m.set(kk, (m.get(kk) || 0) + 1); } dsLoc = [...m].map(([k, n]) => ({ khoa: k.slice(0, k.indexOf(':')), ten: k.slice(k.indexOf(':') + 1), n })).sort((a, b) => b.n - a.n); }
  const la = nd.loc, kq = E('div', { class: 'dsLoc' }), o = E('input', { type: 'text', placeholder: 'Tìm tên hãng hoặc dòng', 'aria-label': 'Tìm hãng', autocomplete: 'off' }), bo = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const chon = async (k, t) => { dongHop(); await nd.datLoc(k, t); $('bLoc').textContent = !k ? 'Mọi hãng' : k === 'ma' ? t.length + ' mã chờ trả' : t; $('bLoc').classList.toggle('bat', !!k); hien = { kieu: '' }; veTrong(); };
  const ve = () => { const q = bo(o.value.trim()), ds = dsLoc.filter(x => !q || bo(x.ten).includes(q)); kq.replaceChildren(...(q ? [] : [E('button', { type: 'button', 'aria-pressed': String(!la), onclick: () => chon() }, 'Mọi hãng', E('small', {}, nd.sp.length + ' mã'))]), ...ds.map(x => E('button', { type: 'button', 'aria-pressed': String(!!la && la.khoa === x.khoa && la.ten === x.ten), onclick: () => chon(x.khoa, x.ten) }, x.ten, E('small', {}, `${x.khoa === 'ip' ? 'dòng' : 'hãng'}, ${x.n} mã`)))); };
  // danh sách mã dán từ Sheet: nhận cả mã TOTY lẫn barcode, chữ khác trong ô thì bỏ qua
  const dan = E('textarea', { rows: 3, placeholder: 'Dán cột mã từ Sheet vào đây', 'aria-label': 'Danh sách mã chờ trả', spellcheck: 'false', autocapitalize: 'characters' }), nut = E('button', { class: 'nut', type: 'button', onclick: () => { const ds = docDan(); nho.ghi('dsMa', ds.join(' ')); chon('ma', ds); } });
  const docDan = () => [...new Set((dan.value.toUpperCase().match(/[A-Z0-9]+/g) || []).map(t => nd.mon(t) || nd.timVach(t)).filter(Boolean).map(s => s.ma))], veDan = () => { const n = docDan().length; nut.disabled = !n; nut.textContent = n ? `Chỉ tìm trong ${n} mã này` : 'Chưa thấy mã nào'; };
  dan.value = nho.doc('dsMa', ''); dan.addEventListener('input', veDan); veDan(); o.addEventListener('input', ve); ve();
  moHop('Chỉ tìm trong', E('p', { class: 'phu' }, 'Càng ít mã phải so thì càng dễ trúng. Hàng mất hộp hoặc chỉ còn vài mảnh thì nên chọn trước.'),
    E('details', { class: 'dan', open: !!la && la.khoa === 'ma' }, E('summary', {}, 'Danh sách đơn đang chờ trả'), dan, nut), o, kq);
}
$('bLoc').onclick = moLoc;

/* ---------- Gemini (chỉ hiện khi máy đã cài Link và Khoá nhận diện ở trang thử tem) ---------- */
function gemini() { try { const u = localStorage.getItem('toty_nd_url'), k = localStorage.getItem('toty_nd_key'); return u && k ? { u, k } : null; } catch (e) { return null; } }
async function hoiGemini(nut, kq) {
  const g = gemini(), v = $('video'); if (!g) return; if (!v.videoWidth) return bao('Mở camera rồi thử lại');
  nut.disabled = true; nut.textContent = 'Gemini đang xem hình';
  try {
    const k = khungVideo(), c = document.createElement('canvas'), s = Math.min(1, 1024 / k.w); c.width = k.w * s; c.height = k.h * s; c.getContext('2d').drawImage(v, k.x, k.y, k.w, k.h, 0, 0, c.width, c.height);
    const r = await fetch(g.u, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ a: 'nhandien', k: g.k, mime: 'image/jpeg', img: c.toDataURL('image/jpeg', .85) }) }).then(x => x.json());
    if (r.error) throw new Error(r.error);
    const ds = (r.cands || []).map(x => nd.mon(x.sku)).filter(Boolean);
    kq.replaceChildren(...ds.map(sp => the(sp, s2 => chonDung(s2, 'gemini'))), ds.length ? '' : E('p', { class: 'phu' }, 'Gemini cũng chưa nhận ra. Gõ tên để tìm.'));
    nut.textContent = 'Hỏi lại Gemini';
  } catch (e) { nut.textContent = 'Nhờ Gemini đọc hình này'; bao('Gemini chưa trả lời được: ' + e.message); }
  nut.disabled = false;
}

/* ---------- dạy máy ---------- */
function batDay(sp) { if (soiManh || quetMa) datKieu('mon'); dayMa = sp; dongHop(); chuyen('tSoi'); nd.boQua(); hien = { kieu: '' }; veDay(); }
function veDay() {
  const sp = dayMa, n = nd.daDay.filter(x => x.ma === sp.ma).length; hien = { kieu: 'day' };
  $('phieu').replaceChildren(E('div', { class: 'tem' }, oAnh(sp),
    E('div', {}, E('div', { class: 'ma' }, sp.ma), E('div', { class: 'ten' }, 'Đưa món này vào khung, lưu 4–5 góc: mặt trước, bên hông, phía sau, hàng đã bóc.'), E('div', { class: 'cach' }, E('b', {}, 'Đã lưu ' + n + ' góc'))),
    E('div', { class: 'hang' }, E('button', { class: 'nut dung', type: 'button', onclick: async () => { try { const r = await nd.day(sp.ma); if (r.thuoc) bao('Góc này máy đã thuộc, xoay sang góc khác'); else keu(true); veDay(); } catch (e) { bao('Chưa lưu được: ' + e.message); } } }, 'Lưu góc này'),
      E('button', { class: 'nut', type: 'button', onclick: () => { dayMa = null; hien = { kieu: '' }; nd.boQua(); veTrong(); } }, 'Xong'))));
}

/* ---------- chi tiết ---------- */
function moChiTiet(sp) {
  const n = nd.daDay.filter(x => x.ma === sp.ma).length, hoc = [...nd.vachHoc].filter(x => x[1] === sp.ma).map(x => x[0]).join(', ');
  const d = [['Mã', sp.ma], ['Barcode tem', sp.vach], ['Mã vạch gốc', hoc], ['Model hãng', sp.model], ['Brand', sp.brand], ['IP', sp.ip], ['Danh mục', sp.dm], ['Tình trạng', sp.moi ? 'Chưa chốt (TBC)' : '']].filter(x => x[1]);
  moHop(sp.ma, oAnhTo(sp), E('p', { style: 'font-weight:600' }, sp.ten || 'Chưa có tên'), E('dl', {}, d.flatMap(([a, b]) => [E('dt', {}, a), E('dd', {}, b)])),
    oTrong(sp),
    E('button', { class: 'nut chinh', type: 'button', onclick: () => batDay(sp) }, sp.coAnh || sp.coTrong ? 'Dạy máy nhận món này rõ hơn' : 'Chưa có ảnh mẫu, dạy máy bằng camera'),
    (n > 0 || hoc) && E('button', { class: 'nut nhe', type: 'button', onclick: async () => { await nd.quen(sp.ma); bao('Đã xóa phần đã dạy của ' + sp.ma); dongHop(); } }, 'Xóa phần đã dạy của mã này'));
}
/** Mẫu cùng dòng với hàng TOTY đang bán nhưng danh mục chưa có mã: cho biết là dòng gì, gần với mã nào */
function moNgoai(sp, trong) {
  const d = [['Dòng hàng', sp.ten], ['Hãng', sp.brand], ['IP', sp.ip], ['Ghi chú', sp.ghi]].filter(x => x[1]), tim = sp.ip || sp.brand;
  moHop('Chưa có mã TOTY', oAnhTo(sp, trong), trong && trong.ten && E('p', { style: 'font-weight:600' }, trong.ten),
    E('p', { class: 'phu' }, 'Danh mục chưa có mã cho mẫu này. App giữ sẵn hình từ nguồn Trung Quốc để nhận ra khi gặp, không tính vào sổ đã nhận.'),
    E('dl', {}, d.flatMap(([a, b]) => [E('dt', {}, a), E('dd', {}, b)])), oTrong(sp),
    nd.tim(tim, 1).length > 0 && E('button', { class: 'nut', type: 'button', onclick: () => { dongHop(); $('q').value = tim; chuyen('tTra'); } }, 'Xem các mã ' + tim + ' đang có'));
}
/** Danh sách mọi dòng chưa có mã */
const moDsNgoai = () => { const ds = nd.timNgoai(); moHop('Mẫu chưa có mã TOTY', E('p', { class: 'phu' }, `${ds.length} dòng hàng cùng hãng hoặc cùng nhân vật với hàng đang bán. Khi soi trúng, app báo là chưa có mã thay vì đoán nhầm sang mã khác.`), E('div', { class: 'luoi' }, ds.map(d => the(d, moNgoai)))); };
/** Các món bên trong của một mã: nhân vật của hộp mù, từng con quay… (máy nhận được khi cầm rời) */
function oTrong(sp) {
  const ds = nd.monTrong(sp); if (!ds.length) return ''; let toi = 12; const o = E('div', { class: 'luoi nho' });
  const ve = () => o.replaceChildren(...ds.slice(0, toi).map(x => E('div', { class: 'mon' }, oAnh(sp, {}, x), x.ten || x.tc ? E('span', {}, [x.ten, x.tc && '(tham chiếu)'].filter(Boolean).join(' ')) : '')), ds.length > toi ? E('button', { class: 'nut', type: 'button', onclick: () => { toi = ds.length; ve(); } }, `Hiện cả ${ds.length} hình`) : ''); ve();
  return E('div', { class: 'muc' }, E('h3', {}, 'Bên trong có'), E('p', { class: 'phu' }, 'Hình từng món cầm rời mà máy đã học.' + (ds.some(x => x.tc) ? ' Hình ghi "tham chiếu" lấy từ nguồn Trung Quốc hoặc web, bản bán ở Việt Nam có thể khác đôi chút.' : '')), o);
}
const oAnhTo = (sp, trong = null) => { const o = oAnh(sp, {}, trong); o.classList.add('toAnh'); return o; };

/* ---------- sổ đã nhận ---------- */
function ghiSo(ma, nguon) { const id = Date.now() + '-' + Math.random().toString(36).slice(2, 6); so.push({ id, ma, luc: Date.now(), nguon, sl: 1 }); if (so.length > 5000) so = so.slice(-5000); luuSo(); return id; }
function luuSo() { nho.ghi('so', so); veSo(); }
const gop = () => { const m = new Map(); so.forEach(x => { const g = m.get(x.ma) || { ma: x.ma, sl: 0, luc: 0 }; g.sl += x.sl; g.luc = Math.max(g.luc, x.luc); m.set(x.ma, g); }); return [...m.values()].sort((a, b) => b.luc - a.luc); };
function doiSl(ma, d) {
  if (d > 0) ghiSo(ma, 'tay');
  else { for (let i = so.length - 1; i >= 0; i--) if (so[i].ma === ma) { so.splice(i, 1); break; } luuSo(); }
}
function veSo() {
  const g = gop(), tong = g.reduce((a, x) => a + x.sl, 0); $('soDem').hidden = !tong; $('soDem').textContent = tong;
  $('soTom').textContent = tong ? `${tong} món, ${g.length} mã` : ''; $('soNut').hidden = !tong;
  veSoMa(); if ($('tSo').hidden) return;
  $('soDs').replaceChildren(...(g.length ? g.map(x => {
    const sp = nd.mon(x.ma) || { ma: x.ma, ten: 'Mã không còn trong danh mục', coAnh: false };
    return E('div', { class: 'dong' }, oAnh(sp, sp.i != null ? { onclick: () => moChiTiet(sp), 'aria-label': 'Xem ' + sp.ma } : {}), E('div', {}, E('b', {}, sp.ma), E('div', { class: 'ten' }, sp.ten), E('small', {}, new Date(x.luc).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }))),
      E('div', { class: 'sl' }, E('button', { type: 'button', 'aria-label': 'Bớt 1 ' + sp.ma, onclick: () => doiSl(x.ma, -1) }, '−'), E('span', {}, x.sl), E('button', { type: 'button', 'aria-label': 'Thêm 1 ' + sp.ma, onclick: () => doiSl(x.ma, 1) }, '+')));
  }) : [E('p', { class: 'rong' }, 'Chưa có món nào. Mỗi lần camera nhận ra một món, món đó tự vào đây.')]));
}
const bang = tach => [['Mã', 'Tên sản phẩm', 'Barcode', 'Số lượng', 'Lần cuối'], ...gop().map(x => { const s = nd.mon(x.ma) || {}; return [x.ma, s.ten || '', s.vach || '', x.sl, new Date(x.luc).toLocaleString('vi-VN')]; })].map(r => r.map(c => tach === ',' ? '"' + String(c).replace(/"/g, '""') + '"' : String(c).replace(/[\t\n]/g, ' ')).join(tach)).join('\r\n');
$('soChep').onclick = () => navigator.clipboard.writeText(bang('\t')).then(() => bao('Đã chép, dán thẳng vào Google Sheet được')).catch(() => bao('Máy không cho chép, dùng Tải file CSV'));
$('soCsv').onclick = () => taiVe('\ufeff' + bang(','), 'toty-da-nhan-' + ngayTen() + '.csv', 'text/csv');
$('soXoa').onclick = () => moHop('Xóa hết danh sách đã nhận?', E('p', {}, 'Danh sách trên máy này sẽ mất, không lấy lại được. Phần đã dạy máy vẫn giữ.'), E('div', { class: 'hang' }, E('button', { class: 'nut', type: 'button', onclick: dongHop }, 'Giữ lại'), E('button', { class: 'nut nhe', type: 'button', onclick: () => { so = []; dongCuoi = null; luuSo(); hien = { kieu: '' }; dongHop(); } }, 'Xóa hết')));
const ngayTen = () => { const d = new Date(), h = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${h(d.getMonth() + 1)}-${h(d.getDate())}_${h(d.getHours())}${h(d.getMinutes())}`; };
async function taiVe(chu, ten, loai) {
  const f = new File([chu], ten, { type: loai });
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = E('a', { href: URL.createObjectURL(f), download: ten }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

/* ---------- tra mã ---------- */
let traHen;
/** Mã chưa có ảnh mẫu và chưa ai dạy trên máy này: máy chỉ nhận được bằng mã vạch */
function nutThieu() {
  const day = new Set(nd.daDay.map(x => x.ma)), ds = nd.sp.filter(s => !s.coAnh && !s.coTrong && !day.has(s.ma)).sort((a, b) => a.moi - b.moi || !a.ten - !b.ten || a.i - b.i);
  return ds.length ? [E('button', { class: 'nut', type: 'button', onclick: () => $('traDs').replaceChildren(E('p', { class: 'phu' }, 'Các mã này chưa có ảnh nên chỉ nhận được bằng mã vạch. Có hàng trong tay thì bấm vào mã rồi dạy máy bằng camera.'), ...ds.map(sp => the(sp, moChiTiet))) }, `Xem ${ds.length} mã chưa có ảnh`)] : [];
}
$('q').addEventListener('input', () => { clearTimeout(traHen); traHen = setTimeout(veTra, 120); });
function veTra() {
  const q = $('q').value.trim();
  if (!q) { $('traDs').replaceChildren(E('p', { class: 'phu' }, `${nd.sp.length.toLocaleString('vi-VN')} mã theo product list ngày ${nd.pb.ngay.split('-').reverse().join('/')}, trong đó ${nd.sp.filter(s => s.coAnh || s.coTrong).length.toLocaleString('vi-VN')} mã có ảnh để nhận bằng hình.`), ...nutThieu(), ...(nd.ngoaiDM.length ? [E('button', { class: 'nut', type: 'button', onclick: moDsNgoai }, `Xem ${nd.ngoaiDM.length} dòng hàng chưa có mã TOTY`)] : [])); return; }
  const ds = nd.tim(q, 60), chua = nd.timNgoai(q);
  $('traDs').replaceChildren(...(ds.length ? ds.map(sp => the(sp, moChiTiet)) : [E('p', { class: 'phu' }, 'Không thấy mã nào khớp. Thử gõ ít chữ hơn, không cần dấu.')]), ...(chua.length ? [E('p', { class: 'phu' }, 'Cùng dòng, TOTY chưa có mã'), ...chua.map(d => the(d, moNgoai))] : []));
}

/* ---------- cài đặt ---------- */
$('bCai').onclick = () => {
  const gat = (k, chu) => { const i = E('input', { type: 'checkbox', role: 'switch' }); i.checked = caiDat[k]; i.onchange = () => { caiDat[k] = i.checked; nho.ghi('cd', caiDat); if (k === 'am') batAm(); }; return E('label', { class: 'gat' }, chu, i); };
  const nDay = nd.daDay.length, maDay = new Set(nd.daDay.map(x => x.ma)).size, nVach = nd.vachHoc.size, coDay = nDay + nVach > 0, qr = E('div');
  moHop('Cài đặt',
    E('div', {}, gat('am', 'Kêu khi nhận ra'), gat('rung', 'Rung khi nhận ra'), gat('den', 'Tự bật đèn khi tối')),
    !matchMedia('(display-mode: standalone)').matches && !navigator.standalone && E('div', { class: 'muc' }, E('h3', {}, 'Cài lên màn hình chính'),
      caiApp ? E('button', { class: 'nut', type: 'button', onclick: async () => { const c = caiApp; caiApp = null; dongHop(); await c.prompt(); } }, 'Cài app')
        : E('p', { class: 'phu' }, /iPhone|iPad|iPod/.test(navigator.userAgent) ? 'Trong Safari, bấm nút Chia sẻ rồi chọn Thêm vào MH chính.' : 'Mở menu của trình duyệt rồi chọn Cài đặt ứng dụng hoặc Thêm vào màn hình chính.')),
    E('div', { class: 'muc' }, E('h3', {}, 'Cho nhân viên dùng'), E('p', { class: 'phu' }, 'Nhân viên mở camera điện thoại, quét mã QR này là vào app, khỏi gõ mã. Chỉ đưa cho người trong kho.'),
      E('button', { class: 'nut', type: 'button', onclick: async ev => { if (qr.firstChild) { qr.replaceChildren(); ev.target.textContent = 'Hiện mã QR'; return; } const { default: q } = await import('./loi/ma-qr.mjs'); const m = q(0, 'M'); m.addData(new URL('./', location.href).href.split('#')[0] + '#' + nho.doc('ma', '')); m.make(); qr.className = 'qr'; qr.innerHTML = m.createSvgTag({ scalable: true, margin: 2 }); ev.target.textContent = 'Ẩn mã QR'; } }, 'Hiện mã QR'), qr),
    E('div', { class: 'muc' }, E('h3', {}, 'Phần đã dạy máy'), E('p', { class: 'phu' }, coDay ? `Máy này đã nhớ thêm ${[nDay && `${nDay} góc của ${maDay} mã`, nVach && `${nVach} mã vạch đã gán`].filter(Boolean).join(' và ')}. Xuất ra để chép sang máy khác hoặc gộp vào dữ liệu chung.` : 'Chưa dạy góc nào. Mỗi lần bấm Đúng hoặc chọn lại mã, máy nhớ thêm góc đó và lần sau nhận chắc hơn.'),
      E('div', { class: 'hang' }, coDay && E('button', { class: 'nut', type: 'button', onclick: () => taiVe(nd.xuatDay(), 'toty-day-may-' + ngayTen() + '.json', 'application/json') }, 'Xuất'), E('button', { class: 'nut', type: 'button', onclick: () => $('tepDay').click() }, 'Nhập'), coDay && E('button', { class: 'nut nhe', type: 'button', onclick: async () => { await nd.quen(); bao('Đã xóa phần dạy trên máy này'); dongHop(); } }, 'Xóa'))),
    E('div', { class: 'muc' }, E('h3', {}, 'Dữ liệu'), E('dl', {}, E('dt', {}, 'Product list'), E('dd', {}, nd.pb.ngay.split('-').reverse().join('/')), E('dt', {}, 'Số mã'), E('dd', {}, String(nd.sp.length)), E('dt', {}, 'Tốc độ máy này'), E('dd', {}, tocDo ? `${Math.round(tocDo)} ms mỗi lần nhìn, ${nd.may === 'gpu' ? 'chip đồ hoạ' : nd.soLuong + ' luồng'}` : 'chưa đo'), E('dt', {}, 'Phiên bản'), E('dd', {}, nd.pb.ban)),
      E('button', { class: 'nut nhe', type: 'button', onclick: () => { nho.ghi('ma', ''); location.hash = ''; location.reload(); } }, 'Đổi mã truy cập')));
};
$('tepDay').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const v0 = nd.vachHoc.size, n = await nd.nhapDay(await f.text()), v = nd.vachHoc.size - v0; bao('Đã nhập ' + [n || !v ? n + ' góc' : '', v ? v + ' mã vạch' : ''].filter(Boolean).join(', ')); dongHop(); } catch (er) { bao(er.message); } };

/* ---------- nhận từ ảnh có sẵn ---------- */
$('bAnh').onclick = () => $('tep').click();
$('tep').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; bao('Đang xem ảnh');
  try {
    const [ma, r] = await Promise.all([nd.docMaAnh(f).catch(() => []), nd.nhanAnh(f)]), u = URL.createObjectURL(f), a = E('span', { class: 'anh toAnh' }, E('img', { src: u, alt: 'Ảnh vừa chọn' })), co = ma.filter(x => x.sp), khac = ma.filter(x => !x.sp && x.t);
    if (co.length || (quetMa && ma.length)) moHop(co.length ? 'Đọc được ' + [...new Set(co.map(x => x.sp.ma))].join(', ') : 'Mã trong ảnh', a, co.length > 0 && E('div', { class: 'luoi' }, [...new Map(co.map(x => [x.sp.ma, x.sp])).values()].map(sp => the(sp, moChiTiet))), ...khac.flatMap(x => [E('p', { class: 'phu' }, tenMa(x)), noiDung(x.t), nutMa(x)]), !co.length && !khac.length && E('p', { class: 'phu' }, 'Đây là mã cài app, bên trong có khóa riêng nên không hiện ra.'));
    else if (quetMa) moHop('Không thấy mã nào trong ảnh', a, E('p', { class: 'phu' }, 'Chọn ảnh chụp gần, rõ nét và đủ bốn cạnh của mã.'));
    else moHop(r.co && r.ung[0].chua ? 'Giống một mẫu TOTY chưa có mã' : r.co && r.ung[0].trong && r.ung.some((x, i) => i && x.trong && x.trong.k === r.ung[0].trong.k) ? 'Nhiều mã có món này' : r.p > .9 && r.co ? 'Nhiều khả năng là ' + r.ung[0].ma : r.co ? 'Có thể là' : 'Chưa chắc, gần giống nhất', a, E('div', { class: 'luoi' }, r.ung.map(x => the(x.sp, moChiTiet, false, '', x.trong))), ...khac.flatMap(x => [E('p', { class: 'phu' }, tenMa(x) + ' trong ảnh'), noiDung(x.t), nutMa(x)]));
  } catch (er) { bao('Không đọc được ảnh này'); }
};

/* ---------- lặt vặt ---------- */
function moHop(tieuDe, ...con) {
  $('hopTrong').replaceChildren(E('div', { class: 'hopDau' }, E('h2', {}, tieuDe), E('button', { class: 'dong2', type: 'button', 'aria-label': 'Đóng', onclick: dongHop })), ...con.filter(Boolean));
  $('hopTrong').querySelector('.dong2').innerHTML = '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>';
  if (!$('hop').open) $('hop').showModal(); $('hop').scrollTop = 0;
}
function dongHop() { if ($('hop').open) $('hop').close(); }
$('hop').addEventListener('click', e => { if (e.target === $('hop')) dongHop(); });
let baoHen; function bao(s) { $('bao').textContent = s; $('bao').classList.add('hien'); clearTimeout(baoHen); baoHen = setTimeout(() => $('bao').classList.remove('hien'), 2600); }
let ac; function batAm() { if (!caiDat.am) return; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) {} }
document.addEventListener('pointerdown', batAm, { passive: true });
function keu(vach) { if (!caiDat.am || !ac || ac.state !== 'running') return; const t = ac.currentTime; [[vach ? 1760 : 1175, 0], [vach ? 1760 : 1568, vach ? 0 : .09]].forEach(([f, d]) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(.18, t + d + .01); g.gain.exponentialRampToValueAtTime(.0001, t + d + .12); o.connect(g).connect(ac.destination); o.start(t + d); o.stop(t + d + .14); }); }
function chuyen(t) {
  for (const id of ['tSoi', 'tSo', 'tTra']) $(id).hidden = id !== t;
  document.querySelectorAll('.duoi button').forEach(b => { if (b.dataset.t === t) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if (t === 'tSoi') { if (dong && sanSang) nd.batDau($('video'), khungVideo); else if (!dong) moCamera(); } else { nd.dung(); if (dayMa) { dayMa = null; } hien = { kieu: '' }; }
  if (t === 'tSo') veSo(); if (t === 'tTra') { veTra(); }
}
document.querySelectorAll('.duoi button').forEach(b => { b.onclick = () => chuyen(b.dataset.t); });

window.nd = nd;                                   // để máy quét ra/vào sau này nối vào
const tuLink = chuanMa(decodeURIComponent(location.hash.slice(1)));
if (tuLink) history.replaceState(null, '', location.pathname + location.search);
const maCu = tuLink || phien.doc('ma') || nho.doc('ma', '');
if (maCu) { $('congNhap').hidden = true; $('congTai').hidden = false; $('congTien').textContent = 'Đang chuẩn bị'; }
batNhieuLuong(maCu).then(lai => { if (lai) return; phien.ghi('ma', ''); if (maCu) moApp(maCu); else $('ma').focus({ preventScroll: true }); });
