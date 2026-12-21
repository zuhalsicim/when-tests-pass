// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

export const SEO_CASES = [
  {
    id: "rk4-stage4-order-drop",
    numberLabel: "Case 01",
    track: "SciML & PDE Solvers",
    seoTitle:
      "RK4 Integrator Order Drop (Stage 4 rhs2 vs rhs3): Why Fixed-dt Tests Pass at 3rd Order",
    description:
      "How a classical 4-stage Runge-Kutta incompressible fluid step passes divergence and fixed-dt tolerance tests while Stage 4 evaluates u + dt * rhs2 instead of u + dt * rhs3, dropping global convergence order from 4 to 3.",
    greenAssertion: "max(|div(u_next)|) < 1e-6 and single-step L2 error < 1e-3",
    code: `def rk4_step(rhs, u, dt):
    rhs1 = rhs(u)
    rhs2 = rhs(u + 0.5 * dt * rhs1)
    rhs3 = rhs(u + 0.5 * dt * rhs2)
    rhs4 = rhs(u + dt * rhs2)  # Bug: reuses rhs2 instead of rhs3
    return u + (dt / 6.0) * (rhs1 + 2.0 * rhs2 + 2.0 * rhs3 + rhs4)`,
    brokenInvariant:
      "Fourth-order global truncation scaling O(dt^4) under step-halving refinement.",
    mechanism:
      "Because quadrature weights (1, 2, 2, 1) / 6 still sum to 1, single-step smoke checks at a coarse fixed timestep pass cleanly. Evaluating Stage 4 at u + dt * rhs2 leaves the O(dt^3) Taylor term uncancelled, dropping empirical log-log convergence slope from 4.00 to 3.00.",
    fix: "Evaluate Stage 4 at u + dt * rhs3 and assert empirical step-halving log-log slope >= 3.95 in CI.",
    proofUrl: "https://github.com/tum-pbs/PhiFlow/pull/219",
    proofLabel: "Merged upstream fix: tum-pbs/PhiFlow#219",
  },
  {
    id: "stencil-offset-and-physics-gate",
    numberLabel: "Case 02",
    track: "SciML & Numerical Physics",
    seoTitle:
      "Float32 Precision Loss on Background Offsets (288.15 K + 1e-5 K) & Physics Surrogate Conservation Gates",
    description:
      "Why storing absolute Kelvin (288.15 K) in IEEE-754 binary32 loses 100% of a 1e-5 K tendency while snapshot L2 error stays below 0.001%, and how deterministic conservation gates catch quantized surrogates breaking physical laws.",
    greenAssertion:
      "rel_l2_error(T_pred, T_ref) == 0.00055 across validation snapshots",
    code: `T_state = np.float32(288.15)
dT_step = np.float32(1.0e-5)
T_next  = np.float32(T_state + dT_step)  # ULP at 288.15 is ~3.05e-5 -> 0 surviving bits`,
    brokenInvariant:
      "Non-zero cumulative tendency accumulation and monotone thermal energy conservation across rollout steps.",
    mechanism:
      "Around 288.15 in IEEE-754 binary32, 1 ULP is 2^-15 (~3.05e-5), so adding 1e-5 rounds straight back to 288.15 while single-step relative error against 288.15 looks tiny. Similarly, quantized neural surrogates can pass aggregate holdout error thresholds while violating energy conservation on trajectories.",
    fix: "Store state perturbations around a reference profile so binary32 mantissa bits resolve small tendencies, and enforce a deterministic conservation-law gate at inference.",
    proofUrl: "https://doi.org/10.5281/zenodo.24952062",
    proofLabel:
      "Zenodo DOI: 10.5281/zenodo.24952062 (When Aggregate Metrics Pass and Physics Breaks)",
  },
  {
    id: "datafusion-signed-zero-topk",
    numberLabel: "Case 03",
    track: "Database Internals (Rust / Apache Arrow)",
    seoTitle:
      "IEEE-754 Signed Zero (-0.0 vs +0.0) totalOrder vs SQL Dynamic Filter Pushdown in TopK Queries",
    description:
      "Why mixing Arrow RowConverter IEEE-754 totalOrder(-0.0 < +0.0) in a TopK heap with a normalized SQL dynamic scan filter silently drops valid zero rows depending on RecordBatch arrival order.",
    greenAssertion:
      "SELECT v FROM t ORDER BY v ASC LIMIT 2 passes on non-zero float fixtures",
    code: `let cmp = left_val.total_cmp(&right_val); // IEEE-754 totalOrder: -0.0 < +0.0
let bound = normalize_sql_zero(heap_threshold); // collapses -0.0 and +0.0 to +0.0
let keep  = row_val.total_cmp(&bound) != Ordering::Less;`,
    brokenInvariant:
      "Partition and batch-arrival order invariance of SQL query results across streamed Arrow RecordBatches.",
    mechanism:
      "Under SQL numeric equality -0.0 = +0.0, whereas IEEE-754 totalOrder places -0.0 strictly below +0.0. Normalizing the dynamic filter threshold to +0.0 while pruning rows with totalOrder drops -0.0 whenever +0.0 arrives in an earlier batch.",
    fix: "Keep TopK heap ordering and pushed-down dynamic filter boundary predicates consistent across [-0.0, +0.0, NaN] and test all batch permutations.",
    proofUrl: "https://github.com/apache/datafusion/pull/28195",
    proofLabel: "Upstream PR: apache/datafusion#28195",
  },
  {
    id: "kleene-sql-not-in-rewrite",
    numberLabel: "Case 04",
    track: "Formal Verification (Lean 4 / SQL Three-Valued Logic)",
    seoTitle:
      "Why SQL NOT IN Returns 0 Rows When NULL Exists While LEFT JOIN IS NULL Keeps Rows (Kleene 3VL)",
    description:
      "Formal counterexample and constructive Lean 4 three-valued logic analysis of rewriting WHERE x NOT IN (SELECT ...) into LEFT JOIN ... WHERE b.x IS NULL on nullable database columns.",
    greenAssertion:
      "rewrite(q_not_in) == q_anti_join across 50 non-null benchmark tables",
    code: `-- Returns 0 rows when blocked contains (10), (NULL):
SELECT cust_id FROM orders WHERE cust_id NOT IN (SELECT cust_id FROM blocked);

-- Returns 1 row (42) on the exact same tables:
SELECT o.cust_id FROM orders o LEFT JOIN blocked b ON o.cust_id = b.cust_id WHERE b.cust_id IS NULL;`,
    brokenInvariant:
      "Semantic row-set equivalence under Kleene three-valued logic (TRUE, FALSE, UNKNOWN) on nullable schemas.",
    mechanism:
      "In SQL three-valued logic, 42 NOT IN (10, NULL) expands to (42 <> 10) AND (42 <> NULL), which evaluates to TRUE AND UNKNOWN = UNKNOWN, so WHERE discards every row. A LEFT JOIN treats UNKNOWN join predicates as non-matching and keeps row 42 with b.cust_id = NULL.",
    fix: "Use NOT EXISTS, or require a verified NOT NULL constraint (or explicit WHERE col IS NOT NULL filter) before rewriting NOT IN to an anti-join.",
    proofUrl: "https://doi.org/10.5281/zenodo.24952532",
    proofLabel:
      "Zenodo DOI: 10.5281/zenodo.24952532 (SQL Rewrite Soundness Scorecard)",
  },
  {
    id: "rerun-static-chunk-lineage",
    numberLabel: "Case 05",
    track: "Rust Systems & State Machines",
    seoTitle:
      "Out-of-Order Static Chunk Memory Leak When Timeless Bindings Skip Temporal GC in Rust",
    description:
      "How timeless static chunks in a multimodal Rust visualization store bypass temporal ring-buffer garbage collection and leak superseded payloads permanently across in-order and out-of-order replacements.",
    greenAssertion: "temporal_bytes_after_gc <= memory_budget_bytes",
    code: `if chunk.is_static() {
    self.static_index.insert(chunk.key(), chunk.id());
    self.chunks_by_id.insert(chunk.id(), chunk); // prior static ChunkId stays retained
}`,
    brokenInvariant:
      "Zero dangling retention of superseded static chunks while preserving manifest lineage and static transforms.",
    mechanism:
      "Temporal GC tests only exercise time-indexed data. Because static chunks intentionally skip temporal eviction, overwriting a static component binding (or rejecting an older out-of-order static chunk) without reclaiming zero-reference static ChunkIds retains every superseded static payload forever.",
    fix: "Track component reference counts on static chunks across in-order and out-of-order arrivals and evict unreferenced static chunks immediately.",
    proofUrl: "https://github.com/rerun-io/rerun/pull/13068",
    proofLabel: "Upstream Rust PR: rerun-io/rerun#13068",
  },
  {
    id: "monai-ct-hounsfield-lncc",
    numberLabel: "Case 06",
    track: "Medical Imaging & Inverse Problems",
    seoTitle:
      "Float32 Catastrophic Cancellation in 3D CT LocalNormalizedCrossCorrelationLoss at -1024 HU",
    description:
      "Why single-pass float32 variance E[X^2] - E[X]^2 passes zero-centered synthetic phantom tests and collapses on clinical lung CT air windows around -1024 Hounsfield Units.",
    greenAssertion:
      "grad_norm(LNCC(pred, target)) matches finite differences on N(0, 1) phantoms",
    code: `mean_I  = window_sum(I_f32) / N
mean_I2 = window_sum(I_f32 * I_f32) / N
var_I   = mean_I2 - mean_I * mean_I  # At -1024 HU, I^2 ~= 1.05e6 (binary32 ULP = 0.0625)`,
    brokenInvariant:
      "Shift invariance of sliding-window local variance Var(X + c) == Var(X) across Hounsfield intensity baselines.",
    mechanism:
      "Zero-centered synthetic unit tests keep E[X]^2 near zero. On clinical CT scans padded with -1024 HU air, squaring intensities produces ~1,048,576 where binary32 step size is 0.0625, wiping out subtle tissue variance (~2.5e-3) in E[X^2] - E[X]^2 and destabilizing registration gradients.",
    fix: "Subtract the local window mean before squaring or accumulate local second moments in float64.",
    proofUrl: "https://github.com/Project-MONAI/MONAI/pull/9369",
    proofLabel: "Upstream medical imaging PR: Project-MONAI/MONAI#9369",
  },
  {
    id: "compbio-equivariant-and-mgf-join",
    numberLabel: "Case 07",
    track: "Computational Biology & Equivariant ML",
    seoTitle:
      "JAX Spherical Harmonics Leading Batch-Axis Bugs & Reordered MGF Precursor m/z Joins in Proteomics",
    description:
      "Why hardcoded axis=0 spatial norms pass on single (3,) vectors while mixing molecules in (B, N, 3) batches, and why positional MGF spectrum attachment silently corrupts peptide-spectrum precursor masses.",
    greenAssertion: "single_vector_jvp_ok and ordered_fixture_mgf_ok",
    code: `spectra = read_mgf(mgf_path)
preds_df["precursor_mz"] = [s.precursor_mz for s in spectra]  # positional assignment
norm_r = jnp.linalg.norm(r_xyz, axis=0)  # collapses batch dimension on (B, N, 3)`,
    brokenInvariant:
      "Leading-batch equivariance under vmap and permutation-invariant relational joins on spectrum identifiers.",
    mechanism:
      "Single-vector (3,) and unshuffled 10-scan MGF fixtures hide both bugs without raising exceptions. In production conformer batches (B, N, 3) and async multi-worker inference, axis=0 mixes distinct conformers and positional list attachment pairs peptides with the wrong experimental precursor mass.",
    fix: "Reduce spatial coordinates over trailing axis=-1 with leading-batch vmap tests, and join experimental spectra explicitly by unique spectrum_id with precursor m/z tolerance checks.",
    proofUrl: "https://github.com/instadeepai/e3j/pull/14",
    proofLabel: "Merged upstream JAX fix: instadeepai/e3j#14",
  },
  {
    id: "postgres-force-rls-isolation",
    numberLabel: "Case 08",
    track: "Security-by-Design",
    seoTitle:
      "Why PostgreSQL ENABLE ROW LEVEL SECURITY Fails Without FORCE ROW LEVEL SECURITY for Table Owners",
    description:
      "How PostgreSQL multi-tenant schemas with ENABLE ROW LEVEL SECURITY still leak every tenant's rows when the backend pool connects as the migration/table-owner role or queries views without security_invoker = true.",
    greenAssertion:
      "GET /api/records?tenant=A returns 0 rows from tenant B in ORM tests",
    code: `ALTER TABLE clinical_notes ENABLE ROW LEVEL SECURITY;
-- Missing: ALTER TABLE clinical_notes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON clinical_notes
  USING (tenant_id = current_setting('app.tenant_id')::uuid);`,
    brokenInvariant:
      "Fail-closed multi-tenant isolation across all database execution paths, including table-owner pools, INSERT/UPDATE writes, and SQL views.",
    mechanism:
      "PostgreSQL exempts table owners from row-level security policies unless FORCE ROW LEVEL SECURITY is explicitly enabled, and views run with view-owner privileges unless WITH (security_invoker = true) is set on PostgreSQL 15+. When the app pool reuses the migration owner role, raw queries see every tenant's rows.",
    fix: "Set both ENABLE and FORCE ROW LEVEL SECURITY, connect application pools as a non-owner role without BYPASSRLS, add explicit WITH CHECK clauses with NULLIF(current_setting('app.tenant_id', true), ''), and set security_invoker = true on views.",
    proofUrl: "https://github.com/SonarSource/sonar-scanner-cargo/pull/83",
    proofLabel:
      "Approved upstream security PR: SonarSource/sonar-scanner-cargo#83",
  },
];
