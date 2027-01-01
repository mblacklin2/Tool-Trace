/* Tool-Trace outline shapes: closed polygons whose segments can be straight lines or arcs.
 *
 * An outline is an array of vertices. A vertex is [x, y] when the segment to the next vertex is a
 * straight line, or [x, y, u, v] when that segment is an arc. The arc passes through a grip point
 * stored in the segment's own frame:
 *
 *     grip = a + u·(b − a) + v·perp(b − a),   perp(d) = (−d.y, d.x)
 *
 * so dragging either end vertex keeps the arc's shape. u = 0.5, v = ±0.5 is a half circle.
 * Everything that needs plain points (the builder, measurements, files) uses flatten().
 */
(function (root) {
  'use strict';
  const EPS = 1e-9;
  const isArc = p => p.length >= 4 && isFinite(p[2]) && isFinite(p[3]) && Math.abs(p[3]) > 1e-3;
  const nextOf = (ring, i) => ring[(i + 1) % ring.length];

  function grip(a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    return [a[0] + a[2] * dx - a[3] * dy, a[1] + a[2] * dy + a[3] * dx];
  }
  // make the arc from a to b pass through m (a gets u, v); returns a
  function setGrip(a, b, m) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
    const rx = m[0] - a[0], ry = m[1] - a[1];
    const u = (rx * dx + ry * dy) / L2, v = (-rx * dy + ry * dx) / L2;
    a.length = 2; a.push(Math.max(-4, Math.min(5, u)), Math.max(-6, Math.min(6, v)));
    return a;
  }
  // circle through three points, or null when they are (nearly) in a line
  function circle3(a, m, b) {
    const ax = a[0], ay = a[1], bx = m[0], by = m[1], cx = b[0], cy = b[1];
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    const scale = Math.max(Math.hypot(bx - ax, by - ay), Math.hypot(cx - ax, cy - ay), 1e-6);
    if (Math.abs(d) < 1e-9 * scale * scale) return null;
    const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
    const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
    const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
    return { x: ux, y: uy, r: Math.hypot(ax - ux, ay - uy) };
  }
  const TAU = Math.PI * 2;
  const ccw = (from, to) => { let d = to - from; while (d < 0) d += TAU; while (d >= TAU) d -= TAU; return d; };
  // the arc from a to b through m: centre, radius, start angle and signed sweep
  function arcOf(a, b) {
    if (!isArc(a)) return null;
    const m = grip(a, b), c = circle3(a, m, b);
    if (!c) return null;
    const ta = Math.atan2(a[1] - c.y, a[0] - c.x), tm = Math.atan2(m[1] - c.y, m[0] - c.x), tb = Math.atan2(b[1] - c.y, b[0] - c.x);
    let sw = ccw(ta, tb);
    if (ccw(ta, tm) > sw) sw -= TAU;           // the grip is on the other way round
    return { c, ta, sw, m };
  }
  // points strictly between a and b along the segment (none for a line); maxErr is the chord error
  function inner(a, b, maxErr) {
    const A = arcOf(a, b);
    if (!A) return [];
    const err = Math.min(maxErr || 0.05, A.c.r * 0.5);
    const step = 2 * Math.acos(Math.max(-1, 1 - err / A.c.r));
    const n = Math.max(4, Math.min(360, Math.ceil(Math.abs(A.sw) / Math.max(step, 1e-3))));
    const out = [];
    for (let k = 1; k < n; k++) { const t = A.ta + A.sw * k / n; out.push([A.c.x + A.c.r * Math.cos(t), A.c.y + A.c.r * Math.sin(t)]); }
    return out;
  }
  // plain [x, y] ring with arcs replaced by short segments
  function flatten(ring, maxErr) {
    const out = [];
    ring.forEach((p, i) => { out.push([p[0], p[1]]); if (isArc(p)) for (const q of inner(p, nextOf(ring, i), maxErr)) out.push(q); });
    return out;
  }
  // the segment i -> i+1 as a polyline including both ends
  function segment(ring, i, maxErr) { const a = ring[i], b = nextOf(ring, i); return [[a[0], a[1]], ...inner(a, b, maxErr), [b[0], b[1]]]; }
  const arcCount = ring => ring.reduce((n, p) => n + (isArc(p) ? 1 : 0), 0);
  function signedArea(r) { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }

  // turn segment i into an arc that bulges outwards (away from the inside of the shape)
  function toArc(ring, i, bulge) {
    const a = ring[i];
    const outward = signedArea(flatten(ring)) > 0 ? -1 : 1;  // perp is the left normal; CCW shapes have the inside on the left
    a.length = 2; a.push(0.5, outward * (bulge == null ? 0.2 : bulge));
    return ring;
  }
  function toLine(ring, i) { ring[i].length = 2; return ring; }

  // closest point on segment i to q, with the fraction t along it (0 at vertex i, 1 at the next)
  function closestOnSegment(ring, i, q, maxErr) {
    const pts = segment(ring, i, maxErr);
    let best = null, bd = Infinity, acc = 0, bestAt = 0; const lens = [];
    for (let k = 0; k + 1 < pts.length; k++) lens.push(Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]));
    const total = lens.reduce((s, l) => s + l, 0) || 1;
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k], b = pts[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2));
      const p = [a[0] + t * dx, a[1] + t * dy], d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < bd) { bd = d; best = p; bestAt = acc + t * lens[k]; }
      acc += lens[k];
    }
    return { p: best, d: bd, t: bestAt / total };
  }
  // insert a vertex on segment i at fraction t; an arc is split into two arcs on the same circle
  function split(ring, i, t, q) {
    const a = ring[i], b = nextOf(ring, i), A = arcOf(a, b);
    if (!A) { ring.splice(i + 1, 0, [q[0], q[1]]); return i + 1; }
    const at = th => [A.c.x + A.c.r * Math.cos(th), A.c.y + A.c.r * Math.sin(th)];
    const tq = A.ta + A.sw * t, p = at(tq);
    const nv = [p[0], p[1]];
    ring.splice(i + 1, 0, nv);
    setGrip(a, nv, at(A.ta + A.sw * t / 2));
    setGrip(nv, b, at(tq + A.sw * (1 - t) / 2));
    return i + 1;
  }
  // delete vertex i; the merged segment becomes a straight line
  function remove(ring, i) {
    if (ring.length <= 3) return false;
    const prev = (i - 1 + ring.length) % ring.length;
    ring[prev].length = 2;
    ring.splice(i, 1);
    return true;
  }
  // true if a vertex list (plus arcs) is a usable closed shape
  function valid(ring) { return Array.isArray(ring) && ring.length >= 3 && Math.abs(signedArea(flatten(ring))) > 1; }

  root.SH = { isArc, grip, setGrip, circle3, arcOf, inner, flatten, segment, arcCount, signedArea, toArc, toLine, closestOnSegment, split, remove, valid };
  if (typeof module !== 'undefined') module.exports = root.SH;
})(typeof self !== 'undefined' ? self : this);
