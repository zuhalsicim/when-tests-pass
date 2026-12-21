// SPDX-License-Identifier: Apache-2.0
import { useState } from "react";
import {
  analyzeSqlRewrite,
  auditNumericalCode,
  auditPostgresRlsDdl,
  type InvariantKernel,
} from "../wasm/kernel.ts";
import { MantissaBitStrip } from "./MysteryBench.tsx";

type ProberSubtab =
  | "float-frechet"
  | "python-jax"
  | "sql-witness"
  | "postgres-rls"
  | "order-pytest";

type OrderPresetId = "rk4-sound" | "rk4-phiflow-bug" | "cn-boundary-drop";

interface OrderPreset {
  readonly id: OrderPresetId;
  readonly label: string;
  readonly expectedOrder: number;
  readonly steps: readonly [number, number, number];
  readonly errors: readonly [number, number, number];
  readonly summary: string;
}

const DEFAULT_ORDER_PRESET: OrderPreset = {
  id: "rk4-phiflow-bug",
  label: "Stage-4 Reuses rhs2 (PhiFlow #219 Bug)",
  expectedOrder: 4,
  steps: [0.1, 0.05, 0.025],
  errors: [0.00008, 0.00001, 0.00000125],
  summary:
    "At dt = 0.1, L2 error is 8.0e-5 (< 1e-3 unit-test threshold, so CI stays green), yet halving dt divides error by 8x instead of 16x (order 3.00 instead of 4.00).",
};

const ORDER_PRESETS: readonly OrderPreset[] = [
  DEFAULT_ORDER_PRESET,
  {
    id: "rk4-sound",
    label: "Classical 4th-Order RK4 (rhs3 in Stage 4)",
    expectedOrder: 4,
    steps: [0.1, 0.05, 0.025],
    errors: [0.00008, 0.000005, 0.0000003125],
    summary:
      "Halving dt divides global truncation error by 16x across every step pair, confirming 4.00 convergence order.",
  },
  {
    id: "cn-boundary-drop",
    label: "Crank-Nicolson With First-Order Boundary Lag",
    expectedOrder: 2,
    steps: [0.04, 0.02, 0.01],
    errors: [0.0004, 0.0002, 0.0001],
    summary:
      "Interior stencil is second order, yet an uncentered Robin boundary update drops global convergence from 2.00 to 1.00 while point-error checks pass.",
  },
];

export function LiveProber({ kernel }: { readonly kernel: InvariantKernel }) {
  const [subtab, setSubtab] = useState<ProberSubtab>("float-frechet");

  // Float32 + Frechet state
  const [backgroundInput, setBackgroundInput] = useState<string>("288.15");
  const [deltaInput, setDeltaInput] = useState<string>("0.00001");
  const [pABps, setPABps] = useState<number>(7000);
  const [pBBps, setPBBps] = useState<number>(7000);
  const [jointBps, setJointBps] = useState<number>(2500);

  // Python / JAX / PyTorch state
  const [codeInput, setCodeInput] = useState<string>(
    [
      "def step_and_score(u_f32, rhs, dt, r_xyz, ct_win):",
      "    var_win = jnp.mean(ct_win * ct_win) - jnp.mean(ct_win) ** 2",
      "    norm_r = jnp.linalg.norm(r_xyz, axis=0)",
      "    u_next = jnp.float32(u_f32) + dt * rhs",
      "    return u_next, norm_r, var_win",
    ].join("\n"),
  );

  // SQL state
  const [sqlInput, setSqlInput] = useState<string>(
    "SELECT cust_id FROM orders WHERE cust_id NOT IN (SELECT cust_id FROM blocked);",
  );

  // RLS state
  const [ddlInput, setDdlInput] = useState<string>(
    [
      "CREATE TABLE clinical_documents (",
      "  id uuid PRIMARY KEY,",
      "  tenant_id uuid NOT NULL,",
      "  payload jsonb NOT NULL",
      ");",
      "ALTER TABLE clinical_documents ENABLE ROW LEVEL SECURITY;",
      "CREATE POLICY doc_isolation ON clinical_documents",
      "  FOR SELECT",
      "  USING (tenant_id = current_setting('app.tenant_id')::uuid);",
    ].join("\n"),
  );

  const [copiedTag, setCopiedTag] = useState<string>("");
  const [orderPresetId, setOrderPresetId] =
    useState<OrderPresetId>("rk4-phiflow-bug");

  const activeOrderPreset: OrderPreset =
    ORDER_PRESETS.find((p) => p.id === orderPresetId) ?? DEFAULT_ORDER_PRESET;
  const slope12 =
    Math.log(activeOrderPreset.errors[0] / activeOrderPreset.errors[1]) /
    Math.log(activeOrderPreset.steps[0] / activeOrderPreset.steps[1]);
  const slope23 =
    Math.log(activeOrderPreset.errors[1] / activeOrderPreset.errors[2]) /
    Math.log(activeOrderPreset.steps[1] / activeOrderPreset.steps[2]);
  const minObservedOrder = Math.min(slope12, slope23);
  const orderPassed =
    minObservedOrder >= activeOrderPreset.expectedOrder - 0.35;
  const pointSmokePassed = activeOrderPreset.errors[0] < 1e-3;

  const pytestPluginSnippet = [
    "# 1. Run across any Python + SQL repository (zero runtime dependencies):",
    "# pip install git+https://github.com/zuhalsicim/when-tests-pass",
    "# pytest --invariants",
    "",
    "# 2. Assert runtime solver order & binary32 precision via the invariant_probe fixture:",
    "def test_rk4_and_stencil_invariants(invariant_probe) -> None:",
    `    invariant_probe.assert_convergence_order(rk4_l2_error, expected_order=${activeOrderPreset.expectedOrder.toFixed(1)})`,
    "    invariant_probe.assert_float32_survives(background=0.05, delta=1e-5)",
    "    invariant_probe.assert_signed_zero_symmetric(topk_bucket_key)",
  ].join("\n");

  const bgNum = Number.isFinite(Number(backgroundInput))
    ? Number(backgroundInput)
    : 0;
  const deltaNum = Number.isFinite(Number(deltaInput))
    ? Number(deltaInput)
    : 0;

  const lossPct = kernel.probeOffsetLossPct(bgNum, deltaNum);
  const effBits = kernel.probeOffsetEffectiveBits(bgNum, deltaNum);
  const pertLossPct = kernel.probeOffsetLossPct(
    bgNum === 0 ? 0 : 0.05,
    deltaNum,
  );
  const varRelErr = kernel.probeWindowVarianceRelErr(
    bgNum,
    Math.max(Math.abs(deltaNum), 0.05),
  );
  const frechetGapBps = kernel.probeFrechetIntervalGapBps(
    pABps,
    pBBps,
    jointBps,
  );
  const frechetLower = Math.max(0, pABps + pBBps - 10000);
  const frechetUpper = Math.min(pABps, pBBps);

  const pytestGuard = [
    "import numpy as np",
    "",
    "def test_perturbation_state_preserves_update() -> None:",
    `    bg, delta = ${String(bgNum)}, ${String(deltaNum)}`,
    "    # Represent state as anomaly around reference profile so binary32 resolves delta",
    "    u_anom = np.float32(0.0)",
    "    u_next = np.float32(u_anom + np.float32(delta))",
    "    assert abs(float(u_next) - delta) / max(abs(delta), 1e-30) < 1e-2",
  ].join("\n");

  const codeReport = auditNumericalCode(codeInput);
  const sqlReport = analyzeSqlRewrite(sqlInput);
  const rlsReport = auditPostgresRlsDdl(ddlInput);

  const copyText = async (tag: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedTag(tag);
    } catch {
      setCopiedTag("");
    }
  };

  return (
    <section className="panel" aria-labelledby="prober-heading">
      <div className="panel-header">
        <div>
          <span className="badge badge-green">
            Kernel backend: {kernel.source}
          </span>
          <h2 id="prober-heading" className="panel-title">
            Live Diagnostic Bench
          </h2>
        </div>
        <span className="badge">Zero server round-trips</span>
      </div>

      <p style={{ margin: "0 0 1rem", color: "var(--text-muted)" }}>
        Test your own numerical state offsets, Python/JAX/PyTorch snippets,
        probability bounds, SQL rewrites, or PostgreSQL multi-tenant migrations
        directly in the browser.
      </p>

      <div className="subtabs" role="tablist" aria-label="Diagnostic probers">
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "float-frechet"}
          className={`nav-tab ${subtab === "float-frechet" ? "active" : ""}`}
          onClick={() => {
            setSubtab("float-frechet");
          }}
        >
          1. Binary32 &amp; Frechet Bounds
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "python-jax"}
          className={`nav-tab ${subtab === "python-jax" ? "active" : ""}`}
          onClick={() => {
            setSubtab("python-jax");
          }}
        >
          2. Python / JAX / PyTorch Code Scanner
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "sql-witness"}
          className={`nav-tab ${subtab === "sql-witness" ? "active" : ""}`}
          onClick={() => {
            setSubtab("sql-witness");
          }}
        >
          3. SQL 3VL &amp; Signed-Zero Witness Finder
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "postgres-rls"}
          className={`nav-tab ${subtab === "postgres-rls" ? "active" : ""}`}
          onClick={() => {
            setSubtab("postgres-rls");
          }}
        >
          4. PostgreSQL RLS Migration Auditor
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "order-pytest"}
          className={`nav-tab ${subtab === "order-pytest" ? "active" : ""}`}
          onClick={() => {
            setSubtab("order-pytest");
          }}
        >
          5. Step-Halving Order &amp; pytest Plugin
        </button>
      </div>

      {subtab === "float-frechet" ? (
        <div>
          <div className="btn-row" style={{ marginBottom: "0.8rem" }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setBackgroundInput("0");
                setDeltaInput("0.00001");
              }}
            >
              Preset: 0 K Anomaly (24/24 bits)
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setBackgroundInput("288.15");
                setDeltaInput("0.00001");
              }}
            >
              Preset: 288.15 K Climate Stencil (100% lost)
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setBackgroundInput("-1024");
                setDeltaInput("0.05");
              }}
            >
              Preset: -1024 HU CT Lung (MONAI #9369)
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setBackgroundInput("16777216");
                setDeltaInput("1");
              }}
            >
              Preset: 2^24 Dead-Zone (x + 1 == x)
            </button>
          </div>

          <div className="field-group" style={{ marginBottom: "0.85rem" }}>
            <label htmlFor="probe-bg-slider">
              Drag Background Offset Magnitude (Watch Binary32 Mantissa Bits
              Extinguish): <code>{bgNum.toLocaleString("en-US")}</code>
            </label>
            <input
              id="probe-bg-slider"
              type="range"
              min={0}
              max={80}
              step={1}
              value={
                Math.abs(bgNum) < 1e-6
                  ? 0
                  : Math.min(80, Math.max(0, Math.round(Math.log10(Math.abs(bgNum)) * 10)))
              }
              onChange={(e) => {
                const rawStep = Number(e.target.value);
                if (rawStep === 0) {
                  setBackgroundInput("0");
                } else {
                  const sign = bgNum < 0 ? -1 : 1;
                  const mag = Math.pow(10, rawStep / 10);
                  setBackgroundInput(
                    String(Number((sign * mag).toPrecision(4))),
                  );
                }
              }}
            />
          </div>
          <div className="deduction-grid">
            <div className="field-group">
              <label htmlFor="probe-bg-input">
                Background State Offset (e.g. 288.15 K or -1024 HU)
              </label>
              <input
                id="probe-bg-input"
                className="text-input"
                type="number"
                step="any"
                value={backgroundInput}
                onChange={(e) => {
                  setBackgroundInput(e.target.value);
                }}
              />
            </div>
            <div className="field-group">
              <label htmlFor="probe-delta-input">
                Additive Update Delta (e.g. 1e-5)
              </label>
              <input
                id="probe-delta-input"
                className="text-input"
                type="number"
                step="any"
                value={deltaInput}
                onChange={(e) => {
                  setDeltaInput(e.target.value);
                }}
              />
            </div>
          </div>

          <div className="telemetry-grid" style={{ marginBottom: "1rem" }}>
            <div className="telemetry-card">
              <div className="telemetry-label">Binary32 Update Loss</div>
              <div
                className="telemetry-num"
                style={{
                  color: lossPct >= 50 ? "var(--red)" : "var(--green)",
                }}
              >
                {lossPct.toFixed(2)}%
              </div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Surviving Mantissa Bits</div>
              <div className="telemetry-num">{effBits.toFixed(1)} / 24.0</div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Perturbation-State Loss</div>
              <div className="telemetry-num" style={{ color: "var(--green)" }}>
                {pertLossPct.toFixed(4)}%
              </div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Single-Pass Variance Drift</div>
              <div className="telemetry-num">{varRelErr.toFixed(2)}%</div>
            </div>
          </div>

          <div style={{ marginBottom: "1rem" }}>
            <MantissaBitStrip survivingBits={effBits} />
          </div>

          <div className="instrument-box">
            <p className="instrument-title">
              Exact Frechet-Hoeffding Joint Probability Bound Check (Basis
              Points, 10000 = 1.00)
            </p>
            <div className="deduction-grid">
              <div className="field-group">
                <label htmlFor="frechet-pa">
                  Marginal P(A) bps: {pABps} ({(pABps / 10000).toFixed(2)})
                </label>
                <input
                  id="frechet-pa"
                  type="range"
                  min={0}
                  max={10000}
                  step={100}
                  value={pABps}
                  onChange={(e) => {
                    setPABps(Number(e.target.value));
                  }}
                />
              </div>
              <div className="field-group">
                <label htmlFor="frechet-pb">
                  Marginal P(B) bps: {pBBps} ({(pBBps / 10000).toFixed(2)})
                </label>
                <input
                  id="frechet-pb"
                  type="range"
                  min={0}
                  max={10000}
                  step={100}
                  value={pBBps}
                  onChange={(e) => {
                    setPBBps(Number(e.target.value));
                  }}
                />
              </div>
              <div className="field-group">
                <label htmlFor="frechet-joint">
                  Claimed Joint P(A &amp; B) bps: {jointBps} (
                  {(jointBps / 10000).toFixed(2)})
                </label>
                <input
                  id="frechet-joint"
                  type="range"
                  min={0}
                  max={10000}
                  step={100}
                  value={jointBps}
                  onChange={(e) => {
                    setJointBps(Number(e.target.value));
                  }}
                />
              </div>
            </div>
            <p style={{ margin: 0, fontSize: "0.86rem" }}>
              Feasible Frechet interval:{" "}
              <code>
                [{(frechetLower / 10000).toFixed(2)},{" "}
                {(frechetUpper / 10000).toFixed(2)}]
              </code>{" "}
              | Verdict:{" "}
              <strong
                style={{
                  color: frechetGapBps === 0 ? "var(--green)" : "var(--red)",
                }}
              >
                {frechetGapBps === 0
                  ? "COHERENT (0 bps violation)"
                  : `INCOHERENT (${String(frechetGapBps)} bps outside feasible interval)`}
              </strong>
            </p>
          </div>

          <div className="field-group">
            <label>Generated Pytest Perturbation Guard</label>
            <pre className="code-block">
              <code>{pytestGuard}</code>
            </pre>
            <div className="btn-row">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  void copyText("pytest", pytestGuard);
                }}
              >
                {copiedTag === "pytest"
                  ? "Copied pytest snippet"
                  : "Copy pytest guard"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {subtab === "python-jax" ? (
        <div>
          <div className="field-group" style={{ marginBottom: "0.9rem" }}>
            <label htmlFor="jax-code-textarea">
              Paste Python, NumPy, JAX, or PyTorch numerical code
            </label>
            <textarea
              id="jax-code-textarea"
              className="textarea-input"
              value={codeInput}
              onChange={(e) => {
                setCodeInput(e.target.value);
              }}
            />
          </div>

          <div
            className={`verdict-box ${codeReport.safe ? "verdict-solved" : "verdict-retry"}`}
          >
            <div
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "0.78rem",
                marginBottom: "0.35rem",
              }}
            >
              {codeReport.safe
                ? "NUMERICAL & AUTODIFF SCAN CLEAN"
                : `${String(codeReport.findings.length)} SILENT NUMERICAL / AUTODIFF TRAP(S) DETECTED`}
            </div>
            {codeReport.findings.length > 0 ? (
              <ul className="clean-list">
                {codeReport.findings.map((finding) => (
                  <li key={finding.code}>
                    <strong>
                      [{finding.severity.toUpperCase()}] {finding.code}:
                    </strong>{" "}
                    {finding.detail}
                  </li>
                ))}
              </ul>
            ) : (
              <p style={{ margin: 0, fontSize: "0.88rem" }}>
                No single-pass variance cancellation, zero-norm NaN JVP,
                small-argument log1p/expm1 loss, or leading-batch axis collapse
                matched.
              </p>
            )}
          </div>

          <div className="field-group" style={{ marginTop: "0.9rem" }}>
            <label>Invariant-Preserving Reference Patterns</label>
            <pre className="code-block">
              <code>{codeReport.recommendedFix}</code>
            </pre>
            <div className="btn-row">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  void copyText("jax", codeReport.recommendedFix);
                }}
              >
                {copiedTag === "jax"
                  ? "Copied hardened pattern"
                  : "Copy hardened JAX/NumPy pattern"}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setCodeInput(codeReport.recommendedFix);
                }}
              >
                Load hardened pattern into editor
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {subtab === "sql-witness" ? (
        <div>
          <div className="btn-row" style={{ marginBottom: "0.75rem" }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSqlInput(
                  "SELECT cust_id FROM orders WHERE cust_id NOT IN (SELECT cust_id FROM blocked);",
                );
              }}
            >
              Preset: NOT IN Subquery
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSqlInput(
                  "SELECT v FROM stream_batches ORDER BY v ASC LIMIT 2 -- topk with -0.0 and +0.0",
                );
              }}
            >
              Preset: TopK Signed Zero (-0.0)
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSqlInput(
                  "SELECT c.id, COUNT(*) FROM customers c LEFT JOIN orders o ON c.id = o.cust_id GROUP BY c.id;",
                );
              }}
            >
              Preset: LEFT JOIN COUNT(*)
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSqlInput(
                  "SELECT id FROM events WHERE status <> 'archived';",
                );
              }}
            >
              Preset: Nullable Inequality (&lt;&gt;)
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSqlInput(
                  "SELECT cust_id FROM orders WHERE NOT EXISTS (SELECT 1 FROM blocked b WHERE b.cust_id = orders.cust_id);",
                );
              }}
            >
              Preset: Sound NOT EXISTS
            </button>
          </div>

          <div className="field-group" style={{ marginBottom: "0.9rem" }}>
            <label htmlFor="sql-probe-textarea">
              Paste SQL query or rewrite pattern
            </label>
            <textarea
              id="sql-probe-textarea"
              className="textarea-input"
              value={sqlInput}
              onChange={(e) => {
                setSqlInput(e.target.value);
              }}
            />
          </div>

          <div
            className={`verdict-box ${sqlReport.sound ? "verdict-solved" : "verdict-retry"}`}
          >
            <div
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "0.78rem",
                marginBottom: "0.3rem",
              }}
            >
              {sqlReport.sound
                ? "BOUNDED CHECK SOUND"
                : `COUNTEREXAMPLE FOUND (${sqlReport.pattern})`}
            </div>
            <p style={{ margin: "0 0 0.45rem", fontSize: "0.9rem" }}>
              <strong>Invariant:</strong> {sqlReport.brokenInvariant}
            </p>
            <p
              style={{
                margin: 0,
                fontSize: "0.86rem",
                color: "var(--text-muted)",
              }}
            >
              <strong>Witness Model:</strong> {sqlReport.witnessTable}
            </p>
          </div>

          <pre className="code-block">
            <code>{sqlReport.reproducerSql}</code>
          </pre>
          <button
            type="button"
            className="btn"
            onClick={() => {
              void copyText("sql", sqlReport.reproducerSql);
            }}
          >
            {copiedTag === "sql"
              ? "Copied SQL reproducer"
              : "Copy DuckDB / SQLite reproducer"}
          </button>
        </div>
      ) : null}

      {subtab === "postgres-rls" ? (
        <div>
          <div className="field-group" style={{ marginBottom: "0.9rem" }}>
            <label htmlFor="rls-ddl-textarea">
              Paste PostgreSQL multi-tenant DDL migration
            </label>
            <textarea
              id="rls-ddl-textarea"
              className="textarea-input"
              value={ddlInput}
              onChange={(e) => {
                setDdlInput(e.target.value);
              }}
            />
          </div>

          <div
            className={`verdict-box ${rlsReport.safe ? "verdict-solved" : "verdict-retry"}`}
          >
            <div
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "0.78rem",
                marginBottom: "0.35rem",
              }}
            >
              {rlsReport.safe
                ? `RLS AUDIT CLEAN (${rlsReport.tableName})`
                : `${String(rlsReport.findings.length)} TENANT ISOLATION GAP(S) DETECTED`}
            </div>
            {rlsReport.findings.length > 0 ? (
              <ul className="clean-list">
                {rlsReport.findings.map((finding) => (
                  <li key={finding.code}>
                    <strong>
                      [{finding.severity.toUpperCase()}] {finding.code}:
                    </strong>{" "}
                    {finding.detail}
                  </li>
                ))}
              </ul>
            ) : (
              <p style={{ margin: 0, fontSize: "0.88rem" }}>
                ENABLE RLS, FORCE RLS, WITH CHECK, and fail-closed
                current_setting(name, true) are all present.
              </p>
            )}
          </div>

          <div className="field-group" style={{ marginTop: "0.9rem" }}>
            <label>Hardened Fail-Closed PostgreSQL Policy DDL</label>
            <pre className="code-block">
              <code>{rlsReport.hardenedDdl}</code>
            </pre>
            <div className="btn-row">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  void copyText("rls", rlsReport.hardenedDdl);
                }}
              >
                {copiedTag === "rls"
                  ? "Copied hardened DDL"
                  : "Copy hardened DDL"}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setDdlInput(
                    `CREATE TABLE ${rlsReport.tableName} (\n  id uuid PRIMARY KEY,\n  tenant_id uuid NOT NULL\n);\n${rlsReport.hardenedDdl}`,
                  );
                }}
              >
                Load hardened DDL into editor
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {subtab === "order-pytest" ? (
        <div>
          <div className="btn-row" style={{ marginBottom: "0.85rem" }}>
            {ORDER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`btn ${orderPresetId === preset.id ? "btn-primary" : ""}`}
                onClick={() => {
                  setOrderPresetId(preset.id);
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="telemetry-grid" style={{ marginBottom: "0.9rem" }}>
            <div className="telemetry-card">
              <div className="telemetry-label">
                Fixed-dt Smoke Test (err &lt; 1e-3)
              </div>
              <div
                className="telemetry-num"
                style={{
                  color: pointSmokePassed ? "var(--green)" : "var(--red)",
                }}
              >
                {pointSmokePassed ? "GREEN (PASS)" : "FAIL"}
              </div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Slope (h -&gt; h/2)</div>
              <div className="telemetry-num">{slope12.toFixed(2)}</div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Slope (h/2 -&gt; h/4)</div>
              <div className="telemetry-num">{slope23.toFixed(2)}</div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">
                Expected Order ({activeOrderPreset.expectedOrder.toFixed(1)})
              </div>
              <div
                className="telemetry-num"
                style={{ color: orderPassed ? "var(--green)" : "var(--red)" }}
              >
                {orderPassed ? "ORDER VERIFIED" : "SILENT ORDER DROP"}
              </div>
            </div>
          </div>

          <div
            className={`verdict-box ${orderPassed ? "verdict-solved" : "verdict-retry"}`}
            style={{ marginBottom: "0.9rem" }}
          >
            <p style={{ margin: 0, fontSize: "0.9rem" }}>
              {activeOrderPreset.summary}
            </p>
          </div>

          <div className="field-group">
            <label>
              Drop-In pytest Plugin (<code>pytest --invariants</code> &amp;{" "}
              <code>invariant_probe</code> fixture)
            </label>
            <pre className="code-block">
              <code>{pytestPluginSnippet}</code>
            </pre>
            <div className="btn-row">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  void copyText("pytest-plugin", pytestPluginSnippet);
                }}
              >
                {copiedTag === "pytest-plugin"
                  ? "Copied pytest --invariants snippet"
                  : "Copy pytest --invariants snippet"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
