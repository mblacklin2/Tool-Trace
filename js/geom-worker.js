/* Geometry worker: builds holder meshes off the main thread. */
// the page passes its release version (?v=…) so the worker loads matching files
const q = self.location.search || '';
importScripts('kernel.js' + q, 'builder.js' + q);
self.onmessage = e => {
  const r = B.runJob(e.data);
  self.postMessage(r.msg, r.transfer);
};
