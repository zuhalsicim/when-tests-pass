// Copyright 2026 Zuhal Karadavut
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

export type ActiveTab = "mysteries" | "prober" | "scorecard" | "teams";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{
    readonly outcome: "accepted" | "dismissed";
    readonly platform: string;
  }>;
}

const STORAGE_KEY = "wtp_solved_cases_v1";

function readInitialRoute(): { tab: ActiveTab; caseId: string } {
  const fallbackCase = MYSTERY_CASES[0]?.id ?? "rk4-stage4-order-drop";
  try {
    const params = new URLSearchParams(window.location.search);
    const caseParam = params.get("case");
    const tabParam = params.get("tab");
    const matchedCase = MYSTERY_CASES.find((c) => c.id === caseParam);
    if (
      tabParam === "prober" ||
      tabParam === "scorecard" ||
      tabParam === "teams" ||
      tabParam === "mysteries"
    ) {
      return {
        tab: tabParam,
        caseId: matchedCase?.id ?? fallbackCase,
      };
    }
    if (matchedCase) {
      return { tab: "mysteries", caseId: matchedCase.id };
    }
  } catch {
    // Fallback cleanly in non-browser environments.
  }
  return { tab: "mysteries", caseId: fallbackCase };
}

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
  const [route, setRoute] = useState<{ tab: ActiveTab; caseId: string }>(
    readInitialRoute,
  );
  const [kernel, setKernel] = useState<InvariantKernel>(fallbackKernel);
  const [solvedIds, setSolvedIds] = useState<string[]>(readInitialSolved);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      if ("prompt" in event && typeof event.prompt === "function") {
        event.preventDefault();
        setInstallPrompt(event as BeforeInstallPromptEvent);
      }
    };
    const onInstalled = () => {
      setInstallPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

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

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (route.tab === "mysteries") {
        url.searchParams.delete("tab");
        url.searchParams.set("case", route.caseId);
      } else {
        url.searchParams.set("tab", route.tab);
        url.searchParams.delete("case");
      }
      window.history.replaceState(null, "", url.toString());
    } catch {
      // Ignore history errors in restricted test sandboxes.
    }
  }, [route]);

  const setActiveTab = (tab: ActiveTab) => {
    setRoute((prev) => ({ ...prev, tab }));
  };

  const setSelectedCaseId = (caseId: string) => {
    setRoute({ tab: "mysteries", caseId });
  };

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

  const handleInstallClick = async () => {
    if (!installPrompt) {
      return;
    }
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstallPrompt(null);
      }
    } catch {
      setInstallPrompt(null);
    }
  };

  const cardOpened = solvedIds.length >= 2;
  const activeTab = route.tab;
  const showTeamsTabInNav = cardOpened || activeTab === "teams";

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
          <p className="brand-guide">
            Select a case below, sweep its live WebAssembly probe until the
            invariant breaks, and record both the violated law and root
            mechanism.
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
            {installPrompt ? (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  void handleInstallClick();
                }}
              >
                Install offline app
              </button>
            ) : null}
            <a
              className="btn btn-primary"
              href="https://github.com/zuhalsicim/when-tests-pass"
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: "0.82rem", textDecoration: "none" }}
            >
              Source &amp; Star on GitHub
            </a>
            <a
              className="btn"
              href="https://zuhalsicimkaradavut.com"
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: "0.82rem", textDecoration: "none" }}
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
        {showTeamsTabInNav ? (
          <button
            type="button"
            className={`nav-tab ${activeTab === "teams" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("teams");
            }}
          >
            4. For R&amp;D &amp; Engineering Teams
          </button>
        ) : null}
      </nav>

      {cardOpened && activeTab !== "teams" ? (
        <div
          className="verified-banner"
          role="region"
          aria-label="Team brief note"
        >
          <div style={{ fontSize: "0.9rem" }}>
            <strong>
              Bench note opened ({solvedIds.length} cases verified):
            </strong>{" "}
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
            selectedCaseId={route.caseId}
            onSelectCase={setSelectedCaseId}
            onOpenTeams={() => {
              setActiveTab("teams");
            }}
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
          |{" "}
          <a
            href="https://github.com/zuhalsicim/when-tests-pass"
            target="_blank"
            rel="noreferrer"
          >
            github.com/zuhalsicim/when-tests-pass
          </a>{" "}
          |{" "}
          <a
            href="https://github.com/zuhalsicim/when-tests-pass/issues/new?template=submit_silent_bug.yml"
            target="_blank"
            rel="noreferrer"
          >
            Submit a Silent Bug
          </a>
        </div>
        <div>
          <button
            type="button"
            className="btn"
            style={{ fontSize: "0.8rem" }}
            onClick={() => {
              setActiveTab("teams");
            }}
          >
            About &amp; For R&amp;D Teams
          </button>
        </div>
      </footer>
    </div>
  );
}
