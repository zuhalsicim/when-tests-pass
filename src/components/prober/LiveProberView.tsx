// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import type { InvariantKernel } from "../../wasm/kernel.ts";
import { CodeScannerPanel } from "./CodeScannerPanel.tsx";
import { FloatFrechetPanel } from "./FloatFrechetPanel.tsx";
import { OrderPytestPanel } from "./OrderPytestPanel.tsx";
import { PostgresRlsPanel } from "./PostgresRlsPanel.tsx";
import { SqlWitnessPanel } from "./SqlWitnessPanel.tsx";

export type ProberSubtab =
  | "float-frechet"
  | "python-jax"
  | "sql-witness"
  | "postgres-rls"
  | "order-pytest";

export function LiveProber({ kernel }: { readonly kernel: InvariantKernel }) {
  const [subtab, setSubtab] = useState<ProberSubtab>("float-frechet");
  const [copiedTag, setCopiedTag] = useState<string>("");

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
        <FloatFrechetPanel
          kernel={kernel}
          copiedTag={copiedTag}
          onCopy={copyText}
        />
      ) : null}
      {subtab === "python-jax" ? (
        <CodeScannerPanel copiedTag={copiedTag} onCopy={copyText} />
      ) : null}
      {subtab === "sql-witness" ? (
        <SqlWitnessPanel copiedTag={copiedTag} onCopy={copyText} />
      ) : null}
      {subtab === "postgres-rls" ? (
        <PostgresRlsPanel copiedTag={copiedTag} onCopy={copyText} />
      ) : null}
      {subtab === "order-pytest" ? (
        <OrderPytestPanel copiedTag={copiedTag} onCopy={copyText} />
      ) : null}
    </section>
  );
}
