// SPDX-License-Identifier: Apache-2.0
// Eight interactive invariant-deduction cases across all five target engineering tracks.

export type InstrumentKind =
  | "rk4-order"
  | "f32-offset"
  | "signed-zero-batch"
  | "kleene-null"
  | "static-chunk-gc"
  | "ct-hounsfield"
  | "equivariant-batch"
  | "rls-owner";

export interface ProofLink {
  readonly label: string;
  readonly url: string;
}

export interface DeductionOption {
  readonly id: string;
  readonly text: string;
}

export interface MysteryCase {
  readonly id: string;
  readonly numberLabel: string;
  readonly track: string;
  readonly title: string;
  readonly ciStatusLabel: string;
  readonly greenAssertion: string;
  readonly scenario: string;
  readonly codeSnippet: string;
  readonly instrumentKind: InstrumentKind;
  readonly instrumentPrompt: string;
  readonly invariantOptions: readonly DeductionOption[];
  readonly correctInvariantId: string;
  readonly mechanismOptions: readonly DeductionOption[];
  readonly correctMechanismId: string;
  readonly explanation: string;
  readonly fixSummary: string;
  readonly proofLinks: readonly ProofLink[];
}

export const MYSTERY_CASES: readonly MysteryCase[] = [
  {
    id: "rk4-stage4-order-drop",
    numberLabel: "Case 01",
    track: "SciML & PDE Solvers",
    title: "The Vanishing Fourth Order",
    ciStatusLabel: "CI PASS: incompressible smoke & divergence checks green",
    greenAssertion: "max(|div(u_next)|) < 1e-6 and single-step L2 error < 1e-3",
    scenario:
      "An incompressible fluid solver steps velocity forward with a classical four-stage Runge-Kutta integrator. Every pressure-projection test passes and single-step error at dt = 0.05 looks small.",
    codeSnippet: `def rk4_step(rhs, u, dt):
    rhs1 = rhs(u)
    rhs2 = rhs(u + 0.5 * dt * rhs1)
    rhs3 = rhs(u + 0.5 * dt * rhs2)
    rhs4 = rhs(u + dt * rhs2)  # Stage 4 evaluation point
    return u + (dt / 6.0) * (rhs1 + 2.0 * rhs2 + 2.0 * rhs3 + rhs4)`,
    instrumentKind: "rk4-order",
    instrumentPrompt:
      "Halve the timestep dt across four refinements and inspect the empirical log-log convergence slope.",
    invariantOptions: [
      {
        id: "inv-div",
        text: "Discrete mass conservation (divergence-free projection)",
      },
      {
        id: "inv-order",
        text: "Fourth-order global truncation scaling O(dt^4) under step halving",
      },
      {
        id: "inv-cfl",
        text: "Advective Courant-Friedrichs-Lewy stability limit",
      },
      {
        id: "inv-symplectic",
        text: "Hamiltonian phase-space volume preservation",
      },
    ],
    correctInvariantId: "inv-order",
    mechanismOptions: [
      {
        id: "mech-weights",
        text: "Quadrature weights sum to 5/6 instead of 1 across the four stages",
      },
      {
        id: "mech-rhs2",
        text: "Stage 4 evaluates rhs at u + dt * rhs2 instead of u + dt * rhs3, leaving the O(dt^3) Taylor term uncancelled",
      },
      {
        id: "mech-float32",
        text: "Accumulating dt / 6.0 in binary32 saturates machine epsilon at coarse dt",
      },
      {
        id: "mech-pressure",
        text: "Skipping pressure projection on intermediate stages breaks kinetic energy",
      },
    ],
    correctMechanismId: "mech-rhs2",
    explanation:
      "Because the stage weights (1, 2, 2, 1) / 6 still sum to 1 and maintain lower-order consistency, single-step tolerance assertions at a fixed dt pass cleanly. Step-halving refinement exposes an exact slope drop from 4.00 to 3.00 because Stage 4 evaluated u + dt * rhs2 rather than u + dt * rhs3.",
    fixSummary:
      "Evaluate Stage 4 at u + dt * rhs3 and assert empirical log-log refinement order >= 3.95 in CI alongside fixed-dt smoke tolerances.",
    proofLinks: [
      {
        label: "Upstream fix: tum-pbs/PhiFlow#219 (merged)",
        url: "https://github.com/tum-pbs/PhiFlow/pull/219",
      },
      {
        label: "Related integrator fix: scipy/scipy#26906 (merged)",
        url: "https://github.com/scipy/scipy/pull/26906",
      },
    ],
  },
  {
    id: "stencil-offset-and-physics-gate",
    numberLabel: "Case 02",
    track: "SciML & Numerical Physics",
    title: "The Frozen Tendency & Conservation Gate",
    ciStatusLabel: "CI PASS: holdout relative L2 error < 0.1%",
    greenAssertion: "rel_l2_error(T_pred, T_ref) == 0.00055 across validation snapshots",
    scenario:
      "A mixed-precision atmospheric stencil stores absolute temperature T in Kelvin (~288.15 K) in float32 while adding microphysical tendencies dT (~1e-5 K) each step, paired with an int8 quantized thermal surrogate validated by aggregate relative error.",
    codeSnippet: `T_state = np.float32(288.15)          # Absolute Kelvin state
dT_step = np.float32(1.0e-5)          # Sub-grid tendency per step
T_next  = np.float32(T_state + dT_step)

# Surrogate check in CI:
assert mean_rel_error(quantized_surrogate(x_val), y_val) < 1e-3`,
    instrumentKind: "f32-offset",
    instrumentPrompt:
      "Sweep the background reference state in the WebAssembly binary32 kernel from perturbation coordinates (0.05 K) up to absolute Kelvin (288.15 K).",
    invariantOptions: [
      {
        id: "inv-tendency",
        text: "Non-zero state evolution and monotone thermal energy conservation across steps",
      },
      {
        id: "inv-nan",
        text: "Absence of IEEE-754 NaN or +/-Inf overflow in activations",
      },
      {
        id: "inv-batchnorm",
        text: "Running-mean synchronization across distributed data-parallel ranks",
      },
      {
        id: "inv-aliasing",
        text: "Nyquist wavenumber cutoff on the spatial Laplacian stencil",
      },
    ],
    correctInvariantId: "inv-tendency",
    mechanismOptions: [
      {
        id: "mech-exp",
        text: "Binary32 exponent underflows to subnormal zero below 1e-5",
      },
      {
        id: "mech-ulp",
        text: "At 288.15 K, binary32 ULP is ~3.05e-5 K so 1e-5 K rounds to zero losslessly for aggregate L2 metrics while freezing cumulative tendency and violating energy conservation",
      },
      {
        id: "mech-endian",
        text: "Little-endian float32 byte order truncates the sign bit during host-to-device transfer",
      },
      {
        id: "mech-relu",
        text: "Quantized ReLU clips negative Kelvin temperatures below zero",
      },
    ],
    correctMechanismId: "mech-ulp",
    explanation:
      "Relative to a 288.15 K offset, missing a 1e-5 K update looks like a tiny 0.000003% single-step relative error, so aggregate snapshot metrics stay green even when 100% of the physical tendency vanishes. Storing anomalies around a reference profile restores mantissa resolution, and adding a deterministic conservation gate catches quantized surrogates that break physical laws.",
    fixSummary:
      "Formulate float32 state updates as perturbations around a reference state (or Kahan/float64 accumulators) and enforce a deterministic conservation-law gate on model outputs.",
    proofLinks: [
      {
        label: "DOI: When Aggregate Metrics Pass and Physics Breaks",
        url: "https://doi.org/10.5281/zenodo.24952062",
      },
      {
        label: "Upstream JAX physics series fix: proximafusion/raytrax#110 (merged)",
        url: "https://github.com/proximafusion/raytrax/pull/110",
      },
    ],
  },
  {
    id: "datafusion-signed-zero-topk",
    numberLabel: "Case 03",
    track: "Database Internals (Rust / Arrow)",
    title: "The Order-Dependent Signed Zero",
    ciStatusLabel: "CI PASS: numeric TopK sort & limit tests green",
    greenAssertion: "SELECT v FROM t ORDER BY v ASC LIMIT 2 passes on all non-zero float fixtures",
    scenario:
      "A columnar Rust query engine executes ORDER BY v ASC LIMIT 2 over streamed Arrow RecordBatches. The TopK operator maintains its heap using Arrow's binary RowConverter and pushes a dynamic scalar filter predicate down to the scan.",
    codeSnippet: `// Heap ordering inside TopK operator:
let cmp = left_val.total_cmp(&right_val); // IEEE-754 totalOrder: -0.0 < +0.0

// Pushed-down dynamic scan filter after batch 1 sets threshold:
let bound = normalize_sql_zero(heap_threshold); // -0.0 and +0.0 collapse to +0.0
let keep  = row_val.total_cmp(&bound) != Ordering::Less;`,
    instrumentKind: "signed-zero-batch",
    instrumentPrompt:
      "Flip the RecordBatch arrival order between [+0.0] -> [-0.0, 1.0] and [-0.0] -> [+0.0, 1.0] in the WASM prober.",
    invariantOptions: [
      {
        id: "inv-partition",
        text: "Partition-order invariance of SQL query results across RecordBatch boundaries",
      },
      {
        id: "inv-utf8",
        text: "Arrow StringView inline-prefix byte alignment",
      },
      {
        id: "inv-spill",
        text: "External disk-spill memory reservation accounting",
      },
      {
        id: "inv-nan-count",
        text: "COUNT(*) row cardinality on empty Parquet row groups",
      },
    ],
    correctInvariantId: "inv-partition",
    mechanismOptions: [
      {
        id: "mech-hash",
        text: "Random hash seeds shuffle ties without a secondary sort key",
      },
      {
        id: "mech-totalorder",
        text: "RowConverter orders -0.0 < +0.0 via IEEE-754 totalOrder while SQL dynamic filter normalization collapses signed zeros, dropping valid zero rows depending on batch order",
      },
      {
        id: "mech-simd",
        text: "AVX2 flush-to-zero CSR bit clears subnormal floats in batch 2",
      },
      {
        id: "mech-nullbit",
        text: "Arrow validity bitmap treats signbit 1 as a SQL NULL marker",
      },
    ],
    correctMechanismId: "mech-totalorder",
    explanation:
      "In IEEE-754 floating-point arithmetic, -0.0 == +0.0 under standard SQL numeric equality, whereas totalOrder places -0.0 strictly before +0.0. Mixing totalOrder comparisons with a dynamic filter boundary that normalizes -0.0 and +0.0 makes scan pruning depend on which zero arrived in the first batch.",
    fixSummary:
      "Align dynamic filter boundary semantics with the TopK comparator over signed zeros and test all batch-arrival permutations containing [-0.0, +0.0, NaN].",
    proofLinks: [
      {
        label: "Upstream PR: apache/datafusion#28195",
        url: "https://github.com/apache/datafusion/pull/28195",
      },
    ],
  },
  {
    id: "kleene-sql-not-in-rewrite",
    numberLabel: "Case 04",
    track: "Formal Verification (Lean 4 / SQL)",
    title: "The Empty Witness Under NOT IN",
    ciStatusLabel: "CI PASS: 100% fixture equivalence on seeded TPC tables",
    greenAssertion: "rewrite(q_not_in) == q_anti_join across 50 non-null integration tables",
    scenario:
      "A SQL transpiler rewrites WHERE cust_id NOT IN (SELECT cust_id FROM blocked) into a LEFT JOIN anti-join (WHERE b.cust_id IS NULL) so analytical engines can hash-join instead of running a nested loop.",
    codeSnippet: `-- Original query:
SELECT cust_id FROM orders
WHERE cust_id NOT IN (SELECT cust_id FROM blocked);

-- Optimizer rewrite:
SELECT o.cust_id FROM orders o
LEFT JOIN blocked b ON o.cust_id = b.cust_id
WHERE b.cust_id IS NULL;`,
    instrumentKind: "kleene-null",
    instrumentPrompt:
      "Toggle a single NULL entry inside blocked.cust_id and compare the row counts returned by NOT IN versus the anti-join rewrite.",
    invariantOptions: [
      {
        id: "inv-kleene",
        text: "Semantic row-set equivalence under Kleene three-valued logic on nullable schemas",
      },
      {
        id: "inv-fk",
        text: "B-tree index selectivity estimation under skewed zipfian keys",
      },
      {
        id: "inv-tx",
        text: "Repeatable-read snapshot isolation across concurrent inserts",
      },
      {
        id: "inv-collation",
        text: "Case-insensitive UTF-8 collation sorting",
      },
    ],
    correctInvariantId: "inv-kleene",
    mechanismOptions: [
      {
        id: "mech-dup",
        text: "LEFT JOIN duplicates rows whenever orders contains repeated cust_id values",
      },
      {
        id: "mech-unknown",
        text: "A single NULL in blocked makes 42 <> NULL evaluate to UNKNOWN, causing NOT IN to empty the entire result while LEFT JOIN treats UNKNOWN join matches as unmatched and keeps row 42",
      },
      {
        id: "mech-cast",
        text: "Implicit BIGINT-to-INT narrowing truncates keys larger than 2^31 - 1",
      },
      {
        id: "mech-limit",
        text: "Hash anti-join reorders output rows when no ORDER BY clause is present",
      },
    ],
    correctMechanismId: "mech-unknown",
    explanation:
      "Standard benchmark fixtures rarely populate NULL inside foreign-key-like lookup columns. Under SQL three-valued logic, x NOT IN (10, NULL) expands to x <> 10 AND x <> NULL, which evaluates to TRUE AND UNKNOWN = UNKNOWN, filtering out every unmatched row, whereas LEFT JOIN ... WHERE b.cust_id IS NULL retains unmatched rows.",
    fixSummary:
      "Gate the anti-join rewrite on a proven NOT NULL schema constraint (verified in Lean 4 three-valued semantics) or emit null-aware anti-join predicates.",
    proofLinks: [
      {
        label: "DOI: SQL Rewrite Soundness Scorecard (Lean 4 + DuckDB/SQLite)",
        url: "https://doi.org/10.5281/zenodo.24952532",
      },
      {
        label: "Portfolio write-up: zuhalsicimkaradavut.com",
        url: "https://zuhalsicimkaradavut.com",
      },
    ],
  },
  {
    id: "rerun-static-chunk-lineage",
    numberLabel: "Case 05",
    track: "Rust Systems & State Machines",
    title: "The Immortal Static Chunk",
    ciStatusLabel: "CI PASS: temporal ring-buffer GC & memory budget tests green",
    greenAssertion: "temporal_bytes_after_gc <= memory_budget_bytes",
    scenario:
      "A multimodal Rust visualization store separates time-indexed temporal chunks (evicted by a memory-budget garbage collector) from timeless static chunks (such as sensor extrinsics or static meshes) that overwrite prior static bindings per entity component.",
    codeSnippet: `fn insert_chunk(&mut self, chunk: Arc<Chunk>) {
    if chunk.is_static() {
        // Bind latest static chunk id for (entity, component)
        self.static_index.insert(chunk.key(), chunk.id());
        self.chunks_by_id.insert(chunk.id(), chunk);
    } else {
        self.insert_temporal_and_track_gc(chunk);
    }
}`,
    instrumentKind: "static-chunk-gc",
    instrumentPrompt:
      "Stream repeated static chunk updates (including out-of-order ChunkId arrivals) and watch live retained memory versus reachable index bindings.",
    invariantOptions: [
      {
        id: "inv-reachability",
        text: "Zero dangling retention of superseded static chunks while preserving manifest lineage and static transforms",
      },
      {
        id: "inv-send-sync",
        text: "Thread-safe Arc reference counting across worker threads",
      },
      {
        id: "inv-endian-ipc",
        text: "Zero-copy Arrow IPC buffer alignment on 64-byte boundaries",
      },
      {
        id: "inv-lockorder",
        text: "Mutex acquisition ordering between reader and writer handles",
      },
    ],
    correctInvariantId: "inv-reachability",
    mechanismOptions: [
      {
        id: "mech-arc-cycle",
        text: "Weak pointers upgrade into a cyclic Rc graph inside Chunk",
      },
      {
        id: "mech-static-skip-gc",
        text: "Static chunks intentionally skip temporal GC, so overwriting or rejecting out-of-order static bindings without evicting unreferenced ChunkIds leaks every superseded static payload permanently",
      },
      {
        id: "mech-jemalloc",
        text: "Allocator arena fragmentation prevents returning freed pages to the OS",
      },
      {
        id: "mech-clock",
        text: "Monotonic wall-clock skew drops negative timestamps during ingestion",
      },
    ],
    correctMechanismId: "mech-static-skip-gc",
    explanation:
      "Temporal GC tests only exercise time-series streams. Because static chunks live outside temporal eviction by design, replacing a static component binding (or receiving an older ChunkId out of order) leaves the superseded Arc<Chunk> inside chunks_by_id forever unless dangling static chunks are reclaimed when their last component binding disappears.",
    fixSummary:
      "Track static component reference counts across in-order and out-of-order replacements, reclaim zero-reference static chunks immediately, and verify state-machine transitions with randomized differential trials.",
    proofLinks: [
      {
        label: "Upstream Rust PR: rerun-io/rerun#13068",
        url: "https://github.com/rerun-io/rerun/pull/13068",
      },
      {
        label: "Related VM state-machine audit: mpi-dsg/clawvm#1",
        url: "https://github.com/mpi-dsg/clawvm/pull/1",
      },
    ],
  },
  {
    id: "monai-ct-hounsfield-lncc",
    numberLabel: "Case 06",
    track: "Medical Imaging & Inverse Problems",
    title: "The -1024 HU Air Background Collapse",
    ciStatusLabel: "CI PASS: deformable registration loss converges on [0, 1] phantoms",
    greenAssertion: "grad_norm(LNCC(pred, target)) is finite and matches finite-difference check on N(0, 1)",
    scenario:
      "A 3D medical image registration pipeline trains in float32 using LocalNormalizedCrossCorrelationLoss over sliding 9x9x9 voxel windows. Unit tests on synthetic zero-mean phantoms pass gradient checks cleanly, yet lung CT scans padded with -1024 HU air produce erratic gradients.",
    codeSnippet: `# Sliding-window local variance inside float32 LNCC loss:
mean_I  = window_sum(I_f32) / N
mean_I2 = window_sum(I_f32 * I_f32) / N
var_I   = mean_I2 - mean_I * mean_I   # E[X^2] - E[X]^2 in binary32`,
    instrumentKind: "ct-hounsfield",
    instrumentPrompt:
      "Slide the voxel window baseline from a synthetic phantom (0 HU) to clinical CT air (-1024 HU) with subtle tissue texture (+/- 0.05 HU) in the WASM kernel.",
    invariantOptions: [
      {
        id: "inv-shift",
        text: "Translation invariance of local window variance Var(X + c) == Var(X) across Hounsfield offsets",
      },
      {
        id: "inv-spacing",
        text: "Anisotropic voxel-spacing affine determinant positivity",
      },
      {
        id: "inv-dice",
        text: "Boundary-padding symmetry under reflection versus zero padding",
      },
      {
        id: "inv-fft",
        text: "Parseval energy identity in frequency-domain convolution",
      },
    ],
    correctInvariantId: "inv-shift",
    mechanismOptions: [
      {
        id: "mech-hu-clip",
        text: "DICOM int16 rescale slope overflows above +3071 HU in bone",
      },
      {
        id: "mech-catastrophic",
        text: "Squaring -1024 HU yields ~1.05e6 in binary32 (ULP = 0.0625), wiping out variance of ~2.5e-3 when subtracting E[X^2] - E[X]^2",
      },
      {
        id: "mech-stride",
        text: "3D Depthwise conv stride skips every second slice along the z-axis",
      },
      {
        id: "mech-eps",
        text: "Denominator smoothing constant 1e-5 dominates unit-variance synthetic inputs",
      },
    ],
    correctMechanismId: "mech-catastrophic",
    explanation:
      "Normalized cross-correlation is mathematically invariant to additive intensity shifts, so zero-mean synthetic unit tests never expose the instability. On real CT volumes around -1024 HU, X^2 sits near 1,048,576 where binary32 step size is 0.0625, destroying fine local variance in E[X^2] - E[X]^2 and corrupting registration gradients.",
    fixSummary:
      "Center windows locally before squaring or accumulate local second moments in float64 before casting back to the training dtype.",
    proofLinks: [
      {
        label: "Upstream medical imaging PR: Project-MONAI/MONAI#9369",
        url: "https://github.com/Project-MONAI/MONAI/pull/9369",
      },
      {
        label: "Portfolio inverse-problems write-ups: zuhalsicimkaradavut.com",
        url: "https://zuhalsicimkaradavut.com",
      },
    ],
  },
  {
    id: "compbio-equivariant-and-mgf-join",
    numberLabel: "Case 07",
    track: "Computational Biology & Equivariant ML",
    title: "The Shuffled Spectrum & Batched Harmonic",
    ciStatusLabel: "CI PASS: single-molecule JVP & ordered-MGF peptide fixtures green",
    greenAssertion: "psm_fdr_check(ordered_fixture.mgf) == expected_peptides",
    scenario:
      "A de novo proteomics pipeline pairs peptide-spectrum predictions table_df with experimental MS/MS precursor masses read from an MGF file, while an upstream equivariant molecular feature extractor computes JAX spherical harmonics across conformer batches.",
    codeSnippet: `# Proteomics spectrum attachment:
spectra = read_mgf(mgf_path)  # list of experimental MS/MS scans
preds_df["precursor_mz"] = [s.precursor_mz for s in spectra]

# Equivariant harmonic helper on batched vectors r of shape (..., 3):
norm_r = jnp.linalg.norm(r, axis=0)  # passed single (3,) vector in unit test`,
    instrumentKind: "equivariant-batch",
    instrumentPrompt:
      "Switch from a single ordered fixture to batched conformers (B, N, 3) and worker-reordered MGF spectra.",
    invariantOptions: [
      {
        id: "inv-perm",
        text: "Batch-axis equivariance over leading dimensions and permutation-invariant join on spectrum_id",
      },
      {
        id: "inv-isotope",
        text: "Carbon-13 isotopic envelope mass defect tolerance",
      },
      {
        id: "inv-chirality",
        text: "D-amino versus L-amino stereocenter parity inversion",
      },
      {
        id: "inv-softmax",
        text: "Log-sum-exp numerical stability over long peptide sequences",
      },
    ],
    correctInvariantId: "inv-perm",
    mechanismOptions: [
      {
        id: "mech-charge",
        text: "Proton mass differs from hydrogen atom mass by one electron rest mass",
      },
      {
        id: "mech-positional",
        text: "Hardcoded axis=0 collapses the batch dimension instead of spatial xyz, and positional list assignment silently mismatches precursor m/z values whenever parallel workers reorder spectra",
      },
      {
        id: "mech-regex",
        text: "MGF PEPMASS header parser drops trailing decimal digits after whitespace",
      },
      {
        id: "mech-jit",
        text: "JAX XLA caches stale static shapes across different peptide lengths",
      },
    ],
    correctMechanismId: "mech-positional",
    explanation:
      "Unit tests using a single 3-vector (shape (3,)) and an unshuffled 10-scan MGF file pass every assertion. In real multi-conformer batches (B, N, 3) or multi-worker spectrum inference where predictions finish out of input order, axis=0 mixes independent molecules and positional attachment pairs peptides with the wrong experimental precursor mass without raising an exception.",
    fixSummary:
      "Index spatial coordinates along the trailing axis (-1) with explicit vmap/leading-batch tests, and join experimental spectra explicitly by unique spectrum_id with fail-fast missing-key validation.",
    proofLinks: [
      {
        label: "Upstream equivariant fix: instadeepai/e3j#14 (merged)",
        url: "https://github.com/instadeepai/e3j/pull/14",
      },
      {
        label: "Upstream proteomics PR: instadeepai/winnow#318",
        url: "https://github.com/instadeepai/winnow/pull/318",
      },
    ],
  },
  {
    id: "postgres-force-rls-isolation",
    numberLabel: "Case 08",
    track: "Security-by-Design",
    title: "The Table Owner & Leaf Symlink",
    ciStatusLabel: "CI PASS: tenant ORM filter tests & path-prefix checks green",
    greenAssertion: "GET /api/records?tenant=A returns 0 rows belonging to tenant B",
    scenario:
      "A multi-tenant health-data service enables PostgreSQL Row-Level Security in its migration script and runs integration tests through an application endpoint, while a companion Rust artifact unpacker validates archive paths before extraction.",
    codeSnippet: `CREATE TABLE clinical_notes (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  body text NOT NULL
);
ALTER TABLE clinical_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON clinical_notes
  USING (tenant_id = current_setting('app.tenant_id')::uuid);`,
    instrumentKind: "rls-owner",
    instrumentPrompt:
      "Switch the database pool connection role from non-owner app_reader to the migration/table-owner role (or an unset session variable) and inspect cross-tenant row visibility.",
    invariantOptions: [
      {
        id: "inv-tenant",
        text: "Fail-closed tenant isolation across all SQL execution paths, including table-owner pools and write checks",
      },
      {
        id: "inv-tls",
        text: "TLS 1.3 cipher-suite negotiation between pgbouncer and PostgreSQL",
      },
      {
        id: "inv-uuid",
        text: "UUIDv4 cryptographic entropy against key enumeration",
      },
      {
        id: "inv-vacuum",
        text: "MVCC dead-tuple zeroing during autovacuum passes",
      },
    ],
    correctInvariantId: "inv-tenant",
    mechanismOptions: [
      {
        id: "mech-sqlinj",
        text: "String interpolation in current_setting allows semicolon statement stacking",
      },
      {
        id: "mech-owner-force",
        text: "PostgreSQL bypasses ENABLE ROW LEVEL SECURITY for the table owner unless FORCE ROW LEVEL SECURITY is set, and omitting WITH CHECK plus missing_ok fail-closed guards leaves write/owner paths exposed",
      },
      {
        id: "mech-index-leak",
        text: "B-tree unique constraint error messages leak foreign tenant UUIDs",
      },
      {
        id: "mech-cors",
        text: "Wildcard CORS headers expose JSON responses to third-party origins",
      },
    ],
    correctMechanismId: "mech-owner-force",
    explanation:
      "In many container deployments, the backend pool connects as the same PostgreSQL role that ran migrations (the table owner). PostgreSQL exempts table owners from RLS policies unless ALTER TABLE ... FORCE ROW LEVEL SECURITY is explicitly applied, so standard ORM endpoint tests appear isolated while raw reporting queries or owner pools see every tenant's rows.",
    fixSummary:
      "Enforce both ENABLE and FORCE ROW LEVEL SECURITY, connect the service via a non-owner least-privilege role, add explicit WITH CHECK clauses with NULLIF(current_setting('app.tenant_id', true), ''), and run an adversarial cross-tenant leakage suite in CI.",
    proofLinks: [
      {
        label: "Approved upstream Rust archive hardening: SonarSource/sonar-scanner-cargo#83",
        url: "https://github.com/SonarSource/sonar-scanner-cargo/pull/83",
      },
      {
        label: "Merged OAuth/Keycloak security config: ClickHouse/mcp-clickhouse#275",
        url: "https://github.com/ClickHouse/mcp-clickhouse/pull/275",
      },
    ],
  },
];
