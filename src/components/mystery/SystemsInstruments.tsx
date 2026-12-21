// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import type { MysteryCase } from "../../data/cases.ts";
import type { InvariantKernel } from "../../wasm/kernel.ts";

export type SystemsInstrumentKind =
  | "signed-zero-batch"
  | "kleene-null"
  | "static-chunk-gc"
  | "rls-owner";

export function SystemsInstrument({
  activeCase,
  kind,
  kernel,
}: {
  readonly activeCase: MysteryCase;
  readonly kind: SystemsInstrumentKind;
  readonly kernel: InvariantKernel;
}) {
  const [batchOrder, setBatchOrder] = useState<number>(0);
  const [hasNullInBlocked, setHasNullInBlocked] = useState<boolean>(true);
  const [staticUpdates, setStaticUpdates] = useState<number>(18);
  const [useOwnerRole, setUseOwnerRole] = useState<boolean>(true);

  switch (kind) {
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
                {useOwnerRole ? "ALL TENANTS VISIBLE" : "0 foreign rows"}
              </div>
            </div>
          </div>
        </div>
      );
    }
  }
}
