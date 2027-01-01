const K = require('../js/kernel.js');
const B = require('../js/builder.js');
const fs = require('fs');
let fails = 0;
// a wrench-like outline: long handle with an open jaw head
function wrench() {
  const pts = [];
  // handle (rounded rectangle 150 x 16)
  const r = K.roundRectRing(0, -8, 150, 8, 7, null, 10);
  // head circle at x=165 r=18 with jaw notch -> approximate by polygon union via raster offset 0
  const head = K.circleRing(165, 0, 18, 80);
  const jaw = K.rectRing(168, -6, 190, 6);
  return { rings: [r, head], jaw };
}
const w = wrench();
// union via offset 0 of two rings (even-odd would cancel overlap; build mask manually)
const g = K.makeGrid({ x0: -2, y0: -22, x1: 190, y1: 22 }, 0.1, 2);
const m1 = K.rasterizeRings([w.rings[0]], g), m2 = K.rasterizeRings([w.rings[1]], g), m3 = K.rasterizeRings([w.jaw], g);
const mask = new Uint8Array(m1.length);
for (let i = 0; i < mask.length; i++) mask[i] = (m1[i] | m2[i]) & (m3[i] ^ 1);
const sd = K.signedDistance(mask, g);
const loops = K.contourField(sd, g, 0);
const regs = K.simplifyRegions(K.loopsToRegions(loops, 1), 0.05);
const outline = regs[0].outer;
console.log('outline verts', outline.length, 'area', K.ringArea(outline).toFixed(1));

// fake label: two rectangles with a hole (like an "O")
const label = { height: 6, width: 30, regions: [
  { outer: K.rectRing(-15, -3, -5, 3), holes: [K.rectRing(-12, -1, -8, 1).reverse()] },
  { outer: K.rectRing(0, -3, 15, 3), holes: [] },
] };

const configs = [];
const MOUNTS = ['multipoint', 'multiconnect', 'rail', 'snap', 'skadis', 'skadis-hooks'];
const BACK = m => m === 'snap' || m.startsWith('skadis');
for (const mode of ['horizontal', 'vertical'])
  for (const mount of MOUNTS)
    for (const lab of [false, true]) configs.push({ mode, mount, lab });
for (const style of ['hooks', 'ledge', 'clips'])
  for (const mount of MOUNTS)
    for (const [lab, so] of [[false, 0], [true, 8]]) {
      if (style === 'clips' && BACK(mount)) continue;
      configs.push({ mode: 'flat', style, mount, lab, so });
    }
for (const [lip, mag, lab] of [[true, true, false], [true, false, true], [false, true, true], [false, false, false]])
  configs.push({ mode: 'horizontal', mount: 'gridfinity', lab, gf: { lip, mag } });
for (const c of configs) {
  const P = {
    outline, mode: c.mode, mount: c.mount.replace('-hooks', ''), skadisStyle: c.mount.endsWith('-hooks') ? 'hooks' : 'clips', snapCount: 'auto', thickness: 12, clearance: 1.0, wall: 3, floor: 2.4,
    pocketDepth: 10, cradlePct: 0.5, barPos: 0.35, barH: 10, barT: 3, grid: true, fit: 0,
    notch: { enabled: c.mode === 'horizontal', diameter: 22, at: null }, label: c.lab ? label : null,
    flatStyle: c.style, standoff: c.so || 0, engrave: true,
    gfLip: c.gf ? c.gf.lip : true, gfMagnets: c.gf ? c.gf.mag : false, gfUnits: 'auto',
  };
  const t0 = Date.now();
  let res, fin;
  try { res = B.build(P); fin = B.finalize(res); } catch (e) { fails++; console.log('FAIL build', c, e.stack); continue; }
  const chk = K.checkManifold(fin.print);
  const vol = K.meshVolume(fin.print);
  const bb = K.finalBBox(fin.print);
  const ms = Date.now() - t0;
  const okk = chk.open === 0 && chk.dup === 0 && vol > 0 && Math.abs(bb.min[2]) < 1e-6;
  if (!okk) fails++;
  console.log((okk ? 'ok  ' : 'FAIL'), (c.mode + (c.style ? ':' + c.style : '') + (c.so ? '+so' : '') + (c.gf ? (c.gf.lip ? '+lip' : '') + (c.gf.mag ? '+mag' : '') : '')).padEnd(18), c.mount.padEnd(12), c.lab ? 'label' : '     ', 'tris', String(chk.tris).padStart(6), 'open', chk.open, 'dup', chk.dup,
    'vol', vol.toFixed(0), 'dims', JSON.stringify(res.dims), ms + 'ms', res.warnings.length ? 'W:' + res.warnings.length : '');
  // back-mounted parts must print upright (nothing pointing into the bed)
  if (BACK(c.mount) && res.printRotate !== 'none') { fails++; console.log('FAIL back mount not printed upright', c); }
  if ((c.lab && (c.mount === 'multiconnect' || c.mount === 'snap')) || c.gf) fs.writeFileSync(`out_${c.mode}${c.style ? '_' + c.style : ''}_${c.mount}${c.gf ? (c.gf.lip ? '_lip' : '') + (c.gf.mag ? '_mag' : '') : ''}.stl`, Buffer.from(K.stlBinary(fin.print, 'test')));
}
// the shadow plate refuses back-mounted parts
for (const mount of ['snap', 'skadis']) {
  let threw = false;
  try { B.build({ outline, mode: 'flat', flatStyle: 'clips', mount, thickness: 12, clearance: 1, wall: 3, floor: 2.4, grid: true, fit: 0 }); } catch (e) { threw = /not available for the shadow plate/.test(e.message); }
  if (!threw) fails++;
  console.log((threw ? 'ok  ' : 'FAIL'), 'shadow plate refuses', mount);
}
// snap geometry: matches the measured push-fit snap
{
  const S = B.SNAP, one = K.finalizeMesh(B.snapSolid(0), { weld: 1e-5 }), chk = K.checkManifold(one), bb = K.finalBBox(one);
  // beyond the tapered base: the latch ridge on top, the bumps on the arms, and the 45° V underneath
  const tip = one.verts.filter(v => v[1] > S.t1 + 0.5);
  const top = Math.max(...tip.map(v => v[2])), side = Math.max(...tip.map(v => v[0])), bot = Math.min(...tip.map(v => v[2]));
  const okk = chk.open === 0 && chk.dup === 0 && Math.abs(bb.max[1] - S.len) < 1e-6 && Math.abs(bb.max[2] - S.r0) < 1e-6 &&
    Math.abs(top - (S.r + 0.61)) < 1e-6 && Math.abs(side - (S.r + 0.48)) < 1e-6 && Math.abs(bot + S.r) < 1e-6;
  if (!okk) fails++;
  console.log((okk ? 'ok  ' : 'FAIL'), 'snap solid', 'length', bb.max[1].toFixed(2), 'base', bb.max[2].toFixed(2), 'ridge', top.toFixed(2), 'bumps', side.toFixed(2), 'bottom', bot.toFixed(2), 'tris', chk.tris);
  const pts = B.snapCenters(150, 25, 'auto'), all = B.snapCenters(150, 75, 'all');
  const ok2 = pts.length === 2 && pts[0][0] === 12.5 && pts[1][0] === 137.5 && pts[0][1] === 12.5 && all.length === 18;
  if (!ok2) fails++;
  console.log((ok2 ? 'ok  ' : 'FAIL'), 'snap positions on the 25 mm Multihole grid', JSON.stringify(pts), all.length);
  const xs = B.skadisCenters(140), ok3 = xs.length === 4 && xs[1] - xs[0] === 40 && Math.abs(xs[0] + xs[3] - 140) < 1e-9;
  if (!ok3) fails++;
  console.log((ok3 ? 'ok  ' : 'FAIL'), 'SKÅDIS columns 40 mm apart, centred', JSON.stringify(xs));
}
for (const mount of ['multipoint', 'multiconnect', 'rail', 'snap', 'skadis', 'skadis-hooks', 'gridfinity']) {
  const cp = B.buildCoupon(mount.replace('-hooks', ''), 0.1, { skadisStyle: mount.endsWith('-hooks') ? 'hooks' : 'clips' });
  const fin = B.finalize(cp);
  const chk = K.checkManifold(fin.print);
  const vol = K.meshVolume(fin.print);
  const okk = chk.open === 0 && vol > 0;
  if (!okk) fails++;
  console.log((okk ? 'ok  ' : 'FAIL'), 'coupon', mount, 'tris', chk.tris, 'open', chk.open, 'vol', vol.toFixed(0));
  fs.writeFileSync(`coupon_${mount}.stl`, Buffer.from(K.stlBinary(fin.print, 'coupon')));
}
console.log(fails ? fails + ' FAILURES' : 'ALL PASS');
