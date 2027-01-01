// Design file (.tooltrace) round trip and validation
const PJ = require('../js/project.js');
const K = require('../js/kernel.js');
const B = require('../js/builder.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const throws = (fn, re, m) => { try { fn(); ok(false, m + ' (did not throw)'); } catch (e) { ok(re.test(e.message), m + ' -> ' + e.message); } };

const DEF = {
  mode: 'horizontal', mount: 'multipoint', thickness: 12, clearance: 0.8, wall: 3, floor: 2.4,
  pdepth: null, cpct: 50, fit: 0, grid: true, snapCount: 'auto', skadisStyle: 'clips', notchOn: true, notchD: 22, notches: [{ at: null, d: 22 }],
  barPos: 40, barH: 10, label: '', labelSize: 7,
  flatStyle: 'hooks', standoff: 0, hookCount: 'auto', lipH: 6, seatT: 6, recess: 2, engrave: true,
  gfUnits: 'auto', gfLip: true, gfMag: false,
};
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const outline = K.roundRectRing(0, 0, 150, 20, 8, null, 6);
const d = Object.assign(JSON.parse(JSON.stringify(DEF)), { mount: 'gridfinity', label: '13 mm', thickness: 5, gfMag: true, gfUnits: '3',
  notches: [{ at: [20, 0], d: 18 }, { at: null, d: 25 }, { at: [130, 20], d: 14 }] });
const st = {
  d, example: false, scaleMode: 'mat', paper: 'a4', matPts: [[1, 2], [3, 4], [5, 6], [7, 8]], linePts: null, matManual: true,
  matFit: { rmsMm: 0.02, used: 27, total: 30, lens: { k1: 1e-9 } },
  inputs: { refLen: '3.375', refPreset: 'custom', refUnit: 'in', measDx: '7.087', measDy: '', measUnit: 'in' },
  tr: { method: 'ai', refine: true, shadows: false, points: [[10, 20, 1], [30, 40, 0]], tapLabel: 0, imageId: 5 },
  threshold: 71, seed: [12, 34],
  work: { img: { width: 1, height: 1 }, mmpp: 0.125 },
  outline, rot: -90,
};
const text = PJ.pack(st, { source: png, work: png, workIsSource: false });
const j = JSON.parse(text);
ok(j.format === 'tool-trace-design' && j.version === 1, 'pack writes format and version');
const P = PJ.parse(text, DEF);
ok(P.outline.length === outline.length && Math.abs(P.outline[3][0] - outline[3][0]) < 1e-4, 'outline round trip');
ok(P.design.mount === 'gridfinity' && P.design.gfMag === true && P.design.gfUnits === '3' && P.design.label === '13 mm' && P.design.thickness === 5, 'design settings round trip');
ok(P.design.notches.length === 3 && P.design.notches[0].at[0] === 20 && P.design.notches[1].at === null && P.design.notches[2].d === 14, 'notches round trip');
ok(P.scale.paper === 'a4' && P.scale.matManual && P.scale.matPts[3][1] === 8 && P.scale.measUnit === 'in' && P.scale.refUnit === 'in' && P.scale.measDx === '7.087', 'scale round trip');
ok(P.scale.matFit.used === 27 && P.scale.matFit.lens === true, 'mat fit summary');
ok(P.trace.method === 'ai' && P.trace.shadows === false && P.trace.threshold === 71 && P.trace.seed[1] === 34 && P.trace.points.length === 2 && P.trace.points[1][2] === 0, 'trace settings round trip');
ok(P.work.mmPerPx === 0.125 && P.work.image === png && P.source === png && P.rot === -90, 'images, scale and rotation');
ok(PJ.looksLikeDesign({ name: 'wrench.tooltrace', type: '' }) && !PJ.looksLikeDesign({ name: 'a.jpg', type: 'image/jpeg' }), 'file type sniffing');

// arc segments and the hand-drawn trace method survive a save and reopen
{
  const arcs = JSON.parse(text);
  arcs.outline[0] = [0, 0, 0.5, -0.25]; arcs.outline[2] = [150, 20, 7, 0.1]; arcs.trace.method = 'draw';
  const P3 = PJ.parse(JSON.stringify(arcs), DEF);
  ok(P3.outline[0].length === 4 && P3.outline[0][3] === -0.25 && P3.outline[2].length === 2 && P3.outline[1].length === 2, 'arc grips kept; out-of-range grip dropped');
  ok(P3.trace.method === 'draw', 'hand-drawn trace method kept');
  const again = JSON.parse(PJ.pack(Object.assign({}, st, { outline: P3.outline }), { source: png, work: png }));
  ok(again.outline[0].length === 4 && again.outline[1].length === 2, 'pack writes arcs as [x, y, u, v]');
}

// hostile / broken files
const mod = f => { const x = JSON.parse(text); f(x); return JSON.stringify(x); };
throws(() => PJ.parse('not json', DEF), /valid JSON/, 'rejects non-JSON');
throws(() => PJ.parse('{"format":"other"}', DEF), /isn.t a Tool-Trace/, 'rejects other JSON');
throws(() => PJ.parse(mod(x => { x.version = 99; }), DEF), /newer version/, 'rejects newer versions');
throws(() => PJ.parse(mod(x => { x.outline = [[0, 0], [1, 'a'], [2, 2]]; }), DEF), /outline/, 'rejects bad outline');
throws(() => PJ.parse(mod(x => { x.images.work = 'javascript:alert(1)'; }), DEF), /damaged/, 'rejects non-image data URL');
throws(() => PJ.parse(mod(x => { x.work = null; }), DEF), /traced photo/, 'rejects missing work image');
const P2 = PJ.parse(mod(x => { x.design.mount = 'evil'; x.design.thickness = 1e9; x.design.wall = 'x'; x.design.__proto__ = { polluted: 1 }; x.design.extra = 5; x.design.notches = [{ at: [1, 2], d: 999 }, 'bad', { at: 'no' }]; }), DEF);
ok(P2.design.mount === 'multipoint' && P2.design.thickness === 120 && P2.design.wall === 3 && !('extra' in P2.design) && !({}).polluted, 'sanitises design values');
ok(P2.design.notches.length === 1 && P2.design.notches[0].d === 40, 'sanitises notches');

// multiple notches through the builder
const base = { outline: K.roundRectRing(-60, -12, 60, 12, 8, null, 6), mode: 'horizontal', thickness: 8, clearance: 0.8, wall: 3, floor: 2.4, pocketDepth: 8,
  cradlePct: .5, barPos: .4, barH: 10, barT: 3, grid: true, fit: 0, label: null, flatStyle: 'hooks', standoff: 0, hookCount: 'auto',
  lipH: 6, lipT: 3.6, seatT: 6, recess: 2, engrave: true, gfUnits: 'auto', gfLip: true, gfMagnets: false };
for (const mount of ['multipoint', 'gridfinity']) {
  for (const notches of [[], [{ at: null, diameter: 22 }], [{ at: [-40, -12], diameter: 20 }, { at: [40, -12], diameter: 16 }, { at: [0, 12], diameter: 18 }]]) {
    const r = B.runJob({ kind: 'holder', id: 1, P: Object.assign({}, base, { mount, notches }), name: 'x' }).msg;
    ok(r.ok && r.check.watertight && r.layout.notches.length === notches.length, `${mount}: ${notches.length} notch(es) -> watertight, ${r.ok ? r.layout.notches.length : '?'} placed`);
    if (r.ok && notches.length === 3) {
      const n = r.layout.notches, L = r.layout;
      ok(Math.abs(n[0].u - -40.8) < 2 && Math.abs(n[1].u - 40.8) < 2 && n[2].v > 11, `${mount}: notches snap to the pocket edge near where they were put`);
    }
  }
}
// legacy single-notch parameter still works
const r1 = B.runJob({ kind: 'holder', id: 1, P: Object.assign({}, base, { mount: 'multipoint', notch: { enabled: true, diameter: 22, at: null } }), name: 'x' }).msg;
ok(r1.ok && r1.layout.notches.length === 1, 'legacy P.notch accepted');

console.log(fails ? fails + ' FAILED' : 'ALL PASS');
process.exit(fails ? 1 : 0);
