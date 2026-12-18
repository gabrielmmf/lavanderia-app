// TEMPLATE — works as-is. See references/manifest.md for the schema it enforces.
//
// `.architect.json` is read by more than this plugin: a dashboard outside the
// repository reads `services`, `urls` and `docs` to show every project's state
// live, without copying it. That makes the manifest an interface, and an
// interface nobody validates rots in the most expensive way — silently. A typo
// in a service key (`"vercell"`) does not break anything here; it just makes the
// project disappear from the dashboard, and nobody notices for weeks.
//
// What it checks:
//
//   .architect.json   shape of every known field; unknown service or url keys
//                     (typos are the common case); urls are https; the
//                     architecture doc exists and actually has a diagram;
//                     nothing in the manifest looks like a credential.
//   .mcp.json         when present: parses, and no server carries a literal
//                     credential — only ${VAR} references. Committed config
//                     with a token in it is a leak, not a convenience.
//   .claude/launch.json  when present: parses, every configuration has a name
//                     and a port, so the preview the agent verifies against is
//                     one it can actually start.
//
// Identifiers are not credentials: a Vercel project id or a Neon project id
// grants nothing on its own — CI already passes them as `vars.*`, not secrets.
// Tokens, passwords and connection strings never go in any of these files.
//
// Usage:  node scripts/manifest-check.mjs
// Exit:   0 consistent   1 the manifest is wrong   2 the check could not run

import { readFileSync, existsSync } from "node:fs";
import { recordGateFail } from "./_ledger.mjs";

const CONFIG = ".architect.json";

if (!existsSync(CONFIG)) {
  console.error(`manifest-check: no ${CONFIG} in ${process.cwd()} — run it from the repository root.`);
  process.exit(2);
}

const problems = [];
const notes = [];

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    problems.push(`${path} is not valid JSON: ${error.message}`);
    return null;
  }
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isString = (v) => typeof v === "string" && v.trim().length > 0;
const isStringArray = (v) => Array.isArray(v) && v.length > 0 && v.every(isString);

function httpsUrl(value, where, { allowPlaceholder = false } = {}) {
  if (!isString(value)) return problems.push(`${where} must be a non-empty string`);
  // Preview URLs differ per pull request; `{pr}` and `{branch}` stand in for the
  // part that varies so the dashboard can still render a link pattern.
  const concrete = allowPlaceholder ? value.replace(/\{(pr|branch)\}/g, "x") : value;
  let url;
  try {
    url = new URL(concrete);
  } catch {
    return problems.push(`${where} is not a URL: ${value}`);
  }
  if (url.protocol !== "https:") problems.push(`${where} must be https: ${value}`);
}

function onlyKeys(object, allowed, where) {
  for (const key of Object.keys(object)) {
    if (key.startsWith("_")) continue; // `_comment` and friends
    if (!allowed.includes(key)) {
      problems.push(`${where}.${key} is not a known key (expected one of: ${allowed.join(", ")})`);
    }
  }
}

// ------------------------------------------------------------- credentials

// Shapes that are credentials whatever key they sit under.
const SECRET_SHAPES = [
  [/\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s/]+:[^@\s]+@/i, "a connection string with a password"],
  [/\bnpg_[A-Za-z0-9]{8,}/, "a Neon password"],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}/, "a GitHub token"],
  [/\bsk-[A-Za-z0-9_-]{20,}/, "an API secret key"],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, "a JWT"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "a private key"],
];
const SECRET_KEY = /(token|secret|password|passwd|api[_-]?key|private[_-]?key|credential)/i;
const ENV_REFERENCE = /^\$\{[A-Za-z_][A-Za-z0-9_]*(:-[^}]*)?\}$/;

/** Walks any JSON value and reports strings that look like credentials. A key
 *  named like a secret holding anything but a ${VAR} reference is reported
 *  too: even if the value is a placeholder today, it is the slot someone will
 *  paste the real one into. */
function scanSecrets(value, where) {
  if (typeof value === "string") {
    for (const [shape, label] of SECRET_SHAPES) {
      if (shape.test(value)) problems.push(`${where} looks like ${label} — credentials never go in a committed file`);
    }
    return;
  }
  if (Array.isArray(value)) return value.forEach((v, i) => scanSecrets(v, `${where}[${i}]`));
  if (!isObject(value)) return;
  for (const [key, v] of Object.entries(value)) {
    const path = `${where}.${key}`;
    if (typeof v === "string" && SECRET_KEY.test(key) && !ENV_REFERENCE.test(v.replace(/^Bearer\s+/i, ""))) {
      problems.push(`${path} holds a literal value — use a \${VAR} reference and keep the value out of git`);
      continue;
    }
    if (key.toLowerCase() === "authorization" && typeof v === "string" && !/\$\{/.test(v)) {
      problems.push(`${path} holds a literal Authorization header — use \${VAR}`);
      continue;
    }
    scanSecrets(v, path);
  }
}

// ------------------------------------------------------------- .architect.json

const manifest = readJson(CONFIG);

if (manifest) {
  if (!/^\d+\.\d+\.\d+$/.test(String(manifest.architectVersion ?? ""))) {
    problems.push(`${CONFIG}: architectVersion must be a version like 0.9.0 — /upgrade diffs against it`);
  }

  const services = manifest.services;
  if (services !== undefined) {
    if (!isObject(services)) problems.push(`${CONFIG}: services must be an object`);
    else {
      onlyKeys(services, ["vercel", "neon", "cloudflare", "wordpress"], "services");
      const { vercel, neon, cloudflare, wordpress } = services;

      if (vercel !== undefined) {
        if (!isObject(vercel)) problems.push("services.vercel must be an object");
        else {
          onlyKeys(vercel, ["projectId", "projectName", "teamId", "teamSlug"], "services.vercel");
          if (!isString(vercel.projectId) && !isString(vercel.projectName)) {
            problems.push("services.vercel needs projectId or projectName — the dashboard has nothing to look up otherwise");
          }
          if (vercel.projectId !== undefined && !/^prj_[A-Za-z0-9]+$/.test(vercel.projectId)) {
            problems.push(`services.vercel.projectId should look like prj_…: ${vercel.projectId}`);
          }
          if (vercel.teamId !== undefined && !/^team_[A-Za-z0-9]+$/.test(vercel.teamId)) {
            problems.push(`services.vercel.teamId should look like team_…: ${vercel.teamId}`);
          }
        }
      }

      if (neon !== undefined) {
        if (!isObject(neon)) problems.push("services.neon must be an object");
        else {
          onlyKeys(neon, ["projectId", "projectName", "productionBranch", "region"], "services.neon");
          if (!isString(neon.projectId)) problems.push("services.neon.projectId is required (Neon console → Settings → Project ID)");
          else if (!/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(neon.projectId)) {
            problems.push(`services.neon.projectId should look like word-word-12345678: ${neon.projectId}`);
          }
        }
      }

      if (cloudflare !== undefined) {
        if (!isObject(cloudflare)) problems.push("services.cloudflare must be an object");
        else {
          onlyKeys(cloudflare, ["accountId", "zones", "workers", "pages"], "services.cloudflare");
          if (!["zones", "workers", "pages"].some((k) => isStringArray(cloudflare[k]))) {
            problems.push("services.cloudflare needs at least one of zones, workers or pages, each a list of names");
          }
          for (const k of ["zones", "workers", "pages"]) {
            if (cloudflare[k] !== undefined && !isStringArray(cloudflare[k])) {
              problems.push(`services.cloudflare.${k} must be a non-empty list of names`);
            }
          }
          if (cloudflare.accountId !== undefined && !/^[a-f0-9]{32}$/.test(cloudflare.accountId)) {
            problems.push(`services.cloudflare.accountId should be 32 hex characters: ${cloudflare.accountId}`);
          }
        }
      }

      if (wordpress !== undefined) {
        if (!isObject(wordpress)) problems.push("services.wordpress must be an object");
        else {
          onlyKeys(wordpress, ["siteUrl", "adminUrl"], "services.wordpress");
          httpsUrl(wordpress.siteUrl, "services.wordpress.siteUrl");
          if (wordpress.adminUrl !== undefined) httpsUrl(wordpress.adminUrl, "services.wordpress.adminUrl");
        }
      }
    }
  }

  const urls = manifest.urls;
  if (urls !== undefined) {
    if (!isObject(urls)) problems.push(`${CONFIG}: urls must be an object`);
    else {
      onlyKeys(urls, ["production", "staging", "preview"], "urls");
      if (urls.production !== undefined) httpsUrl(urls.production, "urls.production");
      if (urls.staging !== undefined) httpsUrl(urls.staging, "urls.staging");
      if (urls.preview !== undefined) httpsUrl(urls.preview, "urls.preview", { allowPlaceholder: true });
    }
  }

  const docs = manifest.docs;
  if (docs !== undefined) {
    if (!isObject(docs)) problems.push(`${CONFIG}: docs must be an object`);
    else {
      onlyKeys(docs, ["architecture", "deploy"], "docs");
      for (const [key, path] of Object.entries(docs)) {
        if (key.startsWith("_")) continue;
        if (!isString(path)) {
          problems.push(`docs.${key} must be a path`);
          continue;
        }
        if (!existsSync(path)) {
          problems.push(`docs.${key} points at ${path}, which does not exist`);
          continue;
        }
        // The dashboard renders this diagram. A doc with no diagram is the
        // architecture section that was never written, wearing a filename.
        if (key === "architecture" && !/```mermaid\b/.test(readFileSync(path, "utf8"))) {
          problems.push(`docs.architecture (${path}) has no \`\`\`mermaid block`);
        }
      }
    }
  }

  const ui = manifest.ui;
  if (ui !== undefined) {
    if (!isObject(ui)) problems.push(`${CONFIG}: ui must be an object`);
    else {
      onlyKeys(ui, ["paths", "evidenceDir"], "ui");
      if (!isStringArray(ui.paths)) problems.push("ui.paths must be a non-empty list of globs — the Stop gate cannot tell a UI change otherwise");
      if (ui.evidenceDir !== undefined && !isString(ui.evidenceDir)) problems.push("ui.evidenceDir must be a path");
    }
  }

  scanSecrets(manifest, CONFIG);
}

// ------------------------------------------------------------- .mcp.json

// Which official server covers which service. A declared service with no
// server is a note, not a failure: the human may have declined it on purpose.
const MCP_FOR = { vercel: "vercel", neon: "neon", cloudflare: "cloudflare" };

if (existsSync(".mcp.json")) {
  const mcp = readJson(".mcp.json");
  if (mcp) {
    if (!isObject(mcp.mcpServers)) problems.push(".mcp.json has no mcpServers object");
    else {
      for (const [name, server] of Object.entries(mcp.mcpServers)) {
        if (!isObject(server)) {
          problems.push(`.mcp.json: mcpServers.${name} must be an object`);
          continue;
        }
        // Claude Code reads an entry with a url and no type as a stdio server,
        // which then fails to start with an error that does not mention why.
        if (server.url !== undefined && !["http", "sse"].includes(server.type)) {
          problems.push(`.mcp.json: mcpServers.${name} has a url but no "type": "http"`);
        }
        if (server.url === undefined && !isString(server.command)) {
          problems.push(`.mcp.json: mcpServers.${name} needs a url (remote) or a command (local)`);
        }
      }
      scanSecrets(mcp, ".mcp.json");
      const declared = Object.keys(manifest?.services ?? {});
      for (const service of declared) {
        const server = MCP_FOR[service];
        if (server && !Object.keys(mcp.mcpServers).some((n) => n.startsWith(server))) {
          notes.push(`services.${service} is declared but .mcp.json has no ${server} server`);
        }
      }
    }
  }
}

// ------------------------------------------------------------- launch.json

const LAUNCH = ".claude/launch.json";
if (existsSync(LAUNCH)) {
  const launch = readJson(LAUNCH);
  if (launch) {
    if (!Array.isArray(launch.configurations) || launch.configurations.length === 0) {
      problems.push(`${LAUNCH} has no configurations`);
    } else {
      launch.configurations.forEach((c, i) => {
        if (!isString(c?.name)) problems.push(`${LAUNCH}: configurations[${i}] has no name`);
        if (!Number.isInteger(c?.port) && !isString(c?.url)) {
          problems.push(`${LAUNCH}: configurations[${i}] has neither a port nor a url — there is nothing to open`);
        }
      });
    }
  }
}

for (const note of notes) console.log(`note: ${note}`);

if (problems.length > 0) {
  recordGateFail("manifest-check", { count: problems.length });
  for (const problem of problems) console.error(`::error::${problem}`);
  console.error(`\n${problems.length} manifest problem(s). Schema: references/manifest.md in the architect plugin.`);
  process.exit(1);
}

console.log("Manifest consistent.");
