#!/usr/bin/env node
/**
 * Scaffolds a new SuperHive v2 plugin from templates/v2-starter.
 * Usage: npm run create -- <plugin-id> [--name "显示名"] [--dir /custom/path]
 */
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { MANIFEST_FILE, validatePluginDir } from "./validate.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const id = args[0];

if (!id || id.startsWith("-")) {
  console.error('Usage: npm run create -- <plugin-id> [--name "Display Name"] [--dir <parent-dir>]');
  process.exit(1);
}

let displayName = id;
let parentDir = path.join(repoRoot, "plugins");
for (let i = 1; i < args.length; i++) {
  if (args[i] === "--name" && args[i + 1]) {
    displayName = args[++i];
  } else if (args[i] === "--dir" && args[i + 1]) {
    parentDir = path.resolve(args[++i]);
  }
}

const targetDir = path.join(parentDir, id);
if (existsSync(targetDir)) {
  console.error(`Target directory already exists: ${targetDir}`);
  process.exit(1);
}

const templateDir = path.join(repoRoot, "templates", "v2-starter");
cpSync(templateDir, targetDir, { recursive: true });

const manifestPath = path.join(targetDir, MANIFEST_FILE);
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
manifest.id = id;
manifest.name = displayName;
manifest.nameEn = displayName;
manifest.author = "Community";
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");

const result = validatePluginDir(targetDir);
if (!result.ok) {
  console.error("Created plugin failed validation:");
  for (const err of result.errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(`Created ${targetDir}`);
console.log("Next steps:");
console.log(`  1. Edit ${path.join(targetDir, MANIFEST_FILE)} and panel.*`);
console.log(`  2. Validate: node scripts/validate.mjs ${targetDir}`);
console.log("  3. If contributing to this repo, update catalog.meta.json and run `npm run build:registry`");
