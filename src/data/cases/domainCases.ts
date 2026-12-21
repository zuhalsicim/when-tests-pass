// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import type { MysteryCase } from "./types.ts";

export const DOMAIN_CASES: readonly MysteryCase[] = [
  {
    id: "monai-ct-hounsfield-lncc",
    numberLabel: "Case 06",
    track: "Medical Imaging & Inverse Problems",
    title: "The -1024 HU Air Background Collapse",
    ciStatusLabel: "CI PASS: deformable registration loss converges on [0, 1] phantoms",
    greenAssertion:
      "grad_norm(LNCC(pred, target)) is finite and matches finite-difference check on N(0, 1)",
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
