// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { auditNumericalCode } from "../../wasm/kernel.ts";

const DEFAULT_CODE_INPUT = [
  "def step_and_score(u_f32, rhs, dt, r_xyz, ct_win):",
  "    var_win = jnp.mean(ct_win * ct_win) - jnp.mean(ct_win) ** 2",
  "    norm_r = jnp.linalg.norm(r_xyz, axis=0)",
  "    u_next = jnp.float32(u_f32) + dt * rhs",
  "    return u_next, norm_r, var_win",
].join("\n");

export function CodeScannerPanel({
  copiedTag,
  onCopy,
}: {
  readonly copiedTag: string;
  readonly onCopy: (tag: string, value: string) => Promise<void>;
}) {
  const [codeInput, setCodeInput] = useState<string>(DEFAULT_CODE_INPUT);
  const codeReport = auditNumericalCode(codeInput);

  return (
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
              void onCopy("jax", codeReport.recommendedFix);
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
  );
}
