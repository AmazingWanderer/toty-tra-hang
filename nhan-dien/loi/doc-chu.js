/* Đọc chữ và logo dạng chữ trên vỏ hộp: dò vùng chữ (DB) rồi đọc từng vùng (CTC). Chạy trong thợ nhận hình, ảnh không ra khỏi máy. */
const TBD = [0.485, 0.456, 0.406], DLD = [0.229, 0.224, 0.225];          // mô hình dò nhận thứ tự B, G, R (số chuẩn hoá theo đúng bộ gốc)

/** Thu ảnh RGBA về W×H, lấy trung bình vùng khi thu nhỏ, nội suy khi phóng to; trả Float32 3×H×W đã chuẩn hoá theo B,G,R */
function chuanAnh(a, w, h, W, H, tb, dl) {
  const x = new Float32Array(3 * W * H), S = W * H, sx = w / W, sy = h / H;
  for (let j = 0; j < H; j++) {
    const y0 = j * sy, y1 = Math.min(h, (j + 1) * sy), ya = Math.floor(y0), yb = Math.max(ya + 1, Math.ceil(y1 - 1e-6));
    for (let i = 0; i < W; i++) {
      const x0 = i * sx, x1 = Math.min(w, (i + 1) * sx), xa = Math.floor(x0), xb = Math.max(xa + 1, Math.ceil(x1 - 1e-6)); let r = 0, g = 0, b = 0, t = 0;
      for (let v = ya; v < yb && v < h; v++) { const ky = Math.min(v + 1, y1) - Math.max(v, y0); for (let u = xa; u < xb && u < w; u++) { const k = ky * (Math.min(u + 1, x1) - Math.max(u, x0)), p = (v * w + u) * 4; r += a[p] * k; g += a[p + 1] * k; b += a[p + 2] * k; t += k; } }
      const o = j * W + i; t = 1 / (255 * (t || 1));
      x[o] = (b * t - tb[0]) / dl[0]; x[S + o] = (g * t - tb[1]) / dl[1]; x[2 * S + o] = (r * t - tb[2]) / dl[2];
    }
  }
  return x;
}
/** Hình chữ nhật nhỏ nhất bao tập điểm (thước cặp xoay trên bao lồi): [tâm x, tâm y, dài, rộng, góc] */
function khungNho(P) {
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), L = [], U = [];
  for (const p of P) { while (L.length > 1 && c(L[L.length - 2], L[L.length - 1], p) <= 0) L.pop(); L.push(p); }
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (U.length > 1 && c(U[U.length - 2], U[U.length - 1], p) <= 0) U.pop(); U.push(p); }
  L.pop(); U.pop(); const B = L.concat(U); if (B.length < 3) return null; let tot = null;
  for (let i = 0; i < B.length; i++) {
    const p = B[i], q = B[(i + 1) % B.length], g = Math.atan2(q[1] - p[1], q[0] - p[0]), co = Math.cos(g), si = Math.sin(g); let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const [x, y] of B) { const u = x * co + y * si, v = -x * si + y * co; if (u < a0) a0 = u; if (u > a1) a1 = u; if (v < b0) b0 = v; if (v > b1) b1 = v; }
    const s = (a1 - a0) * (b1 - b0); if (!tot || s < tot.s) { const u = (a0 + a1) / 2, v = (b0 + b1) / 2; tot = { s, k: [u * co - v * si, u * si + v * co, a1 - a0, b1 - b0, g] }; }
  }
  return tot.k;
}
/** Bản đồ xác suất chữ → các khung chữ, to trước nhỏ sau */
function tachVung(p, W, H, toi, ng = .3, ngb = .5, mo = 1.6) {
  const nhan = new Uint8Array(W * H), ngan = new Int32Array(W * H), ra = [];
  for (let s = 0; s < W * H; s++) {
    if (nhan[s] || p[s] <= ng) continue;
    let n = 0, d = 0, dem = 0; const bien = []; ngan[n++] = s; nhan[s] = 1;
    while (n) {
      const q = ngan[--n], x = q % W, y = (q - x) / W; d += p[q]; dem++; let ria = x === 0 || y === 0 || x === W - 1 || y === H - 1;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { if (!i && !j) continue; const u = x + i, v = y + j; if (u < 0 || v < 0 || u >= W || v >= H) continue; const r = v * W + u; if (p[r] > ng) { if (!nhan[r]) { nhan[r] = 1; ngan[n++] = r; } } else ria = true; }
      if (ria) bien.push([x, y]);
    }
    if (dem < 12 || d / dem < ngb) continue; const k = khungNho(bien); if (!k || Math.min(k[2], k[3]) < 3) continue;
    const e = (k[2] + 1) * (k[3] + 1) * mo / (2 * (k[2] + k[3] + 2)); k[2] += 1 + 2 * e; k[3] += 1 + 2 * e; ra.push(k);
  }
  return ra.sort((a, b) => b[2] * b[3] - a[2] * a[3]).slice(0, toi);
}
/** Cắt thẳng một khung chữ từ ảnh gốc thành dải cao 48; chữ dọc thì xoay ngang. kx, ky: tỉ lệ ảnh gốc / bản đồ */
function catChu(a, w, h, k, kx, ky, rongMax) {
  let [cx, cy, dai, rong, g] = k; cx *= kx; cy *= ky; const ux = Math.cos(g) * kx, uy = Math.sin(g) * ky, vx = -Math.sin(g) * kx, vy = Math.cos(g) * ky;
  // trục a dọc theo cạnh "dai", trục b theo cạnh "rong"; chọn trục nằm ngang làm chiều đọc
  let A = [ux * dai, uy * dai], B = [vx * rong, vy * rong]; if (Math.abs(A[0]) < Math.abs(A[1])) [A, B] = [B, A]; if (A[0] < 0) A = [-A[0], -A[1]]; if (B[1] < 0) B = [-B[0], -B[1]];
  let la = Math.hypot(...A), lb = Math.hypot(...B); if (lb >= la * 1.5) { [A, B] = [[-B[0], -B[1]], A]; [la, lb] = [lb, la]; }
  let R = Math.min(rongMax, Math.max(16, Math.ceil(48 * la / Math.max(lb, 1)))); R = Math.floor((R + 7) / 8) * 8; const x = new Float32Array(3 * 48 * R), S = 48 * R;
  const net = Math.max(1, Math.min(3, Math.round(lb / 48)));          // chữ to thì lấy vài mẫu mỗi điểm cho mịn
  for (let j = 0; j < 48; j++) for (let i = 0; i < R; i++) {
    let r = 0, gg = 0, b = 0;
    for (let n = 0; n < net; n++) for (let m = 0; m < net; m++) {
      const s = (i + (m + .5) / net) / R - .5, t = (j + (n + .5) / net) / 48 - .5, X = Math.max(0, Math.min(w - 1.001, cx + A[0] * s + B[0] * t - .5)), Y = Math.max(0, Math.min(h - 1.001, cy + A[1] * s + B[1] * t - .5)), x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, p = (y0 * w + x0) * 4, q = p + w * 4;
      const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy; r += a[p] * w0 + a[p + 4] * w1 + a[q] * w2 + a[q + 4] * w3; gg += a[p + 1] * w0 + a[p + 5] * w1 + a[q + 1] * w2 + a[q + 5] * w3; b += a[p + 2] * w0 + a[p + 6] * w1 + a[q + 2] * w2 + a[q + 6] * w3;
    }
    const o = j * R + i, c = 1 / (net * net * 127.5); x[o] = b * c - 1; x[S + o] = gg * c - 1; x[2 * S + o] = r * c - 1;
  }
  return { x, R, dt: la * lb };
}
export class DocChu {
  constructor(ort, sesDo, sesDoc, chu) { this.ort = ort; this.sd = sesDo; this.sr = sesDoc; this.chu = chu; }
  /** rgba w×h → [{ t: chữ, p: tin cậy, s: tỉ lệ diện tích trên ảnh }] */
  async doc(rgba, w, h, { canh = 736, toi = 12, rongMax = 480 } = {}) {
    const k = Math.min(1, canh / Math.max(w, h)), W = Math.max(32, Math.round(w * k / 32) * 32), H = Math.max(32, Math.round(h * k / 32) * 32);
    const lay = async (s, x, d) => { const o = await s.run({ x: new this.ort.Tensor('float32', x, d) }), y = o[s.outputNames[0]]; const v = y.getData ? await y.getData() : y.data; return { v, d: y.dims }; };
    const pd = (await lay(this.sd, chuanAnh(rgba, w, h, W, H, TBD, DLD), [1, 3, H, W])).v, K = tachVung(pd, W, H, toi), ra = [];
    for (const q of K) {
      const c = catChu(rgba, w, h, q, w / W, h / H, rongMax), { v, d } = await lay(this.sr, c.x, [1, 3, 48, c.R]), T = d[1], C = d[2]; let t = '', p = 0, n = 0, cu = 0;
      for (let i = 0; i < T; i++) { let m = 0, vm = -1; for (let j = 0, o = i * C; j < C; j++) if (v[o + j] > vm) { vm = v[o + j]; m = j; } if (m && m !== cu) { t += this.chu[m] || ''; p += vm; n++; } cu = m; }
      t = t.trim(); if (t && n && p / n > .5) ra.push({ t, p: +(p / n).toFixed(2), s: +(c.dt / (w * h)).toFixed(4) });
    }
    return ra;
  }
}
