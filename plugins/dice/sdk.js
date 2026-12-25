/* global window */
(() => {
  let next = 1;
  const pending = new Map();
  const listeners = new Map();
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    const data = event.data;
    if (!data || data.superhive !== 1) return;
    if (data.kind === "result" || data.kind === "error") {
      const entry = pending.get(data.id);
      if (!entry) return;
      pending.delete(data.id);
      if (data.kind === "result") entry.resolve(data.result);
      else entry.reject(Object.assign(new Error(data.message), { code: data.code }));
    } else if (data.kind === "event") {
      for (const fn of listeners.get(data.event) ?? []) fn(data.data);
    }
  });
  window.superhive = {
    call(method, params) {
      const id = next++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        window.parent.postMessage({ superhive: 1, kind: "request", id, method, params }, "*");
      });
    },
    on(event, fn) {
      listeners.set(event, [...(listeners.get(event) ?? []), fn]);
    },
  };
})();
