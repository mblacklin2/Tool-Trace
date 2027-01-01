const K = require('../js/kernel.js');
const B = require('../js/builder.js');
let seed = +(process.argv[2] || 1);
const seed0 = seed;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const N = +(process.argv[3] || 60);
let fails = 0, warnTotal = 0, tmax = 0;
function blob() {
  const n = 80 + Math.floor(rnd() * 300);
  const L = 30 + rnd() * 220, Wd = 10 + rnd() * 70;
  const f1 = 2 + Math.floor(rnd() * 6), f2 = 5 + Math.floor(rnd() * 15), a1 = rnd() * 0.3, a2 = rnd() * 0.1;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = 2 * Math.PI * i / n;
    const r = 1 + a1 * Math.sin(f1 * t + rnd() * 0.05) + a2 * Math.cos(f2 * t);
    pts.push([L / 2 * r * Math.cos(t) + 40, Wd / 2 * r * Math.sin(t) - 10]);
  }
  return K.simplifyRing(pts, 0.05);
}
const mounts = ['multipoint', 'multiconnect', 'rail', 'snap', 'skadis', 'gridfinity'];
for (let c = 0; c < N; c++) {
  let mode = ['horizontal', 'vertical', 'flat'][Math.floor(rnd() * 3)];
  let mount = mounts[Math.floor(rnd() * mounts.length)];
  const flatStyle = ['hooks', 'ledge', 'clips'][Math.floor(rnd() * 3)];
  if (mount === 'gridfinity') mode = 'horizontal';
  if ((mount === 'snap' || mount === 'skadis') && !B.backMountAllowed({ mode, flatStyle })) mount = 'multipoint';
  const lab = rnd() < 0.4;
  const label = lab ? { height: 5 + rnd() * 4, width: 20 + rnd() * 30, regions: [
    { outer: K.rectRing(-10, -2.5, -2, 2.5), holes: [K.rectRing(-8, -1, -4, 1).reverse()] }, { outer: K.circleRing(6, 0, 2.5, 30), holes: [] }] } : null;
  const P = {
    outline: blob(), mode, mount, thickness: 3 + rnd() * 40, clearance: 0.3 + rnd() * 1.7, wall: 1.6 + rnd() * 4, floor: 1 + rnd() * 3,
    pocketDepth: 3 + rnd() * 30, cradlePct: 0.2 + rnd() * 0.8, barPos: rnd(), barH: 6 + rnd() * 10, barT: 2 + rnd() * 3,
    grid: rnd() < 0.7, fit: -0.1 + rnd() * 0.4, snapCount: ['auto', 'row', 'all'][Math.floor(rnd() * 3)], skadisStyle: rnd() < 0.5 ? 'clips' : 'hooks',
    notches: mode === 'horizontal' && rnd() < 0.7 ? Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => ({ diameter: 12 + rnd() * 20, at: rnd() < 0.3 ? null : [40 + (rnd() - 0.5) * 100, -10 + (rnd() - 0.5) * 60] })) : [],
    label, flatStyle, standoff: rnd() < 0.5 ? 0 : rnd() * 15, engrave: rnd() < 0.5, hookCount: 'auto', lipH: 3 + rnd() * 8, seatT: 4 + rnd() * 6, recess: rnd() * 4,
    gfLip: rnd() < 0.6, gfMagnets: rnd() < 0.5, gfUnits: 'auto',
  };
  if (process.env.DUMP) { const want = process.env.DUMP.split(',').map(Number); if (want.includes(c)) require('fs').writeFileSync(`case_${seed0}_${c}.json`, JSON.stringify(P)); }
  const t0 = Date.now();
  try {
    // the same entry point the page uses (includes the clean-mesh retry)
    const msg = B.runJob({ kind: 'holder', id: c, P, name: 'stress' }).msg;
    if (!msg.ok) throw new Error(msg.error);
    const dt = Date.now() - t0; tmax = Math.max(tmax, dt);
    warnTotal += msg.warnings.length;
    const chk = msg.check, tris = msg.pos.length / 9;
    const okk = chk.watertight && tris > 0;
    if (!okk) { fails++; console.log('FAIL', c, mode, mount, 'open', chk.openEdges, 'dup', chk.nonManifold, JSON.stringify({ ...P, outline: P.outline.length, label: !!P.label })); }
  } catch (e) { fails++; console.log('EXC', c, mode, mount, e.message); }
}
console.log('cases', N, 'fails', fails, 'max ms', tmax, 'warnings', warnTotal);
