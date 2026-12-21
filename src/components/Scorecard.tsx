// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0
import { useState } from "react";

interface LedgerEntry {
  readonly domain: string;
  readonly target: string;
  readonly greenSymptom: string;
  readonly brokenInvariant: string;
  readonly method: string;
  readonly refLabel: string;
  readonly refUrl: string;
}

const SCORECARD_ROWS: readonly LedgerEntry[] = [
  {
    domain: "SciML & PDE Solvers",
    target: "4th-order Runge-Kutta incompressible fluid step",
    greenSymptom: "Smoke tolerances pass and velocity stays divergence-free",
    brokenInvariant:
      "Stage 4 reused midpoint rhs2 instead of rhs3, dropping global order from 4 to 3",
    method: "Step-halving log-log refinement test",
    refLabel: "tum-pbs/PhiFlow#219 (merged)",
    refUrl: "https://github.com/tum-pbs/PhiFlow/pull/219",
  },
  {
    domain: "SciML & Numerical Physics",
    target: "JAX plasma ray-tracing Bessel power series",
    greenSymptom: "Small-argument unit fixtures match analytical Bessel values",
    brokenInvariant:
      "Alternating power series cancels and blows up at large physical arguments",
    method: "Asymptotic regime boundary tests in JAX",
    refLabel: "proximafusion/raytrax#110 (merged)",
    refUrl: "https://github.com/proximafusion/raytrax/pull/110",
  },
  {
    domain: "SciML & Physics Gates",
    target: "Quantized neural thermal cooling surrogate",
    greenSymptom: "Holdout relative error passes standard validation threshold",
    brokenInvariant:
      "Quantized model violates monotone thermal energy conservation on trajectories",
    method: "Deterministic conservation-law release gate",
    refLabel: "Zenodo DOI 10.5281/zenodo.24952062",
    refUrl: "https://doi.org/10.5281/zenodo.24952062",
  },
  {
    domain: "SciML & ODE/Optimization",
    target: "SciPy odeint empty time vector & trust-constr convergence",
    greenSymptom: "Standard ODE & unconstrained optimization suites pass",
    brokenInvariant:
      "Empty t with full_output=True corrupts output dictionary; merit roundoff stalls near nonzero minima",
    method: "Fortran/Python boundary & double-precision merit analysis",
    refLabel: "scipy/scipy#26906 (merged)",
    refUrl: "https://github.com/scipy/scipy/pull/26906",
  },
  {
    domain: "Database Internals (Rust / Arrow)",
    target: "Apache DataFusion TopK dynamic filter pushdown",
    greenSymptom: "Numeric sorting and LIMIT queries pass standard fixtures",
    brokenInvariant:
      "Arrow RowConverter IEEE totalOrder(-0.0 < +0.0) disagrees with normalized SQL filter predicates",
    method: "Signed-zero batch-permutation property tests",
    refLabel: "apache/datafusion#28195",
    refUrl: "https://github.com/apache/datafusion/pull/28195",
  },
  {
    domain: "Formal Verification (Lean 4 / SQL)",
    target: "SQL optimizer rewrites on nullable schemas",
    greenSymptom: "Non-null benchmark fixtures return identical row sets",
    brokenInvariant:
      "Kleene 3-valued UNKNOWN collapses NOT IN and negated equality on NULL witnesses",
    method: "Constructive Lean 4 proofs (zero sorry) + DuckDB/SQLite differential checks",
    refLabel: "Zenodo DOI 10.5281/zenodo.24952532",
    refUrl: "https://doi.org/10.5281/zenodo.24952532",
  },
  {
    domain: "Rust Systems & State Machines",
    target: "Rerun ChunkStore static chunk replacement & ClawVM writeback",
    greenSymptom: "Temporal garbage-collection and happy-path VM tests pass",
    brokenInvariant:
      "Superseded static chunks bypass temporal GC and remain retained permanently",
    method: "Rust lineage ref-tracking + Lean 4 state-machine theorems & 2,400 differential trials",
    refLabel: "rerun-io/rerun#13068",
    refUrl: "https://github.com/rerun-io/rerun/pull/13068",
  },
  {
    domain: "Medical Imaging & Inverse Problems",
    target: "3D CT LocalNormalizedCrossCorrelationLoss at -1024 HU",
    greenSymptom: "Zero-centered synthetic phantom tests converge smoothly",
    brokenInvariant:
      "Single-pass float32 E[X^2] - E[X]^2 variance cancels on large negative Hounsfield offsets",
    method: "Shifted-offset numerical stability tests",
    refLabel: "Project-MONAI/MONAI#9369",
    refUrl: "https://github.com/Project-MONAI/MONAI/pull/9369",
  },
  {
    domain: "Computational Biology & Equivariant ML",
    target: "Batched spherical harmonics JVP & proteomics precursor joins",
    greenSymptom: "Single-vector and ordered-MGF peptide fixtures pass",
    brokenInvariant:
      "Leading batch dimensions misindex harmonics; reordered spectra silently mismatch precursor m/z",
    method: "Leading-batch vmap equivalence & explicit spectrum-ID join checks",
    refLabel: "instadeepai/e3j#14 (merged)",
    refUrl: "https://github.com/instadeepai/e3j/pull/14",
  },
  {
    domain: "Security-by-Design",
    target: "PostgreSQL multi-tenant RLS & Rust archive symlink extraction",
    greenSymptom: "ORM endpoint filters and relative-path archive checks pass",
    brokenInvariant:
      "Table-owner connections bypass RLS without FORCE; out-of-order leaf symlinks escape target root",
    method: "Adversarial cross-tenant leakage harness & canonical symlink resolution",
    refLabel: "SonarSource/sonar-scanner-cargo#83 (approved)",
    refUrl: "https://github.com/SonarSource/sonar-scanner-cargo/pull/83",
  },
];

export function Scorecard() {
  const [domainFilter, setDomainFilter] = useState<string>("ALL");

  const domains = [
    "ALL",
    ...Array.from(new Set(SCORECARD_ROWS.map((r) => r.domain))),
  ];
  const visibleRows =
    domainFilter === "ALL"
      ? SCORECARD_ROWS
      : SCORECARD_ROWS.filter((r) => r.domain === domainFilter);

  return (
    <section className="panel" aria-labelledby="scorecard-heading">
      <div className="panel-header">
        <div>
          <span className="badge badge-amber">Reproducible Ledger</span>
          <h2 id="scorecard-heading" className="panel-title">
            Multi-Domain Soundness Scorecard
          </h2>
        </div>
        <div className="field-group">
          <label htmlFor="scorecard-domain-select" style={{ fontSize: "0.76rem" }}>
            Filter by engineering domain
          </label>
          <select
            id="scorecard-domain-select"
            className="select-input"
            value={domainFilter}
            onChange={(e) => {
              setDomainFilter(e.target.value);
            }}
          >
            {domains.map((dom) => (
              <option key={dom} value={dom}>
                {dom === "ALL" ? "All domains (10 entries)" : dom}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p style={{ margin: "0 0 0.9rem", color: "var(--text-muted)" }}>
        Every entry below came from an actual solver, query engine, medical
        imaging loss, biology pipeline, or security boundary where standard unit
        tests passed while an underlying invariant failed.
      </p>

      <div className="table-wrap">
        <table className="score-table">
          <thead>
            <tr>
              <th>Domain</th>
              <th>System / Mechanism</th>
              <th>Why CI Stayed Green</th>
              <th>Broken Invariant</th>
              <th>Verification &amp; Proof</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={row.refUrl + row.target}>
                <td>
                  <span className="badge">{row.domain}</span>
                </td>
                <td>{row.target}</td>
                <td style={{ color: "var(--text-muted)" }}>
                  {row.greenSymptom}
                </td>
                <td>{row.brokenInvariant}</td>
                <td>
                  <div style={{ marginBottom: "0.25rem", fontSize: "0.8rem" }}>
                    {row.method}
                  </div>
                  <a href={row.refUrl} target="_blank" rel="noreferrer">
                    {row.refLabel}
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ marginTop: "1.15rem" }}>
        <div className="ci-box-label">Reproduce Locally From Terminal</div>
        <pre className="code-block">
          <code>{`# Zero-dependency Python 3.12+ CLI
uvx --from git+https://github.com/zuhalsicim/when-tests-pass when-tests-pass scorecard
uvx --from git+https://github.com/zuhalsicim/when-tests-pass when-tests-pass probe-float --background 288.15 --delta 1e-5

# Zero-unsafe Rust invariant kernel
cargo test --manifest-path crates/invariant-kernel/Cargo.toml`}</code>
        </pre>
      </div>
    </section>
  );
}
