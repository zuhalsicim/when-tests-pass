// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0
// Builds or verifies public/invariant_kernel.wasm from crates/invariant-kernel.

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const crateDir = resolve(rootDir, "crates", "invariant-kernel");
const builtWasm = resolve(
  crateDir,
  "target",
  "wasm32-unknown-unknown",
  "release",
  "invariant_kernel.wasm",
);
const publicWasm = resolve(rootDir, "public", "invariant_kernel.wasm");

mkdirSync(resolve(rootDir, "public"), { recursive: true });

let rebuilt = false;
try {
  execFileSync(
    "cargo",
    ["build", "--target", "wasm32-unknown-unknown", "--release"],
    { cwd: crateDir, stdio: "pipe" },
  );
  if (existsSync(builtWasm)) {
    copyFileSync(builtWasm, publicWasm);
    rebuilt = true;
  }
} catch {
  // Cargo or wasm32 target is optional when public/invariant_kernel.wasm is already present.
}

if (!existsSync(publicWasm)) {
  throw new Error(
    "Missing public/invariant_kernel.wasm and cargo wasm32 build was unavailable.",
  );
}

const bytes = statSync(publicWasm).size;
console.log(
  `[wasm] public/invariant_kernel.wasm ready (${String(bytes)} bytes, ${rebuilt ? "rebuilt from Rust" : "precompiled"}).`,
);
