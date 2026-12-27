// Share only concurrent reads for the same live subscription. Never reuse a
// completed result, including after an error, a range change or an account switch.
window.MarvelReads = (() => {
  const pending = new WeakMap();
  return function readOnce(scope, load) {
    if (pending.has(scope)) return pending.get(scope);
    const request = Promise.resolve(load()).finally(() => pending.delete(scope));
    pending.set(scope,request);
    return request;
  };
})();
