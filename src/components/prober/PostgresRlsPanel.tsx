// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { auditPostgresRlsDdl } from "../../wasm/kernel.ts";

const DEFAULT_DDL_INPUT = [
  "CREATE TABLE clinical_documents (",
  "  id uuid PRIMARY KEY,",
  "  tenant_id uuid NOT NULL,",
  "  payload jsonb NOT NULL",
  ");",
  "ALTER TABLE clinical_documents ENABLE ROW LEVEL SECURITY;",
  "CREATE POLICY doc_isolation ON clinical_documents",
  "  FOR SELECT",
  "  USING (tenant_id = current_setting('app.tenant_id')::uuid);",
].join("\n");

export function PostgresRlsPanel({
  copiedTag,
  onCopy,
}: {
  readonly copiedTag: string;
  readonly onCopy: (tag: string, value: string) => Promise<void>;
}) {
  const [ddlInput, setDdlInput] = useState<string>(DEFAULT_DDL_INPUT);
  const rlsReport = auditPostgresRlsDdl(ddlInput);

  return (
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
              void onCopy("rls", rlsReport.hardenedDdl);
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
  );
}
