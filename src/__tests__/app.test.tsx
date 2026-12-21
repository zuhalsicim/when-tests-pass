// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "../App.tsx";
import {
  analyzeSqlRewrite,
  auditNumericalCode,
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

    // Binary32 overflow & non-finite parity (never returns NaN)
    expect(exp["probe_offset_loss_pct"]?.(1e40, 1.0)).toBe(100);
    expect(fallbackKernel.probeOffsetLossPct(1e40, 1.0)).toBe(100);
    expect(exp["probe_offset_effective_bits"]?.(1e40, 1.0)).toBe(0);
    expect(fallbackKernel.probeOffsetEffectiveBits(1e40, 1.0)).toBe(0);
    expect(exp["probe_window_variance_rel_err"]?.(-1e20, 1.0)).toBe(100);
    expect(fallbackKernel.probeWindowVarianceRelErr(-1e20, 1.0)).toBe(100);
    expect(fallbackKernel.probeOffsetLossPct(Number.NaN, 1e-5)).toBe(100);
    expect(fallbackKernel.probeOffsetEffectiveBits(Number.POSITIVE_INFINITY, 1e-5)).toBe(0);
    expect(
      fallbackKernel.probeFrechetIntervalGapBps(Number.NaN, 7000, 2500),
    ).toBe(exp["probe_frechet_interval_gap_bps"]?.(Number.NaN, 7000, 2500));
    expect(
      fallbackKernel.probeFrechetIntervalGapBps(Number.NaN, 7000, 2500),
    ).toBe(2500);
  });

  it("distinguishes unsound SQL & JAX patterns from properly guarded queries without false positives", () => {
    expect(
      analyzeSqlRewrite("SELECT id FROM a WHERE id NOT IN (SELECT id FROM b)")
        .sound,
    ).toBe(false);
    expect(
      analyzeSqlRewrite("SELECT id FROM a WHERE id NOT IN (10, 20)").sound,
    ).toBe(true);
    expect(
      analyzeSqlRewrite(
        "SELECT id FROM a WHERE id NOT IN (SELECT id FROM b WHERE id IS NOT NULL)",
      ).sound,
    ).toBe(true);
    expect(
      analyzeSqlRewrite(
        "SELECT id FROM events WHERE status <> 'archived' AND status IS NOT NULL",
      ).sound,
    ).toBe(true);

    const countRep = analyzeSqlRewrite(
      "SELECT c.id, COUNT(*) FROM customers c LEFT JOIN orders o ON c.id = o.cust_id GROUP BY c.id",
    );
    expect(countRep.sound).toBe(false);
    expect(countRep.pattern).toBe("left-join-count-star");
    expect(
      analyzeSqlRewrite(
        "SELECT c.id, COUNT(o.cust_id) FROM customers c LEFT JOIN orders o ON c.id = o.cust_id GROUP BY c.id",
      ).sound,
    ).toBe(true);

    const codeRep = auditNumericalCode(
      "v = jnp.mean(x * x) - jnp.mean(x) ** 2\nn = jnp.linalg.norm(r_xyz, axis=0)",
    );
    expect(codeRep.safe).toBe(false);
    const codeFindings = new Set(codeRep.findings.map((f) => f.code));
    expect(codeFindings.has("SINGLE_PASS_VARIANCE_CANCELLATION")).toBe(true);
    expect(codeFindings.has("UNSAFE_NORM_ZERO_GRADIENT")).toBe(true);
    expect(codeFindings.has("LEADING_BATCH_AXIS_COLLAPSE")).toBe(true);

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

    // Balanced NOT IN and comment-stripping regression checks
    expect(
      analyzeSqlRewrite(
        "SELECT id FROM orders WHERE (id NOT IN (SELECT cust_id FROM blocked)) AND (id IS NOT NULL)",
      ).sound,
    ).toBe(false);
    expect(
      analyzeSqlRewrite(
        "SELECT id FROM orders WHERE id NOT IN (10, 20) AND status IN ('open', 'paid')",
      ).sound,
    ).toBe(true);
    expect(
      auditNumericalCode(
        "n = jnp.linalg.norm(r_xyz)  # TODO: add safe_norm eps = 1e-8",
      ).safe,
    ).toBe(false);
    const quotedRls = auditPostgresRlsDdl(
      [
        'CREATE UNLOGGED TABLE "app"."clinical-notes" (id uuid, tenant_id uuid);',
        'ALTER TABLE "app"."clinical-notes" ENABLE ROW LEVEL SECURITY;',
        '-- TODO: ALTER TABLE "app"."clinical-notes" FORCE ROW LEVEL SECURITY;',
      ].join("\n"),
    );
    expect(quotedRls.safe).toBe(false);
    expect(quotedRls.hardenedDdl).toContain(
      "CREATE POLICY clinical_notes_tenant_isolation",
    );
  });
});

describe("When Tests Pass interactive UI, reward-gated nav, & CTO shortcut", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("keeps the top nav purely technical on cold load and reveals Tab 4 + banner after 2 solved cases", async () => {
    window.history.replaceState(
      null,
      "",
      "/?case=datafusion-signed-zero-topk",
    );
    const user = userEvent.setup();
    render(<App />);

    // Cold load: Tab 4 is not cluttering the top nav, keeping Show HN visits pure technical
    expect(
      screen.queryByRole("button", {
        name: /4\. For R&D & Engineering Teams/i,
      }),
    ).not.toBeInTheDocument();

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
    expect(
      screen.getByRole("button", { name: /Share Score \(1\/8\)/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Copy Snippet/i }),
    ).toBeInTheDocument();

    // Advance to Case 01 and solve it
    await user.click(screen.getByRole("button", { name: /Next: Case 01/i }));
    await user.selectOptions(
      screen.getByLabelText(/1\. Broken Physical or Formal Invariant/i),
      "inv-order",
    );
    await user.selectOptions(
      screen.getByLabelText(/2\. Concrete Failure Mechanism/i),
      "mech-rhs2",
    );
    await user.click(screen.getByRole("button", { name: /Verify Deduction/i }));

    // Reward-revealed Tab 4 and banner now appear
    expect(
      screen.getByText(/Bench note opened \(2 cases verified\)/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: /4\. For R&D & Engineering Teams/i,
      }),
    ).toBeInTheDocument();
  });

  it("renders Python/JAX scanner, RLS auditor, scorecard, and quiet footer CTO shortcut", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole("button", { name: /2\. Live WASM Diagnostic Bench/i }),
    );
    await user.click(
      screen.getByRole("tab", {
        name: /2\. Python \/ JAX \/ PyTorch Code Scanner/i,
      }),
    );
    expect(
      screen.getByText(/SILENT NUMERICAL \/ AUTODIFF TRAP\(S\) DETECTED/i),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("tab", { name: /4\. PostgreSQL RLS Migration Auditor/i }),
    );
    expect(
      screen.getByText(/TENANT ISOLATION GAP\(S\) DETECTED/i),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("tab", {
        name: /5\. Step-Halving Order & pytest Plugin/i,
      }),
    );
    expect(screen.getByText(/SILENT ORDER DROP/i)).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: /Classical 4th-Order RK4 \(rhs3 in Stage 4\)/i,
      }),
    );
    expect(screen.getByText(/ORDER VERIFIED/i)).toBeInTheDocument();

    // Busy CTO clicks quiet footer button even at 0/8 solved
    await user.click(
      screen.getByRole("button", { name: /About & For R&D Teams/i }),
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

  it("keeps offline install button hidden until beforeinstallprompt fires", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(
      screen.queryByRole("button", { name: /Install offline app/i }),
    ).not.toBeInTheDocument();

    let prompted = false;
    const evt = new Event("beforeinstallprompt");
    Object.defineProperty(evt, "prompt", {
      value: () => {
        prompted = true;
        return Promise.resolve();
      },
    });
    Object.defineProperty(evt, "userChoice", {
      value: Promise.resolve({ outcome: "accepted" as const, platform: "web" }),
    });
    window.dispatchEvent(evt);

    const installBtn = await screen.findByRole("button", {
      name: /Install offline app/i,
    });
    await user.click(installBtn);
    expect(prompted).toBe(true);
  });
});
