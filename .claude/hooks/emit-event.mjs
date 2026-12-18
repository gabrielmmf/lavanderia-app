// TEMPLATE — no adaptation needed. OFF unless ARCHITECT_EVENTS_FILE is set.
//
// Stop and SessionEnd. Appends one line — repo, branch, summary — to a JSONL
// file OUTSIDE the repository, so a dashboard watching that file can refresh the
// moment a session finishes instead of polling every repository on a timer.
//
// Off by default, switched on per machine, not per repository: the path is
// personal (it names a folder on one person's disk), so it lives in an
// environment variable — typically the `env` block of ~/.claude/settings.json —
// and never in a committed file. One variable turns it on for every repository
// that has this hook wired; unsetting it turns it off everywhere.
//
//   "env": { "ARCHITECT_EVENTS_FILE": "C:/Users/me/dashboard/events.jsonl" }
//
// Line shape (one JSON object per line, append-only):
//
//   { "ts", "event": "Stop" | "SessionEnd", "repo", "remote", "branch",
//     "head", "summary", "dirty", "sessionId" }
//
// `summary` is the subject of the last commit on the branch: deterministic and
// already written by someone, unlike anything this hook could infer from a
// transcript. `dirty` counts uncommitted files, which is what tells the reader
// "a commit summary, plus work not yet committed".
//
// It never blocks and never prints to stdout: a bookkeeping hook that could
// stop a turn or inject text into the conversation would cost more than the
// dashboard it feeds.

import { appendFileSync, mkdirSync } from "node:fs";
import { basename, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { readInput, projectDir } from "./_lib.mjs";

const target = process.env.ARCHITECT_EVENTS_FILE;
const input = await readInput(); // always drain stdin
if (!target) process.exit(0);

function git(...args) {
  try {
    return execFileSync("git", args, {
      cwd: projectDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

const top = git("rev-parse", "--show-toplevel") || projectDir;
const line = {
  ts: new Date().toISOString(),
  event: input.hook_event_name ?? "Stop",
  repo: basename(top),
  // A remote can embed a token (https://user:token@host/…). Strip it: this
  // file is outside the repo, but it is still a file a dashboard serves.
  remote: git("remote", "get-url", "origin").replace(/\/\/[^@/]+@/, "//") || null,
  branch: git("branch", "--show-current") || null,
  head: git("rev-parse", "--short", "HEAD") || null,
  summary: git("log", "-1", "--format=%s") || null,
  dirty: git("status", "--porcelain").split("\n").filter(Boolean).length,
  sessionId: input.session_id ?? null,
};

try {
  mkdirSync(dirname(target), { recursive: true });
  appendFileSync(target, `${JSON.stringify(line)}\n`);
} catch (error) {
  // Visible in the hook log, never fatal: the dashboard missing one refresh is
  // the whole cost.
  console.error(`architect: could not append to ARCHITECT_EVENTS_FILE — ${error.message}`);
}
