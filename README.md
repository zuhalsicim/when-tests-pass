# When Tests Pass

<p>
  <a href="https://github.com/zuhalsicim/when-tests-pass/releases/latest"><img src="https://img.shields.io/github/v/release/zuhalsicim/when-tests-pass" alt="Latest Release"></a>
  <a href="https://zuhalsicimkaradavut.com/when-tests-pass/"><img src="https://img.shields.io/badge/Live%20Demo-when--tests--pass-1d4ed8" alt="Live Demo"></a>
  <a href="https://huggingface.co/spaces/ZuhalSicim/when-tests-pass"><img src="https://img.shields.io/badge/Hugging_Face-Space-yellow" alt="Hugging Face Space"></a>
  <a href="https://github.com/zuhalsicim/when-tests-pass/actions/workflows/ci.yml"><img src="https://github.com/zuhalsicim/when-tests-pass/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://doi.org/10.5281/zenodo.25073926"><img src="https://zenodo.org/badge/DOI/10.5281/zenodo.25073926.svg" alt="DOI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-Apache_2.0-1B6B73.svg" alt="License: Apache-2.0"></a>
</p>

Unit tests check isolated points, whereas production scientific solvers, SQL engines, and multi-tenant databases fail silently when underlying physical, logical, or security invariants break behind green CI. `when-tests-pass` pairs a compiled safe Rust-to-WebAssembly counterexample kernel (`invariant-kernel`), a zero-dependency Python 3.10+ CLI and `pytest --invariants` plugin (`when-tests-pass`), and eight interactive deduction mysteries reproduced from real upstream bugs.

<p align="center">
  <a href="https://zuhalsicimkaradavut.com/when-tests-pass/"><img src="public/mantissa-extinction.gif" alt="When Tests Pass: watch 24 IEEE-754 float32 mantissa bits extinguish under state offsets" width="100%"></a>
</p>

Live bench: **[zuhalsicimkaradavut.com/when-tests-pass](https://zuhalsicimkaradavut.com/when-tests-pass/)** · GitHub Action: **`zuhalsicim/when-tests-pass@v1.1.1`** · Mirror: **[Hugging Face Space `ZuhalSicim/when-tests-pass`](https://huggingface.co/spaces/ZuhalSicim/when-tests-pass)** · Archive: **[DOI `10.5281/zenodo.25073926`](https://doi.org/10.5281/zenodo.25073926)**

---

## What It Is For

- **Pre-merge CI gates for scientific Python, JAX, PyTorch, and Rust pipelines:** Catch `float32` state-offset tendency stagnation (`288.15 K + 1e-5 K`), Richardson step-halving convergence order drops (`4.0 -> 3.0`), single-pass shifted variance cancellation (`E[X^2] - E[X]^2` at `-1024 HU`), zero-norm `0/0 = NaN` autodiff gradients, and hardcoded `axis=0` batch reductions via `pytest --invariants` or `invariant_probe`.
- **Database query rewrite and PostgreSQL RLS migration audits:** Block nullable `NOT IN (SELECT ...)` anti-join rewrites, `LEFT JOIN ... COUNT(*)` empty-group inflation, IEEE-754 `-0.0` versus `+0.0` `TopK` filter mismatches, and multi-tenant migrations missing `FORCE ROW LEVEL SECURITY`, `WITH CHECK`, or `security_invoker = true`.
- **Zero-import external repo audits, onboarding, and post-incident reviews:** Scan unfamiliar repositories without installing heavy GPU dependencies (`pytest --invariants-only path/to/repo`), or share a zero-install `2.2 KB` Rust WebAssembly browser probe during design reviews.

---

## How It Compares to Existing Tools

| Capability | Unit-Test Line / Branch Coverage | Generic Property Fuzzing | Static Syntax Linters (`ruff`, `eslint`, `sqlfluff`) | `when-tests-pass` |
| :--- | :--- | :--- | :--- | :--- |
| Exposes `float32` tendency loss and RK4 order drops behind `< 1e-3` smoke tolerances | Misses (coarse fixed-$\Delta t$ tolerance passes) | Only if domain scaling and Richardson halving are coded manually | Out of scope | Direct binary32 mantissa budget (`probe-float`) & step-halving slope prober (`probe-order`, `invariant_probe`) |
| Catches shifted-window `E[X^2] - E[X]^2` cancellation and post-norm `where` `NaN` JVP | Misses on zero-centered or non-zero fixtures | Requires custom shifted-distribution and `r = 0` autodiff harnesses | Checks syntax and style, not numerical stability | Comment- and string-stripped numerical scanner (`probe-code`, `pytest --invariants-only`) + WASM CT kernel |
| Finds SQL Kleene 3VL `NULL` and IEEE-754 `-0.0` `TopK` counterexamples | Misses when seeded fixtures omit `NULL` or `-0.0` | Rarely pairs nullable schema witnesses with batch arrival permutations | Flags formatting, not 3VL rewrite equivalence | Minimal DuckDB/SQLite witness generator (`probe-sql`), `probe_signed_zero_symmetry`, & WASM Kleene/TopK kernel |
| Audits PostgreSQL migrations for table-owner and view RLS bypasses | Passes when ORM tests run on non-owner roles or filtered endpoints | Out of scope | Does not model `FORCE RLS`, `WITH CHECK`, or `BYPASSRLS` | Fail-closed DDL auditor emitting hardened policy SQL (`audit-rls`) |
| Runtime dependencies | Test framework | Fuzzer + shrinking runtime | Linter ecosystem | Zero runtime dependencies (Python 3.10+ stdlib & `#[forbid(unsafe_code)]` Rust core) |

---

## Drop Into Your Codebase in 3 Lines

### 1. `pytest` Plugin (`pytest --invariants`) & Python API

```bash
pip install git+https://github.com/zuhalsicim/when-tests-pass
pytest --invariants                         # inside your project test suite
pytest --invariants-only path/to/any/repo   # zero-import static audit on external code + SQL
```

```python
def test_solver_and_query_invariants(invariant_probe) -> None:
    invariant_probe.assert_convergence_order(rk4_l2_error, expected_order=4.0)
    invariant_probe.assert_float32_survives(background=0.05, delta=1e-5)
    invariant_probe.assert_signed_zero_symmetric(bucket_partition_key)
```

### 2. Zero-Dependency CLI (`uvx` / Safe Rust `invariant-kernel`) & GitHub Action

```bash
uvx --from git+https://github.com/zuhalsicim/when-tests-pass when-tests-pass scorecard
cargo install --git https://github.com/zuhalsicim/when-tests-pass invariant-kernel && when-tests-pass-rs probe-float 288.15 1e-5
```

```yaml
- uses: zuhalsicim/when-tests-pass@v1.1.1
  with:
    mode: audit-rls
    file: migrations/001_tenants.sql
```

### Companion `v1.2.0` Verification Suites

- **[vericore](https://github.com/zuhalsicim/vericore):** Constructive formal verification and exact rational/discrete invariant kernels.
- **[invaria](https://github.com/zuhalsicim/invaria):** Automated invariant enforcement and differential counterexample harnesses across systems boundaries.
- **[physdeck](https://github.com/zuhalsicim/physdeck):** Physics-grounded numerical solver benchmarks, conservation gates, and GPU simulation probes.

---

## Measured Silent-Failure Catalog (Why Green CI Still Broke)

<p align="center">
  <img src="assets/overview.svg" alt="when-tests-pass overview diagram" width="100%">
</p>

| Case | Engineering Track | Passing CI Check | Broken Invariant & Root Mechanism | Upstream Proof / Archive |
| :--- | :--- | :--- | :--- | :--- |
| **01** | SciML & PDE Solvers | `max(\|div(u)\|) < 1e-6` and fixed-$\Delta t$ error `< 1e-3` | Stage 4 evaluated `u + dt * rhs2` instead of `u + dt * rhs3`, dropping RK4 convergence slope from `4.00` to `3.00` | [`tum-pbs/PhiFlow#219`](https://github.com/tum-pbs/PhiFlow/pull/219) (merged) |
| **02** | SciML & Numerical Physics | Validation snapshot relative $L_2$ error `0.00055` (`< 0.1%`) | Binary32 ULP at `288.15 K` is `~3.05e-5 K` (`0 / 24` surviving bits for `1e-5 K` tendency); `int8` surrogate breaks monotone energy conservation | [DOI `10.5281/zenodo.24952062`](https://doi.org/10.5281/zenodo.24952062) · [`proximafusion/raytrax#110`](https://github.com/proximafusion/raytrax/pull/110) |
| **03** | Database Internals (Rust / Arrow) | `ORDER BY v ASC LIMIT 2` green on non-zero float fixtures | `RowConverter` orders `-0.0 < +0.0` via IEEE-754 `totalOrder` while dynamic scan filter normalizes zero boundaries, dropping `-0.0` depending on `RecordBatch` order | [`apache/datafusion#28195`](https://github.com/apache/datafusion/pull/28195) |
| **04** | Formal Verification (Lean 4 / SQL) | `100%` row-set match across 50 non-null TPC tables | Single `NULL` in `blocked` evaluates `42 <> NULL` to Kleene `UNKNOWN`, emptying `NOT IN` (`0` rows) while `LEFT JOIN ... IS NULL` returns `[(42)]` | [DOI `10.5281/zenodo.24952532`](https://doi.org/10.5281/zenodo.24952532) |
| **05** | Rust Systems & State Machines | `temporal_bytes_after_gc <= memory_budget_bytes` | Timeless static chunks bypass temporal ring-buffer GC by design, leaking superseded `Arc<Chunk>` payloads across in-order and out-of-order updates | [`rerun-io/rerun#13068`](https://github.com/rerun-io/rerun/pull/13068) · [`mpi-dsg/clawvm#1`](https://github.com/mpi-dsg/clawvm/pull/1) |
| **06** | Medical Imaging & Inverse Problems | Finite-difference gradient check passes on `N(0, 1)` phantoms | Squaring `-1024 HU` CT air yields `~1.05e6` in `float32` (`ULP = 0.0625`), wiping out subtle local tissue variance in single-pass `E[X^2] - E[X]^2` | [`Project-MONAI/MONAI#9369`](https://github.com/Project-MONAI/MONAI/pull/9369) |
| **07** | CompBio & Equivariant ML | Single `(3,)` JVP and ordered 10-scan MGF fixtures green | Hardcoded `axis=0` collapses leading conformer batch dims `(B, N, 3)` and positional MGF list attachment misassigns precursor `m/z` on async worker outputs | [`instadeepai/e3j#14`](https://github.com/instadeepai/e3j/pull/14) (merged) · [`instadeepai/winnow#318`](https://github.com/instadeepai/winnow/pull/318) |
| **08** | Security-by-Design | Endpoint ORM tenant filter tests return `0` foreign rows | PostgreSQL exempts table-owner connections from `ENABLE ROW LEVEL SECURITY` without `FORCE ROW LEVEL SECURITY`; views run as owner without `security_invoker = true` | [`SonarSource/sonar-scanner-cargo#83`](https://github.com/SonarSource/sonar-scanner-cargo/pull/83) (approved) · [`ClickHouse/mcp-clickhouse#275`](https://github.com/ClickHouse/mcp-clickhouse/pull/275) |

---

## CLI Subcommands & Local Workbench

```bash
# Run programmatic end-to-end walkthrough across all 7 invariant probes
python examples/quickstart.py

# Individual CLI checks (exit non-zero when an invariant fails)
when-tests-pass probe-float --background 288.15 --delta 1e-5
when-tests-pass probe-order --steps 0.1,0.05,0.025 --errors 8e-5,1e-5,1.25e-6 --expected-order 4.0
when-tests-pass probe-code --file path/to/solver_or_dir
when-tests-pass probe-rust --file path/to/rust_file_or_dir
when-tests-pass probe-sql --query "SELECT id FROM orders WHERE id NOT IN (SELECT id FROM blocked)"
when-tests-pass audit-rls --file path/to/migration.sql

# Run the interactive React 19 + Rust WASM workbench locally
npm ci && npm test && npm run dev
```

---

## Architecture, Scope, and Governance

See **[`ARCHITECTURE.md`](./ARCHITECTURE.md)** for the Mermaid component diagram, the boundary between the `#[forbid(unsafe_code)]` Rust 2024 WASM kernel, TypeScript fallback, Python 3.10+ probers + `pytest` plugin, and Cloudflare Worker D1 inbox, plus step-by-step instructions for adding a new invariant prober.

- **Scope & limits:** The static code, SQL, and DDL probers run fast, comment- and string-stripped structural checks over documented bug classes with zero network calls and zero code execution. For full Lean 4 proof-kernel verification over SQL three-valued rewrites or live adversarial PostgreSQL container testing, pair `when-tests-pass` with [`sql-rewrite-scorecard`](https://github.com/zuhalsicim/sql-rewrite-scorecard) and [`tenant-guard`](https://github.com/zuhalsicim/tenant-guard).
- **Governance:** [`CONTRIBUTING.md`](./CONTRIBUTING.md) · [`SECURITY.md`](./SECURITY.md) · [`CHANGELOG.md`](./CHANGELOG.md) · [`CITATION.cff`](./CITATION.cff) · [`NOTICE`](./NOTICE).

| Path | Purpose |
| :--- | :--- |
| `crates/invariant-kernel/` | Safe Rust 2024 CLI, WASM C-ABI kernel, and `deny.toml` license/advisory policy |
| `python/when_tests_pass/` | Modular zero-dependency Python 3.10+ package (`probers/models.py`, `numerical.py`, `convergence.py`, `sql_rls.py`, `scorecard.py`, `pytest_plugin.py`, `cli.py`) typed under `mypy --strict` |
| `examples/quickstart.py` | Runnable programmatic verification across all 7 probers executed in CI |
| `src/` | Modular React 19 + TypeScript 6 deduction bench (`components/mystery/`, `components/prober/`, `data/cases/`, `wasm/`, `styles/`) |
| `worker/` | Cloudflare Worker + Western Europe (`WEUR`) D1 database (`when-tests-pass-inbox`) with 16 KB streaming body cap |
| `scripts/` | WASM builder, static SEO prerenderer, canon verifier, and 2-line Apache-2.0 SPDX verifier (`check_spdx.py`) |

---

## Related Verification & Scientific Computing Repositories

- **Formal Verification (Lean 4 & Safe Rust):** [prob-consistency-guard](https://github.com/zuhalsicim/prob-consistency-guard) · [sql-rewrite-scorecard](https://github.com/zuhalsicim/sql-rewrite-scorecard) ([Interactive SQL 3VL Lab](https://zuhalsicimkaradavut.com/sql-null/)) · [clawvm-lean4-audit](https://github.com/zuhalsicim/clawvm-lean4-audit) · [Scientia Finita](https://scientia-finita.github.io)
- **Numerical Reliability & Physics Simulation:** [tunnel-taught](https://github.com/zuhalsicim/tunnel-taught) ([WebGPU Wind Tunnel](https://zuhalsicimkaradavut.com/tunnel-taught/)) · [sciml-precision-audit](https://github.com/zuhalsicim/sciml-precision-audit) · [mixed-precision-stencils](https://github.com/zuhalsicim/mixed-precision-stencils) ([Float32 Microscope](https://zuhalsicimkaradavut.com/float32/)) · [cooling-surrogate](https://github.com/zuhalsicim/cooling-surrogate) · [dynamics-release-gate](https://github.com/zuhalsicim/dynamics-release-gate)
- **Inverse Problems, CompBio & Scientific Imaging:** [differentiable-optics](https://github.com/zuhalsicim/differentiable-optics) · [sparse-tomography-lab](https://github.com/zuhalsicim/sparse-tomography-lab) · [inverse-uq-bench](https://github.com/zuhalsicim/inverse-uq-bench) · [geo-med-vision](https://github.com/zuhalsicim/geo-med-vision) · [esm2-precision-audit](https://github.com/zuhalsicim/esm2-precision-audit)
- **Database Security & Production Verification Gates:** [tenant-guard](https://github.com/zuhalsicim/tenant-guard) · [sim-tools-mcp](https://github.com/zuhalsicim/sim-tools-mcp) · [release-gate](https://github.com/zuhalsicim/release-gate) · [resumable-eval](https://github.com/zuhalsicim/resumable-eval) · [how-many-questions](https://github.com/zuhalsicim/how-many-questions)

## Author & License

Built by **Zuhal Karadavut** ([zuhalsicimkaradavut.com](https://zuhalsicimkaradavut.com) | [GitHub `@zuhalsicim`](https://github.com/zuhalsicim) | [ORCID `0009-0008-0228-3282`](https://orcid.org/0009-0008-0228-3282)).

Licensed under the Apache License, Version 2.0 ([`LICENSE`](./LICENSE) and [`NOTICE`](./NOTICE)).

## Related Verification & Scientific Computing Suites

- **Blackwell `sm_120` Precision Atlas & Interactive Browser Labs:** [Blackwell sm_120 Atlas](https://zuhalsicimkaradavut.com/blackwell-atlas/) · [Raw HF Dataset](https://huggingface.co/datasets/ZuhalSicim/blackwell-sciml-precision-bench) · [All Interactive Labs & Portfolio](https://zuhalsicimkaradavut.com/)
- **Core Suites:** [invaria](https://github.com/zuhalsicim/invaria) (`v1.3.0`) · [sql-rewrite-scorecard](https://github.com/zuhalsicim/sql-rewrite-scorecard) (`v1.8.0`, [Interactive SQL 3VL Lab](https://zuhalsicimkaradavut.com/sql-null/)) · [vericore](https://github.com/zuhalsicim/vericore) ([WASM Kernel](https://zuhalsicimkaradavut.com/vericore/)) · [tunnel-taught](https://github.com/zuhalsicim/tunnel-taught) ([WebGPU Wind Tunnel](https://zuhalsicimkaradavut.com/tunnel-taught/)) · [when-tests-pass](https://github.com/zuhalsicim/when-tests-pass) ([WASM Mysteries](https://zuhalsicimkaradavut.com/when-tests-pass/)) · [physdeck](https://github.com/zuhalsicim/physdeck)
- **Blackwell `sm_120` Domain Audits:** [volumetric-dose-audit](https://github.com/zuhalsicim/volumetric-dose-audit) · [qec-lindblad-audit](https://github.com/zuhalsicim/qec-lindblad-audit) · [causal-tipping-audit](https://github.com/zuhalsicim/causal-tipping-audit) · [federated-clinical-audit](https://github.com/zuhalsicim/federated-clinical-audit) · [ecmwf-s2s-quest](https://github.com/zuhalsicim/ecmwf-s2s-quest)

If this project helped catch a silent bug or inspired a check in your workflow, starring the repository helps others find it. More interactive labs and write-ups live at [zuhalsicimkaradavut.com](https://zuhalsicimkaradavut.com/).
