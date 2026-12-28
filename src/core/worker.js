// Prepojenie enginu so správami Workera (U-7).
// Tento súbor beží aj v hlavnom vlákne a v Node, preto smie počúvať správy len vtedy,
// keď existuje WorkerGlobalScope. Worker sa skladá z Blobu s textom skriptu #bf-core.
//
// Protokol so session.js:
//   Worker po štarte pošle            {ready: true}
//   prijme                            {id, method, args}
//   odpovie                           {id, result} alebo {id, error: {code, params}}
(function () {
  'use strict';
  const BF = globalThis.BF;
  if (typeof WorkerGlobalScope === 'undefined' || !(globalThis instanceof WorkerGlobalScope)) return;

  const engine = BF.createEngine();
  globalThis.onmessage = async ({ data: { id, method, args } }) => {
    try {
      postMessage({ id, result: await engine[method](...args) });
    } catch (err) {
      if (!(err instanceof BF.Err)) console.error(err);
      postMessage({ id, error: err instanceof BF.Err ? { code: err.code, params: err.params } : { code: 'internal', params: {} } });
    }
  };
  postMessage({ ready: true });
})();
