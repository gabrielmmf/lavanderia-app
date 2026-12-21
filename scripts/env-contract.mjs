// TEMPLATE — works as-is. Point .architect.json `env.contract` at the file that
// declares the variables (`.env.example` by default).
//
// The audit calls undocumented environment variables "the most common cause of
// works-in-preview, broken-in-production". Until this script existed, that was a
// QUESTION someone had to remember to ask. It is now a check.
//
// Three failures, three directions:
//
//   read but not declared    the next agent, and the next environment, do not
//                            know it exists. This is the one that breaks
//                            production.
//   declared but never read  a lie that ages. Someone will dutifully configure
//                            it in three environments forever.
//   declared with a value    .env.example is committed. A real secret in it is
//                            a leak, not a default.
//
// Language-agnostic on purpose: it matches how a dozen runtimes read the
// environment, so the same script works in a Node, Python, Go or Rust repo.
//
// Usage:  node scripts/env-contract.mjs
// Exit:   0 consistent   1 the contract is broken   2 the check could not run

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, relative, sep, extname } from "node:path";
import { recordGateFail } from "./_ledger.mjs";

const CONFIG = ".architect.json";

const IGNORED_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "out", "coverage", ".next", ".nuxt",
  ".turbo", "vendor", "target", ".venv", "venv", "__pycache__", ".mypy_cache",
  ".pytest_cache", "bin", "obj", "Pods", ".gradle", ".idea", "deps", "_build",
]);

// Source extensions worth scanning. Anything else is data or documentation, and
// scanning it produces findings for variables named in prose.
const SOURCE = new Set([
  ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".vue", ".svelte", ".astro",
  ".py", ".go", ".rs", ".rb", ".php", ".java", ".kt", ".kts", ".scala",
  ".cs", ".fs", ".ex", ".exs", ".dart", ".swift", ".sh", ".bash", ".zsh",
]);

// How each runtime reads the environment. Group 1 is always the variable name.
const PATTERNS = [
  /process\.env\.([A-Z_][A-Z0-9_]*)/g,                        // node
  /process\.env\[\s*["'`]([^"'`]+)["'`]\s*\]/g,               // node, indexed
  /import\.meta\.env\.([A-Z_][A-Z0-9_]*)/g,                   // vite
  /Deno\.env\.get\(\s*["'`]([^"'`]+)["'`]/g,                  // deno
  /os\.environ(?:\.get)?\(?\[?\s*["']([^"']+)["']/g,          // python
  /os\.getenv\(\s*["']([^"']+)["']/g,                         // python
  /os\.Getenv\(\s*"([^"]+)"/g,                                // go
  /os\.LookupEnv\(\s*"([^"]+)"/g,                             // go
  /(?:std::)?env::var(?:_os)?\(\s*"([^"]+)"/g,                // rust
  /ENV\[\s*["']([^"']+)["']/g,                                // ruby
  /getenv\(\s*["']([^"']+)["']/g,                             // php, c
  /\$_ENV\[\s*["']([^"']+)["']/g,                             // php
  /System\.getenv\(\s*"([^"]+)"/g,                            // java
  /Environment\.GetEnvironmentVariable\(\s*"([^"]+)"/g,       // .net
  /System\.get_env\(\s*"([^"]+)"/g,                           // elixir
  /Platform\.environment\[\s*["']([^"']+)["']/g,              // dart
  /ProcessInfo\.processInfo\.environment\[\s*"([^"]+)"/g,     // swift
  /\$\{?([A-Z_][A-Z0-9_]{2,})\}?/g,                           // shell — noisy,
];                                                             // filtered below

// Names every runtime or CI provides. Flagging these would bury the real ones.
const AMBIENT = new Set([
  "NODE_ENV", "PATH", "HOME", "USER", "SHELL", "PWD", "TMPDIR", "TEMP", "TMP",
  "CI", "PORT", "HOSTNAME", "LANG", "LC_ALL", "TZ", "TERM", "EDITOR",
  "GITHUB_ACTIONS", "GITHUB_TOKEN", "GITHUB_SHA", "GITHUB_REF", "GITHUB_OUTPUT",
  "GITHUB_ENV", "GITHUB_WORKSPACE", "GITHUB_EVENT_NAME", "GITHUB_RUN_ID",
  "RUNNER_OS", "VERCEL", "VERCEL_ENV", "VERCEL_URL", "AWS_REGION", "PYTHONPATH",
  "GOPATH", "RUST_LOG", "RAILS_ENV", "MIX_ENV", "DEBUG", "LOG_LEVEL", "VIRTUAL_ENV",
  // The harness's own scripts and hooks read these. They are infrastructure,
  // not application configuration, and flagging them would mean every repo that
  // installs the gates starts with three findings it can do nothing about.
  "CLAUDE_PROJECT_DIR", "CLAUDE_PLUGIN_ROOT", "BASE_REF",
  "ARCHITECT_ALLOW_TIER3", "ARCHITECT_SKIP_STOP", "ARCHITECT_SKIP_VISUAL",
  "ARCHITECT_ALLOW_UNREVIEWED_PR", "ARCHITECT_ALLOW_UNVERIFIED_PR",
  // The pull request gates (fail-to-pass, test-integrity) since 0.10.0.
  "GITHUB_HEAD_REF", "GITHUB_BASE_REF", "GITHUB_STEP_SUMMARY", "PR_TITLE", "PR_BODY",
]);

function cannotRun(message) {
  console.error(`::error::env-contract could not run: ${message}`);
  process.exit(2);
}

if (!existsSync(CONFIG)) cannotRun(`${CONFIG} not found. Run /organize.`);

let config;
try {
  config = JSON.parse(readFileSync(CONFIG, "utf8"));
} catch (error) {
  cannotRun(`${CONFIG} is not valid JSON: ${error.message}`);
}

const contractFile = config.env?.contract ?? ".env.example";
const extraIgnored = new Set(config.env?.ignore ?? []);

if (!existsSync(contractFile)) {
  cannotRun(
    `${contractFile} does not exist, so there is nothing to check against. ` +
      `Create it listing every variable the code reads (names only, no values), ` +
      `or point env.contract at the file that already does.`,
  );
}

// ------------------------------------------------------------ the contract

const declared = new Map(); // name -> line number
const withValues = [];

readFileSync(contractFile, "utf8").split("\n").forEach((line, i) => {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) return;
  const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
  if (!match) return;
  declared.set(match[1], i + 1);
  // An example file is committed. A value that is not obviously a placeholder
  // is either a leak or a default that will silently be used in production.
  const value = match[2].trim().replace(/^["']|["']$/g, "");
  if (value && !/^(<.*>|\.\.\.|changeme|xxx+|your[-_]|example|placeholder|todo)/i.test(value)) {
    withValues.push({ name: match[1], line: i + 1, length: value.length });
  }
});

// ------------------------------------------------------------ the code

function walk(dir, files = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".") && entry.name !== ".github") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) walk(full, files);
    } else if (SOURCE.has(extname(entry.name))) {
      files.push(full);
    }
  }
  return files;
}

const used = new Map(); // name -> first location
const opaque = []; // places that hand the whole env object over
for (const file of walk(".")) {
  const isShell = [".sh", ".bash", ".zsh"].includes(extname(file));
  const text = readFileSync(file, "utf8");
  for (const pattern of PATTERNS) {
    // The bare ${VAR} form is only meaningful in shell; elsewhere it matches
    // template literals and would drown the real findings.
    if (pattern.source.startsWith("\\$\\{?") && !isShell) continue;
    for (const match of text.matchAll(pattern)) {
      const name = match[1];
      if (AMBIENT.has(name) || extraIgnored.has(name)) continue;
      if (!used.has(name)) {
        const line = text.slice(0, match.index).split("\n").length;
        used.set(name, `${relative(".", file).split(sep).join("/")}:${line}`);
      }
    }
  }
  // Destructuring (`const { A, B: b } = ` + the env object) names its variables, just not
  // with a dotted read. Without this a repo that destructures passes the gate
  // while reading variables nobody declared.
  if (/\.(?:[cm]?[jt]sx?)$/.test(file)) {
    for (const match of text.matchAll(/\{([^{}]*)\}\s*=\s*process\.env\b/g)) {
      const line = text.slice(0, match.index).split("\n").length;
      for (const part of match[1].split(",")) {
        const name = part.split(/[:=]/)[0].trim();
        if (!/^[A-Z_][A-Z0-9_]*$/.test(name) || AMBIENT.has(name) || extraIgnored.has(name)) continue;
        if (!used.has(name)) used.set(name, `${relative(".", file).split(sep).join("/")}:${line}`);
      }
    }
    // The env object handed over whole (`env = <env>`, `f(<env>)`):
    // what is read through it cannot be seen here. Say so instead of passing
    // quietly; the fix is to read each variable by name in one place.
    for (const match of text.matchAll(/process\.env\b(?!\s*[.[])/g)) {
      const before = text.slice(Math.max(0, match.index - 40), match.index);
      if (/\}\s*=\s*$/.test(before)) continue; // destructuring, handled above
      const line = text.slice(0, match.index).split("\n").length;
      opaque.push(`${relative(".", file).split(sep).join("/")}:${line}`);
    }
  }
}

// ------------------------------------------------------------ report

const undeclared = [...used.keys()].filter((n) => !declared.has(n)).sort();
const unused = [...declared.keys()].filter((n) => !used.has(n) && !extraIgnored.has(n)).sort();

for (const name of undeclared) {
  console.error(
    `::error file=${used.get(name)}::${name} is read by the code but not declared ` +
      `in ${contractFile}. Add it there with a comment saying what breaks without ` +
      `it, and make sure it is set in every environment that runs this code.`,
  );
}

for (const { name, line, length } of withValues) {
  console.error(
    `::error file=${contractFile},line=${line}::${name} has a real-looking value ` +
      `(${length} chars) in a committed file. Declare the name and leave the value ` +
      `empty or an obvious placeholder — rotate it if it was a secret.`,
  );
}

for (const where of opaque) {
  console.log(
    `::warning file=${where}::the env object is passed whole here, so the names read ` +
      `through it are invisible to this gate. Read each variable by name ` +
      `in one function and pass that around instead.`,
  );
}

// A stale declaration is a smaller problem than a missing one: it costs someone
// an afternoon configuring a variable nothing reads, but it does not break a
// deploy. Warn rather than fail, so this gate does not go red on a refactor.
for (const name of unused) {
  console.error(
    `::warning file=${contractFile},line=${declared.get(name)}::${name} is declared ` +
      `but nothing reads it. Delete it, or add it to env.ignore in .architect.json ` +
      `if it is consumed outside this repository.`,
  );
}

if (undeclared.length > 0 || withValues.length > 0) {
  console.error(
    `\nenv-contract failed: ${undeclared.length} undeclared, ${withValues.length} ` +
      `with committed values.`,
  );
  recordGateFail("env-contract", { undeclared: undeclared.length, withValues: withValues.length });
  process.exit(1);
}

console.log(
  `env-contract: ${used.size} variables read, all declared in ${contractFile}` +
    (unused.length > 0 ? ` (${unused.length} declared but unread — see warnings).` : "."),
);
