// SPDX-License-Identifier: Apache-2.0
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "../App.tsx";
import {
  analyzeSqlRewrite,
  auditPostgresRlsDdl,
  fallbackKernel,
} from "../wasm/kernel.ts";

describe("Invariant kernel & diagnostic analyzers", () => {
  it("detects binary32 offset loss and CT window variance cancellation", () => {
    expect(fallbackKernel.probeOffsetLossPct(288.15, 1e-5)).toBe(100);
    expect(fallbackKernel.probeOffsetEffectiveBits(288.15, 1e-5)).toBe(0);
    expect(fallbackKernel.probeOffsetLossPct(0.05, 1e-5)).toBeLessThan(0.05);
    expect(fallbackKernel.probeWindowVarianceRelErr(-1024, 0.05)).toBeGreaterThan(
      50,
    );
  });

  it("detects SQL NOT IN NULL witness, signed-zero batch drop, and missing FORCE RLS", () => {
    expect(fallbackKernel.probeKleeneNotInWitness(1, 42)).toBe(1);
    expect(fallbackKernel.probeIeeeTopkSignedZeroDrop(0)).toBe(1);
    expect(fallbackKernel.probeIeeeTopkSignedZeroDrop(1)).toBe(0);
    expect(fallbackKernel.probeFrechetIntervalGapBps(7000, 7000, 2500)).toBe(
      1500,
    );

    const sqlRep = analyzeSqlRewrite(
      "SELECT id FROM a WHERE id NOT IN (SELECT id FROM b)",
    );
    expect(sqlRep.sound).toBe(false);

    const rlsRep = auditPostgresRlsDdl(
      "CREATE TABLE docs (id uuid, tenant_id uuid); ALTER TABLE docs ENABLE ROW LEVEL SECURITY;",
    );
    expect(rlsRep.safe).toBe(false);
    expect(
      rlsRep.findings.some((f) => f.code === "RLS_NOT_FORCED_FOR_OWNER"),
    ).toBe(true);
  });
});

describe("When Tests Pass interactive UI & reverse-hiring funnel", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("verifies a two-part mystery deduction and opens the R&D team banner after 2 cases", async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(
      screen.getByRole("heading", {
        name: /Case 01: The Vanishing Fourth Order/i,
      }),
    ).toBeInTheDocument();

    // Solve Case 01
    await user.selectOptions(
      screen.getByLabelText(/1\. Broken Physical or Formal Invariant/i),
      "inv-order",
    );
    await user.selectOptions(
      screen.getByLabelText(/2\. Concrete Failure Mechanism/i),
      "mech-rhs2",
    );
    await user.click(screen.getByRole("button", { name: /Verify Deduction/i }));
    expect(screen.getByText(/DEDUCTION VERIFIED/i)).toBeInTheDocument();

    // Switch to Case 02 and solve it to trigger the 2-case team banner
    await user.click(
      screen.getByRole("button", {
        name: /Case 02.*The Frozen Tendency/i,
      }),
    );
    await user.selectOptions(
      screen.getByLabelText(/1\. Broken Physical or Formal Invariant/i),
      "inv-tendency",
    );
    await user.selectOptions(
      screen.getByLabelText(/2\. Concrete Failure Mechanism/i),
      "mech-ulp",
    );
    await user.click(screen.getByRole("button", { name: /Verify Deduction/i }));

    expect(
      screen.getByText(/Bench note opened \(2 cases verified\)/i),
    ).toBeInTheDocument();
  });

  it("renders live diagnostic prober tabs, scorecard filter, and verbatim bio + out-of-scope filter", async () => {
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
    expect(
      screen.getByText(
        /If this fits what you are building, I would be glad to talk\./i,
      ),
    ).toBeInTheDocument();

    // Polite deflection when out-of-scope role track is selected
    await user.selectOptions(
      screen.getByLabelText(/1\. Which technical track describes your team best\?/i),
      "out-of-scope",
    );
    expect(
      screen.getByText(/pass on LLM serving, generic RAG, CRUD SaaS/i),
    ).toBeInTheDocument();
  });
});
