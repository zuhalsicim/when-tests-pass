// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { analyzeSqlRewrite } from "../../wasm/kernel.ts";

export function SqlWitnessPanel({
  copiedTag,
  onCopy,
}: {
  readonly copiedTag: string;
  readonly onCopy: (tag: string, value: string) => Promise<void>;
}) {
  const [sqlInput, setSqlInput] = useState<string>(
    "SELECT cust_id FROM orders WHERE cust_id NOT IN (SELECT cust_id FROM blocked);",
  );
  const sqlReport = analyzeSqlRewrite(sqlInput);

  return (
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
            setSqlInput("SELECT id FROM events WHERE status <> 'archived';");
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
          void onCopy("sql", sqlReport.reproducerSql);
        }}
      >
        {copiedTag === "sql"
          ? "Copied SQL reproducer"
          : "Copy DuckDB / SQLite reproducer"}
      </button>
    </div>
  );
}
