// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  auditNumericalCode,
  auditPostgresRlsDdl,
} from "../wasm/codeAndRlsAnalyzers.ts";
import { fallbackKernel } from "../wasm/fallback.ts";
import * as kernelBarrel from "../wasm/kernel.ts";
import { loadWasmKernel } from "../wasm/loader.ts";
import { analyzeSqlRewrite, stripSqlComments } from "../wasm/sqlAnalyzer.ts";

describe("Modular WASM kernel, IEEE-754 fallback parity, and diagnostic analyzers", () => {
  it("preserves 100% backwards-compatible exports from src/wasm/kernel.ts", () => {
    expect(kernelBarrel.fallbackKernel).toBe(fallbackKernel);
    expect(kernelBarrel.loadWasmKernel).toBe(loadWasmKernel);
    expect(kernelBarrel.analyzeSqlRewrite).toBe(analyzeSqlRewrite);
    expect(kernelBarrel.auditNumericalCode).toBe(auditNumericalCode);
    expect(kernelBarrel.auditPostgresRlsDdl).toBe(auditPostgresRlsDdl);
  });

  it("instantiates public/invariant_kernel.wasm and matches IEEE-754 and Kleene reference outputs", async () => {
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

    expect(exp["probe_offset_loss_pct"]?.(1e40, 1.0)).toBe(100);
    expect(fallbackKernel.probeOffsetLossPct(1e40, 1.0)).toBe(100);
    expect(exp["probe_offset_effective_bits"]?.(1e40, 1.0)).toBe(0);
    expect(fallbackKernel.probeOffsetEffectiveBits(1e40, 1.0)).toBe(0);
    expect(exp["probe_window_variance_rel_err"]?.(-1e20, 1.0)).toBe(100);
    expect(fallbackKernel.probeWindowVarianceRelErr(-1e20, 1.0)).toBe(100);
    expect(fallbackKernel.probeOffsetLossPct(Number.NaN, 1e-5)).toBe(100);
    expect(
      fallbackKernel.probeOffsetEffectiveBits(Number.POSITIVE_INFINITY, 1e-5),
    ).toBe(0);
    expect(
      fallbackKernel.probeFrechetIntervalGapBps(Number.NaN, 7000, 2500),
    ).toBe(exp["probe_frechet_interval_gap_bps"]?.(Number.NaN, 7000, 2500));
    expect(
      fallbackKernel.probeFrechetIntervalGapBps(Number.NaN, 7000, 2500),
    ).toBe(2500);
  });

  it("distinguishes unsound SQL, JAX, and PostgreSQL RLS patterns from guarded inputs", () => {
    expect(stripSqlComments("SELECT '--kept' /* dropped */ -- tail\n1")).toContain(
      "'--kept'",
    );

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
