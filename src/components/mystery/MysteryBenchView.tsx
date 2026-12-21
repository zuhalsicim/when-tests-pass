// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { MYSTERY_CASES } from "../../data/cases.ts";
import type { InvariantKernel } from "../../wasm/kernel.ts";
import { CaseInstrument } from "./CaseInstrument.tsx";

export interface MysteryBenchProps {
  readonly kernel: InvariantKernel;
  readonly selectedCaseId: string;
  readonly onSelectCase: (caseId: string) => void;
  readonly onOpenTeams: () => void;
  readonly solvedIds: readonly string[];
  readonly onMarkSolved: (caseId: string) => void;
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
