/* Tool-Trace design file (.tooltrace)
 *
 * A design file is UTF-8 JSON. It holds everything needed to reopen a design
 * and keep editing it: the photo, the scale, the traced outline (in mm) and
 * every holder setting. Images are embedded as base64 data URLs.
 *
 *   {
 *     "format": "tool-trace-design", "version": 1,
 *     "app": "Tool-Trace", "savedAt": ISO date, "name": "13 mm",
 *     "example": false,
 *     "images": { "source": "data:image/jpeg;base64,…", "work": "data:…" | null },
 *     "work":   { "mmPerPx": 0.1, "width": 2000, "height": 2600, "isSource": false },
 *     "scale":  { "mode": "mat"|"line", "paper": "letter"|"a4", "matPts": [[x,y]×4],
 *                 "linePts": [[x,y]×2], "refLen": "85.6", "refPreset": "85.6", "refUnit": "mm"|"in",
 *                 "measDx": "", "measDy": "", "measUnit": "mm"|"in", "matManual": false,
 *                 "matFit": { "rmsMm", "used", "total", "lens" } | null },
 *     "trace":  { "method", "refine", "shadows", "threshold", "seed", "points": [[x,y,label]], "tapLabel" },
 *     "outline": [[x,y] | [x,y,u,v], …]   (mm, in the rectified photo frame; [x,y,u,v] = the
 *                 segment after this vertex is an arc through its grip, see js/shape.js),
 *     "rot": 0, "design": { …holder settings… }
 *   }
 *
 * parse() never trusts the file: unknown keys are dropped, every value is
 * type- and range-checked, and a bad file raises an Error with a message
 * that can be shown to the user.
 */
(function (root) {
  'use strict';
  const FORMAT = 'tool-trace-design', VERSION = 1, EXT = '.tooltrace';
  const MAX_POINTS = 20000;

  const fin = v => typeof v === 'number' && isFinite(v);
  const r4 = v => Math.round(v * 1e4) / 1e4;
  function pts(a, n, lim) {
    if (!Array.isArray(a) || (n && a.length !== n)) return null;
    const out = [];
    for (const p of a) {
      if (!Array.isArray(p) || p.length < 2 || !fin(p[0]) || !fin(p[1])) return null;
      if (lim && (Math.abs(p[0]) > lim || Math.abs(p[1]) > lim)) return null;
      out.push([+p[0], +p[1]]);
    }
    return out;
  }
  function dataURL(s, what) {
    if (s == null) return null;
    if (typeof s !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) throw new Error('The ' + what + ' in this design file is damaged.');
    return s;
  }
  const numStr = v => (typeof v === 'string' && /^\s*(\d+(\.\d*)?|\.\d+)?\s*$/.test(v)) ? v.trim() : (fin(v) ? String(v) : '');

  // Copy only keys that exist in `defaults`, with the same type; numbers are clamped to `ranges`.
  function mergeTyped(defaults, src, ranges, enums) {
    const out = JSON.parse(JSON.stringify(defaults));
    if (!src || typeof src !== 'object') return out;
    for (const k of Object.keys(defaults)) {
      if (!(k in src)) continue;
      const v = src[k], dv = defaults[k];
      if (enums && enums[k]) { if (enums[k].includes(v)) out[k] = v; continue; }
      if (typeof dv === 'number' || (dv === null && k in (ranges || {}))) {
        if (v === null && dv === null) { out[k] = null; continue; }
        if (!fin(v)) continue;
        const r = ranges && ranges[k];
        out[k] = r ? Math.min(r[1], Math.max(r[0], v)) : v;
      } else if (typeof dv === 'boolean') { if (typeof v === 'boolean') out[k] = v; }
      else if (typeof dv === 'string') { if (typeof v === 'string') out[k] = v.slice(0, 200); }
      else if (dv === null) { /* no range: leave default */ }
    }
    return out;
  }

  const DESIGN_RANGES = {
    thickness: [0.5, 120], clearance: [0, 5], wall: [1, 20], floor: [0.4, 20], pdepth: [0.5, 60],
    cpct: [0, 100], fit: [-1, 1], notchD: [5, 60], barPos: [0, 100], barH: [3, 40],
    labelSize: [2, 30], standoff: [0, 40], lipH: [1, 40], seatT: [1, 40], recess: [0, 20],
  };
  const DESIGN_ENUMS = {
    mode: ['horizontal', 'vertical', 'flat'],
    // removed mounts (Big Thread bolts, pegboard hooks) in older files fall back to the default
    mount: ['multipoint', 'multiconnect', 'rail', 'snap', 'skadis', 'gridfinity'],
    snapCount: ['auto', 'row', 'all'],
    skadisStyle: ['clips', 'hooks'],
    flatStyle: ['hooks', 'ledge', 'clips'],
    hookCount: ['auto', '1', '2', '3', '4', '5', '6'],
    gfUnits: ['auto', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'],
  };

  // state -> plain object (images supplied by the caller as data URLs)
  function pack(st, images) {
    const out = {
      format: FORMAT, version: VERSION, app: 'Tool-Trace', savedAt: new Date().toISOString(),
      name: st.d.label || '', example: !!st.example,
      images: { source: images.source || null, work: images.work || null },
      work: st.work ? { mmPerPx: st.work.mmpp, width: st.work.img.width, height: st.work.img.height, isSource: !!images.workIsSource } : null,
      scale: {
        mode: st.scaleMode, paper: st.paper, matPts: st.matPts, linePts: st.linePts,
        refLen: st.inputs.refLen, refPreset: st.inputs.refPreset, refUnit: st.inputs.refUnit || 'mm',
        measDx: st.inputs.measDx, measDy: st.inputs.measDy, measUnit: st.inputs.measUnit || 'mm',
        matManual: !!st.matManual,
        matFit: st.matFit ? { rmsMm: st.matFit.rmsMm, used: st.matFit.used, total: st.matFit.total, lens: !!st.matFit.lens } : null,
      },
      trace: { method: st.tr.method, refine: st.tr.refine, shadows: st.tr.shadows, threshold: st.threshold, seed: st.seed, points: st.tr.points, tapLabel: st.tr.tapLabel },
      // a vertex is [x, y], or [x, y, u, v] when the segment after it is an arc (see js/shape.js)
      outline: st.outline ? st.outline.map(p => p.length >= 4 ? [r4(p[0]), r4(p[1]), r4(p[2]), r4(p[3])] : [r4(p[0]), r4(p[1])]) : null,
      rot: st.rot,
      design: st.d,
    };
    return JSON.stringify(out);
  }

  function parse(text, defaults) {
    let j;
    try { j = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { throw new Error('This isn’t a Tool-Trace design file (it isn’t valid JSON).'); }
    if (!j || typeof j !== 'object' || j.format !== FORMAT) throw new Error('This isn’t a Tool-Trace design file.');
    if (!Number.isInteger(j.version) || j.version < 1) throw new Error('This design file has no valid version number.');
    if (j.version > VERSION) throw new Error('This design file was saved by a newer version of Tool-Trace. Reload the page to get the latest version.');

    const outline = pts(j.outline, 0, 5000);
    if (!outline || outline.length < 3 || outline.length > MAX_POINTS) throw new Error('The outline in this design file is missing or damaged.');
    // keep arc segments: [x, y, u, v] with the grip in the segment frame (bounded like js/shape.js)
    j.outline.forEach((p, i) => { if (p.length >= 4 && fin(p[2]) && fin(p[3]) && Math.abs(p[2]) <= 5 && Math.abs(p[3]) <= 6) outline[i].push(+p[2], +p[3]); });

    const images = j.images || {};
    const source = dataURL(images.source, 'photo');
    const w = j.work || null;
    const work = w && fin(w.mmPerPx) && w.mmPerPx > 0 && w.mmPerPx < 100 ? {
      mmPerPx: w.mmPerPx, width: Number.isInteger(w.width) ? w.width : 0, height: Number.isInteger(w.height) ? w.height : 0,
      isSource: w.isSource === true, image: w.isSource === true ? null : dataURL(images.work, 'traced photo'),
    } : null;
    if (!work) throw new Error('This design file has no traced photo or scale.');
    if (!work.isSource && !work.image) throw new Error('The traced photo in this design file is missing.');
    if (work && work.isSource && !source) throw new Error('The photo in this design file is missing.');

    const sc = j.scale || {};
    const scale = {
      mode: sc.mode === 'line' ? 'line' : 'mat',
      paper: sc.paper === 'a4' ? 'a4' : 'letter',
      matPts: pts(sc.matPts, 4, 1e5), linePts: pts(sc.linePts, 2, 1e5),
      refLen: numStr(sc.refLen), refPreset: typeof sc.refPreset === 'string' ? sc.refPreset.slice(0, 20) : 'custom',
      measDx: numStr(sc.measDx), measDy: numStr(sc.measDy),
      refUnit: sc.refUnit === 'in' ? 'in' : 'mm', measUnit: sc.measUnit === 'in' ? 'in' : 'mm',
      matManual: sc.matManual === true,
      matFit: sc.matFit && fin(sc.matFit.rmsMm) && fin(sc.matFit.used) ? { rmsMm: sc.matFit.rmsMm, used: sc.matFit.used | 0, total: fin(sc.matFit.total) ? sc.matFit.total | 0 : 0, lens: !!sc.matFit.lens } : null,
    };

    const t = j.trace || {};
    const trace = {
      method: t.method === 'ai' || t.method === 'draw' ? t.method : 'standard',
      refine: t.refine !== false, shadows: t.shadows !== false,
      threshold: fin(t.threshold) ? Math.min(300, Math.max(1, t.threshold)) : null,
      seed: pts(t.seed ? [t.seed] : null, 1, 1e5) ? [+t.seed[0], +t.seed[1]] : null,
      points: Array.isArray(t.points) ? t.points.filter(p => Array.isArray(p) && fin(p[0]) && fin(p[1]) && (p[2] === 0 || p[2] === 1)).slice(0, 64).map(p => [p[0], p[1], p[2]]) : [],
      tapLabel: t.tapLabel === 0 ? 0 : 1,
    };

    const design = mergeTyped(defaults, j.design, DESIGN_RANGES, DESIGN_ENUMS);
    // finger notches: [{ at: [x, y] | null, d: diameter }], positions in the outline frame (mm)
    const jn = j.design && Array.isArray(j.design.notches) ? j.design.notches : null;
    if (jn) {
      design.notches = [];
      for (const n of jn.slice(0, 8)) {
        if (!n || typeof n !== 'object') continue;
        const at = n.at == null ? null : pts([n.at], 1, 5000);
        if (n.at != null && !at) continue;
        design.notches.push({ at: at ? at[0] : null, d: fin(n.d) ? Math.min(40, Math.max(8, n.d)) : (defaults.notchD || 22) });
      }
    }
    const rot = fin(j.rot) ? Math.round(Math.max(-180, Math.min(180, j.rot))) : 0;

    return { name: typeof j.name === 'string' ? j.name.slice(0, 200) : '', example: j.example === true, source, work, scale, trace, outline, rot, design };
  }

  function looksLikeDesign(file) {
    return !!file && (/\.tooltrace$/i.test(file.name || '') || /json/.test(file.type || ''));
  }

  root.PJ = { FORMAT, VERSION, EXT, pack, parse, looksLikeDesign };
  if (typeof module !== 'undefined') module.exports = root.PJ;
})(typeof self !== 'undefined' ? self : this);
