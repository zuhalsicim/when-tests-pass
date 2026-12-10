// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "../App.tsx";
import {
  analyzeSqlRewrite,
  auditPostgresRlsDdl,
  fallbackKernel,
} from "../wasm/kernel.ts";

describe("Invariant kernel, real WASM binary parity, & diagnostic analyzers", () => {
  it("instantiates public/invariant_kernel.wasm and matches IEEE-754 & Kleene reference outputs", async () => {
    const wasmBytes = readFileSync(
      resolve(process.cwd(), "public", "invariant_kernel.wasm"),
    );
    const { instance } = await WebAssembly.instantiate(wasmBytes, {});
    const exp = instance.exports as Record<
      string,
      (...args: number[]) => number
    >;

    expect(exp["probe_offset_loss_pct"]?.(288.15, 1e-5)).toBe(
      fallbackKernel.probeOffsetLossPct(288.15, 1e-5),
    );
    expect(exp["probe_offset_effective_bits"]?.(288.15, 1e-5)).toBe(0);
    expect(exp["probe_window_variance_rel_err"]?.(-1024, 0.05)).toBeCloseTo(
      fallbackKernel.probeWindowVarianceRelErr(-1024, 0.05),
      5,
    );
    expect(exp["probe_kleene_not_in_witness"]?.(1, 42)).toBe(1);
    expect(exp["probe_ieee_topk_signed_zero_drop"]?.(0)).toBe(1);
    expect(exp["probe_ieee_topk_signed_zero_drop"]?.(1)).toBe(0);
    expect(exp["probe_frechet_interval_gap_bps"]?.(7000, 7000, 2500)).toBe(
      1500,
    );
  });

  it("detects SQL NOT IN NULL witness, LEFT JOIN COUNT(*) unnesting, view RLS bypass, and BYPASSRLS", () => {
    const nullRep = analyzeSqlRewrite(
      "SELECT id FROM a WHERE id NOT IN (SELECT id FROM b)",
    );
    expect(nullRep.sound).toBe(false);

    const countRep = analyzeSqlRewrite(
      "SELECT c.id, COUNT(*) FROM customers c LEFT JOIN orders o ON c.id = o.cust_id GROUP BY c.id",
    );
    expect(countRep.sound).toBe(false);
    expect(countRep.pattern).toBe("left-join-count-star");

    const rlsRep = auditPostgresRlsDdl(
      [
        "CREATE TABLE docs (id uuid, tenant_id uuid);",
        "ALTER TABLE docs ENABLE ROW LEVEL SECURITY;",
        "CREATE VIEW docs_v AS SELECT * FROM docs;",
        "ALTER ROLE reporting_user BYPASSRLS;",
      ].join("\n"),
    );
    expect(rlsRep.safe).toBe(false);
    const codes = new Set(rlsRep.findings.map((f) => f.code));
    expect(codes.has("RLS_NOT_FORCED_FOR_OWNER")).toBe(true);
    expect(codes.has("VIEW_WITHOUT_SECURITY_INVOKER")).toBe(true);
    expect(codes.has("ROLE_BYPASSRLS_GRANTED")).toBe(true);
  });
});

describe("When Tests Pass interactive UI, deep links, & reverse-hiring funnel", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("supports URL deep-linking (?case=...) and opens the R&D team banner after 2 solved cases", async () => {
    window.history.replaceState(
      null,
      "",
      "/?case=datafusion-signed-zero-topk",
    );
    const user = userEvent.setup();
    render(<App />);

    expect(
      screen.getByRole("heading", {
        name: /Case 03: The Order-Dependent Signed Zero/i,
      }),
    ).toBeInTheDocument();

    // Solve Case 03
    await user.selectOptions(
      screen.getByLabelText(/1\. Broken Physical or Formal Invariant/i),
      "inv-partition",
    );
    await user.selectOptions(
      screen.getByLabelText(/2\. Concrete Failure Mechanism/i),
      "mech-totalorder",
    );
    await user.click(screen.getByRole("button", { name: /Verify Deduction/i }));
    expect(screen.getByText(/DEDUCTION VERIFIED/i)).toBeInTheDocument();

    // Click "Next: Case 01" button directly inside the verified box
    await user.click(screen.getByRole("button", { name: /Next: Case 01/i }));
    expect(
      screen.getByRole("heading", {
        name: /Case 01: The Vanishing Fourth Order/i,
      }),
    ).toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText(/1\. Broken Physical or Formal Invariant/i),
      "inv-order",
    );
    await user.selectOptions(
      screen.getByLabelText(/2\. Concrete Failure Mechanism/i),
      "mech-rhs2",
    );
    await user.click(screen.getByRole("button", { name: /Verify Deduction/i }));

    expect(
      screen.getByText(/Bench note opened \(2 cases verified\)/i),
    ).toBeInTheDocument();
  });

  it("renders live diagnostic prober tabs, scorecard, verified LinkedIn/CV links, and out-of-scope filter", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole("button", { name: /2\. Live WASM Diagnostic Bench/i }),
    );
    expect(
      screen.getByRole("heading", { name: /Live Diagnostic Bench/i }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("tab", { name: /3\. PostgreSQL RLS Migration Auditor/i }),
    );
    expect(
      screen.getByText(/TENANT ISOLATION GAP\(S\) DETECTED/i),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /3\. Soundness Scorecard/i }),
    );
    expect(
      screen.getByRole("heading", { name: /Multi-Domain Soundness Scorecard/i }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /4\. For R&D & Engineering Teams/i }),
    );
    expect(
      screen.getByText(
        /I am a computer scientist and software engineer in Germany\. I like problems with elegant solutions/i,
      ),
    ).toBeInTheDocument();

    const linkedInLink = screen.getByRole("link", { name: /^LinkedIn$/i });
    expect(linkedInLink).toHaveAttribute(
      "href",
      "https://www.linkedin.com/in/zuhal-sicim-70908b167",
    );

    await user.selectOptions(
      screen.getByLabelText(/1\. Which technical track describes your team best\?/i),
      "out-of-scope",
    );
    expect(
      screen.getByText(/pass on LLM serving, generic RAG, CRUD SaaS/i),
    ).toBeInTheDocument();
  });
});
