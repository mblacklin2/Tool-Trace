# Tool-Trace

Photograph a tool, trace it, and download a 3D-printable holder STL that mounts on a
[Multiboard](https://multiboard.io) wall. Everything runs in the browser: photos are never uploaded.

## What it does

1. **Photo** – shoot the tool lying flat on the printable calibration mat (`assets/calibration-mat-*.pdf`), or next to a card/ruler.
2. **Scale** – the mat's 28–30 ID tags (plus four corner squares) fix scale, camera perspective and radial lens distortion by least squares; covered or damaged tags are skipped and the fit error is reported. Older four-square mats and a reference line of known length also work.
3. **Outline** – automatic trace (standard colour segmentation or the optional AI trace), then sub-pixel edge snapping and soft-shadow suppression. Points can be edited by hand.
4. **Holder & STL** – choose a holder type and a mount, preview it in 3D on a Multiboard, and download an STL already oriented for printing (no supports).

Holder types

| Type | Description | Prints |
|---|---|---|
| Tray | shelf with a tool-shaped pocket, finger notches, label | upright |
| Vertical | tool drops in from above; retainer bar across the front | on its back |
| Flat on board – Hooks | 2–3 support hooks with front lips, 45° gussets, optional stand-off | upright |
| Flat on board – Contour ledge | shelf following the bottom of the tool | upright |
| Flat on board – Shadow plate | recessed outline with snap clips | on its back |
| Gridfinity bin | 42 mm grid drawer bin with a tool pocket, optional stacking lip and magnet holes (tray style only) | flat on its feet |

Mounts: Multipoint slot (community beta profile), Multiconnect slot (published profile), Multipoint Rail channel (beta),
Multiboard octagon snaps, IKEA SKÅDIS (push-in clips or classic hooks), or a Gridfinity bin instead of a board mount.
A fit-test coupon STL is available for each (for Gridfinity: a 1×1×2 block to check the feet, magnets and lip).

- **Octagon snaps** push into the Multiboard large holes (Multiholes, 25 mm grid): a 21.1 mm octagonal plug 6.2 mm long
  with a latch ridge on top and two spring arms with bumps, modelled on a working push-fit snap. Default: the outer
  holes of the top row (plus the bottom row on tall plates); every hole in the top row or every hole are options.
  The underside is a 45° V so the snaps print upright without supports.
- **IKEA SKÅDIS** (5 × 15 mm slots on a 40 mm grid, 5 mm board; the plate snaps to a 20 mm grid): push-in clips with
  two barbed fingers and a 45° underside print without supports; classic hooks (tab plus a lip that drops behind the
  board) need slicer supports under the lips. Both add anti-tilt pegs in the slots 40 mm lower when the plate reaches.
- Snaps and SKÅDIS parts stick out of the back, so those holders print standing upright (the vertical cradle too);
  they are not offered for the shadow plate, which prints on its back.

Finger notches (trays and Gridfinity bins): add up to eight, each with its own diameter. In the Layout view, drag a
notch to move it, double-click the pocket edge to add one, or select one and press Delete. Notches snap to the pocket
edge and stay attached to the tool when the outline is rotated.

The calibration mat's bottom scale reads 100 mm above the line and 4 in below it. Measured marker distances and
reference-line lengths can be typed in millimetres or inches.

## Outline editing (step 3)

Trace methods: Standard (in-browser vision), AI (SlimSAM), or **Draw**: click around the tool to place the
vertices of a polygon and click the first point (or double-click, or press Enter) to close it. Backspace removes
the last point while drawing; dragging pans. Any outline, traced or drawn, can be edited: drag vertices,
double-click an edge to add a vertex, select one and press Delete. **Right-click (or long-press) a segment** to
convert it to an arc; drag the arc's round grip to shape it (the arc passes through the grip, and the grip is stored
relative to the segment so it follows its end points). Right-click an arc to turn it back into a straight segment.
Arcs are kept in design files as `[x, y, u, v]` vertices (`js/shape.js`) and flattened to short segments
(0.05 mm chord error) for measuring and building.

## Design files (.tooltrace)

“Save design” downloads a `.tooltrace` file; “Open design” (or dropping the file on the workspace) restores it, ready
to keep editing at step 4. The file is JSON (format `tool-trace-design`, version 1; layout documented in `js/project.js`):
the original photo and the rectified photo as embedded JPEGs, the scale and trace settings, the outline in mm, the
finger notches and every holder setting. Because it embeds the photo, expect a few MB. Opened files are validated:
unknown keys are dropped and every value is type- and range-checked.

“Start over” (or clicking the Tool-Trace logo) clears everything and returns to step 1, with an offer to save first.

## Run locally

It is a static site with no build step. Serve the folder with any web server (module workers need `http://`, not `file://`):

```
python -m http.server 8000
# then open http://localhost:8000
```

## Deploy

GitHub Pages: *Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)`*.
Any static host works (Cloudflare Pages, Netlify, your own server). The AI trace needs internet access to
`cdn.jsdelivr.net` (Transformers.js) and `huggingface.co` (model weights) on first use.

## Project layout

```
index.html            page
css/app.css           styles (light and dark themes)
js/kernel.js          geometry kernel: earcut, BSP CSG, raster offsets, marching squares, STL
js/builder.js         holder + mount geometry
js/tags.js            calibration tag dictionary, mat layout, tag detector, least-squares homography + lens fit
js/vision.js          mat detection, rectification, segmentation, edge refinement, mat PDF
js/project.js         .tooltrace design file: pack and validate
js/shape.js           outline polygons with arc segments
js/app.js             UI, image editor, WebGL preview
js/geom-worker.js     geometry Web Worker
js/sam-worker.js      AI segmentation module worker (SlimSAM via Transformers.js)
assets/               calibration mat PDFs, favicon
tools/make-mats.js    regenerates the mat PDFs
tools/stamp.py        stamps a release version on script/style/worker URLs (run before each release)
tests/                Node test suites (geometry, stress, vision, trace accuracy)
```

## Tests

```
node tests/test_kernel.js
node tests/test_builder.js        # every holder type × mount, checks watertight meshes
node tests/test_stress.js 7 120   # randomised outlines and parameters
node tests/test_vision.js         # marker detection + scale on synthetic photos
node tests/test_tags.js           # tag mat: detection, occlusion, perspective, lens distortion
node tests/test_project.js        # .tooltrace design files, multiple finger notches
node tests/test_shape.js          # outline arcs: grips, flattening, splitting
node tests/test_trace_accuracy.js # edge accuracy with blur, noise and shadows
```

## Accuracy notes

- Mount geometry comes from published/community dimensions, not official CAD. Print the fit-test coupon first and
  tune **Mount fit** (±0.05 mm steps).
- On synthetic test photos the traced edge lands within ~0.05 mm (mean) of the true edge at ~5.5 px/mm.
- With the tag mat, the photo-to-mat mapping is within ~0.03 mm on synthetic photos, including simulated lens
  distortion that puts a four-corner fit off by up to 1.8 mm.

See [NOTICE.md](NOTICE.md) for credits and third-party licences.
