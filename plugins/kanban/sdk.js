/* global window, crypto */
/**
 * SuperHive Plugin Sandbox SDK (v2 compatible classic IIFE).
 * Matches @superhive/protocol plugin-sdk.ts over postMessage (superhive: 1).
 * Works in opaque-origin sandboxed iframes (sandbox="allow-scripts allow-forms").
 */
(function (globalScope) {
  "use strict";

  class PluginClientError extends Error {
    constructor(code, message) {
      super(message);
      this.name = "PluginClientError";
      this.code = code;
    }
  }

  /**
   * Generates a unique clientMessageId safe in opaque-origin / non-secure iframes
   * where crypto.randomUUID may be unavailable.
   */
  function createClientMessageId(prefix) {
    const head = prefix ? String(prefix) + "-" : "";
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      let hex = "";
      for (let i = 0; i < bytes.length; i++) {
        hex += bytes[i].toString(16).padStart(2, "0");
      }
      return head + hex;
    }
    return head + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  const lastRequestId = new WeakMap();

  function createPluginClient(frame) {
    const win = frame || window;
    const pending = new Map();
    const listeners = new Set();
    let disposed = false;

    const handle = function (event) {
      if (event.source !== win.parent) return;
      const response = event.data;
      if (!response || response.superhive !== 1) return;
      if (response.kind === "event") {
        for (const listener of listeners) {
          listener(response);
        }
      } else if (response.kind === "result" || response.kind === "error") {
        const resolver = pending.get(response.id);
        if (resolver) resolver(response);
      }
    };

    win.addEventListener("message", handle);

    function request(method, params) {
      return new Promise(function (resolve, reject) {
        if (disposed || win.parent === win) {
          reject(new PluginClientError("DISCONNECTED", "Plugin host unavailable"));
          return;
        }
        const id = (lastRequestId.get(win) || 0) + 1;
        lastRequestId.set(win, id);
        const timer = win.setTimeout(function () {
          pending.delete(id);
          reject(new PluginClientError("DISCONNECTED", "Plugin request timed out"));
        }, 15000);
        pending.set(id, function (reply) {
          win.clearTimeout(timer);
          pending.delete(id);
          if (reply.kind === "error") {
            reject(new PluginClientError(reply.code, reply.message));
          } else {
            resolve(reply.result);
          }
        });
        try {
          win.parent.postMessage(
            { superhive: 1, kind: "request", id: id, method: method, params: params },
            "*",
          );
        } catch (error) {
          pending.delete(id);
          win.clearTimeout(timer);
          reject(error);
        }
      });
    }

    function on(eventName, listener) {
      const fn = function (message) {
        if (message.event === eventName) listener(message.data);
      };
      listeners.add(fn);
      return function () {
        listeners.delete(fn);
      };
    }

    return {
      host: {
        has: function (method) {
          return request("host.has", { method: method }).catch(function (error) {
            if (error instanceof PluginClientError && error.code === "UNKNOWN_METHOD") return false;
            throw error;
          });
        },
      },
      context: {
        get: function () {
          return request("context.get");
        },
      },
      room: {
        members: function () {
          return request("room.members");
        },
        messages: function (limit) {
          return request("room.messages", { limit: limit == null ? 20 : limit });
        },
      },
      composer: {
        insert: function (text) {
          return request("composer.insert", { text: text });
        },
      },
      storage: {
        get: function (key) {
          return request("storage.get", { key: key });
        },
        set: function (key, value) {
          return request("storage.set", { key: key, value: value });
        },
        delete: function (key) {
          return request("storage.delete", { key: key });
        },
      },
      records: {
        list: function (query) {
          return request("records.list", query);
        },
        get: function (query) {
          return request("records.get", query);
        },
        history: function (query) {
          return request("records.history", query);
        },
      },
      actions: {
        run: function (query) {
          return request("actions.run", query);
        },
      },
      events: {
        on: on,
        subscribe: function (listener) {
          const off = on("plugin.records.changed", listener);
          return request("events.subscribe").then(
            function () {
              return off;
            },
            function (error) {
              off();
              throw error;
            },
          );
        },
      },
      dispose: function () {
        disposed = true;
        win.removeEventListener("message", handle);
        listeners.clear();
        for (const entry of pending.entries()) {
          entry[1]({
            superhive: 1,
            kind: "error",
            id: entry[0],
            code: "DISCONNECTED",
            message: "Client disposed",
          });
        }
      },
    };
  }

  globalScope.SuperHive = {
    createPluginClient: createPluginClient,
    PluginClientError: PluginClientError,
    createClientMessageId: createClientMessageId,
  };
})(typeof window !== "undefined" ? window : globalThis);
