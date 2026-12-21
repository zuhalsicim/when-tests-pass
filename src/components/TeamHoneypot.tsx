// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0
import { useState, type SyntheticEvent } from "react";

interface TeamHoneypotProps {
  readonly solvedCount: number;
  readonly totalCount: number;
}

type DomainChoice =
  | "sciml"
  | "compbio"
  | "imaging"
  | "formal-db"
  | "security-civic"
  | "out-of-scope";

const DOMAIN_LABELS: Record<DomainChoice, string> = {
  sciml: "AI for Science & Scientific ML (PDE/ODE solvers, physics surrogates, climate, fusion, materials, simulation)",
  compbio: "Computational Biology & Programmable Medicine (molecular/protein modeling, genomics, biomedical ML)",
  imaging: "Computational Imaging, Optics & Physically Based Visual Systems (inverse problems, CT/MRI, scientific optics, 3D/rendering)",
  "formal-db": "Formal-Grounding, Database Internals & Neuro-Symbolic Verification (Lean 4, Rust engines, query planners, schema grounding)",
  "security-civic": "Public-Interest, Health-Tech & Security-by-Design Architecture (small engineering-led civic or clinical systems)",
  "out-of-scope": "Other: LLM inference serving / generic RAG chatbots / standard SaaS CRUD / body-leasing consulting",
};

// Exact Verbatim Public Bio required by canon.
const VERBATIM_PUBLIC_BIO =
  "I am a computer scientist and software engineer in Germany. I like problems with elegant solutions, and I have always liked physics, science, and formal reasoning. I want my work to actually matter for people. When I am not working, I spend time with cinema, art, and good deduction puzzles. I care a lot about working with kind, thoughtful people who respect good ideas and take the work seriously.";

const CANON_CLOSING_LINE =
  "If this fits what you are building, I would be glad to talk.";

export function TeamHoneypot({ solvedCount, totalCount }: TeamHoneypotProps) {
  const [domain, setDomain] = useState<DomainChoice>("sciml");
  const [senderName, setSenderName] = useState<string>("");
  const [teamName, setTeamName] = useState<string>("");
  const [replyEmail, setReplyEmail] = useState<string>("");
  const [contractModel, setContractModel] = useState<string>(
    "German legal entity (GmbH / AG / SE) permanent employment",
  );
  const [problemNote, setProblemNote] = useState<string>("");
  const [botTrap, setBotTrap] = useState<string>("");
  const [submitStatus, setSubmitStatus] = useState<
    "idle" | "sending" | "sent" | "copied" | "fallback"
  >("idle");
  const [statusDetail, setStatusDetail] = useState<string>("");

  const endpointRaw: unknown = import.meta.env["VITE_PITCH_ENDPOINT"];
  const pitchEndpoint =
    typeof endpointRaw === "string" ? endpointRaw.trim() : "";

  const isOutOfScope = domain === "out-of-scope";

  const formattedBrief = [
    `Domain track: ${DOMAIN_LABELS[domain]}`,
    `From: ${senderName || "(name)"} (${teamName || "team"})`,
    `Reply email: ${replyEmail || "(email)"}`,
    `Employment setup in Germany: ${contractModel}`,
    `Solved bench cases: ${String(solvedCount)}/${String(totalCount)}`,
    "",
    "Hard problem or role overview:",
    problemNote || "(describe the mechanism, solver, query engine, or system you are building)",
  ].join("\n");

  const mailtoHref = `mailto:sicimzuhal@gmail.com?subject=${encodeURIComponent(
    `[When Tests Pass] ${teamName ? `${teamName}: ` : ""}${DOMAIN_LABELS[domain].split(" (")[0] ?? "Engineering Team"}`,
  )}&body=${encodeURIComponent(formattedBrief)}`;

  const handleSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (botTrap.trim() !== "" || isOutOfScope) {
      return;
    }

    if (!pitchEndpoint) {
      window.location.href = mailtoHref;
      setSubmitStatus("fallback");
      setStatusDetail(
        "Opened your email client with the structured brief pre-filled to sicimzuhal@gmail.com.",
      );
      return;
    }

    setSubmitStatus("sending");
    try {
      const res = await fetch(pitchEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          senderName,
          teamName,
          replyEmail,
          domain: DOMAIN_LABELS[domain],
          contractModel,
          problemNote,
          solvedCount,
          company_fax: botTrap,
        }),
      });
      if (res.ok) {
        setSubmitStatus("sent");
        setStatusDetail("Delivered directly to Zuhal's engineering inbox.");
      } else {
        setSubmitStatus("fallback");
        setStatusDetail(
          "Endpoint returned a non-200 response. Use the 1-click email or copy button below so your note arrives immediately.",
        );
      }
    } catch {
      setSubmitStatus("fallback");
      setStatusDetail(
        "Network blocked the direct POST. Use the 1-click email or copy button below.",
      );
    }
  };

  const handleCopyBrief = async () => {
    try {
      await navigator.clipboard.writeText(formattedBrief);
      setSubmitStatus("copied");
      setStatusDetail(
        "Copied structured brief to clipboard (send anytime to sicimzuhal@gmail.com).",
      );
    } catch {
      setSubmitStatus("fallback");
    }
  };

  return (
    <section className="panel" aria-labelledby="teams-heading">
      <div className="panel-header">
        <div>
          <span className="badge badge-amber">
            About the Author &amp; 2027 Team Fit
          </span>
          <h2 id="teams-heading" className="panel-title">
            Built by Zuhal Karadavut
          </h2>
        </div>
        <span className="badge badge-green">
          Deductions verified: {solvedCount} / {totalCount}
        </span>
      </div>

      <blockquote className="bio-quote">{VERBATIM_PUBLIC_BIO}</blockquote>

      <div className="two-col" style={{ marginBottom: "1.3rem" }}>
        <div className="ci-box">
          <div className="ci-box-label">Problems &amp; Teams That Fit Well</div>
          <ul className="clean-list">
            <li>
              <strong>Five priority tracks:</strong> AI for Science &amp;
              SciML, Computational Biology, Computational Imaging &amp; Optics,
              Formal Verification &amp; Database Internals, and Public-Interest
              Security-by-Design.
            </li>
            <li>
              <strong>Production &amp; upstream baseline:</strong> Full-time
              production Python, FastAPI, PostgreSQL, and Linux/Kubernetes
              engineering paired with merged upstream work across SciPy,
              PhiFlow, Raytrax, PyOpenCL, ECMWF earthkit, InstaDeep e3j, and
              ClickHouse MCP, plus safe Rust and constructive Lean 4 proofs.
            </li>
            <li>
              <strong>How I like to work:</strong> Small, low-ego teams with
              clear goals and honest constraints (<em>Auftragstaktik</em>),
              protected deep-work stretches, and decisions settled by
              reproducible experiments and evidence.
            </li>
          </ul>
        </div>

        <div className="ci-box">
          <div className="ci-box-label">Logistics &amp; Clear Boundaries</div>
          <ul className="clean-list">
            <li>
              <strong>Location &amp; contract setup:</strong> Based in Germany
              (Hesse; C2 German, fluent English). Requires permanent employment
              on German payroll via a{" "}
              <strong>German legal entity (GmbH / AG / SE)</strong> or a
              compliant <strong>German Employer of Record (EOR)</strong> so
              residence-permit continuity stays uninterrupted. Remote in Germany
              preferred; hybrid or relocation within Germany considered for
              strong-fit scientific or systems teams.
            </li>
            <li>
              <strong>Target window:</strong> Planning ahead for{" "}
              <strong>01.01.2027</strong> (open to an early technical
              conversation if the problem fit is strong).
            </li>
            <li>
              <strong>Politely out of scope:</strong> LLM inference / GPU model
              serving MLOps, generic RAG wrappers, ad-tech / finance / generic
              SaaS CRUD, body-leasing consulting, and B2B freelance contracts.
            </li>
          </ul>
        </div>
      </div>

      <div className="btn-row" style={{ marginBottom: "1.35rem" }}>
        <a
          className="btn"
          href="https://zuhalsicimkaradavut.com"
          target="_blank"
          rel="noreferrer"
        >
          Portfolio (zuhalsicimkaradavut.com)
        </a>
        <a
          className="btn"
          href="https://zuhalsicimkaradavut.com/Zuhal_Karadavut_CV.pdf"
          target="_blank"
          rel="noreferrer"
        >
          CV (EN, PDF)
        </a>
        <a
          className="btn"
          href="https://zuhalsicimkaradavut.com/Zuhal_Karadavut_Lebenslauf.pdf"
          target="_blank"
          rel="noreferrer"
        >
          Lebenslauf (DE, PDF)
        </a>
        <a
          className="btn"
          href="https://github.com/zuhalsicim"
          target="_blank"
          rel="noreferrer"
        >
          GitHub (@zuhalsicim)
        </a>
        <a
          className="btn"
          href="https://orcid.org/0009-0008-0228-3282"
          target="_blank"
          rel="noreferrer"
        >
          ORCID
        </a>
        <a
          className="btn"
          href="https://www.linkedin.com/in/zuhal-sicim-70908b167"
          target="_blank"
          rel="noreferrer"
        >
          LinkedIn
        </a>
        <a
          className="btn"
          href="https://www.xing.com/profile/Zuhal_Karadavut"
          target="_blank"
          rel="noreferrer"
        >
          XING
        </a>
        <a
          className="btn"
          href="https://bsky.app/profile/did:plc:coo2sbjk23pqqift2ujo5lqh"
          target="_blank"
          rel="noreferrer"
        >
          Bluesky
        </a>
      </div>

      <div className="instrument-box">
        <p className="instrument-title">
          Send a Hard Engineering Problem or Role Brief
        </p>
        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="field-group" style={{ marginBottom: "0.85rem" }}>
            <label htmlFor="pitch-domain-select">
              1. Which technical track describes your team best?
            </label>
            <select
              id="pitch-domain-select"
              className="select-input"
              value={domain}
              onChange={(e) => {
                setDomain(e.target.value as DomainChoice);
              }}
            >
              {(Object.keys(DOMAIN_LABELS) as DomainChoice[]).map((key) => (
                <option key={key} value={key}>
                  {DOMAIN_LABELS[key]}
                </option>
              ))}
            </select>
          </div>

          {isOutOfScope ? (
            <div className="verdict-box verdict-retry" role="status">
              Thank you for checking first. I focus exclusively on scientific
              computing, computational biology, imaging/inverse problems, formal
              and database systems, and mission-driven security architecture on
              permanent German payroll, so I pass on LLM serving, generic RAG,
              CRUD SaaS, and consulting roles to save both sides time.
            </div>
          ) : (
            <>
              <div className="deduction-grid">
                <div className="field-group">
                  <label htmlFor="pitch-name">Your Name &amp; Role</label>
                  <input
                    id="pitch-name"
                    className="text-input"
                    type="text"
                    required
                    placeholder="Dr. Ada Lovelace, Head of Simulation"
                    value={senderName}
                    onChange={(e) => {
                      setSenderName(e.target.value);
                    }}
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="pitch-team">Team or Organization</label>
                  <input
                    id="pitch-team"
                    className="text-input"
                    type="text"
                    required
                    placeholder="Company or R&D group"
                    value={teamName}
                    onChange={(e) => {
                      setTeamName(e.target.value);
                    }}
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="pitch-email">Reply Email</label>
                  <input
                    id="pitch-email"
                    className="text-input"
                    type="email"
                    required
                    placeholder="you@company.org"
                    value={replyEmail}
                    onChange={(e) => {
                      setReplyEmail(e.target.value);
                    }}
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="pitch-contract">German Payroll Setup</label>
                  <select
                    id="pitch-contract"
                    className="select-input"
                    value={contractModel}
                    onChange={(e) => {
                      setContractModel(e.target.value);
                    }}
                  >
                    <option value="German legal entity (GmbH / AG / SE) permanent employment">
                      German legal entity (GmbH / AG / SE)
                    </option>
                    <option value="Compliant German Employer of Record (EOR) permanent contract">
                      Compliant German Employer of Record (EOR)
                    </option>
                    <option value="Exploring German entity / EOR setup">
                      Exploring German entity / EOR setup
                    </option>
                  </select>
                </div>
              </div>

              <div className="sr-honeypot" aria-hidden="true">
                <label htmlFor="pitch-company-fax">Leave blank</label>
                <input
                  id="pitch-company-fax"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={botTrap}
                  onChange={(e) => {
                    setBotTrap(e.target.value);
                  }}
                />
              </div>

              <div className="field-group" style={{ marginBottom: "0.9rem" }}>
                <label htmlFor="pitch-problem">
                  2. What mechanism, solver, engine, or failure mode is your
                  team working on?
                </label>
                <textarea
                  id="pitch-problem"
                  className="textarea-input"
                  required
                  placeholder="Share a short note on the technical problem, repository, or role link."
                  value={problemNote}
                  onChange={(e) => {
                    setProblemNote(e.target.value);
                  }}
                />
              </div>

              <p
                style={{
                  margin: "0 0 0.85rem",
                  fontSize: "0.9rem",
                  color: "var(--text)",
                }}
              >
                {CANON_CLOSING_LINE}
              </p>

              <div className="btn-row">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitStatus === "sending"}
                >
                  {pitchEndpoint
                    ? submitStatus === "sending"
                      ? "Sending..."
                      : "Send Direct Note"
                    : "Open Pre-Filled Email"}
                </button>
                <a className="btn" href={mailtoHref}>
                  Email sicimzuhal@gmail.com
                </a>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    void handleCopyBrief();
                  }}
                >
                  Copy Structured Brief
                </button>
              </div>

              {statusDetail ? (
                <div
                  className="verdict-box verdict-solved"
                  role="status"
                  style={{ marginTop: "0.85rem" }}
                >
                  {statusDetail}
                </div>
              ) : null}
            </>
          )}
        </form>
      </div>
    </section>
  );
}
