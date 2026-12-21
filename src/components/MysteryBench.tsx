// SPDX-License-Identifier: Apache-2.0
import { useState } from "react";
import { MYSTERY_CASES, type MysteryCase } from "../data/cases.ts";
import type { InvariantKernel } from "../wasm/kernel.ts";

interface MysteryBenchProps {
  readonly kernel: InvariantKernel;
  readonly selectedCaseId: string;
  readonly onSelectCase: (caseId: string) => void;
  readonly onOpenTeams: () => void;
  readonly solvedIds: readonly string[];
  readonly onMarkSolved: (caseId: string) => void;
}

export function MantissaBitStrip({
  survivingBits,
}: {
  readonly survivingBits: number;
}) {
  const whole = Math.round(Math.max(0, Math.min(24, survivingBits)));
  const cells = Array.from({ length: 24 }, (_, idx) => idx < whole);
  return (
    <div className="bit-strip-wrap">
      <div className="bit-strip-caption">
        <span>IEEE-754 binary32 precision budget (24 significand bits)</span>
        <span>
          {whole} surviving / {24 - whole} rounded off
        </span>
      </div>
      <div
        className="bit-strip"
        role="img"
        aria-label={`${String(whole)} of 24 binary32 significand bits surviving`}
      >
        {cells.map((alive, idx) => (
          <span
            key={idx}
            className={`bit-cell ${alive ? "alive" : ""}`}
          />
        ))}
      </div>
    </div>
  );
}

function Rk4LogLogSvg({ activeK }: { readonly activeK: number }) {
  const ks = [0, 1, 2, 3, 4];
  const mapX = (k: number) => 42 + k * 82;
  const mapYSlope3 = (k: number) => 24 + k * 22;
  const mapYSlope4 = (k: number) => 24 + k * 31;

  const poly3 = ks.map((k) => `${String(mapX(k))},${String(mapYSlope3(k))}`).join(" ");
  const poly4 = ks.map((k) => `${String(mapX(k))},${String(mapYSlope4(k))}`).join(" ");

  return (
    <svg
      className="plot-svg"
      viewBox="0 0 420 165"
      role="img"
      aria-label="Log-log step-halving convergence comparison showing observed slope 3.00 diverging from expected RK4 slope 4.00"
    >
      <line x1="36" y1="148" x2="392" y2="148" stroke="#304156" strokeWidth="1" />
      <line x1="36" y1="16" x2="36" y2="148" stroke="#304156" strokeWidth="1" />
      <polyline
        fill="none"
        stroke="#33b873"
        strokeWidth="2"
        strokeDasharray="5 4"
        points={poly4}
      />
      <polyline
        fill="none"
        stroke="#e06055"
        strokeWidth="2.5"
        points={poly3}
      />
      <circle
        cx={mapX(activeK)}
        cy={mapYSlope3(activeK)}
        r="5"
        fill="#e06055"
      />
      <circle
        cx={mapX(activeK)}
        cy={mapYSlope4(activeK)}
        r="4"
        fill="#33b873"
      />
      <text x="240" y="72" fill="#f49b94" fontSize="11" fontFamily="monospace">
        Stage-4 rhs2: slope 3.00
      </text>
      <text x="195" y="140" fill="#82e3af" fontSize="11" fontFamily="monospace">
        True RK4 rhs3: slope 4.00
      </text>
    </svg>
  );
}

function CaseInstrument({
  activeCase,
  kernel,
}: {
  readonly activeCase: MysteryCase;
  readonly kernel: InvariantKernel;
}) {
  const [rk4Refinement, setRk4Refinement] = useState<number>(2);
  const [f32BgLog, setF32BgLog] = useState<number>(2.46);
  const [batchOrder, setBatchOrder] = useState<number>(0);
  const [hasNullInBlocked, setHasNullInBlocked] = useState<boolean>(true);
  const [staticUpdates, setStaticUpdates] = useState<number>(18);
  const [ctOffsetHu, setCtOffsetHu] = useState<number>(-1024);
  const [batchedAndShuffled, setBatchedAndShuffled] = useState<boolean>(true);
  const [useOwnerRole, setUseOwnerRole] = useState<boolean>(true);

  switch (activeCase.instrumentKind) {
    case "rk4-order": {
      const dt = 0.08 / Math.pow(2, rk4Refinement);
      const trueRk4Err = 0.45 * Math.pow(dt, 4);
      const buggyStage4Err = 0.45 * Math.pow(dt, 3);
      return (
        <div className="instrument-box">
          <p className="instrument-title">
            Live Step-Halving Convergence Probe
          </p>
          <p style={{ margin: "0 0 0.7rem", fontSize: "0.86rem" }}>
            {activeCase.instrumentPrompt}
          </p>
          <div className="control-row">
            <label>
              <span>
                Refinement level k = {rk4Refinement} (dt = {dt.toFixed(4)})
              </span>
              <input
                type="range"
                min={0}
                max={4}
                step={1}
                value={rk4Refinement}
                onChange={(e) => {
                  setRk4Refinement(Number(e.target.value));
                }}
              />
            </label>
          </div>
          <div className="telemetry-grid">
            <div className="telemetry-card">
              <div className="telemetry-label">CI Smoke Check (err &lt; 1e-3)</div>
              <div className="telemetry-num" style={{ color: "var(--green)" }}>
                PASS ({buggyStage4Err.toExponential(2)})
              </div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Expected RK4 Error O(dt^4)</div>
              <div className="telemetry-num">{trueRk4Err.toExponential(2)}</div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Observed Log-Log Slope</div>
              <div className="telemetry-num" style={{ color: "var(--red)" }}>
                3.00 (expected 4.00)
              </div>
            </div>
          </div>
          <Rk4LogLogSvg activeK={rk4Refinement} />
        </div>
      );
    }

    case "f32-offset": {
      const bg = Number(Math.pow(10, f32BgLog).toFixed(3));
      const delta = 1e-5;
      const lossPct = kernel.probeOffsetLossPct(bg, delta);
      const bits = kernel.probeOffsetEffectiveBits(bg, delta);
      return (
        <div className="instrument-box">
          <p className="instrument-title">
            WASM Binary32 State-Offset &amp; Conservation Probe ({kernel.source})
          </p>
          <p style={{ margin: "0 0 0.7rem", fontSize: "0.86rem" }}>
            {activeCase.instrumentPrompt}
          </p>
          <div className="control-row">
            <label>
              <span>
                Background reference magnitude: {bg} K (tendency dT = 1e-5 K)
              </span>
              <input
                type="range"
                min={-1.3}
                max={2.6}
                step={0.05}
                value={f32BgLog}
                onChange={(e) => {
                  setF32BgLog(Number(e.target.value));
                }}
              />
            </label>
          </div>
          <div className="telemetry-grid">
            <div className="telemetry-card">
              <div className="telemetry-label">Snapshot Relative L2 Error</div>
              <div className="telemetry-num" style={{ color: "var(--green)" }}>
                PASS (&lt; 0.001%)
              </div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Tendency Lost in Binary32</div>
              <div
                className="telemetry-num"
                style={{
                  color: lossPct > 50 ? "var(--red)" : "var(--green)",
                }}
              >
                {lossPct.toFixed(1)}%
              </div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Surviving Mantissa Bits</div>
              <div className="telemetry-num">{bits.toFixed(1)} / 24.0</div>
            </div>
          </div>
          <MantissaBitStrip survivingBits={bits} />
        </div>
      );
    }

    case "signed-zero-batch": {
      const dropped = kernel.probeIeeeTopkSignedZeroDrop(batchOrder);
      return (
        <div className="instrument-box">
          <p className="instrument-title">
            WASM Arrow TopK Signed-Zero Batch Permuter ({kernel.source})
          </p>
          <p style={{ margin: "0 0 0.7rem", fontSize: "0.86rem" }}>
            {activeCase.instrumentPrompt}
          </p>
          <div className="btn-row" style={{ marginBottom: "0.8rem" }}>
            <button
              type="button"
              className={`btn ${batchOrder === 0 ? "btn-primary" : ""}`}
              onClick={() => {
                setBatchOrder(0);
              }}
            >
              Batch 1: [+0.0] then Batch 2: [-0.0, 1.0]
            </button>
            <button
              type="button"
              className={`btn ${batchOrder === 1 ? "btn-primary" : ""}`}
              onClick={() => {
                setBatchOrder(1);
              }}
            >
              Batch 1: [-0.0] then Batch 2: [+0.0, 1.0]
            </button>
          </div>
          <div className="telemetry-grid">
            <div className="telemetry-card">
              <div className="telemetry-label">Full-Sort Ground Truth</div>
              <div className="telemetry-num">2 zero rows ([-0.0, +0.0])</div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Dynamic Filter Output</div>
              <div
                className="telemetry-num"
                style={{
                  color: dropped > 0 ? "var(--red)" : "var(--green)",
                }}
              >
                {2 - dropped} zero row(s)
              </div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Dropped Valid Rows</div>
              <div className="telemetry-num">{dropped}</div>
            </div>
          </div>
        </div>
      );
    }

    case "kleene-null": {
      const diverged = kernel.probeKleeneNotInWitness(
        hasNullInBlocked ? 1 : 0,
        42,
      );
      return (
        <div className="instrument-box">
          <p className="instrument-title">
            WASM Kleene Three-Valued Witness Table ({kernel.source})
          </p>
          <p style={{ margin: "0 0 0.7rem", fontSize: "0.86rem" }}>
            {activeCase.instrumentPrompt}
          </p>
          <div className="btn-row" style={{ marginBottom: "0.8rem" }}>
            <button
              type="button"
              className={`btn ${!hasNullInBlocked ? "btn-primary" : ""}`}
              onClick={() => {
                setHasNullInBlocked(false);
              }}
            >
              blocked = [(10), (20)] (No NULL)
            </button>
            <button
              type="button"
              className={`btn ${hasNullInBlocked ? "btn-primary" : ""}`}
              onClick={() => {
                setHasNullInBlocked(true);
              }}
            >
              blocked = [(10), (NULL)] (Nullable witness)
            </button>
          </div>
          <div className="telemetry-grid">
            <div className="telemetry-card">
              <div className="telemetry-label">Original NOT IN Result</div>
              <div className="telemetry-num">
                {hasNullInBlocked ? "0 rows []" : "1 row [(42)]"}
              </div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Anti-Join Rewrite Result</div>
              <div className="telemetry-num">1 row [(42)]</div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Equivalence Verdict</div>
              <div
                className="telemetry-num"
                style={{
                  color: diverged === 1 ? "var(--red)" : "var(--green)",
                }}
              >
                {diverged === 1 ? "DIVERGED" : "EQUIVALENT"}
              </div>
            </div>
          </div>
        </div>
      );
    }

    case "static-chunk-gc": {
      const payloadMbEach = 4;
      const liveReachableMb = payloadMbEach;
      const retainedBuggyMb = staticUpdates * payloadMbEach;
      return (
        <div className="instrument-box">
          <p className="instrument-title">
            ChunkStore Static Replacement &amp; GC Simulator
          </p>
          <p style={{ margin: "0 0 0.7rem", fontSize: "0.86rem" }}>
            {activeCase.instrumentPrompt}
          </p>
          <div className="control-row">
            <label>
              <span>
                Static mesh / transform replacements ingested: {staticUpdates}
              </span>
              <input
                type="range"
                min={1}
                max={40}
                step={1}
                value={staticUpdates}
                onChange={(e) => {
                  setStaticUpdates(Number(e.target.value));
                }}
              />
            </label>
          </div>
          <div className="telemetry-grid">
            <div className="telemetry-card">
              <div className="telemetry-label">Temporal GC Budget Check</div>
              <div className="telemetry-num" style={{ color: "var(--green)" }}>
                PASS (0 MB temporal)
              </div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Live Indexed Static Data</div>
              <div className="telemetry-num">{liveReachableMb} MB</div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Actual Retained Heap</div>
              <div
                className="telemetry-num"
                style={{
                  color:
                    retainedBuggyMb > liveReachableMb
                      ? "var(--red)"
                      : "var(--green)",
                }}
              >
                {retainedBuggyMb} MB ({staticUpdates - 1} leaked chunks)
              </div>
            </div>
          </div>
        </div>
      );
    }

    case "ct-hounsfield": {
      const relVarErr = kernel.probeWindowVarianceRelErr(ctOffsetHu, 0.05);
      return (
        <div className="instrument-box">
          <p className="instrument-title">
            WASM 3D CT Sliding-Window Variance Probe ({kernel.source})
          </p>
          <p style={{ margin: "0 0 0.7rem", fontSize: "0.86rem" }}>
            {activeCase.instrumentPrompt}
          </p>
          <div className="control-row">
            <label>
              <span>
                Window intensity baseline: {ctOffsetHu} HU (local texture +/- 0.05 HU)
              </span>
              <input
                type="range"
                min={-1024}
                max={0}
                step={32}
                value={ctOffsetHu}
                onChange={(e) => {
                  setCtOffsetHu(Number(e.target.value));
                }}
              />
            </label>
          </div>
          <div className="telemetry-grid">
            <div className="telemetry-card">
              <div className="telemetry-label">Zero-Centered Phantom Test</div>
              <div className="telemetry-num" style={{ color: "var(--green)" }}>
                PASS (0.00% err)
              </div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">
                Float32 E[X^2]-E[X]^2 Error at {ctOffsetHu} HU
              </div>
              <div
                className="telemetry-num"
                style={{
                  color: relVarErr > 10 ? "var(--red)" : "var(--green)",
                }}
              >
                {relVarErr.toFixed(2)}%
              </div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Centered Float64 Reference</div>
              <div className="telemetry-num">0.00% drift</div>
            </div>
          </div>
        </div>
      );
    }

    case "equivariant-batch": {
      return (
        <div className="instrument-box">
          <p className="instrument-title">
            Conformer Batch Shape &amp; Spectrum Permutation Probe
          </p>
          <p style={{ margin: "0 0 0.7rem", fontSize: "0.86rem" }}>
            {activeCase.instrumentPrompt}
          </p>
          <div className="btn-row" style={{ marginBottom: "0.8rem" }}>
            <button
              type="button"
              className={`btn ${!batchedAndShuffled ? "btn-primary" : ""}`}
              onClick={() => {
                setBatchedAndShuffled(false);
              }}
            >
              Unit Fixture: shape (3,) + ordered MGF
            </button>
            <button
              type="button"
              className={`btn ${batchedAndShuffled ? "btn-primary" : ""}`}
              onClick={() => {
                setBatchedAndShuffled(true);
              }}
            >
              Production: shape (16, 64, 3) + async worker MGF
            </button>
          </div>
          <div className="telemetry-grid">
            <div className="telemetry-card">
              <div className="telemetry-label">Exceptions Raised</div>
              <div className="telemetry-num" style={{ color: "var(--green)" }}>
                0 (Silent execution)
              </div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Harmonic Norm Axis</div>
              <div
                className="telemetry-num"
                style={{
                  color: batchedAndShuffled ? "var(--red)" : "var(--green)",
                }}
              >
                {batchedAndShuffled
                  ? "axis=0 mixes 16 conformers"
                  : "axis=0 matches xyz"}
              </div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Precursor m/z Alignment</div>
              <div
                className="telemetry-num"
                style={{
                  color: batchedAndShuffled ? "var(--red)" : "var(--green)",
                }}
              >
                {batchedAndShuffled
                  ? "78% mis-assigned scans"
                  : "100% aligned"}
              </div>
            </div>
          </div>
        </div>
      );
    }

    case "rls-owner": {
      return (
        <div className="instrument-box">
          <p className="instrument-title">
            PostgreSQL Connection Role &amp; Tenant Leakage Simulator
          </p>
          <p style={{ margin: "0 0 0.7rem", fontSize: "0.86rem" }}>
            {activeCase.instrumentPrompt}
          </p>
          <div className="btn-row" style={{ marginBottom: "0.8rem" }}>
            <button
              type="button"
              className={`btn ${!useOwnerRole ? "btn-primary" : ""}`}
              onClick={() => {
                setUseOwnerRole(false);
              }}
            >
              Test Harness: non-owner app_reader role
            </button>
            <button
              type="button"
              className={`btn ${useOwnerRole ? "btn-primary" : ""}`}
              onClick={() => {
                setUseOwnerRole(true);
              }}
            >
              Production Pool: migration table-owner role
            </button>
          </div>
          <div className="telemetry-grid">
            <div className="telemetry-card">
              <div className="telemetry-label">Active Tenant Session</div>
              <div className="telemetry-num">tenant_a</div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">FORCE ROW LEVEL SECURITY</div>
              <div className="telemetry-num" style={{ color: "var(--red)" }}>
                MISSING
              </div>
            </div>
            <div className="telemetry-card">
              <div className="telemetry-label">Foreign Tenant Rows Exposed</div>
              <div
                className="telemetry-num"
                style={{
                  color: useOwnerRole ? "var(--red)" : "var(--green)",
                }}
              >
                {useOwnerRole
                  ? "ALL TENANTS VISIBLE"
                  : "0 foreign rows"}
              </div>
            </div>
          </div>
        </div>
      );
    }
  }
}

export function MysteryBench({
  kernel,
  selectedCaseId,
  onSelectCase,
  onOpenTeams,
  solvedIds,
  onMarkSolved,
}: MysteryBenchProps) {
  const [selections, setSelections] = useState<
    Record<string, { invariantId: string; mechanismId: string }>
  >({});
  const [attemptState, setAttemptState] = useState<
    Record<string, "solved" | "mismatch" | undefined>
  >({});
  const [copiedCaseId, setCopiedCaseId] = useState<string>("");
  const [copiedSnippetId, setCopiedSnippetId] = useState<string>("");
  const [copiedScore, setCopiedScore] = useState<boolean>(false);

  const activeCase =
    MYSTERY_CASES.find((c) => c.id === selectedCaseId) ?? MYSTERY_CASES[0];

  if (!activeCase) {
    return null;
  }

  const currentPick = selections[activeCase.id] ?? {
    invariantId: "",
    mechanismId: "",
  };
  const isSolved =
    solvedIds.includes(activeCase.id) ||
    attemptState[activeCase.id] === "solved";

  const nextUnsolved = MYSTERY_CASES.find(
    (c) => c.id !== activeCase.id && !solvedIds.includes(c.id),
  );

  const handleVerifyDeduction = () => {
    if (
      currentPick.invariantId === activeCase.correctInvariantId &&
      currentPick.mechanismId === activeCase.correctMechanismId
    ) {
      setAttemptState((prev) => ({ ...prev, [activeCase.id]: "solved" }));
      onMarkSolved(activeCase.id);
    } else {
      setAttemptState((prev) => ({ ...prev, [activeCase.id]: "mismatch" }));
    }
  };

  const handleCopyCaseLink = async () => {
    try {
      const shareUrl = new URL(window.location.href);
      shareUrl.searchParams.delete("tab");
      shareUrl.searchParams.set("case", activeCase.id);
      await navigator.clipboard.writeText(shareUrl.toString());
      setCopiedCaseId(activeCase.id);
    } catch {
      setCopiedCaseId("");
    }
  };

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(activeCase.codeSnippet);
      setCopiedSnippetId(activeCase.id);
    } catch {
      setCopiedSnippetId("");
    }
  };

  const shareScoreText = `I verified ${String(solvedIds.length)}/${String(MYSTERY_CASES.length)} green-CI silent bugs in When Tests Pass (PDEs, float32, Arrow signed-zero, Kleene SQL, PostgreSQL RLS): https://zuhalsicimkaradavut.com/when-tests-pass/`;
  const postScoreXUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(shareScoreText)}`;

  const handleCopyScore = async () => {
    try {
      await navigator.clipboard.writeText(shareScoreText);
      setCopiedScore(true);
    } catch {
      setCopiedScore(false);
    }
  };

  return (
    <div className="mystery-layout">
      <aside className="case-list" aria-label="Deduction cases">
        {MYSTERY_CASES.map((item) => {
          const itemSolved = solvedIds.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              className={`case-item ${item.id === activeCase.id ? "selected" : ""}`}
              onClick={() => {
                onSelectCase(item.id);
              }}
            >
              <div className="case-item-top">
                <span>{item.numberLabel}</span>
                <span
                  style={{
                    color: itemSolved ? "var(--green)" : "var(--text-dim)",
                  }}
                >
                  {itemSolved ? "VERIFIED" : "OPEN"}
                </span>
              </div>
              <div className="case-item-title">{item.title}</div>
              <div className="case-item-track">{item.track}</div>
            </button>
          );
        })}
      </aside>

      <section className="panel" aria-labelledby="active-case-heading">
        <div className="panel-header">
          <div>
            <span className="badge badge-amber">{activeCase.track}</span>
            <h2 id="active-case-heading" className="panel-title">
              {activeCase.numberLabel}: {activeCase.title}
            </h2>
          </div>
          <div className="btn-row">
            <span className="badge badge-green">{activeCase.ciStatusLabel}</span>
            <a
              className="btn"
              href={`./cases/${activeCase.id}/`}
              style={{ fontSize: "0.78rem", textDecoration: "none" }}
            >
              Case Write-Up
            </a>
            <button
              type="button"
              className="btn"
              style={{ fontSize: "0.78rem" }}
              onClick={() => {
                void handleCopySnippet();
              }}
            >
              {copiedSnippetId === activeCase.id
                ? "Copied snippet"
                : "Copy Snippet"}
            </button>
            <button
              type="button"
              className="btn"
              style={{ fontSize: "0.78rem" }}
              onClick={() => {
                void handleCopyCaseLink();
              }}
            >
              {copiedCaseId === activeCase.id
                ? "Copied case link"
                : "Share Case Link"}
            </button>
          </div>
        </div>

        <p style={{ margin: "0.4rem 0 0.9rem", color: "var(--text-muted)" }}>
          {activeCase.scenario}
        </p>

        <div className="ci-strip">
          <div className="ci-box">
            <div className="ci-box-label">Passing CI Assertion</div>
            <div className="ci-box-value">
              <code>{activeCase.greenAssertion}</code>
            </div>
          </div>
          <div className="ci-box">
            <div className="ci-box-label">Deduction Requirement</div>
            <div className="ci-box-value">
              Identify both the broken invariant and the exact root mechanism.
            </div>
          </div>
        </div>

        <pre className="code-block">
          <code>{activeCase.codeSnippet}</code>
        </pre>

        <CaseInstrument activeCase={activeCase} kernel={kernel} />

        <div className="deduction-ledger">
          <h3
            style={{
              margin: "0 0 0.75rem",
              fontSize: "1rem",
              fontFamily: "var(--font-serif)",
            }}
          >
            Deduction Ledger
          </h3>
          <div className="deduction-grid">
            <div className="field-group">
              <label htmlFor={`inv-select-${activeCase.id}`}>
                1. Broken Physical or Formal Invariant
              </label>
              <select
                id={`inv-select-${activeCase.id}`}
                className="select-input"
                value={currentPick.invariantId}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelections((prev) => ({
                    ...prev,
                    [activeCase.id]: {
                      invariantId: val,
                      mechanismId: currentPick.mechanismId,
                    },
                  }));
                }}
              >
                <option value="">Select the broken invariant...</option>
                {activeCase.invariantOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.text}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label htmlFor={`mech-select-${activeCase.id}`}>
                2. Concrete Failure Mechanism
              </label>
              <select
                id={`mech-select-${activeCase.id}`}
                className="select-input"
                value={currentPick.mechanismId}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelections((prev) => ({
                    ...prev,
                    [activeCase.id]: {
                      invariantId: currentPick.invariantId,
                      mechanismId: val,
                    },
                  }));
                }}
              >
                <option value="">Select the failure mechanism...</option>
                {activeCase.mechanismOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.text}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleVerifyDeduction}
            >
              Verify Deduction
            </button>
          </div>

          {attemptState[activeCase.id] === "mismatch" && !isSolved ? (
            <div className="verdict-box verdict-retry" role="status">
              <strong>Hypothesis rejected by the probe.</strong> Re-check the
              instrument readout above: both the invariant and the mechanism
              must match the observed failure mode.
            </div>
          ) : null}

          {isSolved ? (
            <div className="verdict-box verdict-solved" role="status">
              <div
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: "0.78rem",
                  color: "#82e3af",
                  marginBottom: "0.35rem",
                }}
              >
                DEDUCTION VERIFIED
              </div>
              <p style={{ margin: "0 0 0.6rem", fontSize: "0.9rem" }}>
                {activeCase.explanation}
              </p>
              <p
                style={{
                  margin: "0 0 0.75rem",
                  fontSize: "0.88rem",
                  color: "var(--text-muted)",
                }}
              >
                <strong>Engineering Safeguard:</strong> {activeCase.fixSummary}
              </p>
              <div
                className="btn-row"
                style={{ justifyContent: "space-between" }}
              >
                <div className="btn-row">
                  {activeCase.proofLinks.map((link) => (
                    <a
                      key={link.url}
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                      style={{ fontSize: "0.84rem" }}
                    >
                      {link.label}
                    </a>
                  ))}
                  <button
                    type="button"
                    className="btn"
                    style={{ fontSize: "0.78rem" }}
                    onClick={() => {
                      void handleCopyScore();
                    }}
                  >
                    {copiedScore
                      ? "Copied score"
                      : `Share Score (${String(solvedIds.length)}/${String(MYSTERY_CASES.length)})`}
                  </button>
                  <a
                    className="btn"
                    href={postScoreXUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: "0.78rem", textDecoration: "none" }}
                  >
                    Post Score to X
                  </a>
                  <a
                    className="btn"
                    href="https://github.com/zuhalsicim/when-tests-pass/issues/new?template=submit_silent_bug.yml"
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: "0.78rem", textDecoration: "none" }}
                  >
                    Submit a Silent Bug
                  </a>
                </div>
                {nextUnsolved ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      onSelectCase(nextUnsolved.id);
                    }}
                  >
                    Next: {nextUnsolved.numberLabel}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={onOpenTeams}
                  >
                    All 8 Verified: Open R&amp;D Team Brief
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
