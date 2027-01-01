// Calibration mat v2: tag detection and homography accuracy on synthetic photos.
const K = require('../js/kernel.js');
const TG = require('../js/tags.js');
const V = require('../js/vision.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// dictionary sanity
const D = TG.dictionary();
ok(D.length >= 30, 'dictionary has ' + D.length + ' codes');
for (let id = 0; id < 30; id++) {
  for (let r = 0; r < 4; r++) {
    let c = D[id]; for (let k = 0; k < r; k++) c = TG.rot90(c);
    const m = TG.matchCode(c);
    if (!m || m.id !== id || m.rot !== r) { fails++; console.log('FAIL match', id, r, m); }
    const flip = c ^ (1 << ((id * 7 + r) % 16));
    const m1 = TG.matchCode(flip);
    if (!m1 || m1.id !== id) { fails++; console.log('FAIL 1-bit correction', id, r); }
  }
}
console.log('code matching checked');

function matPaint(key) {
  const L = TG.layout(key), spec = TG.MATS[key], M = TG.MARK;
  return (u, v) => {
    if (u < 0 || v < 0 || u > spec.w || v > spec.h) return null;
    for (const [cx, cy] of [[M.inset, M.inset], [spec.w - M.inset, M.inset], [spec.w - M.inset, spec.h - M.inset], [M.inset, spec.h - M.inset]])
      if (Math.abs(u - cx) <= M.size / 2 && Math.abs(v - cy) <= M.size / 2) return 0;
    for (const t of L.tags) {
      const x = u - (t.cx - TG.SIZE / 2), y = v - (t.cy - TG.SIZE / 2);
      if (x >= 0 && y >= 0 && x < TG.SIZE && y < TG.SIZE) {
        const g = TG.tagModules(t.id);
        return g[Math.floor(y / TG.MODULE)][Math.floor(x / TG.MODULE)] ? 0 : 1;
      }
    }
    return 1;
  };
}
function synth(key, W, H, corners, opts) {
  const spec = TG.MATS[key];
  const Hm = V.homography(corners, [[0, 0], [spec.w, 0], [spec.w, spec.h], [0, spec.h]]); // ideal image -> mm
  const lensT = opts.k1 ? TG.makeLens(opts.k1, W / 2, H / 2, Math.hypot(W, H) / 2) : null;
  const paint = matPaint(key);
  const raw = new Float32Array(W * H);
  const SS = 3;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      let px = [x + (sx + 0.5) / SS, y + (sy + 0.5) / SS];
      if (lensT) px = lensT.und(px);            // the camera sees the distorted image
      const [u, v] = V.applyH(Hm, px[0], px[1]);
      let c = paint(u, v);
      let val;
      if (c === null) val = 110;
      else {
        val = c ? 236 : 16;
        if (opts.tool && opts.tool(u, v)) val = 40;
        if (opts.light) val *= 0.75 + 0.25 * (x / W);
      }
      acc += val;
    }
    raw[y * W + x] = acc / SS / SS;
  }
  let cur = raw;
  for (let it = 0; it < (opts.blur || 0); it++) {
    const nx = new Float32Array(W * H), ny = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let k = -1; k <= 1; k++) { const xx = x + k; if (xx >= 0 && xx < W) { s += cur[y * W + xx]; n++; } } nx[y * W + x] = s / n; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let k = -1; k <= 1; k++) { const yy = y + k; if (yy >= 0 && yy < H) { s += nx[yy * W + x]; n++; } } ny[y * W + x] = s / n; }
    cur = ny;
  }
  let seed = 5; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) { const n = (rnd() - 0.5) * (opts.noise || 10); const v = cur[i] + n; data[i * 4] = v; data[i * 4 + 1] = v; data[i * 4 + 2] = v * 0.97; data[i * 4 + 3] = 255; }
  return { img: { data, width: W, height: H }, Htrue: V.homography([[0, 0], [spec.w, 0], [spec.w, spec.h], [0, spec.h]], corners), lensT };
}
function maxErr(key, Hest, Htrue, lensE, lensT) {
  // map interior mm points to the raw image with the estimate, back to mm with the truth
  const spec = TG.MATS[key], Hti = TG.inv3(Htrue);
  let mx = 0, s = 0, n = 0;
  for (let u = 25; u <= spec.w - 25; u += 10) for (let v = 25; v <= spec.h - 25; v += 10) {
    let p = TG.applyH(Hest, u, v); if (lensE) p = lensE.dist(p);
    if (lensT) p = lensT.und(p);
    const q = TG.applyH(Hti, p[0], p[1]);
    const e = Math.hypot(q[0] - u, q[1] - v); mx = Math.max(mx, e); s += e; n++;
  }
  return { max: mx, mean: s / n };
}
const cases = [
  ['letter, mild perspective', 'letter', 1700, 2100, [[180, 160], [1500, 200], [1560, 1900], [130, 1860]], { blur: 1 }],
  ['letter, strong perspective + blur + uneven light', 'letter', 1700, 2100, [[380, 240], [1400, 280], [1660, 1960], [90, 1900]], { blur: 3, light: true, noise: 14 }],
  ['letter, tool covering 5 tags', 'letter', 1700, 2100, [[180, 160], [1500, 200], [1560, 1900], [130, 1860]], { blur: 2, tool: (u, v) => (v > 40 && v < 200 && u > 5 && u < 60) }],
  ['a4, landscape, rotated', 'a4', 2200, 1700, [[2050, 150], [2080, 1560], [120, 1600], [160, 120]], { blur: 2 }],
  ['letter, barrel lens distortion k1=-0.05', 'letter', 1700, 2100, [[180, 160], [1500, 200], [1560, 1900], [130, 1860]], { blur: 1, k1: -0.05 }],
  ['letter, pincushion k1=+0.04 + strong perspective', 'letter', 1700, 2100, [[380, 240], [1400, 280], [1660, 1960], [90, 1900]], { blur: 2, k1: 0.04 }],
  ['letter, low resolution (3.5 px/mm)', 'letter', 900, 1100, [[90, 80], [800, 100], [830, 1000], [60, 980]], { blur: 1 }],
];
for (const [name, key, W, H, corners, opts] of cases) {
  const t0 = Date.now();
  const { img, Htrue, lensT } = synth(key, W, H, corners, opts);
  const t1 = Date.now();
  const det = V.detectMat(img, key);
  const t2 = Date.now();
  const total = TG.layout(key).tags.length;
  if (det.mode !== 'tags') { ok(false, name + ': tags detected (mode ' + det.mode + ', found ' + det.tags.length + ')'); continue; }
  const e = maxErr(key, det.fit.H, Htrue, det.fit.lens, lensT);
  // old method: homography from the four square centres only
  const sq = V.detectMarkers(img);
  let e4 = null;
  if (sq) {
    const s = TG.MATS[key], I = TG.MARK.inset;
    // order: detectMarkers returns image TL,TR,BR,BL; match to mat corners by nearest predicted
    const mm = [[I, I], [s.w - I, I], [s.w - I, s.h - I], [I, s.h - I]];
    const pred = mm.map(p => TG.applyH(Htrue, p[0], p[1]));
    const order = mm.map((p, i) => { let b = 0, bd = Infinity; sq.forEach((q, j) => { const d = Math.hypot(q[0] - pred[i][0], q[1] - pred[i][1]); if (d < bd) { bd = d; b = j; } }); return sq[b]; });
    e4 = maxErr(key, TG.fitHomography(mm, order), Htrue, null, lensT);
  }
  console.log(`    ${name}: tags ${det.tags.length}/${total}, used ${det.fit.used}, lens k1 ${det.fit.lens ? det.fit.lens.k1.toFixed(4) : '-'}, fit rms ${det.fit.rmsMm.toFixed(3)} mm | true err mean ${e.mean.toFixed(3)} max ${e.max.toFixed(3)} mm` +
    (e4 ? ` | 4-square method mean ${e4.mean.toFixed(3)} max ${e4.max.toFixed(3)} mm` : '') + ` (${t2 - t1} ms)`);
  ok(e.max < 0.25, name + ': max mapping error < 0.25 mm');
}
console.log(fails ? fails + ' FAILURES' : 'ALL PASS');
