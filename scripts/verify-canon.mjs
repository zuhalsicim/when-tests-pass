// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0
// Enforces LF line endings, zero em-dashes, zero banned AI-isms, and exact verbatim public bio.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = resolve(fileURLToPath(new URL("..", import.meta.url)));

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "target",
  ".venv",
  ".wrangler",
  ".pytest_cache",
  ".mypy_cache",
  ".ruff_cache",
  "__pycache__",
]);

const TEXT_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".json",
  ".jsonc",
  ".md",
  ".cff",
  ".yml",
  ".yaml",
  ".toml",
  ".py",
  ".rs",
  ".html",
  ".css",
  ".svg",
  ".webmanifest",
]);

const BANNED_PATTERNS = [
  { label: "em-dash (U+2014)", regex: /\u2014/u },
  {
    label: "banned AI buzzword",
    regex:
      /\b(passionate|thrilled|excited|rockstar|cutting-edge|revolutionary|world-class|results-driven|self-starter|delve|leverage|utilize|spearhead|foster|unlock)\b/i,
  },
  {
    label: "banned craft/slogan phrase",
    regex:
      /\b(resonate deeply|at the intersection of|truth is the scoreboard|built to hold up|nature is the judge|clean craft|high-craft|structural beauty|structural care|reward patience)\b/i,
  },
  {
    label: "off-canon LLM inference pitch",
    regex: /\b(llama\.cpp|vllm)\b/i,
  },
];

const VERBATIM_BIO =
  "I am a computer scientist and software engineer in Germany. I like problems with elegant solutions, and I have always liked physics, science, and formal reasoning. I want my work to actually matter for people. When I am not working, I spend time with cinema, art, and good deduction puzzles. I care a lot about working with kind, thoughtful people who respect good ideas and take the work seriously.";

const CLOSING_LINE =
  "If this fits what you are building, I would be glad to talk.";

function walk(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    if (IGNORED_DIRS.has(entry)) {
      continue;
    }
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      walk(full, acc);
    } else if (
      TEXT_EXTENSIONS.has(extname(entry)) ||
      entry === ".gitattributes" ||
      entry === ".editorconfig" ||
      entry === ".gitignore" ||
      entry === ".node-version"
    ) {
      acc.push(full);
    }
  }
  return acc;
}

const failures = [];
const files = walk(rootDir);

for (const filePath of files) {
  const rel = relative(rootDir, filePath).replace(/\\/g, "/");
  if (rel === "package-lock.json" || rel === "worker/package-lock.json" || rel === "worker/worker-configuration.d.ts") {
    continue;
  }
  const raw = readFileSync(filePath, "utf8");

  if (raw.includes("\r\n")) {
    failures.push(`${rel}: contains CRLF (\\r\\n) line endings instead of LF`);
  }

  if (rel === "scripts/verify-canon.mjs") {
    continue;
  }

  for (const rule of BANNED_PATTERNS) {
    const match = rule.regex.exec(raw);
    if (match) {
      failures.push(`${rel}: matched ${rule.label} ("${match[0]}")`);
    }
  }
}

const teamFile = resolve(rootDir, "src", "components", "TeamHoneypot.tsx");
const teamContent = readFileSync(teamFile, "utf8");
if (!teamContent.includes(VERBATIM_BIO)) {
  failures.push("src/components/TeamHoneypot.tsx: missing exact Verbatim Public Bio");
}
if (!teamContent.includes(CLOSING_LINE)) {
  failures.push("src/components/TeamHoneypot.tsx: missing canonical closing line");
}

for (const requiredAsset of [
  "public/invariant_kernel.wasm",
  "public/og-card.png",
  "public/mantissa-extinction.gif",
  "public/icon-192.png",
  "public/icon-512.png",
  "public/apple-touch-icon.png",
]) {
  const assetPath = resolve(rootDir, requiredAsset);
  if (!existsSync(assetPath) || statSync(assetPath).size < 512) {
    failures.push(`${requiredAsset}: missing or unexpectedly small binary asset`);
  }
}

if (failures.length > 0) {
  console.error("Canon & hygiene verification failed:");
  for (const f of failures) {
    console.error(`  - ${f}`);
  }
  process.exit(1);
}

console.log(`[canon] Verified ${String(files.length)} files: LF endings, zero em-dashes, zero banned phrases, verbatim bio intact.`);
