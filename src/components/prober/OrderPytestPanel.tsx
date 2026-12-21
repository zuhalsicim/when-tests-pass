// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";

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

export function OrderPytestPanel({
  copiedTag,
  onCopy,
}: {
  readonly copiedTag: string;
  readonly onCopy: (tag: string, value: string) => Promise<void>;
}) {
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

  return (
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
              void onCopy("pytest-plugin", pytestPluginSnippet);
            }}
          >
            {copiedTag === "pytest-plugin"
              ? "Copied pytest --invariants snippet"
              : "Copy pytest --invariants snippet"}
          </button>
        </div>
      </div>
    </div>
  );
}
