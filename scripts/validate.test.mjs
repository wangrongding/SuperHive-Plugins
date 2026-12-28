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


function samplePackage(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), "sh-registry-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, "plugins", "sample");
  mkdirSync(dir, { recursive: true });
  const manifest = {
    id: "sample", name: "Sample", version: "1.0.0", engines: { superhive: ">=0.9.10" },
  };
  const json = JSON.stringify(manifest);
  const write = (file, data) => writeFileSync(path.join(dir, file), data);
  write("superhive-plugin.json", json);
  const catalog = (overrides = {}) => writeFileSync(
    path.join(root, "catalog.meta.json"),
    JSON.stringify({
      schemaVersion: 1, repository: "example/plugins", defaultBranch: "main",
      categories: [{ id: "utility", name: "Utility" }], ...overrides,
    }),
  );
  catalog();
  return { root, dir, write, catalog, manifest, bytes: Buffer.byteLength(json) };
}

const MiB = 1024 * 1024;

test("counts the manifest toward the 64 file limit and allows .txt", (t) => {
  const { root, write } = samplePackage(t);
  write("notes.txt", "ok");
  for (let i = 0; i < 62; i++) write(i + ".js", "");
  assert.equal(buildRegistry(root).plugins[0].files.length, 64);
  write("extra.js", "");
  assert.throws(() => buildRegistry(root), /64 files/);
});

test("accepts exactly 1 MiB, rejects the next byte before publication", (t) => {
  const { root, write } = samplePackage(t);
  write("icon.png", Buffer.alloc(MiB));
  assert.ok(buildRegistry(root).plugins[0].totalBytes > MiB);
  write("icon.png", Buffer.alloc(MiB + 1));
  assert.throws(() => buildRegistry(root), /1048576 bytes/);
});

test("accepts exactly 5 MiB including the manifest and rejects one extra byte", (t) => {
  const { root, write, bytes } = samplePackage(t);
  for (let i = 0; i < 4; i++) write(i + ".js", Buffer.alloc(MiB));
  write("last.js", Buffer.alloc(MiB - bytes));
  assert.equal(buildRegistry(root).plugins[0].totalBytes, 5 * MiB);
  write("extra.js", "!");
  assert.throws(() => buildRegistry(root), /5242880 bytes/);
});

test("rejects hidden, too long and case-conflicting package paths", (t) => {
  const { root, dir, write } = samplePackage(t);
  write(".source.json", "{}");
  assert.throws(() => buildRegistry(root), /path/);
  rmSync(path.join(dir, ".source.json"));
  const long = "a".repeat(238) + ".js";
  write(long, "");
  assert.throws(() => buildRegistry(root), /path/);
  rmSync(path.join(dir, long));
  // Case-insensitive filesystems cannot create both names.
  write("readme.md", "a");
  write("README.md", "b");
  if (readFileSync(path.join(dir, "readme.md"), "utf8") === "a") {
    assert.throws(() => buildRegistry(root), /case/i);
  }
});

test("only packaged files can serve as panel entries", (t) => {
  const { root, write, manifest } = samplePackage(t);
  write("panel.html", "<p>OK</p>");
  write("superhive-plugin.json", JSON.stringify({
    ...manifest, contributes: { panels: [{ id: "main", title: "Main", entry: "./panel.html" }] },
  }));
  assert.throws(() => buildRegistry(root), /entry/);
});

test("rejects metadata which would invalidate the client registry", (t) => {
  const { root, catalog, manifest } = samplePackage(t);
  for (const overrides of [
    { schemaVersion: 2 }, { repository: "missing-owner" }, { defaultBranch: "../main" },
    { categories: [{ id: "utility", name: "x".repeat(41) }] },
    { plugins: { sample: { tags: [""] } } },
    { plugins: { sample: { tags: ["a".repeat(33)] } } },
    { plugins: { sample: { tags: Array(17).fill("tag") } } },
  ]) {
    catalog(overrides);
    assert.throws(() => buildRegistry(root), /catalog.meta.json/);
  }
  assert.equal(validateManifest({ ...manifest, engines: { superhive: "v".repeat(65) } }).ok, false);
  assert.equal(validateManifest({ ...manifest, id: "testing" }).ok, false);
});

for (const flag of ["official", "featured"]) {
  test(`requires a boolean for ${flag} and defaults to false when omitted`, (t) => {
    const { root, catalog } = samplePackage(t);
    assert.equal(buildRegistry(root).plugins[0][flag], false);
    for (const value of [true, false, "false", "true", 0, 1, null, [], {}]) {
      catalog({ plugins: { sample: { [flag]: value } } });
      if (typeof value === "boolean") {
        assert.equal(buildRegistry(root).plugins[0][flag], value);
      } else {
        assert.throws(() => buildRegistry(root), new RegExp(`plugins.sample.${flag}`));
      }
    }
  });
}

test("rejects oversized registry JSON in bytes and more than 200 plugins", (t) => {
  const { root, catalog } = samplePackage(t);
  catalog({ categories: [{ id: "utility", name: "Utility", extra: "大".repeat(700_000) }] });
  assert.throws(() => buildRegistry(root), /registry.json exceeds 2 MiB/);
  catalog();
  for (let i = 0; i < 200; i++) mkdirSync(path.join(root, "plugins", "plugin-" + i));
  assert.throws(() => buildRegistry(root), /200 plugins/);
});

test("matches trimmed enum choices and rejects malformed action fields without throwing", (t) => {
  const { manifest } = samplePackage(t);
  const resource = {
    name: "records",
    fields: [{ name: "state", type: "enum", values: [" ready", "done"] }],
    actions: [{ name: "finish", operation: "update", transition: { field: "state", from: ["ready"], to: "done" } }],
  };
  const check = (patch) => validateManifest({
    ...manifest, apiVersion: 2, permissions: ["records:read", "records:write"],
    contributes: { resources: [{ ...resource, ...patch }] },
  }).ok;
  assert.equal(check({}), true);
  assert.equal(check({ fields: [{ ...resource.fields[0], values: ["ready ", "ready", "done"] }] }), false);
  assert.equal(check({ actions: [{ ...resource.actions[0], fields: null }] }), false);
  assert.equal(check({ actions: [{ ...resource.actions[0], operation: "create", fields: {} }] }), false);
  assert.equal(check({ fields: [null] }), false);
  assert.equal(validateManifest({ ...manifest, contributes: { panels: null } }).ok, false);
});
