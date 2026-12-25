import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { buildRegistry } from "./build-registry.mjs";
import { validateManifest, validatePluginDir } from "./validate.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("all bundled plugins and v2-starter template pass strict validation", () => {
  const dirs = [
    path.join(repoRoot, "plugins", "dice"),
    path.join(repoRoot, "plugins", "kanban"),
    path.join(repoRoot, "plugins", "decisions"),
    path.join(repoRoot, "plugins", "bookmarks"),
    path.join(repoRoot, "templates", "v2-starter"),
  ];
  for (const dir of dirs) {
    const res = validatePluginDir(dir);
    assert.equal(res.ok, true, `${dir} failed: ${res.errors.join("; ")}`);
  }
});

test("buildRegistry produces complete metadata and file hashes for all plugins", () => {
  const reg = buildRegistry(repoRoot);
  assert.equal(reg.schemaVersion, 1);
  assert.ok(reg.plugins.length >= 4);
  for (const p of reg.plugins) {
    assert.ok(p.files.length >= 2, `${p.id} should list files`);
    assert.ok(p.files.some((f) => f.path === "superhive-plugin.json"));
    for (const f of p.files) {
      assert.match(f.sha256, /^[a-f0-9]{64}$/);
      assert.ok(f.bytes > 0);
    }
  }
});

test("rejects transition-only field included in action.fields", () => {
  const res = validateManifest(
    {
      apiVersion: 2,
      id: "bad-transition",
      name: "Bad",
      version: "0.1.0",
      engines: { superhive: ">=0.9.10" },
      permissions: ["records:read", "records:write"],
      contributes: {
        resources: [
          {
            name: "items",
            fields: [
              { name: "title", type: "text", required: true },
              { name: "status", type: "enum", required: true, values: ["open", "closed"] },
            ],
            actions: [
              {
                name: "create",
                operation: "create",
                fields: ["title", "status"],
                transition: { field: "status", to: "open" },
              },
            ],
          },
        ],
      },
    },
    "bad-transition",
  );
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes("transition-only")));
});

test("rejects member field without members:read permission", () => {
  const res = validateManifest(
    {
      apiVersion: 2,
      id: "missing-members",
      name: "Missing Members",
      version: "0.1.0",
      engines: { superhive: ">=0.9.10" },
      permissions: ["records:read", "records:write"],
      contributes: {
        resources: [
          {
            name: "items",
            fields: [{ name: "owner", type: "member" }],
            actions: [{ name: "add", operation: "create", fields: ["owner"] }],
          },
        ],
      },
    },
    "missing-members",
  );
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes("members:read")));
});

test("rejects v2 features declared under apiVersion 1", () => {
  const res = validateManifest(
    {
      apiVersion: 1,
      id: "bad-v1",
      name: "Bad V1",
      nameEn: "Not allowed in v1",
      version: "0.1.0",
      engines: { superhive: ">=0.4.0" },
      permissions: [],
    },
    "bad-v1",
  );
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes("apiVersion: 2")));
});

test("rejects external CDN scripts in panel HTML and path escape in MCP args", () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "sh-plugin-test-"));
  try {
    const dir = path.join(tmp, "bad-plugin");
    mkdirSync(dir);
    writeFileSync(
      path.join(dir, "superhive-plugin.json"),
      JSON.stringify({
        id: "bad-plugin",
        name: "Bad",
        version: "0.1.0",
        engines: { superhive: ">=0.4.0" },
        contributes: {
          panels: [{ id: "main", title: "Bad", entry: "panel.html" }],
          mcpServers: [
            { name: "bad", command: "node", args: ["../outside.mjs"], description: "bad" },
          ],
        },
      }),
    );
    writeFileSync(
      path.join(dir, "panel.html"),
      '<!doctype html><script src="https://cdn.example.com/app.js"></script>',
    );
    const res = validatePluginDir(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes("CSP")));
    assert.ok(res.errors.some((e) => e.includes("escapes plugin folder")));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("v2 sdk.js works in an opaque-origin window without crypto.randomUUID", async () => {
  const code = readFileSync(path.join(repoRoot, "templates", "v2-starter", "sdk.js"), "utf8");
  const handlers = new Set();
  const posted = [];
  const parentWin = {
    postMessage(msg, target) {
      posted.push({ msg, target });
      if (msg.kind === "request") {
        queueMicrotask(() => {
          for (const fn of handlers) {
            fn({
              source: parentWin,
              data: { superhive: 1, kind: "result", id: msg.id, result: { ok: true, method: msg.method } },
            });
          }
        });
      }
    },
  };
  const fakeWindow = {
    parent: parentWin,
    addEventListener(type, fn) {
      if (type === "message") handlers.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === "message") handlers.delete(fn);
    },
    setTimeout,
    clearTimeout,
  };
  const sandbox = { window: fakeWindow, globalThis: fakeWindow, crypto: {} };
  vm.runInNewContext(code, sandbox);

  assert.ok(fakeWindow.SuperHive);
  const cid1 = fakeWindow.SuperHive.createClientMessageId("test");
  const cid2 = fakeWindow.SuperHive.createClientMessageId("test");
  assert.match(cid1, /^test-/);
  assert.notEqual(cid1, cid2);

  const client = fakeWindow.SuperHive.createPluginClient(fakeWindow);
  const res = await client.context.get();
  assert.deepEqual(res, { ok: true, method: "context.get" });
  assert.equal(posted[0].target, "*");
  client.dispose();
});

