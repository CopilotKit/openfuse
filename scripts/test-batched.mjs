#!/usr/bin/env node
// Runs every test file in its own process, one at a time.
// The default parallel runner starts dozens of processes at once; constrained sandboxes
// kill those long-lived processes mid-file and report a file-level failure with no
// failing assertion. One file per process keeps each lifetime short and the results real.
//
// A file the sandbox stops is retried a couple of times: the kill is timing-dependent,
// so a retry may finish. Anything still failing is reported, not hidden.
//
// Usage: pnpm test:batched [file-filter...]
// Example: pnpm test:batched browser conversation
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";

const root = resolve(import.meta.dirname, "..");
const filters = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));

const testFiles = (directory) =>
  readdirSync(resolve(root, directory))
    .filter((name) => name.endsWith(".test.ts"))
    .sort()
    .map((name) => `${directory}/${name}`);

const files = [...testFiles("tests"), ...testFiles("apps/mobile/test")].filter(
  (file) => !filters.length || filters.some((filter) => file.includes(filter)),
);

if (!files.length) {
  console.error(
    `No test files matched ${filters.length ? filters.join(", ") : "the test directories"}.`,
  );
  process.exit(1);
}

console.log(
  `Running ${files.length} test file${files.length === 1 ? "" : "s"} sequentially` +
    `${filters.length ? ` (matching ${filters.join(", ")})` : ""}.\n`,
);

const RETRIES = 2;
const run = (file) =>
  spawnSync(process.execPath, ["--import", "tsx", "--import", "./tests/setup.ts", "--test", file], {
    cwd: root,
    stdio: "inherit",
  });

const failures = [];
const started = performance.now();
for (const [index, file] of files.entries()) {
  console.log(`\n[${index + 1}/${files.length}] ${file}`);
  const began = performance.now();
  let result = run(file);
  for (let retry = 1; result.status !== 0 && retry <= RETRIES; retry += 1) {
    console.log(`\n↻ ${file} stopped or failed; retry ${retry}/${RETRIES}`);
    result = run(file);
  }
  const seconds = ((performance.now() - began) / 1000).toFixed(1);
  if (result.status === 0) {
    console.log(`✔ ${file} (${seconds}s)`);
  } else {
    failures.push({
      file,
      reason: result.signal ? `stopped by ${result.signal}` : `exit ${result.status ?? "?"}`,
    });
    console.log(`✘ ${file} (${seconds}s)`);
  }
}

const total = ((performance.now() - started) / 1000).toFixed(1);
console.log(
  `\nBatched test run: ${files.length - failures.length} passed, ${failures.length} failed in ${total}s.`,
);
for (const failure of failures) console.log(`  ✘ ${failure.file} — ${failure.reason}`);
process.exitCode = failures.length ? 1 : 0;
