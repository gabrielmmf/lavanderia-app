// TEMPLATE — works as-is. Reads labels.json (the plugin's standard set, copied
// to .github/labels.json) and makes the repository's labels match it.
//
// Same names in every repository is the point: a dashboard or an agent looking
// for `agente:aprovada` issues across all repositories finds nothing in the one
// that spelled it differently, and nobody is told. Creating them by hand per
// repo is how that happens.
//
// Dry run by default — it touches a remote, shared resource. Pass --apply to
// create or update. It never deletes a label: a repository's extra labels
// (Dependabot's `dependencies`, a team's own) are not this script's business.
//
// Usage:  node scripts/sync-labels.mjs [--apply] [path-to-labels.json]
// Exit:   0 in sync (or applied)   1 labels missing/different (dry run)
//         2 could not run (no gh, not authenticated, no labels file)

import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

const apply = process.argv.includes("--apply");
const file = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? ".github/labels.json";

if (!existsSync(file)) {
  console.error(`sync-labels: ${file} not found.`);
  process.exit(2);
}

let wanted;
try {
  wanted = JSON.parse(readFileSync(file, "utf8")).labels;
  if (!Array.isArray(wanted)) throw new Error("no labels array");
} catch (error) {
  console.error(`sync-labels: ${file} is unusable — ${error.message}`);
  process.exit(2);
}

function gh(...args) {
  return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

let current;
try {
  current = JSON.parse(gh("label", "list", "--limit", "500", "--json", "name,color,description"));
} catch (error) {
  console.error(`sync-labels: gh label list failed — ${(error.stderr ?? error.message).toString().trim()}`);
  process.exit(2);
}

const byName = new Map(current.map((l) => [l.name, l]));
const drift = wanted.filter((w) => {
  const have = byName.get(w.name);
  return !have || have.color.toLowerCase() !== w.color.toLowerCase() || (have.description ?? "") !== w.description;
});

if (drift.length === 0) {
  console.log(`Labels in sync (${wanted.length}).`);
  process.exit(0);
}

for (const label of drift) {
  const verb = byName.has(label.name) ? "update" : "create";
  if (!apply) {
    console.log(`would ${verb}: ${label.name}`);
    continue;
  }
  try {
    // --force updates color and description when the label already exists.
    gh("label", "create", label.name, "--color", label.color, "--description", label.description, "--force");
    console.log(`${verb}d: ${label.name}`);
  } catch (error) {
    console.error(`sync-labels: could not ${verb} ${label.name} — ${(error.stderr ?? "").toString().trim()}`);
    process.exit(2);
  }
}

if (!apply) {
  console.log(`\n${drift.length} label(s) out of sync. Re-run with --apply to fix.`);
  process.exit(1);
}
