// SPDX-License-Identifier: Apache-2.0
import { useEffect, useState } from "react";
import { LiveProber } from "./components/LiveProber.tsx";
import { MysteryBench } from "./components/MysteryBench.tsx";
import { Scorecard } from "./components/Scorecard.tsx";
import { TeamHoneypot } from "./components/TeamHoneypot.tsx";
import { MYSTERY_CASES } from "./data/cases.ts";
import {
  fallbackKernel,
  loadWasmKernel,
  type InvariantKernel,
} from "./wasm/kernel.ts";

type ActiveTab = "mysteries" | "prober" | "scorecard" | "teams";

const STORAGE_KEY = "wtp_solved_cases_v1";

function readInitialSolved(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const validIds = new Set(MYSTERY_CASES.map((c) => c.id));
    return parsed.filter(
      (item): item is string => typeof item === "string" && validIds.has(item),
    );
  } catch {
    return [];
  }
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("mysteries");
  const [kernel, setKernel] = useState<InvariantKernel>(fallbackKernel);
  const [solvedIds, setSolvedIds] = useState<string[]>(readInitialSolved);

  useEffect(() => {
    let cancelled = false;
    void loadWasmKernel().then((loaded) => {
      if (!cancelled) {
        setKernel(loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleMarkSolved = (caseId: string) => {
    setSolvedIds((prev) => {
      if (prev.includes(caseId)) {
        return prev;
      }
      const next = [...prev, caseId];
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors in private browsing.
      }
      return next;
    });
  };

  const cardOpened = solvedIds.length >= 2;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <div className="brand-eyebrow">
            <span className="status-dot" aria-hidden="true" />
            <span>Open-Source Invariant Laboratory</span>
          </div>
          <h1 className="brand-title">When Tests Pass</h1>
          <p className="brand-subtitle">
            Eight interactive deduction mysteries from real scientific solvers,
            query engines, medical-imaging pipelines, and multi-tenant databases
            where CI stayed green while core invariants broke.
          </p>
        </div>

        <div className="topbar-meta">
          <div className="pill-row">
            <span className="badge badge-green">
              Verified: {solvedIds.length} / {MYSTERY_CASES.length}
            </span>
            <span className="badge">
              Engine: {kernel.source === "wasm" ? "Rust WASM" : "IEEE-754"}
            </span>
          </div>
          <div className="pill-row">
            <a
              href="https://github.com/zuhalsicim/when-tests-pass"
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: "0.82rem" }}
            >
              GitHub Repository
            </a>
            <span style={{ color: "var(--text-dim)" }}>|</span>
            <a
              href="https://zuhalsicimkaradavut.com"
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: "0.82rem" }}
            >
              Zuhal Karadavut
            </a>
          </div>
        </div>
      </header>

      <nav className="nav-tabs" aria-label="Primary sections">
        <button
          type="button"
          className={`nav-tab ${activeTab === "mysteries" ? "active" : ""}`}
          onClick={() => {
            setActiveTab("mysteries");
          }}
        >
          1. Deduction Mysteries ({solvedIds.length}/{MYSTERY_CASES.length})
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "prober" ? "active" : ""}`}
          onClick={() => {
            setActiveTab("prober");
          }}
        >
          2. Live WASM Diagnostic Bench
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "scorecard" ? "active" : ""}`}
          onClick={() => {
            setActiveTab("scorecard");
          }}
        >
          3. Soundness Scorecard
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "teams" ? "active" : ""}`}
          onClick={() => {
            setActiveTab("teams");
          }}
        >
          {cardOpened
            ? "4. For R&D & Engineering Teams (Ready)"
            : "4. For R&D & Engineering Teams"}
        </button>
      </nav>

      {cardOpened && activeTab !== "teams" ? (
        <div className="verified-banner" role="region" aria-label="Team brief note">
          <div style={{ fontSize: "0.9rem" }}>
            <strong>Bench note opened ({solvedIds.length} cases verified):</strong>{" "}
            Hiring for a scientific computing, formal verification, database,
            comp-bio, imaging, or security-by-design team in Germany?
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setActiveTab("teams");
            }}
          >
            Open R&amp;D Team Brief
          </button>
        </div>
      ) : null}

      <main>
        {activeTab === "mysteries" ? (
          <MysteryBench
            kernel={kernel}
            solvedIds={solvedIds}
            onMarkSolved={handleMarkSolved}
          />
        ) : null}
        {activeTab === "prober" ? <LiveProber kernel={kernel} /> : null}
        {activeTab === "scorecard" ? <Scorecard /> : null}
        {activeTab === "teams" ? (
          <TeamHoneypot
            solvedCount={solvedIds.length}
            totalCount={MYSTERY_CASES.length}
          />
        ) : null}
      </main>

      <footer className="footer-bar">
        <div>
          Apache-2.0 License | Built by{" "}
          <a
            href="https://zuhalsicimkaradavut.com"
            target="_blank"
            rel="noreferrer"
          >
            Zuhal Karadavut
          </a>{" "}
          (safe Rust + WebAssembly + Python 3.12 CLI)
        </div>
        <div>
          <button
            type="button"
            className="btn"
            style={{ padding: "0.3rem 0.7rem", fontSize: "0.78rem" }}
            onClick={() => {
              setActiveTab("teams");
            }}
          >
            For R&amp;D Leads &amp; CTOs
          </button>
        </div>
      </footer>
    </div>
  );
}
