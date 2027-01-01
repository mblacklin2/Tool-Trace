/* ==========================================================================
   Multiboard Holder Generator — holder builder
   World frame: X right (facing the board), Z up, board face at y = 0,
   holder occupies y <= 0 (towards the viewer). "d" = distance out from board = -y.
   ========================================================================== */
const B = (() => {
'use strict';
const KK = (typeof K !== 'undefined') ? K : require('./kernel.js');
const GRID = 25;

// Dovetail receiver profiles (half-width r vs depth s from deepest point).
// Multiconnect receiver: published profile (DavidD Multiconnect, as used by QuackWorks):
//   (0,0) (10.15,0) (10.15,1.2121) (7.65,3.712) (7.65,4.15) (0,4.15)
// Multipoint: QuackWorks "Multipoint Beta" spec [r 7.9, 0.4, 2.2, 0.4, offset 0.15] -> receiver
//   (0,0) (8.05,0) (8.05,0.6121) (5.85,2.8121) (5.85,3.15) (0,3.15)
const PROFILES = {
  multiconnect: { R1: 10.15, s1: 1.2121, R2: 7.65, s2: 3.712, D: 4.15, back: 6.5, label: 'Multiconnect' },
  multipoint:   { R1: 8.05,  s1: 0.6121, R2: 5.85, s2: 2.8121, D: 3.15, back: 4.8, label: 'Multipoint' },
};
const MOUNTS = {
  multipoint:   { name: 'Multipoint slot', profile: 'multipoint', kind: 'slot' },
  multiconnect: { name: 'Multiconnect slot', profile: 'multiconnect', kind: 'slot' },
  rail:         { name: 'Multipoint Rail channel', profile: 'multipoint', kind: 'rail' },
  snap:         { name: 'Multiboard octagon snaps', kind: 'snap', parts: 'Octagon snaps' },
  skadis:       { name: 'IKEA SKÅDIS', kind: 'skadis', parts: 'SKÅDIS clips and hooks' },
  gridfinity:   { name: 'Gridfinity bin', kind: 'gridfinity' },
};
// mounts that stick out of the back of the plate: the holder must print standing upright
const BACK_MOUNTS = { snap: true, skadis: true };
// Octagon snap for the Multiboard Multihole (large hole), measured from a working push-fit snap.
// t = distance from the board face into the hole; r = half the width across flats.
const SNAP = {
  r0: 11.56, r: 10.57, t1: 1.97, len: 6.2,
  ridge: [[4.15, 0], [5.35, 0.61], [5.6, 0.61], [6.2, 0]],   // latch ridge on the top face (t, rise)
  arm: { z: 3.58, inner: 8.97, slit: 9.78, groove: [2.8, 3.8] }, // spring arms on the left and right faces
  bump: { z: 1.5, prof: [[3.96, 0], [5.2, 0.48], [5.57, 0.48], [6.2, 0]] },
  hex: { x: 5.0, zs: 4.04, apex: 6.93, floor: -5.0, t0: 0.3, tFull: 2.0, s0: 0.62 },
};
// IKEA SKÅDIS: vertical 5 x 15 mm slots on a 40 mm grid, with a second grid shifted 20 mm across and down;
// board about 5 mm thick (community measurements; IKEA publishes no drawing)
const SKADIS = { pitch: 40, half: 20, slotW: 5, slotH: 15, board: 5.0, clear: 0.3, tabHalf: 2.3 };
let PITCH = GRID;                 // grid the plate snaps to (25 Multiboard, 20 SKÅDIS)
const gridOf = mount => MOUNTS[mount] && MOUNTS[mount].kind === 'skadis' ? SKADIS.half : GRID;
const minPlate = mount => { const k = MOUNTS[mount].kind; return k === 'snap' ? 25 : k === 'skadis' ? 20 : 0; };
// Gridfinity (Zack Freedman's open standard, dimensions per gridfinity-rebuilt-openscad / printables spec)
const GF = {
  cell: 42, gap: 0.5, unit: 7, base: 4.75, r: 3.75,
  foot: [[0, 2.95], [0.8, 2.15], [2.6, 2.15], [4.75, 0]],      // (z, inset from the 41.5 mm square)
  lip: { inner: 0.7, wall: 1.8, outer: 1.9, depth: 2.6, height: 4.4, top: 0.4 },
  magnet: { d: 6.5, h: 2.4, off: 13 },
};
const TILE_T = 6.4;          // Multiboard tile thickness (mm)

function snap(v, on) { return on ? Math.max(PITCH, Math.ceil((v - 1e-6) / PITCH) * PITCH) : Math.max(v, 0); }

function dovetailRing(p, e, xc) {
  // XY-plane ring (u = x, v = y) for a slot cut into the back face (y = 0), deepest at y = -(D+e)
  const k = (Math.SQRT2 - 1) * e;
  const R1 = p.R1 + e, R2 = p.R2 + e, s1 = p.s1 + k, s2 = p.s2 + k, D = p.D + e;
  const y = s => -D + s;
  return [[xc - R1, y(0)], [xc + R1, y(0)], [xc + R1, y(s1)], [xc + R2, y(s2)], [xc + R2, 1.0],
          [xc - R2, 1.0], [xc - R2, y(s2)], [xc - R1, y(s1)]];
}
function railRing(p, e, zc) {
  // (u = y, v = z) ring for a horizontal channel in the back face, extruded along X
  const k = (Math.SQRT2 - 1) * e;
  const R1 = p.R1 + e, R2 = p.R2 + e, s1 = p.s1 + k, s2 = p.s2 + k, D = p.D + e;
  const y = s => -D + s;
  return [[y(0), zc - R1], [y(s1), zc - R1], [y(s2), zc - R2], [1.0, zc - R2],
          [1.0, zc + R2], [y(s2), zc + R2], [y(s1), zc + R1], [y(0), zc + R1]];
}

function diamondRing(xc, zc, diag) { const h = diag / 2; return [[xc, zc - h], [xc + h, zc], [xc, zc + h], [xc - h, zc]]; }

function slotCenters(W) {
  const n = Math.max(1, Math.floor((W + 1e-6) / GRID));
  const off = (W - n * GRID) / 2;
  const xs = [];
  for (let k = 0; k < n; k++) xs.push(off + GRID / 2 + GRID * k);
  return xs;
}
function pairCenters(W) { const xs = slotCenters(W); return xs.length > 1 ? [xs[0], xs[xs.length - 1]] : xs; }
// SKÅDIS slot columns under the plate: 40 mm apart, centred
function skadisCenters(W) {
  const n = Math.max(1, Math.floor((W - 2 * 8 + 1e-6) / SKADIS.pitch) + 1);
  const xs = [];
  for (let k = 0; k < n; k++) xs.push(W / 2 + (k - (n - 1) / 2) * SKADIS.pitch);
  return xs;
}

// ---- generic loft of convex (u, v) rings with the same vertex count, along w; map(u, v, w) -> world
function loft(rings, ws, map) {
  const out = [], n = rings[0].length;
  for (let k = 0; k + 1 < rings.length; k++) {
    const A = rings[k], Bq = rings[k + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const q = KK.poly([map(A[i][0], A[i][1], ws[k]), map(A[j][0], A[j][1], ws[k]), map(Bq[j][0], Bq[j][1], ws[k + 1]), map(Bq[i][0], Bq[i][1], ws[k + 1])]);
      if (q) out.push(q);
    }
  }
  const last = rings.length - 1;
  const bot = KK.poly(rings[0].slice().reverse().map(p => map(p[0], p[1], ws[0])));
  const top = KK.poly(rings[last].map(p => map(p[0], p[1], ws[last])));
  if (bot) out.push(bot); if (top) out.push(top);
  return KK.orientOutward(out);
}
const interp = (prof, t) => { for (let i = 0; i + 1 < prof.length; i++) { const [a, va] = prof[i], [b, vb] = prof[i + 1]; if (t <= b + 1e-9) return va + (vb - va) * Math.max(0, (t - a) / (b - a)); } return prof[prof.length - 1][1]; };
// intersection A ∩ B = A − (A − B)
const intersect = (A, Bm) => KK.subtract(A, KK.subtract(A, Bm));

// One octagon snap at the origin: axis along +y (into the board), cross-section in (x, z).
// Built for printing upright (axis horizontal): the bottom face is a 45° V instead of a flat overhang,
// and the hexagonal core has a flat floor and a pointed roof.
let snapCache = new Map();
function snapSolid(e) {
  const key = e.toFixed(3);
  if (snapCache.has(key)) return snapCache.get(key);
  const T8 = Math.tan(Math.PI / 8);
  const oct = (r, rt) => { const s = r * T8, a = r + s - rt; return [[-s, -r], [s, -r], [r, -s], [r, s], [a, rt], [-a, rt], [-r, s], [-r, -s]]; };
  const M = KK.AX.y;
  const r0 = SNAP.r0 - e, r = SNAP.r - e;
  const ts = [-0.6, 0, SNAP.t1], rs = [[r0, r0], [r0, r0], [r, r]];
  for (const [t, rise] of SNAP.ridge) { ts.push(t); rs.push([r, r + rise]); }
  let body = loft(rs.map(([a, b]) => oct(a, b)), ts, M);
  // 45° V under the bottom face
  const s = r * T8;
  const V = KK.prism([{ outer: [[-(s + 4), -r - 4], [s + 4, -r - 4], [0, -r + s]], holes: [] }], -1, SNAP.len + 1, M);
  // hexagonal core: flat floor, pointed roof, narrower near the board face
  const H = SNAP.hex;
  // hexagon (scaled by k) with a pointed roof; the lower slanted edges are clipped at a flat floor
  const hexRing = k => {
    const x = H.x * k, zs = H.zs * k, ap = H.apex * k, fl = Math.max(H.floor * k, -ap + 0.5);
    const xfl = x * (ap + fl) / (ap - zs);    // |x| where the lower 30° edge meets the floor
    return [[-xfl, fl], [xfl, fl], [x, -zs], [x, zs], [0, ap], [-x, zs], [-x, -zs]];
  };
  const core = loft([hexRing(H.s0), hexRing(1), hexRing(1)], [H.t0, H.tFull, SNAP.len + 1], M);
  // spring arms: a groove behind each arm and a slit inside it
  const A = SNAP.arm, cuts = [V, core];
  for (const sg of [1, -1]) {
    const bx = (a, b) => sg > 0 ? [a, b] : [-b, -a];
    const [g0, g1] = bx(A.inner, r + 3), [s0, s1] = bx(A.inner, A.slit);
    cuts.push(KK.box(g0, A.groove[0], -A.z, g1, A.groove[1], A.z));
    cuts.push(KK.box(s0, A.groove[1], -A.z, s1, SNAP.len + 1, A.z));
  }
  body = KK.subtract(body, KK.unionAll(cuts));
  // latch bumps on the arms
  const bumps = [];
  for (const sg of [1, -1]) {
    const bt = SNAP.bump.prof.map(p => p[0]);
    const rings = bt.map(t => { const x1 = r + Math.max(0.02, interp(SNAP.bump.prof, t) - 0); const x0 = r - 0.3; return sg > 0 ? [[x0, -SNAP.bump.z], [x1, -SNAP.bump.z], [x1, SNAP.bump.z], [x0, SNAP.bump.z]] : [[-x1, -SNAP.bump.z], [-x0, -SNAP.bump.z], [-x0, SNAP.bump.z], [-x1, SNAP.bump.z]]; });
    bumps.push(loft(rings, bt, M));
  }
  body = KK.union(body, KK.unionAll(bumps));
  snapCache.set(key, body);
  return body;
}
// Snap positions: Multiholes are at the 25 mm cell centres; the top row is 12.5 mm below the top edge.
function snapCenters(W, Hb, count) {
  const cols = slotCenters(W);
  const rows = [];
  for (let z = Hb - GRID / 2; z - SNAP.r0 >= -1e-6; z -= GRID) rows.push(z);
  if (!rows.length) return [];
  const pts = [];
  if (count === 'all') { for (const z of rows) for (const x of cols) pts.push([x, z]); return pts; }
  if (count === 'row') { for (const x of cols) pts.push([x, rows[0]]); return pts; }
  // automatic: the outer holes of the top row, plus the outer holes of the bottom row on tall plates
  const outer = cols.length > 1 ? [cols[0], cols[cols.length - 1]] : [cols[0]];
  for (const x of outer) pts.push([x, rows[0]]);
  if (rows.length >= 3) for (const x of outer) pts.push([x, rows[rows.length - 1]]);
  return pts;
}
// SKÅDIS parts, all with a 45° underside so they print upright without supports (except the classic hook lip)
function skadisClip(xc, zs, e) {
  // two barbed fingers that squeeze together through the slot and spring out behind the board
  const S = SKADIS, L = S.board + S.clear + 2.5, yb = S.board + S.clear;
  const prof = [[-0.6, zs - 5], [0, zs - 5], [L, zs - 5 + L], [L, zs + 5], [-0.6, zs + 5]];
  const w = S.tabHalf - e;
  const sideProfile = KK.prism([{ outer: prof, holes: [] }], xc - w - 1, xc + w + 1, KK.AX.x);
  const parts = [];
  for (const sg of [1, -1]) {
    const x0 = sg > 0 ? xc + 0.8 : xc - w, x1 = sg > 0 ? xc + w : xc - 0.8;
    parts.push(KK.prism([{ outer: prof, holes: [] }], x0, x1, KK.AX.x));
    const xo = xc + sg * w, xb = xc + sg * (w + 0.6), xi = xc + sg * (w - 0.3);
    const ring = sg > 0 ? [[xi, yb], [xb, yb], [xo, L], [xi, L]] : [[xb, yb], [xi, yb], [xi, L], [xo, L]];
    parts.push(intersect(KK.prism([{ outer: ring, holes: [] }], zs - 5, zs + 5, KK.AX.z), sideProfile));
  }
  return KK.unionAll(parts);
}
function skadisStub(xc, zs, e) {
  const w = SKADIS.tabHalf - e, L = SKADIS.board - 0.5;
  const prof = [[-0.6, zs - 5], [0, zs - 5], [L, zs - 5 + L], [L, zs + 5], [-0.6, zs + 5]];
  return KK.prism([{ outer: prof, holes: [] }], xc - w, xc + w, KK.AX.x);
}
function skadisHook(xc, zh, e) {
  // classic hook: tab through the slot, lip down behind the board (the lip needs slicer supports when printed upright)
  const S = SKADIS, w = S.tabHalf - e, yb = S.board + S.clear, yl = yb + 2.5;
  const prof = [[-0.6, zh], [yb, zh], [yb, zh - 8], [yl - 0.8, zh - 8], [yl, zh - 7.2], [yl, zh + 5], [-0.6, zh + 5]];
  return KK.prism([{ outer: prof, holes: [] }], xc - w, xc + w, KK.AX.x);
}

function backThickness(mount) {
  const m = MOUNTS[mount];
  if (m.kind === 'slot' || m.kind === 'rail') return PROFILES[m.profile].back;
  if (m.kind === 'gridfinity') return 0;
  return 4.0; // snaps and SKÅDIS
}

// ---- mount features on a back plate spanning x in [0,W], z in [0,Hb], y in [-tb,0]
function mountFeatures(o) {
  const { mount, W, Hb, fit, printUpright } = o;
  const m = MOUNTS[mount];
  const adds = [], cuts = [], marks = [];
  if (m.kind === 'slot') {
    const p = PROFILES[m.profile];
    const stop = 13; // slot centre stops 13 mm below the top of the back (Multiconnect convention)
    const ceil = Math.min(Hb - 1.6, Hb - stop + p.R1 + fit);
    for (const xc of slotCenters(W)) {
      cuts.push(KK.prism([{ outer: dovetailRing(p, fit, xc), holes: [] }], -1, ceil, KK.AX.z));
      marks.push({ type: 'slot', x: xc, z0: 0, z1: ceil, w: 2 * (p.R1 + fit), stopZ: Hb - stop });
    }
  } else if (m.kind === 'rail') {
    const p = PROFILES[m.profile];
    const zc = Hb - GRID / 2;
    cuts.push(KK.prism([{ outer: railRing(p, fit, zc), holes: [] }], -1, W + 1, KK.AX.x));
    marks.push({ type: 'rail', z: zc, h: 2 * (p.R1 + fit) });
  } else if (m.kind === 'snap') {
    const one = snapSolid(fit);
    for (const [xc, zc] of snapCenters(W, Hb, o.snapCount || 'auto')) {
      adds.push(KK.transformMesh(one, q => [q[0] + xc, q[1], q[2] + zc]));
      marks.push({ type: 'snap', x: xc, z: zc, r: SNAP.r });
    }
  } else if (m.kind === 'skadis') {
    const style = o.skadisStyle === 'hooks' ? 'hooks' : 'clips';
    const all = skadisCenters(W), xs = all.length > 2 ? [all[0], all[all.length - 1]] : all; // the outer two columns
    // slot centre of the top row: clips sit in the middle of the slot; a hook's tab rests on the slot bottom
    const zh = Hb - 8, zs = style === 'hooks' ? zh + 6 : Hb - 10;
    for (const xc of xs) {
      adds.push(style === 'hooks' ? skadisHook(xc, zh, fit) : skadisClip(xc, zs, fit));
      marks.push({ type: 'skadis', x: xc, z: zs, style });
      const z2 = zs - SKADIS.pitch;
      if (z2 - 5 >= 0.5) { adds.push(skadisStub(xc, z2, fit)); marks.push({ type: 'skadisStub', x: xc, z: z2 }); }
    }
  }
  return { adds, cuts, marks };
}

function mountWarnings(mount, W, warnings, o) {
  o = o || {};
  const kind = MOUNTS[mount].kind;
  if (kind === 'snap' && slotCenters(W).length < 2) warnings.push('Only one snap fits on a 1-cell-wide holder, so it can turn in the hole under an off-centre load. 2+ cells hold steadier.');
  if (kind === 'skadis' && o.skadisStyle === 'hooks') warnings.push('Classic SKÅDIS hooks have a lip that starts in mid-air when the holder prints upright. Turn on supports (build plate only) in your slicer, or use push-in clips.');
  if (kind === 'skadis' && skadisCenters(W).length < 2) warnings.push('Only one SKÅDIS slot fits under this holder (slots are 40 mm apart), so it can tip sideways. A holder 48 mm or wider gets two.');
  if (kind === 'slot' && slotCenters(W).length < 2) warnings.push('Only one slot fits on a 1-cell-wide holder. It works, but 2+ cells resist twisting better.');
}
function regionsBBox(regions) {
  const bb = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const r of regions) { const b = KK.ringBBox(r.outer); bb.x0 = Math.min(bb.x0, b.x0); bb.y0 = Math.min(bb.y0, b.y0); bb.x1 = Math.max(bb.x1, b.x1); bb.y1 = Math.max(bb.y1, b.y1); }
  return bb;
}
function shiftRegions(regions, dx, dy) {
  return regions.map(r => ({ outer: r.outer.map(p => [p[0] + dx, p[1] + dy]), holes: r.holes.map(h => h.map(p => [p[0] + dx, p[1] + dy])) }));
}
// finger notches: each snaps to the nearest pocket edge; all are merged with the pocket in 2D.
// P.notches = [{ at: [u, v] | null, diameter }] in the outline frame; P.notch (single) is still accepted.
function notchList(P) {
  if (Array.isArray(P.notches)) return P.notches.filter(n => n && n.diameter > 0).slice(0, 12);
  if (P.notch && P.notch.enabled) return [{ at: P.notch.at || null, diameter: P.notch.diameter }];
  return [];
}
function placeNotches(P, pocket, sx, sy) {
  const out = [];
  for (const n of notchList(P)) {
    const r = n.diameter / 2;
    let c;
    if (n.at) c = nearestOnRegions(pocket, [n.at[0] + sx, n.at[1] + sy]);
    else { let best = null; for (const reg of pocket) for (const p of reg.outer) if (!best || p[1] < best[1]) best = p; c = best; }
    out.push({ x: c[0], y: c[1], r, u: c[0] - sx, v: c[1] - sy });
  }
  const cutRegions = out.length ? shiftRegions(KK.offsetRings([P.outline], P.clearance, { circles: out.map(n => ({ x: n.u, y: n.v, r: n.r })) }).regions, sx, sy) : pocket;
  return { notches: out, cutRegions };
}
const overlapsNotches = (ns, pad, x0, y0, x1, y1) => ns.some(n => circleRectOverlap(n.x, n.y, n.r + pad, x0, y0, x1, y1));

function nearestOnRegions(regions, pt) {
  let best = null, bd = Infinity;
  for (const r of regions) {
    const ring = r.outer;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const L2 = dx * dx + dy * dy || 1e-12;
      let t = ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / L2;
      t = Math.max(0, Math.min(1, t));
      const q = [a[0] + t * dx, a[1] + t * dy];
      const d = Math.hypot(q[0] - pt[0], q[1] - pt[1]);
      if (d < bd) { bd = d; best = q; }
    }
  }
  return best;
}
function circleRectOverlap(cx, cy, r, x0, y0, x1, y1) {
  const nx = Math.max(x0, Math.min(cx, x1)), ny = Math.max(y0, Math.min(cy, y1));
  return Math.hypot(nx - cx, ny - cy) < r;
}

/* ------------------------------------------------------------------------ */
function build(P) {
  const warnings = [];
  const fit = P.fit || 0;
  const tb = backThickness(P.mount);
  const wall = Math.max(1.2, P.wall);
  const floor = Math.max(0.8, P.floor);
  PITCH = gridOf(P.mount);
  if (BACK_MOUNTS[MOUNTS[P.mount].kind] && !backMountAllowed(P)) throw new Error(MOUNTS[P.mount].parts + ' are not available for the shadow plate: it prints on its back, so they would point into the print bed.');
  const label = P.label && P.label.regions && P.label.regions.length ? P.label : null;

  if (MOUNTS[P.mount].kind === 'gridfinity') return buildGridfinity(P, wall, floor, label, warnings);
  if (P.mode === 'horizontal') return buildHorizontal(P, tb, wall, floor, fit, label, warnings);
  if (P.mode === 'flat') return buildFlat(P, tb, wall, floor, fit, label, warnings);
  return buildVertical(P, tb, wall, floor, fit, label, warnings);
}
// pegboard hooks need the part printed upright (back plate standing on its bottom edge)
// snaps and SKÅDIS parts stick out of the back, so the holder has to print standing upright
function backMountAllowed(P) { return P.mode !== 'flat' || (P.flatStyle || 'hooks') !== 'clips'; }

/* ----------------------------- Gridfinity bin ----------------------------- */
// closed solid through rounded-rectangle rings (same vertex count, convex caps)
function loftRoundRect(cx, cy, w, h, r0, levels, seg) {
  seg = seg || 8;
  const rings = levels.map(([z, inset]) => {
    const ww = w - 2 * inset, hh = h - 2 * inset, r = Math.max(0.25, Math.min(r0 - inset, ww / 2 - 0.01, hh / 2 - 0.01));
    return KK.roundRectRing(cx - ww / 2, cy - hh / 2, cx + ww / 2, cy + hh / 2, r, null, seg).map(p => [p[0], p[1], z]);
  });
  const out = [];
  const n = rings[0].length;
  for (let k = 0; k + 1 < rings.length; k++) {
    const A = rings[k], Bq = rings[k + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const q = KK.poly([A[i], A[j], Bq[j], Bq[i]]);
      if (q) out.push(q);
    }
  }
  const bot = KK.poly(rings[0].slice().reverse()), top = KK.poly(rings[rings.length - 1]);
  if (bot) out.push(bot); if (top) out.push(top);
  return KK.orientOutward(out);
}
function buildGridfinity(P, wall, floor, label, warnings) {
  const lipOn = P.gfLip !== false;
  const lipIn = lipOn ? GF.lip.depth : 0;
  const wallT = Math.max(1.2, wall);
  const pk = P.pocket || KK.offsetRings([P.outline], P.clearance);
  const pb0 = regionsBBox(pk.regions);
  const textH = label ? label.height : 0;
  const frontMargin = label ? textH + 3 : 0;
  const needX = (pb0.x1 - pb0.x0) + 2 * (wallT + lipIn), needY = (pb0.y1 - pb0.y0) + 2 * (wallT + lipIn) + frontMargin;
  const nx = Math.max(1, Math.ceil((needX + GF.gap) / GF.cell - 1e-9)), ny = Math.max(1, Math.ceil((needY + GF.gap) / GF.cell - 1e-9));
  const W = nx * GF.cell - GF.gap, D = ny * GF.cell - GF.gap;
  const depth = Math.max(1, P.pocketDepth);
  const floorT = Math.max(0.8, floor);
  let u = Math.ceil((GF.base + floorT + depth) / GF.unit - 1e-9);
  if (P.gfUnits && P.gfUnits !== 'auto') {
    const want = Math.max(1, Math.round(+P.gfUnits));
    if (want < u) warnings.push('The pocket needs at least ' + u + ' height units (' + u * GF.unit + ' mm), so the bin was made taller than the ' + want + 'u you chose.');
    u = Math.max(u, want);
  }
  const H = u * GF.unit;
  const sx = (W - (pb0.x1 - pb0.x0)) / 2 - pb0.x0;
  const sy = (D - (pb0.y1 - pb0.y0) + frontMargin) / 2 - pb0.y0;
  let pocket = shiftRegions(pk.regions, sx, sy);
  // finger notches merged with the pocket
  const { notches, cutRegions } = placeNotches(P, pocket, sx, sy);
  const notch = notches[0] || null;
  {
    const inner = lipIn + wallT;
    if (notches.some(n => n.x - n.r < inner || n.x + n.r > W - inner || n.y - n.r < inner || n.y + n.r > D - inner)) warnings.push((notches.length > 1 ? 'A finger notch' : 'The finger notch') + ' reaches the bin wall' + (lipOn ? ' and stacking lip' : '') + '. Move it or make it smaller to keep the wall closed.');
  }
  // top part: body + stacking lip; the pocket and label are cut from this alone
  let top = KK.prism([{ outer: KK.roundRectRing(0, 0, W, D, GF.r, null, 8), holes: [] }], GF.base, H, KK.AX.z);
  if (lipOn) {
    const L = GF.lip;
    let lip = KK.prism([{ outer: KK.roundRectRing(0, 0, W, D, GF.r, null, 8), holes: [] }], H - 0.5, H + L.height, KK.AX.z);
    const socket = loftRoundRect(W / 2, D / 2, W, D, GF.r, [
      [H - 1, L.depth], [H, L.depth], [H + L.inner, L.depth - L.inner], [H + L.inner + L.wall, L.depth - L.inner],
      [H + L.height - L.top, L.top], [H + L.height + 0.6, L.top],
    ]);
    top = KK.union(top, KK.subtract(lip, socket));
  }
  const cuts = [KK.prism(cutRegions, H - depth, H + GF.lip.height + 1, KK.AX.z)];
  // feet: one per cell, magnet holes cut from each foot on its own; feet never touch each other
  let feet = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const cx = GF.cell / 2 - GF.gap / 2 + GF.cell * i, cy = GF.cell / 2 - GF.gap / 2 + GF.cell * j;
    let foot = loftRoundRect(cx, cy, GF.cell - GF.gap, GF.cell - GF.gap, GF.r, GF.foot.concat([[GF.base + 0.25, 0]]));
    if (P.gfMagnets) {
      const M = GF.magnet, holes = [];
      for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
        holes.push(KK.prism([{ outer: KK.circleRing(cx + dx * M.off, cy + dy * M.off, M.d / 2, 40), holes: [] }], -1, M.h, KK.AX.z));
      foot = KK.subtract(foot, KK.unionAll(holes));
    }
    feet = feet.concat(foot);
  }
  let labelBox = null;
  if (label) {
    const y0 = lipIn + wallT * 0.5 + 0.5, y1 = y0 + label.height, yc = (y0 + y1) / 2;
    const pocketFront = Math.min(...pocket.map(r => KK.ringBBox(r.outer).y0));
    if (label.width > W - 2 * (lipIn + 2)) warnings.push('The label is wider than the bin, so it was left off.');
    else if (y1 > pocketFront - 0.8) warnings.push('There is no room for the label in front of the pocket, so it was left off.');
    else {
      labelBox = { x0: W / 2 - label.width / 2, x1: W / 2 + label.width / 2, y0, y1, xc: W / 2, yc };
      if (overlapsNotches(notches, 1, labelBox.x0, y0, labelBox.x1, y1)) { labelBox = null; warnings.push('The label would overlap a finger notch, so it was left off. Move the notch.'); }
      else cuts.push(KK.prism(shiftRegions(label.regions, W / 2, yc), H - (P.labelDepth || 0.6), H + GF.lip.height + 1, KK.AX.z));
    }
  }
  top = KK.subtract(top, KK.unionAll(cuts));
  const solid = KK.union(top, feet);
  if (H - depth < GF.base + 0.8 - 1e-6) warnings.push('The pocket floor is very thin.');
  if (depth < 0.5 * P.thickness) warnings.push('Pocket depth is less than half the tool thickness, so the tool may slide out.');
  const layout = {
    view: 'top', W, H: D, x0: 0, y0: 0, x1: W, y1: D, sx, sy, grid: GF.cell,
    footprint: KK.roundRectRing(0, 0, W, D, GF.r, null, 8), back: null,
    pocket, notch, notches, labelBox, marks: [], cells: { nx, ny },
  };
  const dims = { width: W, height: D, depth: H + (lipOn ? GF.lip.height : 0), units: u, gridW: nx, gridH: ny, gridfinity: true, backThickness: 0 };
  return { solid, layout, dims, warnings, printRotate: 'none' };
}

/* --------------------------- flat-hanging holder --------------------------- */
// vertical-line crossings of the pocket rings at x; lower=true -> lowest y, else highest
function envelopeAt(regions, x, lower) {
  let best = null;
  for (const r of regions) {
    const ring = r.outer;
    for (let i = 0, n = ring.length, j = n - 1; i < n; j = i++) {
      const a = ring[j], b = ring[i];
      if ((a[0] > x) !== (b[0] > x)) {
        const y = a[1] + (x - a[0]) * (b[1] - a[1]) / (b[0] - a[0]);
        if (best === null || (lower ? y < best : y > best)) best = y;
      }
    }
  }
  return best;
}
function envelopeSamples(regions, x0, x1, lower, step) {
  const out = [];
  const n = Math.max(2, Math.ceil((x1 - x0) / step));
  for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n; out.push([x, envelopeAt(regions, x + 1e-7, lower)]); }
  return out;
}
// find the flattest window of width w near xc on an envelope; returns {xc, lo, hi} or null
function flattestSpot(regions, xc, w, search, lower) {
  let best = null;
  for (let dx = -search; dx <= search + 1e-9; dx += 1) {
    const c = xc + dx;
    const s = envelopeSamples(regions, c - w / 2, c + w / 2, lower, 0.5);
    if (s.some(p => p[1] === null)) continue;
    const ys = s.map(p => p[1]);
    const lo = Math.min(...ys), hi = Math.max(...ys);
    const score = (hi - lo) + Math.abs(dx) * 0.02;
    if (!best || score < best.score) best = { xc: c, lo, hi, score };
  }
  return best;
}
function buildFlat(P, tb, wall, floor, fit, label, warnings) {
  const style = P.flatStyle || 'hooks';
  const pk = P.pocket || KK.offsetRings([P.outline], P.clearance);
  const pb = regionsBBox(pk.regions);
  const pw = pb.x1 - pb.x0, ph = pb.y1 - pb.y0;
  const standoff = Math.max(0, P.standoff || 0);
  const clrD = Math.max(0.6, P.clearance);
  const seatT = Math.max(3, P.seatT || 6);
  const lipH = Math.max(2, P.lipH || 6);
  const lipT = Math.max(2, P.lipT || 3);
  const hookW = Math.max(6, P.hookW || 12);
  const d0 = tb + standoff;                    // tool back face
  const dTF = d0 + P.thickness + clrD;         // front of the tool space
  const kind = MOUNTS[P.mount].kind;
  // clip geometry (shadow plate)
  const clipPt = 2.0, clipW = 10, clipBo = Math.max(0.8, P.clipBo || 1.5), barbT = 2.4;
  const recess = Math.max(0, Math.min(P.thickness, P.recess === undefined ? 2 : P.recess));
  // vertical space
  const G = dTF + lipT - tb + 0.5;            // 45° gusset rise under hook/ledge seats
  const bottomSpace = style === 'clips' ? clipPt + 3 : seatT + G + 1;
  const topSpace = style === 'clips' ? clipPt + 3 : Math.max(wall, 3) + 1;
  const labelBand = label ? label.height + 5 : 0;
  const side = style === 'clips' ? Math.max(wall, 4) : Math.max(wall, 4);
  const W = snap(pw + 2 * side, P.grid);
  const needH = Math.max(minPlate(P.mount), bottomSpace + ph + topSpace + labelBand);
  const Hb = P.grid ? snap(needH, true) : needH;
  const sx = (W - pw) / 2 - pb.x0;
  const sz = bottomSpace - pb.y0;
  const pocket = shiftRegions(pk.regions, sx, sz);
  const xs0 = pb.x0 + sx, xs1 = pb.x1 + sx, zTop = pb.y1 + sz;
  const centreZ = (pb.y0 + pb.y1) / 2 + sz;
  const parts = [];
  const supportsDraw = [];
  const printUpright = style !== 'clips';

  let plate = KK.prism([{ outer: KK.roundRectRing(0, 0, W, Hb, 2.5), holes: [] }], -tb, 0, KK.AX.y);
  if (style !== 'clips' && P.engrave) {
    const outer = shiftRegions(KK.offsetRings([P.outline], P.clearance + 0.9).regions, sx, sz);
    // inner edge sits 0.3 mm inside the pocket line so it never coincides with a support surface
    const inner = shiftRegions(KK.offsetRings([P.outline], Math.max(0.05, P.clearance - 0.3)).regions, sx, sz);
    const ring = KK.subtract(KK.prism(outer, -(tb + 1), -(tb - 0.45), KK.AX.y), KK.prism(inner, -(tb + 2), -(tb - 1), KK.AX.y));
    plate = KK.subtract(plate, ring);
  }
  const mf = mountFeatures({ mount: P.mount, W, Hb, fit, tb, printUpright, snapCount: P.snapCount, skadisStyle: P.skadisStyle });
  mountWarnings(P.mount, W, warnings, P);

  // a support block for x in [x0,x1]: seat follows the lower envelope, lip in front, spacer behind
  function supportBlock(x0, x1, samples) {
    const ys = samples.map(p => p[1]);
    const emin = Math.min(...ys), emax = Math.max(...ys);
    const zbot = emin - seatT, zLow = zbot - G;
    const seatRing = [[x0, zLow], [x1, zLow]];
    for (let i = samples.length - 1; i >= 0; i--) seatRing.push([samples[i][0], samples[i][1]]);
    let blk = KK.prism([{ outer: KK.dedupeRing(seatRing), holes: [] }], -(dTF + 0.5), -(tb - 0.5), KK.AX.y);
    const lip = KK.prism([{ outer: KK.rectRing(x0, zLow, x1, emax + lipH), holes: [] }], -(dTF + lipT), -dTF, KK.AX.y);
    blk = KK.union(blk, lip);
    if (standoff > 0.01) blk = KK.union(blk, KK.prism([{ outer: KK.rectRing(x0, zLow, x1, emax + lipH), holes: [] }], -d0, -(tb - 0.5), KK.AX.y));
    // 45° underside: remove the wedge below the line from (d=tb-0.5, zLow) to (d=dTF+lipT, zbot)
    const dA = tb - 1.5, dB = dTF + lipT + 1;
    const wedge = [[-dA, zLow - 1], [-dB, zbot + 1], [-dB, zLow - 1]]; // (u=y, v=z)
    blk = KK.subtract(blk, KK.prism([{ outer: wedge, holes: [] }], x0 - 1, x1 + 1, KK.AX.x));
    supportsDraw.push({ ring: seatRing, lipTop: emax + lipH, x0, x1 });
    return blk;
  }

  if (style === 'hooks') {
    const n = P.hookCount === 3 || (P.hookCount !== 2 && pw > 170) ? 3 : 2;
    const fr = n === 3 ? [0.15, 0.5, 0.85] : [0.22, 0.78];
    for (const f of fr) {
      const xc = xs0 + f * pw;
      const x0 = Math.max(xs0 + 0.5, xc - hookW / 2), x1 = Math.min(xs1 - 0.5, xc + hookW / 2);
      let s = envelopeSamples(pocket, x0, x1, true, 0.25);
      const defined = s.filter(p => p[1] !== null);
      if (!defined.length) continue;
      const fill = Math.max(...defined.map(p => p[1]));
      s = s.map(p => [p[0], p[1] === null ? fill : p[1]]);
      parts.push(supportBlock(x0, x1, s));
    }
  } else if (style === 'ledge') {
    // continuous ledge under the lower half of the outline, split into runs where it exists
    const all = envelopeSamples(pocket, xs0 + 0.3, xs1 - 0.3, true, 0.5);
    let run = [];
    const flush = () => { if (run.length >= 4) parts.push(supportBlock(run[0][0], run[run.length - 1][0], run)); run = []; };
    for (const p of all) { if (p[1] !== null && p[1] <= centreZ) run.push(p); else flush(); }
    flush();
  }
  // stand-off pads behind the top of the tool so it hangs parallel to the board
  if (style !== 'clips' && standoff > 0.01) {
    const fr = [0.25, 0.75];
    for (const f of fr) {
      const xc = xs0 + f * pw;
      const top = envelopeAt(pocket, xc, false), bot = envelopeAt(pocket, xc, true);
      if (top === null || bot === null) continue;
      const zc = top - 5 - P.clearance;
      if (zc - 4 <= bot + seatT) continue;
      if (!KK.pointInRing([xc, zc], P.outline.map(p => [p[0] + sx, p[1] + sz]))) continue;
      parts.push(KK.prism([{ outer: diamondRing(xc, zc, 9), holes: [] }], -d0, -(tb - 0.5), KK.AX.y));
    }
  }
  let clipsDraw = [];
  if (style === 'clips') {
    // floor (raised by the stand-off) and recess walls
    if (standoff > 0.01) parts.push(KK.prism([{ outer: KK.roundRectRing(0, 0, W, Hb, 2.5), holes: [] }], -d0, -(tb - 0.5), KK.AX.y));
    if (recess > 0.05) {
      const slab = KK.prism([{ outer: KK.roundRectRing(0, 0, W, Hb, 2.5), holes: [] }], -(d0 + recess), -(d0 - 0.5), KK.AX.y);
      parts.push(KK.subtract(slab, KK.prism(pocket, -(d0 + recess + 1), -(d0 - 0.01), KK.AX.y)));
    }
    const baseD = tb - 0.5;
    for (const lower of [true, false]) {
      for (const f of [0.25, 0.75]) {
        const spot = flattestSpot(pocket, xs0 + f * pw, clipW, 14, lower);
        if (!spot) continue;
        const x0 = spot.xc - clipW / 2, x1 = spot.xc + clipW / 2;
        let post, barb;
        if (lower) {
          const e = spot.lo, reach = spot.hi + clipBo;
          post = KK.prism([{ outer: KK.rectRing(x0, e - clipPt, x1, e), holes: [] }], -(dTF + barbT), -baseD, KK.AX.y);
          // (u = y, v = z): hold face at d = dTF, lead-in slope to the front
          barb = KK.prism([{ outer: [[-dTF, e - clipPt], [-dTF, reach], [-(dTF + barbT), e], [-(dTF + barbT), e - clipPt]], holes: [] }], x0, x1, KK.AX.x);
          clipsDraw.push({ x0, x1, z0: e - clipPt, z1: reach });
        } else {
          const e = spot.hi, reach = spot.lo - clipBo;
          post = KK.prism([{ outer: KK.rectRing(x0, e, x1, e + clipPt), holes: [] }], -(dTF + barbT), -baseD, KK.AX.y);
          barb = KK.prism([{ outer: [[-dTF, reach], [-dTF, e + clipPt], [-(dTF + barbT), e + clipPt], [-(dTF + barbT), e]], holes: [] }], x0, x1, KK.AX.x);
          clipsDraw.push({ x0, x1, z0: reach, z1: e + clipPt });
        }
        parts.push(KK.union(post, barb));
      }
    }
    if (clipsDraw.length < 2) warnings.push('Few flat edge sections were found for clips. Check that the tool is held, or try the hook or ledge style.');
    warnings.push('Snap clips flex across the print layers. PETG is recommended over PLA, and the fit-test coupon does not cover clips.');
  }
  let solid = KK.unionAll([plate, ...parts, ...mf.adds]);
  const cuts = [...mf.cuts];
  let labelBox = null;
  if (label) {
    if (label.width > W - 6) warnings.push('The label is wider than the holder, so it was left off.');
    else {
      const zc = zTop + topSpace + labelBand / 2;
      labelBox = { x0: W / 2 - label.width / 2, x1: W / 2 + label.width / 2, y0: zc - label.height / 2, y1: zc + label.height / 2, xc: W / 2, yc: zc };
      const face = style === 'clips' ? (recess > 0.05 ? d0 + recess : d0) : tb;
      cuts.push(KK.prism(shiftRegions(label.regions, W / 2, zc), -(face + 1), -(face - (P.labelDepth || 0.6)), KK.AX.y));
    }
  }
  if (cuts.length) solid = KK.subtract(solid, KK.unionAll(cuts));
  if (printUpright && Hb / tb > 12) warnings.push('This holder prints standing on its bottom edge and is tall for its thickness. Add a brim in your slicer.');
  if (G > 30) warnings.push('Thick tools need deep support gussets (' + Math.round(G) + ' mm). Consider the shadow-plate style.');
  const layout = {
    view: 'front', W, H: Hb, x0: 0, y0: 0, x1: W, y1: Hb, sx, sy: sz,
    footprint: KK.roundRectRing(0, 0, W, Hb, 2.5), back: KK.roundRectRing(0, 0, W, Hb, 2.5),
    pocket, supports: supportsDraw, clips: clipsDraw, labelBox, marks: mf.marks,
  };
  const depth = style === 'clips' ? dTF + barbT : dTF + lipT;
  const dims = { width: W, height: Hb, depth, standoff, backThickness: tb, gridW: W / PITCH, gridH: Hb / PITCH };
  return { solid, layout, dims, warnings, printRotate: printUpright ? 'none' : 'backDown' };
}

function buildHorizontal(P, tb, wall, floor, fit, label, warnings) {
  const pk = P.pocket || KK.offsetRings([P.outline], P.clearance);
  let pocket = pk.regions;
  const pb = regionsBBox(pocket);
  const pw = pb.x1 - pb.x0;
  const depth = Math.max(1, P.pocketDepth);
  const T = floor + depth;
  const textH = label ? label.height : 0;
  const frontMargin = label ? Math.max(wall, textH + 4) : wall;
  const W = snap(pw + 2 * wall, P.grid);
  const sx = (W - pw) / 2 - pb.x0;
  const yBack = -(tb - 0.5);
  const sy = -(tb + wall) - pb.y1;
  pocket = shiftRegions(pocket, sx, sy);
  const pocketFrontY = pb.y0 + sy;
  const yFront = pocketFrontY - frontMargin;
  const D = -yFront;

  // finger notches: centred on the pocket edge, merged with the pocket in 2D
  const { notches, cutRegions } = placeNotches(P, pocket, sx, sy);
  const notch = notches[0] || null;
  // back plate height
  let need = Math.max(T, PITCH);
  const kind = MOUNTS[P.mount].kind;
  need = Math.max(need, minPlate(P.mount));
  const Hb = P.grid ? snap(need, true) : need;

  const parts = [];
  const tray = KK.prism([{ outer: KK.roundRectRing(0, yFront, W, yBack, 3, [true, true, false, false]), holes: [] }], 0, T, KK.AX.z);
  const back = KK.prism([{ outer: KK.roundRectRing(0, 0, W, Hb, 2, [false, false, true, true]), holes: [] }], -tb, 0, KK.AX.y);
  const mf = mountFeatures({ mount: P.mount, W, Hb, fit, tb, printUpright: true, snapCount: P.snapCount, skadisStyle: P.skadisStyle });
  mountWarnings(P.mount, W, warnings, P);
  let solid = KK.unionAll([back, tray, ...mf.adds]);

  const cuts = [KK.prism(cutRegions, floor, T + 1, KK.AX.z)];
  // label in the front strip of the tray top
  let labelBox = null;
  if (label) {
    const tw = label.width, th = label.height;
    const y0 = yFront + 2, y1 = y0 + th, yc = (y0 + y1) / 2;
    const cands = [W / 2];
    // free spans between notches along x, widest first
    const iv = notches.map(n => [n.x - n.r - 2, n.x + n.r + 2]).sort((p, q) => p[0] - q[0]);
    let x = wall; const gaps = [];
    for (const [a, b] of iv) { if (a > x) gaps.push([x, a]); x = Math.max(x, b); }
    if (W - wall > x) gaps.push([x, W - wall]);
    gaps.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]));
    for (const [a, b] of gaps) cands.push((a + b) / 2);
    for (const xc of cands) {
      const x0 = xc - tw / 2, x1 = xc + tw / 2;
      if (x0 < wall || x1 > W - wall) continue;
      if (overlapsNotches(notches, 1, x0, y0, x1, y1)) continue;
      labelBox = { x0, y0, x1, y1, xc, yc };
      break;
    }
    if (labelBox) cuts.push(KK.prism(shiftRegions(label.regions, labelBox.xc, labelBox.yc), T - (P.labelDepth || 0.6), T + 1, KK.AX.z));
    else warnings.push('The label does not fit beside the finger notch, so it was left off. Shorten the text, reduce its size, or move the notch.');
  }
  for (const c of mf.cuts) cuts.push(c);
  solid = KK.subtract(solid, KK.unionAll(cuts));

  if (notches.some(n => n.y - n.r < yFront)) warnings.push((notches.length > 1 ? 'A finger notch' : 'The finger notch') + ' cuts through the front wall of the tray (an open finger slot).');
  if (notches.some(n => n.y + n.r > -tb)) warnings.push('A finger notch cuts into the back plate. Move it toward the front or make it smaller.');
  if (depth < 0.5 * P.thickness) warnings.push('Pocket depth is less than half the tool thickness, so the tool may slide out.');

  const layout = {
    view: 'top', W, H: D + tb, x0: 0, y0: yFront, x1: W, y1: 0, sx, sy,
    footprint: KK.roundRectRing(0, yFront, W, yBack, 3, [true, true, false, false]),
    back: KK.rectRing(0, -tb, W, 0),
    pocket, notch, notches, labelBox, marks: mf.marks,
  };
  const dims = { width: W, height: Hb, depth: D, trayHeight: T, backThickness: tb, gridW: W / PITCH, gridH: Hb / PITCH };
  return { solid, layout, dims, warnings, printRotate: 'none' };
}

function buildVertical(P, tb, wall, floor, fit, label, warnings) {
  const pk0 = P.pocket || KK.offsetRings([P.outline], P.clearance);
  const pb = regionsBBox(pk0.regions);
  const pw = pb.x1 - pb.x0, ph = pb.y1 - pb.y0;
  const W = snap(pw + 2 * wall, P.grid);
  const needH = wall + Math.max(20, P.cradlePct * ph);
  const Hc = P.grid ? snap(needH, true) : needH;
  const sx = (W - pw) / 2 - pb.x0;
  const sz = wall - pb.y0;
  // swept pocket (tool slides down into the cradle from above)
  const sweepTop = Hc - sz + 3;
  const sw = KK.offsetRings([P.outline], P.clearance, { sweepTo: sweepTop });
  const pocket = shiftRegions(sw.regions, sx, sz);
  const pd = P.thickness + Math.max(0.6, P.clearance);
  const BAR_OV = 0.5; // bar overlaps the body (avoids coplanar contact); pocket deepened to match
  const dFront = tb + floor + pd + BAR_OV;
  const barT = Math.max(1.6, P.barT || 3);
  let barH = Math.max(5, P.barH || 10);
  if (label) barH = Math.max(barH, label.height + 4);
  let zc = wall + P.barPos * (Hc - wall);
  zc = Math.max(barH / 2, Math.min(Hc - barH / 2, zc));
  const zb0 = zc - barH / 2, zb1 = zc + barH / 2;
  if (zb0 < wall + 3) warnings.push('The retainer bar is close to the bottom of the pocket, so the tool may not be held securely. Raise "Retainer bar position".');
  if (W > 90) warnings.push('The retainer bar bridges ' + Math.round(W - 2 * wall) + ' mm across the pocket. Make sure your printer can bridge that far, or narrow the tool outline.');

  const kind = MOUNTS[P.mount].kind;
  // the cradle prints on its back, except with snaps or SKÅDIS parts on the back: then it stands upright
  const upright = !!BACK_MOUNTS[kind];
  let Hb = Math.max(Hc, minPlate(P.mount));

  const back = KK.prism([{ outer: KK.roundRectRing(0, 0, W, Hb, 2.5), holes: [] }], -tb, 0, KK.AX.y);
  const body = KK.prism([{ outer: KK.roundRectRing(0, 0, W, Hc, 2.5), holes: [] }], -dFront, -(tb - 0.5), KK.AX.y);
  const mf = mountFeatures({ mount: P.mount, W, Hb, fit, tb, printUpright: upright, snapCount: P.snapCount, skadisStyle: P.skadisStyle });
  mountWarnings(P.mount, W, warnings, P);
  let solid = KK.union(back, body);
  const cuts = [KK.prism(pocket, -dFront - 1, -(tb + floor), KK.AX.y), ...mf.cuts];
  solid = KK.subtract(solid, KK.unionAll(cuts));
  const bar = KK.prism([{ outer: KK.rectRing(0, zb0, W, zb1), holes: [] }], -(dFront + barT), -(dFront - BAR_OV), KK.AX.y);
  solid = KK.union(solid, bar);
  let labelBox = null;
  if (label) {
    if (label.width > W - 4) warnings.push('The label is wider than the retainer bar, so it was left off.');
    else {
      labelBox = { x0: W / 2 - label.width / 2, x1: W / 2 + label.width / 2, y0: zc - label.height / 2, y1: zc + label.height / 2, xc: W / 2, yc: zc };
      const fy = -(dFront + barT);
      solid = KK.subtract(solid, KK.prism(shiftRegions(label.regions, W / 2, zc), fy - 1, fy + (P.labelDepth || 0.6), KK.AX.y));
    }
  }
  const layout = {
    view: 'front', W, H: Hb, x0: 0, y0: 0, x1: W, y1: Hb, sx, sy: sz,
    footprint: KK.roundRectRing(0, 0, W, Hc, 2.5), back: KK.roundRectRing(0, 0, W, Hb, 2.5),
    pocket, bar: { y0: zb0, y1: zb1 }, labelBox, marks: mf.marks,
  };
  if (mf.adds.length) solid = KK.union(solid, KK.unionAll(mf.adds));
  const dims = { width: W, height: Hb, depth: dFront + barT, cradleHeight: Hc, backThickness: tb, gridW: W / PITCH, gridH: Hb / PITCH };
  return { solid, layout, dims, warnings, printRotate: upright ? 'none' : 'backDown' };
}

// test-fit coupon for the chosen mount
function buildCoupon(mount, fit, opts) {
  const kind = MOUNTS[mount].kind;
  PITCH = gridOf(mount);
  if (kind === 'gridfinity') {
    // a 1x1x2 test block: checks the feet in a baseplate, the magnet holes and the stacking lip
    const res = buildGridfinity({ outline: KK.rectRing(-8, -8, 8, 8), clearance: 0.5, pocketDepth: 3, thickness: 3, gfLip: true, gfMagnets: !opts || opts.magnets !== false, gfUnits: 2, notch: null }, 1.2, 1.2, null, []);
    return { solid: res.solid, printRotate: 'none' };
  }
  const tb = backThickness(mount);
  if (BACK_MOUNTS[kind]) {
    // a small plate with one snap (or one SKÅDIS clip/hook) and a foot so it stands upright on the bed
    const W = kind === 'snap' ? 25 : 30, Hb = kind === 'snap' ? 25 : 20;
    const back = KK.prism([{ outer: KK.rectRing(0, 0, W, Hb), holes: [] }], -tb, 0, KK.AX.y);
    const foot = KK.box(0, -(tb + 12), 0, W, -(tb - 0.5), 3);
    const mf = mountFeatures({ mount, W, Hb, fit, tb, printUpright: true, snapCount: 'auto', skadisStyle: opts && opts.skadisStyle });
    return { solid: KK.unionAll([back, foot, ...mf.adds]), printRotate: 'none' };
  }
  const W = 25, Hb = 30;
  const back = KK.prism([{ outer: KK.roundRectRing(0, 0, W, Hb, 2), holes: [] }], -tb, 0, KK.AX.y);
  const mf = mountFeatures({ mount, W, Hb, fit, tb, printUpright: false });
  return { solid: KK.subtract(back, KK.unionAll(mf.cuts)), printRotate: 'backDown' };
}

// final mesh in world and print orientation
function finalize(result) {
  // try several weld tolerances; keep the first watertight result (else the best one)
  let m = null, best = null;
  for (const weld of [1e-5, 1e-4, 1e-6, 1e-3, 3e-5]) {
    const cand = KK.finalizeMesh(result.solid, { weld });
    const chk = KK.checkManifold(cand);
    const bad = chk.open + chk.dup;
    if (!best || bad < best.bad) best = { m: cand, bad, chk, weld };
    if (bad === 0) break;
  }
  m = best.m;
  result.meshCheck = { watertight: best.bad === 0, openEdges: best.chk.open, nonManifold: best.chk.dup, triangles: best.chk.tris, weld: best.weld };
  const world = m;
  let pm;
  if (result.printRotate === 'backDown') pm = KK.transformFinal(m, q => [q[0], q[2], -q[1]]);
  else pm = KK.transformFinal(m, q => [q[0], q[1], q[2]]);
  const bb = KK.finalBBox(pm);
  const cx = (bb.min[0] + bb.max[0]) / 2, cy = (bb.min[1] + bb.max[1]) / 2;
  pm = KK.transformFinal(pm, q => [q[0] - cx, q[1] - cy, q[2] - bb.min[2]]);
  return { world, print: pm };
}

// one geometry job (used by the Web Worker and by the main-thread fallback)
function runJob(job) {
  try {
    let res = job.kind === 'coupon' ? buildCoupon(job.P.mount, job.P.fit, { magnets: job.P.magnets, skadisStyle: job.P.skadisStyle }) : build(job.P);
    let fin = finalize(res);
    // rare exact coincidences can leave the CSG result with a few open edges: rebuild with the
    // clearance nudged by a few microns (far below print resolution) and keep the first clean mesh
    if (job.kind !== 'coupon' && !res.meshCheck.watertight) {
      for (const d of [0.003, -0.003, 0.007]) {
        const r2 = build(Object.assign({}, job.P, { clearance: job.P.clearance + d }));
        const f2 = finalize(r2);
        if (r2.meshCheck.watertight) { res = r2; fin = f2; break; }
      }
    }
    const flat = m => { const a = new Float32Array(m.tris.length * 9); let o = 0; for (const t of m.tris) for (const i of t) { const v = m.verts[i]; a[o++] = v[0]; a[o++] = v[1]; a[o++] = v[2]; } return a; };
    const pos = flat(fin.print), wpos = flat(fin.world);
    const stl = KK.stlBinary(fin.print, job.name || '');
    return { msg: { id: job.id, kind: job.kind, ok: true, dims: res.dims || null, warnings: res.warnings || [], layout: res.layout || null, check: res.meshCheck, printRotate: res.printRotate, pos, wpos, stl }, transfer: [pos.buffer, wpos.buffer, stl] };
  } catch (err) {
    return { msg: { id: job.id, kind: job.kind, ok: false, error: String((err && err.message) || err) }, transfer: [] };
  }
}

return { build, buildCoupon, finalize, runJob, backMountAllowed, MOUNTS, PROFILES, SNAP, SKADIS, backThickness, GRID, TILE_T, gridOf, snapSolid, snapCenters, skadisCenters };
})();
if (typeof module !== 'undefined') module.exports = B;
