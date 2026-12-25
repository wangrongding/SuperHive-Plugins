#!/usr/bin/env node
/**
 * Builds (or verifies with --check) registry.json from plugins/* + catalog.meta.json.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { validatePluginDir } from "./validate.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function buildRegistry(root = repoRoot) {
  const meta = JSON.parse(readFileSync(path.join(root, "catalog.meta.json"), "utf8"));
  const pluginsRoot = path.join(root, "plugins");
  const entries = readdirSync(pluginsRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .map((d) => d.name)
    .sort();

  const categoryIds = new Set((meta.categories ?? []).map((c) => c.id));
  const plugins = [];

  for (const id of entries) {
    const dir = path.join(pluginsRoot, id);
    const result = validatePluginDir(dir);
    if (!result.ok) {
      throw new Error(`Plugin "${id}" failed validation:\n  - ${result.errors.join("\n  - ")}`);
    }
    const { manifest, files, totalBytes } = result;
    const extra = meta.plugins?.[id] ?? {};
    const category = extra.category ?? "utility";
    if (!categoryIds.has(category)) {
      throw new Error(`Plugin "${id}" uses unknown category "${category}" in catalog.meta.json`);
    }

    plugins.push({
      id: manifest.id,
      apiVersion: manifest.apiVersion ?? 1,
      name: manifest.name,
      ...(manifest.nameEn ? { nameEn: manifest.nameEn } : {}),
      version: manifest.version,
      description: manifest.description ?? "",
      ...(manifest.descriptionEn ? { descriptionEn: manifest.descriptionEn } : {}),
      author: manifest.author ?? "Community",
      homepage:
        manifest.homepage ??
        `https://github.com/${meta.repository}/tree/${meta.defaultBranch}/plugins/${manifest.id}`,
      engines: manifest.engines,
      permissions: manifest.permissions ?? [],
      guests: Boolean(manifest.guests),
      category,
      tags: Array.isArray(extra.tags) ? extra.tags : [],
      featured: Boolean(extra.featured),
      official: Boolean(extra.official),
      path: `plugins/${manifest.id}`,
      contributes: {
        panels: (manifest.contributes?.panels ?? []).map((p) => ({
          id: p.id,
          title: p.title,
          ...(p.titleEn ? { titleEn: p.titleEn } : {}),
          ...(p.placement ? { placement: p.placement } : {}),
        })),
        commands: (manifest.contributes?.commands ?? []).map((c) => ({
          name: c.name,
          description: c.description,
        })),
        resources: (manifest.contributes?.resources ?? []).map((r) => r.name),
        mcpServers: (manifest.contributes?.mcpServers ?? []).map((m) => ({
          name: m.name,
          description: m.description,
        })),
      },
      totalBytes,
      files,
    });
  }

  return {
    schemaVersion: meta.schemaVersion ?? 1,
    repository: meta.repository,
    defaultBranch: meta.defaultBranch,
    categories: meta.categories,
    plugins,
  };
}

function main() {
  const checkOnly = process.argv.includes("--check");
  const registryPath = path.join(repoRoot, "registry.json");
  const rendered = JSON.stringify(buildRegistry(repoRoot), null, 2) + "\n";

  if (checkOnly) {
    let existing = "";
    try {
      existing = readFileSync(registryPath, "utf8");
    } catch {
      console.error("registry.json is missing. Run `npm run build:registry`.");
      process.exitCode = 1;
      return;
    }
    if (existing !== rendered) {
      console.error("registry.json is out of date. Run `npm run build:registry` and commit the result.");
      process.exitCode = 1;
      return;
    }
    console.log("OK  registry.json is up to date.");
    return;
  }

  writeFileSync(registryPath, rendered, "utf8");
  console.log(`Wrote ${registryPath}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
