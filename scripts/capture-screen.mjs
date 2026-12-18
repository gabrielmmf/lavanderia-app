// TEMPLATE — works as-is in any repository with a web UI.
//
// Saves a screenshot of a URL into `ui.evidenceDir` (default .claude/evidence),
// which is what the Stop gate accepts as proof that somebody looked at the
// screen after a UI change. Use it against the local dev server
// (.claude/launch.json) or against the pull request's preview deployment.
//
// No dependency of its own: it shells out to the Playwright CLI through npx
// (`npx playwright screenshot`), so a repository that never installed
// Playwright pays for it only the first time this runs. If no browser is
// installed, Playwright says so — this script reports that as "could not run"
// (exit 2), never as a finding.
//
// Previews behind Vercel Deployment Protection redirect to a login page that
// answers 200: the screenshot would be of the login, and look like success.
// Capture the local dev server instead, or open the preview in the browser tool,
// where the human's session is already signed in.
//
// Usage:  node scripts/capture-screen.mjs <url> [name] [--full-page]
// Exit:   0 saved   2 the capture could not run

import { mkdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const fullPage = args.includes("--full-page");
const [url, rawName] = args.filter((a) => !a.startsWith("--"));

if (!url || !/^https?:\/\//.test(url)) {
  console.error("Usage: node scripts/capture-screen.mjs <url> [name] [--full-page]");
  process.exit(2);
}

let dir = ".claude/evidence";
if (existsSync(".architect.json")) {
  try {
    dir = JSON.parse(readFileSync(".architect.json", "utf8")).ui?.evidenceDir ?? dir;
  } catch {
    // An unreadable config is manifest-check's finding, not this script's.
  }
}
mkdirSync(dir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const name = (rawName ?? new URL(url).pathname.replace(/\W+/g, "-").replace(/^-|-$/g, "")) || "home";
const file = join(dir, `${stamp}-${name}.png`);

// On Windows npx is a .cmd, which Node only spawns through a shell — and a shell
// splits an unquoted `&` in a query string into a second command. Quote there.
const windows = process.platform === "win32";
const quote = (a) => (windows ? `"${a.replace(/"/g, "")}"` : a);
const result = spawnSync(
  "npx",
  ["--yes", "playwright", "screenshot", ...(fullPage ? ["--full-page"] : []), url, file].map(quote),
  { stdio: "inherit", shell: windows },
);

if (result.status !== 0 || !existsSync(file) || statSync(file).size === 0) {
  console.error(
    "capture-screen: Playwright did not produce a screenshot. If it asked for a " +
      "browser, run `npx playwright install chromium` once, or take the " +
      "screenshot with the browser tool instead.",
  );
  process.exit(2);
}

console.log(`Saved ${file} — open it and check what it shows before calling the change done.`);
