# When Tests Pass

**Eight real PDE, SQL, medical-imaging, and Rust bugs where every unit test stayed green while a core invariant broke.**

<p align="center">
  <a href="https://zuhalsicimkaradavut.com/when-tests-pass/"><img src="public/mantissa-extinction.gif" alt="When Tests Pass: watch 24 IEEE-754 float32 mantissa bits extinguish under state offsets" width="100%"></a>
</p>

**[Try the 8-bug quiz in your browser (Rust WASM, no signup)](https://zuhalsicimkaradavut.com/when-tests-pass/)** · [Hugging Face Space](https://huggingface.co/spaces/ZuhalSicim/when-tests-pass) · [DOI `10.5281/zenodo.25073926`](https://doi.org/10.5281/zenodo.25073926)

```bash
# Zero-dependency CLI scorecard or drop-in pytest plugin (Python 3.10+)
uvx --from git+https://github.com/zuhalsicim/when-tests-pass when-tests-pass scorecard
pip install git+https://github.com/zuhalsicim/when-tests-pass && pytest --invariants
```

---

## Why This Exists

<p align="center">
  <img src="assets/overview.svg" alt="when-tests-pass overview diagram" width="100%">
</p>

Unit tests check points. Production breaks on invariants:

- A four-stage Runge-Kutta fluid step stays divergence-free and passes fixed-$\Delta t$ smoke checks while Stage 4 silently evaluates `rhs2` instead of `rhs3`, dropping convergence from fourth order to third ([`tum-pbs/PhiFlow#219`](https://github.com/tum-pbs/PhiFlow/pull/219)).
- Storing absolute Kelvin (`288.15 K`) in `float32` drops `100%` of a `1e-5 K` microphysical tendency while snapshot relative $L_2$ error stays below `0.001%`, and an `int8` thermal surrogate passes standard holdout thresholds while violating monotone energy conservation ([DOI `10.5281/zenodo.24952062`](https://doi.org/10.5281/zenodo.24952062)).
- A columnar `TopK` operator orders `-0.0 < +0.0` via IEEE-754 `totalOrder` while a pushed-down SQL dynamic filter normalizes zero boundaries, dropping valid rows depending on `RecordBatch` arrival order ([`apache/datafusion#28195`](https://github.com/apache/datafusion/pull/28195)).
- Rewriting `WHERE x NOT IN (SELECT ...)` into a `LEFT JOIN ... WHERE b.x IS NULL` anti-join passes every non-null benchmark table and diverges the moment a single `NULL` enters the subquery ([DOI `10.5281/zenodo.24952532`](https://doi.org/10.5281/zenodo.24952532)).
- A 3D CT deformable registration loss (`LocalNormalizedCrossCorrelationLoss`) passes zero-centered synthetic phantom checks while single-pass `float32` `E[X^2] - E[X]^2` variance cancels catastrophically on `-1024 HU` air regions ([`Project-MONAI/MONAI#9369`](https://github.com/Project-MONAI/MONAI/pull/9369)).
- Enabling PostgreSQL Row-Level Security without `FORCE ROW LEVEL SECURITY` passes endpoint ORM tests while exposing every tenant's rows on table-owner connections.

`when-tests-pass` packages eight real investigations into:

1. **Interactive Deduction Mysteries (Web UI):** Manipulate step sizes, background offsets, `RecordBatch` permutations, nullable witnesses, `ChunkStore` static replacements, Hounsfield windows, conformer batch shapes, and PostgreSQL connection roles, then deduce both the broken invariant and the concrete failure mechanism.
2. **Live WASM Diagnostic Bench:** Drag background offsets across `24` live IEEE-754 mantissa bits, test step-halving convergence slopes (`PhiFlow#219`), or paste your own Python/NumPy/JAX/PyTorch snippets, Frechet-Hoeffding marginal bounds, SQL rewrites, and PostgreSQL multi-tenant DDL migrations directly in the browser (backed by a compiled `2.2 KB` Rust WebAssembly kernel with `#[forbid(unsafe_code)]` on its core arithmetic and logic module).
3. **Drop-In `pytest --invariants` Plugin, Zero-Dependency Python 3.10+ CLI, Safe Rust CLI & GitHub Action:** Audit existing Python and SQL repositories inside `pytest`, assert solver convergence order and signed-zero symmetry via the `invariant_probe` fixture, or gate migrations in CI.

---

## Quick Start

### 1. Drop Into `pytest` (`pytest --invariants` + `invariant_probe` Fixture)

```bash
pip install git+https://github.com/zuhalsicim/when-tests-pass

# Scan non-test .py and .sql files inside an active project environment
pytest --invariants

# Or audit any external repository path without importing its dependencies or conftest.py
pytest --invariants-only path/to/repo
```

Use the `invariant_probe` fixture inside your unit tests to verify solver convergence order, binary32 tendency survival, and IEEE-754 signed-zero symmetry:

```python
def test_solver_and_query_invariants(invariant_probe) -> None:
    invariant_probe.assert_convergence_order(rk4_l2_error, expected_order=4.0)
    invariant_probe.assert_float32_survives(background=0.05, delta=1e-5)
    invariant_probe.assert_signed_zero_symmetric(bucket_partition_key)
```

### 2. Run the Python CLI (Zero Runtime Dependencies)

```bash
# Print the multi-domain silent-failure soundness scorecard
uvx --from git+https://github.com/zuhalsicim/when-tests-pass when-tests-pass scorecard

# Measure binary32 tendency loss on an offset state (exits non-zero when >= 50% of update vanishes)
uvx --from git+https://github.com/zuhalsicim/when-tests-pass when-tests-pass probe-float --background 288.15 --delta 1e-5

# Scan Python, NumPy, JAX, or PyTorch numerical code for silent precision & autodiff traps
uvx --from git+https://github.com/zuhalsicim/when-tests-pass when-tests-pass probe-code --file path/to/solver.py

# Construct a minimal SQL Kleene 3VL, unnested COUNT(*), or signed-zero witness table
uvx --from git+https://github.com/zuhalsicim/when-tests-pass when-tests-pass probe-sql --query "SELECT id FROM orders WHERE id NOT IN (SELECT id FROM blocked)"

# Verify Richardson step-halving convergence order across (h, h/2, h/4)
uvx --from git+https://github.com/zuhalsicim/when-tests-pass when-tests-pass probe-order --steps 0.1,0.05,0.025 --errors 8e-5,1e-5,1.25e-6 --expected-order 4.0

# Audit a PostgreSQL multi-tenant migration for missing FORCE RLS, WITH CHECK, or view security_invoker guards
uvx --from git+https://github.com/zuhalsicim/when-tests-pass when-tests-pass audit-rls --file path/to/migration.sql
```

### 3. Install & Run the Safe Rust CLI (`when-tests-pass-rs`)

```bash
cargo install --git https://github.com/zuhalsicim/when-tests-pass invariant-kernel
when-tests-pass-rs scorecard
when-tests-pass-rs probe-float 288.15 1e-5
when-tests-pass-rs probe-variance -1024.0 0.05
```

### 4. Use in GitHub Actions CI (`action.yml`)

```yaml
- uses: zuhalsicim/when-tests-pass@v1.1.1
  with:
    mode: audit-rls
    file: migrations/001_tenants.sql
```

### 5. Run the Interactive Web Application Locally

```bash
npm ci
npm test
npm run dev
```

---

## Repository Layout

| Path | Purpose |
| :--- | :--- |
| `crates/invariant-kernel/` | Safe Rust CLI & WASM kernel (`offset_loss_pct`, `window_variance_rel_err`, Kleene 3VL, signed-zero `total_cmp`, Frechet bounds) |
| `python/when_tests_pass/` | Zero-dependency Python 3.10+ CLI & `pytest --invariants` plugin (`invariant_probe`, `probe-order`, `probe-float`, `probe-code`, `probe-sql`, `audit-rls`, `scorecard`) typed with `mypy --strict` |
| `action.yml` | Composite GitHub Action for gating SQL migrations and numerical code in CI |
| `src/` | React 19 + TypeScript 6 interactive deduction bench, live WASM diagnostic probers, and multi-domain scorecard |
| `worker/` | Cloudflare Worker + Western Europe (`WEUR`) D1 database (`when-tests-pass-inbox`) for direct problem/role notes with bounded streaming body validation |
| `scripts/verify-canon.mjs` | Enforces LF line endings, binary assets, and style/integrity invariants across all files |

---

## Author

Built by **Zuhal Karadavut** ([zuhalsicimkaradavut.com](https://zuhalsicimkaradavut.com) | [GitHub `@zuhalsicim`](https://github.com/zuhalsicim) | [ORCID `0009-0008-0228-3282`](https://orcid.org/0009-0008-0228-3282)).

## License

Apache License 2.0 ([`LICENSE`](./LICENSE)).

## Related Verification & Scientific Computing Suites

- **Formal Verification (Lean 4 & Safe Rust):** [prob-consistency-guard](https://github.com/zuhalsicim/prob-consistency-guard) · [sql-rewrite-scorecard](https://github.com/zuhalsicim/sql-rewrite-scorecard) ([Interactive SQL 3VL Lab](https://zuhalsicimkaradavut.com/sql-null/)) · [clawvm-lean4-audit](https://github.com/zuhalsicim/clawvm-lean4-audit) · [when-tests-pass](https://github.com/zuhalsicim/when-tests-pass) ([Interactive WASM Mysteries](https://zuhalsicimkaradavut.com/when-tests-pass/)) · [Scientia Finita](https://scientia-finita.github.io)
- **Numerical Reliability & Physics Simulation:** [tunnel-taught](https://github.com/zuhalsicim/tunnel-taught) ([WebGPU Wind Tunnel](https://zuhalsicimkaradavut.com/tunnel-taught/)) · [sciml-precision-audit](https://github.com/zuhalsicim/sciml-precision-audit) · [mixed-precision-stencils](https://github.com/zuhalsicim/mixed-precision-stencils) ([Float32 Microscope](https://zuhalsicimkaradavut.com/float32/)) · [cooling-surrogate](https://github.com/zuhalsicim/cooling-surrogate) · [dynamics-release-gate](https://github.com/zuhalsicim/dynamics-release-gate)
- **Inverse Problems, CompBio & Scientific Imaging:** [differentiable-optics](https://github.com/zuhalsicim/differentiable-optics) · [sparse-tomography-lab](https://github.com/zuhalsicim/sparse-tomography-lab) · [inverse-uq-bench](https://github.com/zuhalsicim/inverse-uq-bench) · [geo-med-vision](https://github.com/zuhalsicim/geo-med-vision) · [esm2-precision-audit](https://github.com/zuhalsicim/esm2-precision-audit)
- **Database Security & Production Verification Gates:** [tenant-guard](https://github.com/zuhalsicim/tenant-guard) · [sim-tools-mcp](https://github.com/zuhalsicim/sim-tools-mcp) · [release-gate](https://github.com/zuhalsicim/release-gate) · [resumable-eval](https://github.com/zuhalsicim/resumable-eval) · [how-many-questions](https://github.com/zuhalsicim/how-many-questions)
