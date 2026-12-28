// Prepojenie enginu so správami Workera (U-7).
// Tento súbor beží aj v hlavnom vlákne a v Node, preto smie počúvať správy len vtedy,
// keď existuje WorkerGlobalScope. Worker sa skladá z Blobu s textom skriptu #bf-core.
(function () {
  'use strict';
  const BF = globalThis.BF;
})();
