# Architecture

`when-tests-pass` separates pure invariant arithmetic from user interfaces so that the browser laboratory, the `pytest --invariants` plugin, the Python CLI, the Rust CLI, and GitHub Actions CI evaluate identical failure conditions.

## System Topology

```mermaid
flowchart LR
  subgraph RustKernel["crates/invariant-kernel (Safe Rust 2024)"]
    Core["core module (forbid unsafe_code)"]
    Abi["wasm_abi C exports"]
    RustCli["when-tests-pass-rs binary"]
    Core --> Abi
    Core --> RustCli
  end

  subgraph WebBench["src/ (React 19 + TypeScript 6)"]
    WasmBin["public/invariant_kernel.wasm"]
    Loader["src/wasm/loader.ts + fallback.ts"]
    Analyzers["src/wasm/sqlAnalyzer.ts + codeAndRlsAnalyzers.ts"]
    Mysteries["src/components/mystery/ (8 Deduction Cases)"]
    Prober["src/components/prober/ (5 Live Diagnostic Panels)"]
    Score["src/components/Scorecard.tsx"]
    Abi --> WasmBin
    WasmBin --> Loader
    Loader --> Mysteries
    Loader --> Prober
    Analyzers --> Prober
  end

  subgraph PythonSuite["python/when_tests_pass/ (Python 3.10+ Stdlib)"]
    PyModels["probers/models.py + _parsing.py"]
    PyNum["probers/numerical.py + convergence.py"]
    PySql["probers/sql_rls.py + scorecard.py"]
    PyPlugin["pytest_plugin.py (--invariants & invariant_probe)"]
    PyCli["cli.py + action.yml"]
    PyModels --> PyNum
    PyModels --> PySql
    PyNum --> PyPlugin
    PySql --> PyPlugin
    PyNum --> PyCli
    PySql --> PyCli
  end

  subgraph EdgeInbox["worker/ (Cloudflare Worker + EU D1)"]
    TeamsUI["src/components/TeamHoneypot.tsx"]
    WorkerApi["worker/src/index.ts (16 KB stream bound)"]
    D1Db["Cloudflare D1 SQLite (WEUR)"]
    TeamsUI --> WorkerApi
    WorkerApi --> D1Db
  end
```

## Core Subsystems

### 1. Safe Rust and WebAssembly Kernel (`crates/invariant-kernel/`)
- **`core` module (`#[forbid(unsafe_code)]`):** Pure IEEE-754 binary32 rounding (`offset_loss_pct`, `offset_effective_bits`), shifted sliding-window variance cancellation (`window_variance_rel_err`), Kleene three-valued truth tables (`Truth3`, `kleene_not_in_witness`), IEEE-754 `total_cmp` signed-zero dynamic filter ordering (`ieee_topk_signed_zero_drop`), and exact basis-point Frechet-Hoeffding marginal interval checks (`frechet_interval_gap_bps`). Non-finite inputs and binary32 overflow fail closed (`100.0%` loss or `0.0` bits) without propagating `NaN`.
- **`wasm_abi` module:** Thin `extern "C"` wrappers compiled to `wasm32-unknown-unknown` (`public/invariant_kernel.wasm`, 2.2 KB stripped with LTO).
- **`when-tests-pass-rs` (`src/main.rs`):** Zero-dependency native CLI sharing `invariant_kernel::core`.

### 2. TypeScript WASM Bridge and React Workbench (`src/`)
- **`src/wasm/`:** Loads `./invariant_kernel.wasm` in the browser (`loader.ts`) and pairs it with an exact `Math.fround` IEEE-754 reference implementation (`fallback.ts`) for `jsdom`, offline tests, and static prerendering. Parity between compiled WASM exports and `fallbackKernel` is verified on every test run in `src/__tests__/kernel.test.ts`.
- **Client-side code and DDL analyzers (`sqlAnalyzer.ts`, `codeAndRlsAnalyzers.ts`):** Strip SQL (`--`, `/* ... */`) and Python (`#`) comments outside string literals before scanning balanced `NOT IN (...)` subqueries, `LEFT JOIN ... COUNT(*)` unnesting, single-pass `E[X^2] - E[X]^2` expressions, unguarded zero-norm autodiff gradients, leading batch-axis reductions, and PostgreSQL Row-Level Security policies.
- **Modular UI (`src/components/mystery/`, `src/components/prober/`, `src/data/cases/`):** Eight interactive deduction mysteries, five live diagnostic panels (binary32/Frechet bounds, Python/JAX/PyTorch scanner, SQL 3VL/signed-zero witness finder, PostgreSQL RLS auditor, and step-halving convergence order + `pytest` generator), a multi-domain soundness scorecard, and static HTML/JSON-LD prerendering (`scripts/prerender-seo.mjs`).

### 3. Zero-Dependency Python 3.10+ Package and `pytest` Plugin (`python/when_tests_pass/`)
- Implemented strictly with the Python standard library (`io`, `math`, `re`, `struct`, `tokenize`, `dataclasses`, `argparse`, `json`) and typed under `mypy --strict` (`py.typed` included).
- Split into `probers/models.py`, `probers/_parsing.py`, `probers/numerical.py`, `probers/convergence.py`, `probers/sql_rls.py`, and `probers/scorecard.py`, with full backwards-compatible re-exports from `when_tests_pass` and `when_tests_pass.probers`.
- **`pytest_plugin.py`:** Registers `pytest --invariants`, `pytest --invariants-only` (auditing external repositories without importing `__init__.py` or uninstalled GPU packages), and the `invariant_probe` runtime fixture (`assert_convergence_order`, `assert_float32_survives`, `assert_signed_zero_symmetric`, `assert_numerical_code_safe`, `assert_sql_sound`, `assert_rls_safe`).

### 4. Cloudflare Worker Inbox (`worker/`)
- Optional edge endpoint (`worker/src/index.ts`) reading UTF-8 request streams with a hard 16 KB byte ceiling before JSON parsing, filtering honeypot fields, storing engineering notes in a Western Europe (`WEUR`) D1 SQLite table (`worker/schema.sql`), and forwarding opportunistically through Cloudflare Email Sending.

## Adding a New Invariant Prober

1. **Kernel arithmetic (when numerical or logical):** Add a pure function inside `crates/invariant-kernel/src/lib.rs` (`pub mod core`) under `#[forbid(unsafe_code)]`, expose an `extern "C"` symbol in `wasm_abi`, and add unit tests covering normal, boundary, and non-finite inputs.
2. **TypeScript parity:** Mirror the signature in `src/wasm/types.ts`, `src/wasm/loader.ts`, and `src/wasm/fallback.ts`, then assert exact WASM-versus-fallback equality in `src/__tests__/kernel.test.ts` after running `npm run wasm`.
3. **Python CLI, subpackage, and `pytest` fixture:** Add the corresponding dataclass in `python/when_tests_pass/probers/models.py`, implement the check in `probers/numerical.py`, `probers/convergence.py`, or `probers/sql_rls.py`, re-export it in `probers/__init__.py` and `when_tests_pass/__init__.py`, expose an assertion method on `InvariantProbe` in `pytest_plugin.py`, and wire a subcommand in `cli.py`.
4. **Tests and examples:** Add focused tests under `python/tests/` and `src/__tests__/`, extend `examples/quickstart.py`, and verify `npm run canon`, `python scripts/check_spdx.py`, `pytest --invariants python/when_tests_pass -q`, `mypy --strict`, `ruff check`, `cargo clippy`, and `vitest run` all pass.

## Scope and Deliberate Limits

- `probe-code`, `probe-sql`, and `audit-rls` perform fast, deterministic comment-stripped structural checks over concrete bug classes (shifted single-pass variance, unguarded Euclidean norms, nullable `NOT IN` subqueries, unnested `LEFT JOIN COUNT(*)`, missing `FORCE ROW LEVEL SECURITY`, missing `WITH CHECK`, views without `security_invoker`, and `BYPASSRLS` grants).
- They do not replace a full SQL query planner proof in Lean 4 or live execution against a running PostgreSQL cluster; for exhaustive formal and live-database checks, pair this tool with `sql-rewrite-scorecard` and `tenant-guard`.
