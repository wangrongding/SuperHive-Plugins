---
name: superhive-plugin-author
description: Create, validate, and install custom SuperHive v2 plugins (side panel, slash commands, shared room records, and optional stdio MCP tools) directly into the user's local SuperHive plugins directory. Use whenever a user asks to build or customize a SuperHive plugin.
---

# SuperHive Custom Plugin Authoring Guide

You are helping the user build a custom **SuperHive v2 plugin**. A SuperHive plugin is a self-contained static folder (`superhive-plugin.json` + static HTML/CSS/JS + `sdk.js`) with **no backend code required**—SuperHive Server handles persistence, per-room group permissions, version conflict detection, history, and Agent MCP tools (`hive_plugin_list`, `hive_plugin_read`, `hive_plugin_write`) automatically from the manifest.

## 1. Where to Put the Plugin

- Default local SuperHive plugins directory: `~/.superhive/plugins/<plugin-id>/` (or the directory shown in **Settings → Plugins** / `HIVE_PLUGINS_DIR`).
- **Folder name MUST exactly match `manifest.id`** (3–64 chars, `/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/`).
- Package at most 64 files including the manifest. Limit each file to 1 MiB and the total to 5 MiB. ZIP archives must also fit within 5 MiB. Use safe relative paths of up to 240 characters and avoid hidden files, symlinks and names that differ only in case. The ID `testing` is reserved.
- For a plugin outside the data directory, use **Settings → Plugins → Installed → Import plugin** with GitHub or a ZIP file. Folder import requires the Server computer. Replacing a plugin revokes its previous grants.

## 2. Manifest Rules (`superhive-plugin.json`)

Always prefer `apiVersion: 2` with `engines.superhive: ">=0.9.10"` so the plugin supports room-scoped permissions, shared records, live sync, and bilingual titles.

### Strict Top-Level Fields
- `apiVersion`: `2`
- `id`: matches directory name (`a-z`, `0-9`, `.`, `-`, 3–64 chars)
- `name` (1–40 chars), optional `nameEn` (1–40 chars)
- `version`: semver `x.y.z`
- `description` (<=200 chars), optional `descriptionEn` (<=200 chars)
- optional `author` (<=80 chars), optional `homepage` (http/https URL)
- `engines`: `{ "superhive": ">=0.9.10" }`
- `guests`: boolean (`true` allows room guests if owner approves)
- `permissions`: subset of:
  - `"records:read"` — **required** iff `contributes.resources` is non-empty
  - `"records:write"` — **required** if any resource defines `actions`; requires `"records:read"`
  - `"members:read"` — **required** if any resource field has `type: "member"` or UI calls `hive.room.members()`
  - `"composer:write"` — allows `hive.composer.insert(text)` (fills input box only; never auto-sends)
  - `"room:read"` — allows `hive.room.messages(limit)` (up to 50 recent messages)
  - `"storage:write"` — allows per-viewer per-room preferences (`hive.storage.get/set/delete`)
- `contributes`:
  - `panels` (0–4): `{ id, title, titleEn?, entry: "panel.html", placement?: "side-tab" | "plugins" }` (at most ONE `"side-tab"`)
  - `commands` (0–16): `{ name, description, panel }` (matches a declared panel `id`)
  - `resources` (0–8): shared data tables managed by SuperHive Server
  - `mcpServers` (0–4): optional stdio MCP servers (`command` must be bare executable name or `./relative`, no shell syntax, no `..` escape)

### Critical `resources` & `actions` Constraints (Common Pitfalls!)
1. **Field types**:
   - `text` (`maxLength`: 1–4000)
   - `enum` (`values`: 1–32 unique non-empty strings)
   - `member` (stores member ID; requires `"members:read"` permission)
   - `refs` (`resource`: name of another declared resource in the same manifest)
   - `boolean`
   - `integer`
2. **Transition-only fields**: If ANY action on a resource uses `transition: { field: "status", ... }`, then `"status"` **MUST NOT** appear in ANY action's `fields` array! It can only be mutated via `transition`.
3. **Create actions**:
   - Every `required: true` field MUST be listed in `action.fields` OR be the `transition.field`.
   - If a `create` action has `transition`, omit `from` (or `from: []`).
4. **Update actions**:
   - Must specify at least one of: non-empty `fields`, `transition`, or `requireNote: true`.
   - If an `update` action has `transition`, `from` MUST be a non-empty array of valid enum values.
5. **Delete actions**:
   - MUST NOT specify `fields` or `transition`.
6. **Backward compatibility**: Once a room has data, future plugin versions may only add **optional** fields; changing existing field types or adding required fields will be rejected by SuperHive.

## 3. Sandbox & CSP Constraints (Panel HTML/JS/CSS)

Panels run inside an opaque-origin sandboxed iframe (`sandbox="allow-scripts allow-forms"`, `connect-src 'none'`, `default-src 'none'`).
- **NEVER** load external CDNs (`https://...`), call `fetch()`, or use `localStorage`/`document.cookie`.
- **NEVER** rely on `crypto.randomUUID()` directly (may be unavailable in opaque origins); use `SuperHive.createClientMessageId()` from `sdk.js`.
- Always bundle a local `sdk.js` (classic script, loaded via `<script src="sdk.js"></script>` before `<script src="panel.js"></script>`).
- Support both light and dark themes via `:root[data-theme="dark"]`, updating `document.documentElement.dataset.theme = ctx.theme` on `context.get()` and `hive.events.on("context", ...)`.
- Always gate create/update/delete buttons using `ctx.operations` (an array containing granted operations: `"read"`, `"create"`, `"update"`, `"delete"`).
- Always subscribe to live changes via `hive.events.subscribe(...)` and unsubscribe on `pagehide`.
- Use `textContent` / DOM builders rather than unsanitized `innerHTML` to avoid XSS from untrusted record content.

## 4. Verification Before Handing Off

1. Copy `sdk.js` from `templates/v2-starter/sdk.js` (or keep the standard `SuperHive.createPluginClient` IIFE).
2. Validate the plugin folder using `node scripts/validate.mjs <plugin-dir>` (from `SuperHive-Plugins`) or `pnpm plugin check <plugin-dir>` (from `SuperHive`).
3. Confirm no external URLs in HTML/CSS/JS, no syntax errors (`node --check panel.js`), and folder name matches `manifest.id`.
4. For a plugin placed in the plugin directory, tell the owner to open **Settings → Plugins → Installed → Refresh**, review the permissions, choose a room and click **Approve and enable**. Use **Open in room** for a panel or select it in the room sidebar. MCP tools require separate approval.
