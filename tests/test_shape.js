// Outline shapes with arc segments (js/shape.js)
const SH = require('../js/shape.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, e) => Math.abs(a - b) < (e || 1e-6);
const sq = () => [[0, 0], [40, 0], [40, 40], [0, 40]];   // counter-clockwise

let r = sq();
ok(SH.flatten(r).length === 4 && near(SH.signedArea(SH.flatten(r)), 1600), 'plain square flattens to itself');
// half circle on the bottom edge, bulging outwards (down, away from the inside)
SH.toArc(r, 0, 0.5);
const A = SH.arcOf(r[0], r[1]);
ok(A && near(A.c.x, 20) && near(A.c.y, 0) && near(A.c.r, 20), 'half circle: centre on the chord middle, radius 20');
const g = SH.grip(r[0], r[1]);
ok(near(g[0], 20) && near(g[1], -20), 'grip sits at the bulge, outside the square: ' + g.map(v => v.toFixed(2)));
const f = SH.flatten(r, 0.02);
ok(near(SH.signedArea(f), 1600 + Math.PI * 200, 2), 'area adds the half disc: ' + SH.signedArea(f).toFixed(1));
ok(f.every(p => p[1] >= -20 - 1e-9), 'flattened arc stays on the circle');
// moving an end keeps the shape (grip stored in the segment frame)
r[1] = [60, 0, ...r[1].slice(2)];
const A2 = SH.arcOf(r[0], r[1]);
ok(A2 && near(A2.c.x, 30) && near(A2.c.r, 30), 'stretching the chord keeps a half circle');
// dragging the grip: the arc passes through it
r = sq(); SH.toArc(r, 0);
SH.setGrip(r[0], r[1], [10, -5]);
const A3 = SH.arcOf(r[0], r[1]);
ok(A3 && near(Math.hypot(10 - A3.c.x, -5 - A3.c.y), A3.c.r, 1e-6), 'arc passes through the dragged grip');
// the outward default flips for a clockwise shape
const cw = sq().reverse(); SH.toArc(cw, 0);
const gcw = SH.grip(cw[0], cw[1]);
ok(SH.signedArea(SH.flatten(cw)) < -1600 - 1, 'clockwise shape: default arc also bulges outwards (area grows)');
// split an arc: both halves on the same circle, grips on it too
r = sq(); SH.toArc(r, 0, 0.5);
const c0 = SH.arcOf(r[0], r[1]).c;
const at = SH.closestOnSegment(r, 0, [5, -15]);
const ni = SH.split(r, 0, at.t, at.p);
const h1 = SH.arcOf(r[0], r[1]), h2 = SH.arcOf(r[1], r[2]);
ok(ni === 1 && r.length === 5 && h1 && h2 && near(h1.c.x, c0.x, 1e-6) && near(h2.c.r, c0.r, 1e-6), 'split keeps both halves on the original circle');
ok(near(SH.signedArea(SH.flatten(r, 0.02)), 1600 + Math.PI * 200, 2), 'split does not change the area');
// line again; delete next to an arc makes a straight segment
SH.toLine(r, 0); ok(!SH.isArc(r[0]) && SH.isArc(r[1]), 'convert back to a line segment');
r = sq(); SH.toArc(r, 0); SH.remove(r, 1);
ok(r.length === 3 && !SH.isArc(r[0]), 'deleting a vertex next to an arc leaves a straight segment');
ok(SH.arcCount([[0, 0, 0.5, 0.3], [1, 0], [1, 1, 0.5, 0.2]]) === 2 && !SH.isArc([0, 0, 0.5, 0]), 'arc count; a flat grip (v = 0) is a line');
ok(SH.valid(sq()) && !SH.valid([[0, 0], [1, 1]]), 'validity check');
console.log(fails ? fails + ' FAILED' : 'ALL PASS');
process.exit(fails ? 1 : 0);
