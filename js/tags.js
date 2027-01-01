/* ==========================================================================
   Tool-Trace — calibration tags (ArUco-style 4x4 black-and-white fiducials)
   A tag is 6x6 modules: a black border ring around 4x4 data bits (white = 1).
   The dictionary is generated deterministically, so the PDF mat and the
   detector always agree. Mat coordinates: mm from the paper's top-left, y down.
   ========================================================================== */
const TG = (() => {
'use strict';
const MODULE = 2.0;            // mm per module
const SIZE = 6 * MODULE;       // 12 mm tag
const MATS = {
  letter: { name: 'US Letter', w: 215.9, h: 279.4 },
  a4: { name: 'A4', w: 210, h: 297 },
};
const MARK = { inset: 15, size: 14 }; // the four solid corner squares (centre inset, side)

/* ------------------------------ dictionary ------------------------------ */
function rot90(c) { // rotate a 4x4 bit grid clockwise; bit (r,k) = bit 15 - (r*4+k)
  let o = 0;
  for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) {
    const bit = (c >> (15 - (r * 4 + k))) & 1;
    const nr = k, nk = 3 - r;            // clockwise
    if (bit) o |= 1 << (15 - (nr * 4 + nk));
  }
  return o;
}
function popcount(x) { let n = 0; while (x) { n += x & 1; x >>>= 1; } return n; }
function hamming(a, b) { return popcount((a ^ b) & 0xffff); }
function rotations(c) { const r1 = rot90(c), r2 = rot90(r1), r3 = rot90(r2); return [c, r1, r2, r3]; }
let DICT = null;
function dictionary() {
  if (DICT) return DICT;
  const out = [];
  let x = 12345;
  const seen = new Set();
  for (let it = 0; it < 200000 && out.length < 64; it++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    const c = (x >>> 8) & 0xffff;
    if (seen.has(c)) continue; seen.add(c);
    const pc = popcount(c);
    if (pc < 5 || pc > 11) continue;
    const rs = rotations(c);
    if (Math.min(hamming(c, rs[1]), hamming(c, rs[2]), hamming(c, rs[3])) < 4) continue; // orientation must be unambiguous
    let ok = true;
    for (const d of out) { for (const r of rotations(d)) if (hamming(c, r) < 4) { ok = false; break; } if (!ok) break; }
    if (ok) out.push(c);
  }
  DICT = out;
  return out;
}
// find id and rotation for 16 read bits; returns {id, rot, dist} or null. rot = number of
// clockwise quarter turns from the printed orientation to the observed one.
function matchCode(bits) {
  const D = dictionary();
  let best = null;
  for (let id = 0; id < D.length; id++) {
    const rs = rotations(D[id]);
    for (let r = 0; r < 4; r++) {
      const d = hamming(bits, rs[r]);
      if (!best || d < best.dist) best = { id, rot: r, dist: d };
    }
  }
  return best && best.dist <= 1 ? best : null;
}

/* -------------------------------- layout -------------------------------- */
// Tags sit on the line through the corner-square centres, leaving the middle of the top
// edge for text and the middle of the bottom edge for the 100 mm check bar.
function layout(key) {
  const spec = MATS[key], I = MARK.inset, W = spec.w, H = spec.h;
  const first = I + MARK.size / 2 + 2 + SIZE / 2 + 1; // clear of the corner square
  const tags = [];
  const push = (cx, cy) => tags.push({ id: tags.length, cx, cy });
  // top: two near each corner
  push(first, I); push(first + 20, I); push(W - first - 20, I); push(W - first, I);
  // right column, top to bottom
  const sideN = Math.floor((H - 2 * first) / 20) + 1, sideP = (H - 2 * first) / (sideN - 1);
  for (let k = 0; k < sideN; k++) push(W - I, first + k * sideP);
  // bottom: one near each corner (the check bar is in the middle)
  push(W - first, H - I); push(first, H - I);
  // left column, bottom to top
  for (let k = 0; k < sideN; k++) push(I, H - first - k * sideP);
  const D = dictionary();
  if (tags.length > D.length) throw new Error('tag dictionary too small');
  return { spec, tags };
}
// the four printed corners of a tag (TL, TR, BR, BL as printed, mm, y down)
function tagCorners(t) {
  const h = SIZE / 2;
  return [[t.cx - h, t.cy - h], [t.cx + h, t.cy - h], [t.cx + h, t.cy + h], [t.cx - h, t.cy + h]];
}
// module grid of a tag: 6x6, 1 = black
function tagModules(id) {
  const code = dictionary()[id];
  const g = [];
  for (let r = 0; r < 6; r++) {
    const row = [];
    for (let k = 0; k < 6; k++) {
      if (r === 0 || k === 0 || r === 5 || k === 5) { row.push(1); continue; }
      const bit = (code >> (15 - ((r - 1) * 4 + (k - 1)))) & 1;
      row.push(bit ? 0 : 1);
    }
    g.push(row);
  }
  return g;
}

/* ------------------------------ homography ------------------------------ */
function solveLinear(A, b) {
  const n = b.length;
  A = A.map(r => r.slice()); b = b.slice();
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    if (Math.abs(A[i][i]) < 1e-14) return null;
    for (let k = i + 1; k < n; k++) {
      const f = A[k][i] / A[i][i];
      if (!f) continue;
      for (let j = i; j < n; j++) A[k][j] -= f * A[i][j];
      b[k] -= f * b[i];
    }
  }
  const x = new Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
  return x;
}
function applyH(H, x, y) { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; }
function normT(pts) {
  let cx = 0, cy = 0; for (const p of pts) { cx += p[0]; cy += p[1]; } cx /= pts.length; cy /= pts.length;
  let d = 0; for (const p of pts) d += Math.hypot(p[0] - cx, p[1] - cy); d /= pts.length;
  const s = Math.SQRT2 / (d || 1);
  return { f: p => [(p[0] - cx) * s, (p[1] - cy) * s], M: [s, 0, -s * cx, 0, s, -s * cy, 0, 0, 1] };
}
function mul3(A, B) { const r = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s = 0; for (let k = 0; k < 3; k++) s += A[i * 3 + k] * B[k * 3 + j]; r[i * 3 + j] = s; } return r; }
function inv3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, Bv = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * Bv + c * C;
  if (Math.abs(det) < 1e-18) return null;
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, Bv / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}
// least-squares homography mapping src -> dst (>= 4 pairs), Hartley-normalised
function fitHomography(src, dst, w) {
  const n = src.length;
  if (n < 4) return null;
  const Ts = normT(src), Td = normT(dst);
  const AtA = Array.from({ length: 8 }, () => new Array(8).fill(0)), Atb = new Array(8).fill(0);
  for (let k = 0; k < n; k++) {
    const [x, y] = Ts.f(src[k]), [u, v] = Td.f(dst[k]);
    const wt = w ? w[k] : 1;
    const rows = [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]];
    for (const r of rows) {
      for (let i = 0; i < 8; i++) { Atb[i] += wt * r[i] * r[8]; for (let j = 0; j < 8; j++) AtA[i][j] += wt * r[i] * r[j]; }
    }
  }
  const h = solveLinear(AtA, Atb);
  if (!h) return null;
  const Hn = [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  const TdI = inv3(Td.M);
  let H = mul3(TdI, mul3(Hn, Ts.M));
  const s = H[8]; H = H.map(v => v / s);
  return H;
}

/* ------------------------------- detection ------------------------------ */
function lum(d, i) { return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; }
function sampler(L, w, h) {
  return (x, y) => {
    const X = x - 0.5, Y = y - 0.5;
    let x0 = Math.floor(X), y0 = Math.floor(Y);
    if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x0 > w - 2) x0 = w - 2; if (y0 > h - 2) y0 = h - 2;
    const ax = Math.min(1, Math.max(0, X - x0)), ay = Math.min(1, Math.max(0, Y - y0));
    const i = y0 * w + x0;
    return (L[i] * (1 - ax) + L[i + 1] * ax) * (1 - ay) + (L[i + w] * (1 - ax) + L[i + w + 1] * ax) * ay;
  };
}
// bilinear luminance straight from the full-resolution RGBA image (pixel-centre convention)
function samplerRGBA(img) {
  const w = img.width, h = img.height, d = img.data;
  return (x, y) => {
    const X = x - 0.5, Y = y - 0.5;
    let x0 = Math.floor(X), y0 = Math.floor(Y);
    if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x0 > w - 2) x0 = w - 2; if (y0 > h - 2) y0 = h - 2;
    const ax = Math.min(1, Math.max(0, X - x0)), ay = Math.min(1, Math.max(0, Y - y0));
    const i = (y0 * w + x0) * 4, j = i + w * 4;
    return (lum(d, i) * (1 - ax) + lum(d, i + 4) * ax) * (1 - ay) + (lum(d, j) * (1 - ax) + lum(d, j + 4) * ax) * ay;
  };
}
function convexHull(pts) {
  pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  up.pop(); lo.pop();
  return lo.concat(up);
}
function polyArea(p) { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; }
// best-fit quadrilateral from a convex hull: farthest pair, then farthest points either side
function hullQuad(h) {
  if (h.length < 4) return null;
  let a = 0, c = 0, bd = -1;
  for (let i = 0; i < h.length; i++) for (let j = i + 1; j < h.length; j++) { const d = (h[i][0] - h[j][0]) ** 2 + (h[i][1] - h[j][1]) ** 2; if (d > bd) { bd = d; a = i; c = j; } }
  const A = h[a], C = h[c];
  let b = -1, d = -1, bmax = 0, dmax = 0;
  for (let i = 0; i < h.length; i++) {
    const s = (C[0] - A[0]) * (h[i][1] - A[1]) - (C[1] - A[1]) * (h[i][0] - A[0]);
    if (s > bmax) { bmax = s; b = i; } if (-s > dmax) { dmax = -s; d = i; }
  }
  if (b < 0 || d < 0) return null;
  // order clockwise in image coordinates (y down) -> positive shoelace area here
  let q = [A, h[b], C, h[d]];
  if (polyArea(q) < 0) q = [A, h[d], C, h[b]];
  return q;
}
// refine each quad side with sub-pixel edge points and intersect the fitted lines
function refineQuad(q, S, scale) {
  scale = scale || 1;
  const lines = [];
  for (let s = 0; s < 4; s++) {
    const P = q[s], Q = q[(s + 1) % 4];
    const dx = Q[0] - P[0], dy = Q[1] - P[1], L = Math.hypot(dx, dy);
    if (L < 8 * scale) return q;
    const tx = dx / L, ty = dy / L;
    // outward normal for a clockwise (y-down) quad is (ty, -tx)... verify using the centre
    let nx = ty, ny = -tx;
    const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    if ((P[0] - cx) * nx + (P[1] - cy) * ny < 0) { nx = -nx; ny = -ny; }
    const R = Math.max(2 * scale, L / 6 * 0.45), step = 0.2;
    const pts = [];
    for (let k = 1; k <= 11; k++) {
      const f = 0.12 + 0.76 * (k - 1) / 10;
      const bx = P[0] + dx * f, by = P[1] + dy * f;
      let best = null, bv = 0;
      const prof = [];
      for (let t = -R - step; t <= R + step + 1e-9; t += step) prof.push([t, S(bx + nx * t, by + ny * t)]);
      for (let i = 1; i < prof.length - 1; i++) {
        const g = prof[i + 1][1] - prof[i - 1][1]; // dark inside -> light outside: positive outward
        if (g > bv) { bv = g; best = i; }
      }
      if (best === null || best < 2 || best > prof.length - 3 || bv < 12) continue;
      const g0 = prof[best][1] - prof[best - 2][1], g1 = bv, g2 = prof[best + 2][1] - prof[best][1];
      const den = g0 - 2 * g1 + g2;
      const sub = Math.abs(den) > 1e-9 ? Math.max(-0.5, Math.min(0.5, 0.5 * (g0 - g2) / den)) : 0;
      const t = prof[best][0] + sub * step;
      pts.push([bx + nx * t, by + ny * t]);
    }
    if (pts.length < 5) return q;
    // total least squares line fit
    let mx = 0, my = 0; for (const p of pts) { mx += p[0]; my += p[1]; } mx /= pts.length; my /= pts.length;
    let sxx = 0, syy = 0, sxy = 0; for (const p of pts) { const u = p[0] - mx, v = p[1] - my; sxx += u * u; syy += v * v; sxy += u * v; }
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    lines.push({ p: [mx, my], d: [Math.cos(th), Math.sin(th)] });
  }
  const out = [];
  for (let s = 0; s < 4; s++) {
    const l1 = lines[(s + 3) % 4], l2 = lines[s];
    const den = l1.d[0] * l2.d[1] - l1.d[1] * l2.d[0];
    if (Math.abs(den) < 1e-6) return q;
    const t = ((l2.p[0] - l1.p[0]) * l2.d[1] - (l2.p[1] - l1.p[1]) * l2.d[0]) / den;
    const c = [l1.p[0] + l1.d[0] * t, l1.p[1] + l1.d[1] * t];
    if (Math.hypot(c[0] - q[s][0], c[1] - q[s][1]) > 4 * scale) return q; // refinement went wrong
    out.push(c);
  }
  return out;
}
// decode a quad: returns {id, corners: printed TL,TR,BR,BL in image px} or null
function decodeQuad(q, S) {
  // map tag module coordinates (0..6) to image: q[0] is an arbitrary corner, order clockwise
  const H = fitHomography([[0, 0], [6, 0], [6, 6], [0, 6]], q);
  if (!H) return null;
  const val = [];
  for (let r = 0; r < 6; r++) for (let k = 0; k < 6; k++) {
    let s = 0;
    for (const [oy, ox] of [[0.5, 0.5], [0.35, 0.35], [0.35, 0.65], [0.65, 0.35], [0.65, 0.65]]) { const p = applyH(H, k + ox, r + oy); s += S(p[0], p[1]); }
    val.push(s / 5);
  }
  const sorted = val.slice().sort((a, b) => a - b);
  // two-class split (Otsu on 36 values)
  let bestT = sorted[18], bestV = -1;
  for (let i = 1; i < 36; i++) {
    const a = sorted.slice(0, i), b = sorted.slice(i);
    const ma = a.reduce((s, v) => s + v, 0) / a.length, mb = b.reduce((s, v) => s + v, 0) / b.length;
    const v = a.length * b.length * (ma - mb) ** 2;
    if (v > bestV) { bestV = v; bestT = (sorted[i - 1] + sorted[i]) / 2; }
  }
  if (sorted[35] - sorted[0] < 30) return null;
  let borderBad = 0;
  for (let r = 0; r < 6; r++) for (let k = 0; k < 6; k++) if ((r === 0 || k === 0 || r === 5 || k === 5) && val[r * 6 + k] > bestT) borderBad++;
  if (borderBad > 1) return null;
  let bits = 0;
  for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) if (val[(r + 1) * 6 + (k + 1)] > bestT) bits |= 1 << (15 - (r * 4 + k));
  const m = matchCode(bits);
  if (!m) return null;
  // observed = printed rotated clockwise m.rot times, so printed corner i is at observed index (i + rot) % 4
  const corners = [0, 1, 2, 3].map(i => q[(i + m.rot) % 4]);
  return { id: m.id, corners, dist: m.dist };
}
// full detector. img: {data RGBA, width, height}. Returns [{id, corners:[[x,y]x4]}] in image px.
function detectTags(img, opts) {
  opts = opts || {};
  const s0 = Math.min(1, Math.sqrt((opts.maxPix || 3.2e6) / (img.width * img.height)));
  const w = Math.max(8, Math.round(img.width * s0)), h = Math.max(8, Math.round(img.height * s0));
  const sx = img.width / w, sy = img.height / h;
  // luminance at working resolution (area average)
  const L = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
      let a = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { a += lum(img.data, (yy * img.width + xx) * 4); n++; }
      L[y * w + x] = a / n;
    }
  }
  // adaptive threshold with an integral image
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += L[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
  const R = Math.max(6, Math.round(Math.min(w, h) / 45));
  const dark = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const ya = Math.max(0, y - R), yb = Math.min(h, y + R + 1);
    for (let x = 0; x < w; x++) {
      const xa = Math.max(0, x - R), xb = Math.min(w, x + R + 1);
      const sum = I[yb * (w + 1) + xb] - I[ya * (w + 1) + xb] - I[yb * (w + 1) + xa] + I[ya * (w + 1) + xa];
      const mean = sum / ((yb - ya) * (xb - xa));
      dark[y * w + x] = L[y * w + x] < mean - 8 ? 1 : 0;
    }
  }
  // connected components with boundary pixels
  const lab = new Int32Array(w * h).fill(-1);
  const stack = new Int32Array(w * h);
  const SF = samplerRGBA(img);            // refinement and decoding use the full-resolution photo
  const found = new Map();
  const minSide = opts.minSide || 14;
  for (let st = 0; st < w * h; st++) {
    if (!dark[st] || lab[st] >= 0) continue;
    const id = st;
    let sp = 0; stack[sp++] = st; lab[st] = id;
    let area = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    const bnd = [];
    while (sp) {
      const p = stack[--sp], x = p % w, y = (p / w) | 0;
      area++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      let edge = false;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of nb) {
        if (q < 0 || !dark[q]) { edge = true; continue; }
        if (lab[q] < 0) { lab[q] = id; stack[sp++] = q; }
      }
      if (edge && bnd.length < 20000) bnd.push([x + 0.5, y + 0.5]);
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (bw < minSide || bh < minSide || bw > w / 4 || bh > h / 4) continue;
    if (bw / bh > 3 || bh / bw > 3) continue;
    const hull = convexHull(bnd);
    if (hull.length < 4) continue;
    const q = hullQuad(hull);
    if (!q) continue;
    const qa = polyArea(q), ha = Math.abs(polyArea(hull));
    if (qa < minSide * minSide || qa / ha < 0.88) continue;
    if (area / qa < 0.3) continue;
    const qf = q.map(c => [c[0] * sx, c[1] * sy]);
    const rq = refineQuad(qf, SF, Math.max(sx, sy));
    const dec = decodeQuad(rq, SF);
    if (!dec) continue;
    const prev = found.get(dec.id);
    if (prev && prev.dist <= dec.dist) continue;
    found.set(dec.id, { id: dec.id, dist: dec.dist, corners: dec.corners });
  }
  return [...found.values()];
}
// radial lens model: undistorted = c + (p - c)(1 + k1 r^2), r = |p - c| / rn
function makeLens(k1, cx, cy, rn) {
  const und = p => { const dx = p[0] - cx, dy = p[1] - cy, r2 = (dx * dx + dy * dy) / (rn * rn), f = 1 + k1 * r2; return [cx + dx * f, cy + dy * f]; };
  const dist = q => { // inverse, by fixed-point iteration
    let p = q.slice();
    for (let i = 0; i < 6; i++) { const dx = p[0] - cx, dy = p[1] - cy, r2 = (dx * dx + dy * dy) / (rn * rn), f = 1 + k1 * r2; p = [cx + (q[0] - cx) / f, cy + (q[1] - cy) / f]; }
    return p;
  };
  return { k1, cx, cy, rn, und, dist };
}
function rmsOf(H, pairs, lens) {
  const Hi = inv3(H); if (!Hi) return Infinity;
  let se = 0;
  for (const p of pairs) { const u = lens ? lens.und(p.px) : p.px; const q = applyH(Hi, u[0], u[1]); se += (q[0] - p.mm[0]) ** 2 + (q[1] - p.mm[1]) ** 2; }
  return Math.sqrt(se / pairs.length);
}
function fitWithLens(pairs, lens, extra) {
  const src = pairs.map(p => p.mm), dst = pairs.map(p => lens ? lens.und(p.px) : p.px), w = pairs.map(p => p.w || 1);
  return fitHomography(src, dst, w);
}
// fit mat(mm) -> image homography from detected tags, rejecting outliers and (when the data
// supports it) correcting radial lens distortion. Returns {H, Hinv, lens, rmsMm, used, total, pairs} or null.
function fitMat(key, detections, opts) {
  opts = opts || {};
  const L = layout(key);
  const byId = new Map(L.tags.map(t => [t.id, t]));
  const sx = opts.scaleX || 1, sy = opts.scaleY || 1, I = MARK.inset;
  const scaleMm = p => [I + (p[0] - I) * sx, I + (p[1] - I) * sy];
  let pairs = [];
  for (const d of detections) {
    const t = byId.get(d.id); if (!t) continue;
    const mm = tagCorners(t);
    for (let k = 0; k < 4; k++) pairs.push({ mm: scaleMm(mm[k]), px: d.corners[k], id: d.id });
  }
  const ids = new Set(pairs.map(p => p.id));
  if (ids.size < 3 || pairs.length < 12) return null;
  let H = null, keep = pairs;
  for (let it = 0; it < 4; it++) {
    H = fitHomography(keep.map(p => p.mm), keep.map(p => p.px));
    if (!H) return null;
    const Hi = inv3(H);
    const err = pairs.map(p => { const q = applyH(Hi, p.px[0], p.px[1]); return Math.hypot(q[0] - p.mm[0], q[1] - p.mm[1]); });
    const sorted = err.slice().sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    const lim = Math.max(0.25, 3 * med);
    const next = pairs.filter((p, i) => err[i] <= lim);
    if (next.length === keep.length || next.length < 12) { keep = next.length >= 12 ? next : keep; break; }
    keep = next;
  }
  H = fitHomography(keep.map(p => p.mm), keep.map(p => p.px));
  let rmsMm = rmsOf(H, keep, null), lens = null;
  // radial distortion: golden-section search on k1 (needs tags spread over the image)
  if (opts.imageSize && new Set(keep.map(p => p.id)).size >= 8) {
    const [iw, ih] = opts.imageSize, cx = iw / 2, cy = ih / 2, rn = Math.hypot(iw, ih) / 2;
    const cost = k => { const ln = makeLens(k, cx, cy, rn); const Hk = fitWithLens(keep, ln); return Hk ? rmsOf(Hk, keep, ln) : Infinity; };
    let a = -0.25, b = 0.25;
    const g = (Math.sqrt(5) - 1) / 2;
    let c = b - g * (b - a), d = a + g * (b - a), fc = cost(c), fd = cost(d);
    for (let i = 0; i < 40; i++) {
      if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = cost(c); }
      else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = cost(d); }
    }
    const k = (a + b) / 2, rk = cost(k);
    if (rk < rmsMm * 0.85 && Math.abs(k) > 1e-4) {
      lens = makeLens(k, cx, cy, rn);
      H = fitWithLens(keep, lens); rmsMm = rk;
    }
  }
  // optional extra correspondences (corner-square centres), weighted, if they agree
  if (opts.extra && opts.extra.length) {
    const Hi0 = inv3(H), agree = [];
    for (const e of opts.extra) { const u = lens ? lens.und(e.px) : e.px; const q = applyH(Hi0, u[0], u[1]); if (Math.hypot(q[0] - e.mm[0], q[1] - e.mm[1]) < 0.6) agree.push({ ...e, w: 8 }); }
    if (agree.length) H = fitWithLens(keep.concat(agree), lens);
    rmsMm = rmsOf(H, keep, lens);
  }
  return { H, Hinv: inv3(H), lens, rmsMm, used: new Set(keep.map(p => p.id)).size, total: L.tags.length, tags: detections, pairs: keep };
}
function matCentersImage(key, H, lens) { // predicted corner-square centres in image px (TL,TR,BR,BL)
  const s = MATS[key], I = MARK.inset;
  return [[I, I], [s.w - I, I], [s.w - I, s.h - I], [I, s.h - I]].map(p => { const q = applyH(H, p[0], p[1]); return lens ? lens.dist(q) : q; });
}

return { MODULE, SIZE, MATS, MARK, dictionary, rot90, hamming, matchCode, layout, tagCorners, tagModules,
  fitHomography, applyH, inv3, detectTags, fitMat, matCentersImage, decodeQuad, refineQuad, makeLens };
})();
if (typeof module !== 'undefined') module.exports = TG;
