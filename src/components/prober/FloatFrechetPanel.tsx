// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import type { InvariantKernel } from "../../wasm/kernel.ts";
import { MantissaBitStrip } from "../mystery/MantissaBitStrip.tsx";

export function FloatFrechetPanel({
  kernel,
  copiedTag,
  onCopy,
}: {
  readonly kernel: InvariantKernel;
  readonly copiedTag: string;
  readonly onCopy: (tag: string, value: string) => Promise<void>;
}) {
  const [backgroundInput, setBackgroundInput] = useState<string>("288.15");
  const [deltaInput, setDeltaInput] = useState<string>("0.00001");
  const [pABps, setPABps] = useState<number>(7000);
  const [pBBps, setPBBps] = useState<number>(7000);
  const [jointBps, setJointBps] = useState<number>(2500);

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

  return (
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
              : Math.min(
                  80,
                  Math.max(0, Math.round(Math.log10(Math.abs(bgNum)) * 10)),
                )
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
          Exact Frechet-Hoeffding Joint Probability Bound Check (Basis Points,
          10000 = 1.00)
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
              void onCopy("pytest", pytestGuard);
            }}
          >
            {copiedTag === "pytest"
              ? "Copied pytest snippet"
              : "Copy pytest guard"}
          </button>
        </div>
      </div>
    </div>
  );
}
