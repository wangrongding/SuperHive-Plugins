#!/usr/bin/env node
/**
 * Strict, zero-dependency validator for SuperHive plugins (v1 & v2) and registry.json.
 * Mirrors @superhive/protocol plugin-manifest.ts & plugin-resources.ts plus safety checks.
 * Never executes any code from the plugin being validated.
 */
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

export const MANIFEST_FILE = "superhive-plugin.json";

const PLUGIN_ID_RE = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const PANEL_ID_RE = /^[a-z0-9-]{1,32}$/;
const ENTRY_RE = /^(?!\/)(?!.*\.\.)[\w./-]+\.html$/;
const COMMAND_NAME_RE = /^[a-z][a-z0-9-]{0,23}$/;
const MCP_NAME_RE = /^[a-z0-9_-]{1,32}$/;
const KEY_RE = /^[a-z][a-zA-Z0-9_-]{0,39}$/;

const ALLOWED_PERMISSIONS = new Set([
  "room:read",
  "members:read",
  "composer:write",
  "records:read",
  "records:write",
  "storage:write",
]);

const ALLOWED_MANIFEST_KEYS = new Set([
  "apiVersion",
  "id",
  "name",
  "nameEn",
  "version",
  "description",
  "descriptionEn",
  "author",
  "homepage",
  "engines",
  "permissions",
  "guests",
  "contributes",
]);

const ALLOWED_CONTRIBUTES_KEYS = new Set(["resources", "panels", "commands", "mcpServers"]);

const ALLOWED_ASSET_EXTS = new Set([
  ".html",
  ".js",
  ".mjs",
  ".css",
  ".json",
  ".svg",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".woff2",
  ".md",
  ".txt",
]);

// Keep in sync with packages/protocol/src/plugin-market.ts (includes the manifest).
const MAX_PLUGIN_FILES = 64;
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_TOTAL_BYTES = 5 * 1024 * 1024;
const REPO_METADATA = new Set([".DS_Store", ".git", ".github", ".gitignore", ".npmignore", "node_modules"]);

function checkPackagePath(rel, seen) {
  if (rel.length > 240 || /[\x00-\x1f\x7f\\]/.test(rel) || /^[A-Za-z]:/.test(rel) ||
      rel.split("/").some((part) => !part || part.startsWith("."))) {
    throw new Error(`unsafe plugin file path: ${rel}`);
  }
  const key = rel.toLowerCase();
  if (seen.has(key)) throw new Error(`case-insensitive path conflict: ${rel}`);
  seen.add(key);
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertNoExtraKeys(obj, allowed, label, errors) {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) errors.push(`${label}: unknown field "${key}"`);
  }
}

function isValidKey(value) {
  return typeof value === "string" && KEY_RE.test(value) && !Object.hasOwn(Object.prototype, value);
}

function unique(list) {
  return new Set(list).size === list.length;
}

export function validateManifest(raw, expectedId) {
  const errors = [];
  if (!isPlainObject(raw)) return { ok: false, errors: ["manifest must be a JSON object"] };

  assertNoExtraKeys(raw, ALLOWED_MANIFEST_KEYS, "manifest", errors);

  const apiVersion = raw.apiVersion === undefined ? 1 : raw.apiVersion;
  if (apiVersion !== 1 && apiVersion !== 2) {
    errors.push("apiVersion must be 1 or 2");
  }

  if (typeof raw.id !== "string" || raw.id.length < 3 || raw.id.length > 64 || !PLUGIN_ID_RE.test(raw.id)) {
    errors.push("id must be 3-64 chars of lowercase letters, digits, dots, or hyphens");
  } else if (raw.id === "testing") {
    errors.push('id "testing" is reserved for a built-in plugin');
  } else if (expectedId && raw.id !== expectedId) {
    errors.push(`id "${raw.id}" must match folder name "${expectedId}"`);
  }

  if (typeof raw.name !== "string" || raw.name.length < 1 || raw.name.length > 40) {
    errors.push("name must be a string of 1-40 chars");
  }
  if (raw.nameEn !== undefined && (typeof raw.nameEn !== "string" || raw.nameEn.length < 1 || raw.nameEn.length > 40)) {
    errors.push("nameEn must be a string of 1-40 chars");
  }
  if (typeof raw.version !== "string" || !SEMVER_RE.test(raw.version)) {
    errors.push("version must be valid semver (x.y.z)");
  }
  if (raw.description !== undefined && (typeof raw.description !== "string" || raw.description.length > 200)) {
    errors.push("description must be a string up to 200 chars");
  }
  if (raw.descriptionEn !== undefined && (typeof raw.descriptionEn !== "string" || raw.descriptionEn.length < 1 || raw.descriptionEn.length > 200)) {
    errors.push("descriptionEn must be a string of 1-200 chars");
  }
  if (raw.author !== undefined && (typeof raw.author !== "string" || raw.author.length > 80)) {
    errors.push("author must be a string up to 80 chars");
  }
  if (raw.homepage !== undefined) {
    try {
      const parsedUrl = new URL(raw.homepage);
      if (typeof raw.homepage !== "string" || !["https:", "http:"].includes(parsedUrl.protocol)) {
        errors.push("homepage must be http(s) URL");
      }
    } catch {
      errors.push("homepage must be a valid URL");
    }
  }

  if (!isPlainObject(raw.engines) || typeof raw.engines.superhive !== "string" || !raw.engines.superhive.trim()) {
    errors.push("engines.superhive is required");
  } else if (raw.engines.superhive.length > 64) {
    errors.push("engines.superhive must be at most 64 chars");
  } else {
    assertNoExtraKeys(raw.engines, new Set(["superhive"]), "engines", errors);
  }

  const permissions = raw.permissions === undefined ? [] : raw.permissions;
  if (!Array.isArray(permissions)) {
    errors.push("permissions must be an array");
  } else {
    for (const perm of permissions) {
      if (!ALLOWED_PERMISSIONS.has(perm)) errors.push(`unknown permission "${perm}"`);
    }
    if (!unique(permissions)) errors.push("permissions contains duplicates");
  }

  if (raw.guests !== undefined && typeof raw.guests !== "boolean") {
    errors.push("guests must be a boolean");
  }

  const contributes = raw.contributes === undefined ? {} : raw.contributes;
  if (!isPlainObject(contributes)) {
    errors.push("contributes must be an object");
    return { ok: false, errors };
  }
  assertNoExtraKeys(contributes, ALLOWED_CONTRIBUTES_KEYS, "contributes", errors);

  for (const key of ALLOWED_CONTRIBUTES_KEYS) {
    if (contributes[key] !== undefined && !Array.isArray(contributes[key])) {
      return { ok: false, errors: [...errors, `contributes.${key} must be an array`] };
    }
  }
  const panels = contributes.panels ?? [];
  const commands = contributes.commands ?? [];
  const mcpServers = contributes.mcpServers ?? [];
  const resources = contributes.resources ?? [];

  if (!Array.isArray(panels) || panels.length > 4) errors.push("contributes.panels must be an array of at most 4 items");
  if (!Array.isArray(commands) || commands.length > 16) errors.push("contributes.commands must be an array of at most 16 items");
  if (!Array.isArray(mcpServers) || mcpServers.length > 4) errors.push("contributes.mcpServers must be an array of at most 4 items");
  if (!Array.isArray(resources) || resources.length > 8) errors.push("contributes.resources must be an array of at most 8 items");

  const panelIds = new Set();
  let sideTabs = 0;
  if (Array.isArray(panels)) {
    for (let i = 0; i < panels.length; i++) {
      const p = panels[i];
      if (!isPlainObject(p)) {
        errors.push(`panels[${i}] must be an object`);
        continue;
      }
      assertNoExtraKeys(p, new Set(["id", "title", "titleEn", "placement", "entry"]), `panels[${i}]`, errors);
      if (typeof p.id !== "string" || !PANEL_ID_RE.test(p.id)) errors.push(`panels[${i}].id invalid`);
      else if (panelIds.has(p.id)) errors.push(`duplicate panel id "${p.id}"`);
      else panelIds.add(p.id);
      if (typeof p.title !== "string" || p.title.length < 1 || p.title.length > 24) errors.push(`panels[${i}].title must be 1-24 chars`);
      if (p.titleEn !== undefined && (typeof p.titleEn !== "string" || p.titleEn.length < 1 || p.titleEn.length > 24)) {
        errors.push(`panels[${i}].titleEn must be 1-24 chars`);
      }
      if (p.placement !== undefined && p.placement !== "side-tab" && p.placement !== "plugins") {
        errors.push(`panels[${i}].placement must be "side-tab" or "plugins"`);
      }
      if (p.placement === "side-tab") sideTabs++;
      if (typeof p.entry !== "string" || !ENTRY_RE.test(p.entry)) {
        errors.push(`panels[${i}].entry must be a relative .html path without ".."`);
      }
    }
  }
  if (sideTabs > 1) errors.push("a plugin can offer at most one side-tab panel");

  if (Array.isArray(commands)) {
    const cmdNames = new Set();
    for (let i = 0; i < commands.length; i++) {
      const c = commands[i];
      if (!isPlainObject(c)) {
        errors.push(`commands[${i}] must be an object`);
        continue;
      }
      assertNoExtraKeys(c, new Set(["name", "description", "panel"]), `commands[${i}]`, errors);
      if (typeof c.name !== "string" || !COMMAND_NAME_RE.test(c.name)) errors.push(`commands[${i}].name invalid`);
      else if (cmdNames.has(c.name)) errors.push(`duplicate command name "${c.name}"`);
      else cmdNames.add(c.name);
      if (typeof c.description !== "string" || c.description.length < 1 || c.description.length > 80) {
        errors.push(`commands[${i}].description must be 1-80 chars`);
      }
      if (typeof c.panel !== "string" || !panelIds.has(c.panel)) {
        errors.push(`commands[${i}].panel "${c.panel}" does not match any declared panel`);
      }
    }
  }

  if (Array.isArray(mcpServers)) {
    const mcpNames = new Set();
    for (let i = 0; i < mcpServers.length; i++) {
      const m = mcpServers[i];
      if (!isPlainObject(m)) {
        errors.push(`mcpServers[${i}] must be an object`);
        continue;
      }
      assertNoExtraKeys(m, new Set(["name", "command", "args", "description"]), `mcpServers[${i}]`, errors);
      if (typeof m.name !== "string" || !MCP_NAME_RE.test(m.name)) errors.push(`mcpServers[${i}].name invalid`);
      else if (mcpNames.has(m.name)) errors.push(`duplicate mcpServer name "${m.name}"`);
      else mcpNames.add(m.name);
      if (typeof m.command !== "string" || !m.command.trim()) errors.push(`mcpServers[${i}].command required`);
      else if (!m.command.startsWith("./") && !m.command.startsWith("../") && /[\\/]/.test(m.command)) {
        errors.push(`mcpServers[${i}].command must be a ./ plugin file or bare executable name`);
      }
      if (m.args !== undefined && (!Array.isArray(m.args) || m.args.some((a) => typeof a !== "string"))) {
        errors.push(`mcpServers[${i}].args must be a string array`);
      }
      if (typeof m.description !== "string" || m.description.length < 1 || m.description.length > 200) {
        errors.push(`mcpServers[${i}].description must be 1-200 chars`);
      }
    }
  }

  let hasMemberField = false;
  let hasAnyAction = false;
  if (Array.isArray(resources)) {
    const resourceNames = resources.map((r) => r?.name).filter((n) => typeof n === "string");
    if (!unique(resourceNames)) errors.push("duplicate resource name");

    for (let i = 0; i < resources.length; i++) {
      const r = resources[i];
      const prefix = `resources[${i}]`;
      if (!isPlainObject(r)) {
        errors.push(`${prefix} must be an object`);
        continue;
      }
      assertNoExtraKeys(r, new Set(["name", "fields", "actions"]), prefix, errors);
      if (!isValidKey(r.name)) errors.push(`${prefix}.name invalid`);
      if (!Array.isArray(r.fields) || r.fields.length < 1 || r.fields.length > 32) {
        errors.push(`${prefix}.fields must have 1-32 items`);
        continue;
      }
      if (!Array.isArray(r.actions) || r.actions.length > 24) {
        errors.push(`${prefix}.actions must have 0-24 items`);
        continue;
      }

      const fieldMap = new Map();
      for (let j = 0; j < r.fields.length; j++) {
        const f = r.fields[j];
        const fPrefix = `${prefix}.fields[${j}]`;
        if (!isPlainObject(f)) {
          errors.push(`${fPrefix} must be an object`);
          continue;
        }
        if (!isValidKey(f.name)) errors.push(`${fPrefix}.name invalid`);
        else if (fieldMap.has(f.name)) errors.push(`${prefix}: duplicate field "${f.name}"`);
        else fieldMap.set(f.name, f);

        if (f.required !== undefined && typeof f.required !== "boolean") {
          errors.push(`${fPrefix}.required must be boolean`);
        }

        switch (f.type) {
          case "text":
            assertNoExtraKeys(f, new Set(["name", "required", "type", "maxLength"]), fPrefix, errors);
            if (
              f.maxLength !== undefined &&
              (!Number.isInteger(f.maxLength) || f.maxLength < 1 || f.maxLength > 4000)
            ) {
              errors.push(`${fPrefix}.maxLength must be integer 1-4000`);
            }
            break;
          case "enum":
            assertNoExtraKeys(f, new Set(["name", "required", "type", "values"]), fPrefix, errors);
            if (
              !Array.isArray(f.values) ||
              f.values.length < 1 ||
              f.values.length > 32 ||
              f.values.some((v) => typeof v !== "string" || !v.trim() || v.trim().length > 64) ||
              !unique(f.values.map((v) => v.trim()))
            ) {
              errors.push(`${fPrefix}.values must be 1-32 unique non-empty strings (max 64 chars)`);
            }
            break;
          case "member":
            assertNoExtraKeys(f, new Set(["name", "required", "type"]), fPrefix, errors);
            hasMemberField = true;
            break;
          case "refs":
            assertNoExtraKeys(f, new Set(["name", "required", "type", "resource"]), fPrefix, errors);
            if (!isValidKey(f.resource) || !resourceNames.includes(f.resource)) {
              errors.push(`${fPrefix}.resource "${f.resource}" does not match any declared resource`);
            }
            break;
          case "boolean":
          case "integer":
            assertNoExtraKeys(f, new Set(["name", "required", "type"]), fPrefix, errors);
            break;
          default:
            errors.push(`${fPrefix}.type "${f.type}" invalid`);
        }
      }

      const actionNames = new Set();
      const transitionFields = new Set(
        r.actions.flatMap((a) => (isPlainObject(a) && isPlainObject(a.transition) ? [a.transition.field] : [])),
      );

      for (let j = 0; j < r.actions.length; j++) {
        hasAnyAction = true;
        const a = r.actions[j];
        const aPrefix = `${prefix}.actions[${j}]`;
        if (!isPlainObject(a)) {
          errors.push(`${aPrefix} must be an object`);
          continue;
        }
        assertNoExtraKeys(a, new Set(["name", "operation", "fields", "transition", "requireNote"]), aPrefix, errors);
        if (!isValidKey(a.name)) errors.push(`${aPrefix}.name invalid`);
        else if (actionNames.has(a.name)) errors.push(`${prefix}: duplicate action "${a.name}"`);
        else actionNames.add(a.name);

        if (!["create", "update", "delete"].includes(a.operation)) {
          errors.push(`${aPrefix}.operation must be create, update, or delete`);
          continue;
        }

        const aFields = a.fields === undefined ? [] : a.fields;
        if (!Array.isArray(aFields) || aFields.length > 32 || !unique(aFields)) {
          errors.push(`${aPrefix}.fields must be unique field names (max 32)`);
          continue;
        }
        for (const key of aFields) {
          if (!fieldMap.has(key) || transitionFields.has(key)) {
            errors.push(`${aPrefix}.fields contains unknown or transition-only field "${key}"`);
          }
        }

        if (a.requireNote !== undefined && typeof a.requireNote !== "boolean") {
          errors.push(`${aPrefix}.requireNote must be boolean`);
        }

        if (a.operation === "delete" && (aFields.length > 0 || a.transition !== undefined)) {
          errors.push(`${aPrefix}: delete action cannot set fields or transition`);
        }
        if (a.operation === "update" && aFields.length === 0 && !a.transition && !a.requireNote) {
          errors.push(`${aPrefix}: update action cannot be empty`);
        }
        if (a.operation === "create") {
          for (const f of r.fields) {
            if (f?.required && !aFields.includes(f.name) && a.transition?.field !== f.name) {
              errors.push(`${aPrefix}: create action missing required field "${f.name}"`);
            }
          }
        }

        if (a.transition !== undefined) {
          if (!isPlainObject(a.transition)) {
            errors.push(`${aPrefix}.transition must be an object`);
          } else {
            assertNoExtraKeys(a.transition, new Set(["field", "from", "to"]), `${aPrefix}.transition`, errors);
            const from = a.transition.from === undefined ? [] : a.transition.from;
            const targetField = fieldMap.get(a.transition.field);
            const values = targetField?.type === "enum" && Array.isArray(targetField.values)
              ? new Set(targetField.values.map((v) => typeof v === "string" ? v.trim() : undefined))
              : new Set();
            if (
              !Array.isArray(from) || from.length > 32 ||
              ![a.transition.to, ...from].every((v) => typeof v === "string" && values.has(v.trim())) ||
              !unique(from.map((v) => v.trim())) ||
              (a.operation === "create") !== (from.length === 0)
            ) {
              errors.push(`${aPrefix}.transition is invalid for operation "${a.operation}"`);
            }
          }
        }
      }
    }
  }

  const hasRead = Array.isArray(permissions) && permissions.includes("records:read");
  const hasWrite = Array.isArray(permissions) && permissions.includes("records:write");
  const hasStorage = Array.isArray(permissions) && permissions.includes("storage:write");
  const hasMembers = Array.isArray(permissions) && permissions.includes("members:read");

  if (
    apiVersion !== 2 &&
    (raw.nameEn ||
      raw.descriptionEn ||
      resources.length > 0 ||
      panels.some((p) => p?.placement || p?.titleEn) ||
      hasRead ||
      hasWrite ||
      hasStorage)
  ) {
    errors.push("v2 features (resources, nameEn/descriptionEn/titleEn, placement, records:*, storage:write) require apiVersion: 2");
  }

  if (Boolean(resources.length) !== hasRead || (hasWrite && !hasRead) || (!hasWrite && hasAnyAction)) {
    errors.push("records:read and records:write permissions do not match contributes.resources");
  }

  if (hasMemberField && !hasMembers) {
    errors.push("member fields require members:read permission");
  }

  return { ok: errors.length === 0, errors, manifest: raw };
}

export function listPluginFiles(dir) {
  const root = realpathSync(dir);
  const files = [];
  const seen = new Set();
  let totalBytes = 0;

  function walk(current, relPrefix) {
    const entries = readdirSync(current, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      const lstat = lstatSync(full);
      if (lstat.isSymbolicLink()) {
        throw new Error(`symlinks are not allowed in plugin directory: ${path.join(relPrefix, entry.name)}`);
      }
      if (REPO_METADATA.has(entry.name) || (!relPrefix && /^LICENSE(?:\.(?:txt|md))?$/i.test(entry.name))) {
        continue;
      }
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      checkPackagePath(rel, seen);
      if (lstat.isDirectory()) {
        walk(full, rel);
      } else if (lstat.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!ALLOWED_ASSET_EXTS.has(ext)) {
          throw new Error(`disallowed file extension in plugin: ${rel}`);
        }
        if (files.length >= MAX_PLUGIN_FILES) throw new Error(`plugin exceeds ${MAX_PLUGIN_FILES} files`);
        if (lstat.size > MAX_FILE_BYTES) throw new Error(`file exceeds ${MAX_FILE_BYTES} bytes: ${rel}`);
        const buf = readFileSync(full);
        if (buf.length > MAX_FILE_BYTES) {
          throw new Error(`file exceeds ${MAX_FILE_BYTES} bytes: ${rel}`);
        }
        totalBytes += buf.length;
        if (totalBytes > MAX_TOTAL_BYTES) {
          throw new Error(`plugin total size exceeds ${MAX_TOTAL_BYTES} bytes`);
        }
        files.push({
          path: rel,
          bytes: buf.length,
          sha256: createHash("sha256").update(buf).digest("hex"),
        });
      }
    }
  }

  walk(root, "");
  return { root, files, totalBytes };
}

export function validatePluginDir(dir) {
  const errors = [];
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    return { ok: false, errors: [`not a directory: ${dir}`] };
  }

  const folderName = path.basename(path.resolve(dir));
  const manifestPath = path.join(dir, MANIFEST_FILE);
  let listed;
  try {
    listed = listPluginFiles(dir);
  } catch (error) {
    errors.push(error.message);
    return { ok: false, errors };
  }

  const packaged = new Set(listed.files.map((file) => file.path));
  if (!packaged.has(MANIFEST_FILE)) {
    return { ok: false, errors: [`missing ${MANIFEST_FILE} in ${dir}`] };
  }

  let raw;
  try {
    raw = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    return { ok: false, errors: [`invalid JSON in ${MANIFEST_FILE}: ${error.message}`] };
  }

  const result = validateManifest(raw, folderName);
  if (!result.ok) return result;
  const { root } = listed;
  const panels = raw.contributes?.panels ?? [];
  for (const panel of panels) {
    if (typeof panel?.entry !== "string") continue;
    const entryFull = path.resolve(root, panel.entry);
    if (!packaged.has(panel.entry)) {
      errors.push(`panel "${panel.id}" entry not found inside plugin folder: ${panel.entry}`);
    } else {
      const html = readFileSync(entryFull, "utf8");
      if (/<(?:script|link)[^>]+(?:src|href)\s*=\s*["']https?:\/\//i.test(html)) {
        errors.push(`panel "${panel.id}" references external http(s) script/style (blocked by SuperHive CSP)`);
      }
    }
  }

  const mcpServers = raw.contributes?.mcpServers ?? [];
  for (const server of mcpServers) {
    const checkLocal = (value, label) => {
      if (typeof value !== "string") return;
      if (!value.startsWith("./") && !value.startsWith("../")) return;
      const resolved = path.resolve(root, value);
      if (resolved !== root && !resolved.startsWith(root + path.sep)) {
        errors.push(`mcpServer "${server.name}" ${label} escapes plugin folder: ${value}`);
      } else if (!packaged.has(path.relative(root, resolved).split(path.sep).join("/"))) {
        errors.push(`mcpServer "${server.name}" ${label} does not exist: ${value}`);
      }
    };
    checkLocal(server?.command, "command");
    for (const arg of server?.args ?? []) checkLocal(arg, "arg");
  }

  return { ok: errors.length === 0, errors, manifest: raw, files: listed.files, totalBytes: listed.totalBytes };
}

function main() {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const args = process.argv.slice(2);

  if (args.length > 0) {
    let failed = false;
    for (const target of args) {
      const res = validatePluginDir(path.resolve(target));
      if (res.ok) {
        console.log(`OK  ${res.manifest.id} v${res.manifest.version} (apiVersion ${res.manifest.apiVersion ?? 1}, ${res.files.length} files)`);
      } else {
        failed = true;
        console.error(`ERR ${target}:`);
        for (const err of res.errors) console.error(`  - ${err}`);
      }
    }
    if (failed) process.exitCode = 1;
    return;
  }

  const pluginsDir = path.join(repoRoot, "plugins");
  const dirs = readdirSync(pluginsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .map((d) => path.join(pluginsDir, d.name))
    .sort();

  const starterDir = path.join(repoRoot, "templates", "v2-starter");
  if (existsSync(starterDir)) dirs.push(starterDir);

  let failed = false;
  for (const dir of dirs) {
    const res = validatePluginDir(dir);
    if (res.ok) {
      console.log(`OK  ${path.relative(repoRoot, dir)} (${res.manifest.id} v${res.manifest.version}, apiVersion ${res.manifest.apiVersion ?? 1})`);
    } else {
      failed = true;
      console.error(`ERR ${path.relative(repoRoot, dir)}:`);
      for (const err of res.errors) console.error(`  - ${err}`);
    }
  }
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
