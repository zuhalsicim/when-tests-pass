// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import type { MysteryCase } from "../../data/cases.ts";
import type { InvariantKernel } from "../../wasm/kernel.ts";
import { MantissaBitStrip } from "./MantissaBitStrip.tsx";
import { Rk4LogLogSvg } from "./Rk4LogLogSvg.tsx";

export type NumericalInstrumentKind =
  | "rk4-order"
  | "f32-offset"
  | "ct-hounsfield"
  | "equivariant-batch";

export function NumericalInstrument({
  activeCase,
  kind,
  kernel,
}: {
  readonly activeCase: MysteryCase;
  readonly kind: NumericalInstrumentKind;
  readonly kernel: InvariantKernel;
}) {
  const [rk4Refinement, setRk4Refinement] = useState<number>(2);
  const [f32BgLog, setF32BgLog] = useState<number>(2.46);
  const [ctOffsetHu, setCtOffsetHu] = useState<number>(-1024);
  const [batchedAndShuffled, setBatchedAndShuffled] = useState<boolean>(true);

  switch (kind) {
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
              <div className="telemetry-label">
                Log-Log Slope (illustrative, not measured)
              </div>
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
                  ? "78% misassigned scans"
                  : "100% aligned"}
              </div>
            </div>
          </div>
        </div>
      );
    }
  }
}
