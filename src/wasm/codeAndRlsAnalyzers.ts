// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import { stripSqlComments } from "./sqlAnalyzer.ts";
import type {
  NumericalCodeAuditResult,
  NumericalCodeFinding,
  RlsAuditFinding,
  RlsAuditResult,
} from "./types.ts";

function stripPythonComments(source: string): string {
  return source
    .split(/\r?\n/)
    .map((line) => {
      let quote: string | null = null;
      let idx = 0;
      while (idx < line.length) {
        const ch = line[idx] ?? "";
        if (quote !== null) {
          if (ch === "\\") {
            idx += 2;
            continue;
          }
          if (ch === quote) {
            quote = null;
          }
          idx += 1;
          continue;
        }
        if (ch === "'" || ch === '"') {
          quote = ch;
          idx += 1;
          continue;
        }
        if (ch === "#") {
          return line.slice(0, idx);
        }
        idx += 1;
      }
      return line;
    })
    .join("\n");
}

export function auditNumericalCode(source: string): NumericalCodeAuditResult {
  const stripped = stripPythonComments(source);
  const compact = stripped.replace(/\s+/g, "");
  const lower = stripped.toLowerCase();
  const findings: NumericalCodeFinding[] = [];

  if (
    /mean\([^)]*\*[^)]*\)-.*mean\(/i.test(compact) ||
    /mean\([^)]*\*\*2\)-/i.test(compact) ||
    (lower.includes("sum_sq") && compact.toLowerCase().includes("-mean"))
  ) {
    findings.push({
      code: "SINGLE_PASS_VARIANCE_CANCELLATION",
      severity: "critical",
      detail:
        "Single-pass E[X^2] - E[X]^2 loses significance on shifted offsets (such as -1024 HU CT windows in float32); subtract the window mean before squaring.",
    });
  }

  const hasRawNorm =
    /(?:linalg\.norm|torch\.norm|sqrt\([^)]*(?:sum|\*\*2))/i.test(stripped);
  const hasSafeGuard = ["eps", "1e-", "where(", "safe_norm", "clamp"].some(
    (tok) => lower.includes(tok),
  );
  if (hasRawNorm && !hasSafeGuard) {
    findings.push({
      code: "UNSAFE_NORM_ZERO_GRADIENT",
      severity: "high",
      detail:
        "Euclidean norm sqrt(sum(r**2)) yields 0/0 = NaN JVP and VJP autodiff gradients at r = 0; guard zero vectors with jnp.where(r2 > 0, jnp.sqrt(jnp.where(r2 > 0, r2, 1.0)), 0.0).",
    });
  }

  if (
    /\blog\(\s*1(?:\.0)?\s*\+/.test(stripped) ||
    /\bexp\([^)]+\)\s*-\s*1(?:\.0)?\b/.test(stripped)
  ) {
    findings.push({
      code: "SMALL_ARG_LOG1P_EXPM1_LOSS",
      severity: "medium",
      detail:
        "Evaluating log(1 + x) or exp(x) - 1 directly cancels mantissa bits when |x| << 1; replace with log1p(x) and expm1(x).",
    });
  }

  if (
    /\b(?:axis|dim)\s*=\s*0\b/.test(stripped) &&
    ["norm", "xyz", "coord", "harm", "pos", "vec"].some((tok) =>
      lower.includes(tok),
    )
  ) {
    findings.push({
      code: "LEADING_BATCH_AXIS_COLLAPSE",
      severity: "high",
      detail:
        "Reducing spatial vectors along axis=0 or dim=0 passes on 1D (3,) test vectors and silently mixes samples on batched (B, N, 3) inputs; reduce over axis=-1.",
    });
  }

  if (
    ["float16", "bfloat16", "float32"].some((tok) => lower.includes(tok)) &&
    (lower.includes("dt *") ||
      compact.toLowerCase().includes("dt*") ||
      stripped.includes("+="))
  ) {
    findings.push({
      code: "LOW_PRECISION_STATE_ACCUMULATOR",
      severity: "high",
      detail:
        "Stepping u + dt * rhs directly in float16/bfloat16/float32 drops small tendencies when |u| >> |dt * rhs|; store perturbations around a reference state or accumulate in float64.",
    });
  }

  const recommendedFix = [
    "# Invariant-preserving JAX / NumPy / PyTorch patterns:",
    "centered = x - jnp.mean(x, axis=-1, keepdims=True)",
    "var_x = jnp.mean(centered * centered, axis=-1)",
    "r2 = jnp.sum(r_xyz * r_xyz, axis=-1)",
    "norm_r = jnp.where(r2 > 0, jnp.sqrt(jnp.where(r2 > 0, r2, 1.0)), 0.0)",
    "u_anom = u_anom + dt * rhs  # keep background reference profile u_ref separate",
  ].join("\n");

  return {
    safe: findings.length === 0,
    findings,
    recommendedFix,
  };
}

export function auditPostgresRlsDdl(ddl: string): RlsAuditResult {
  const stripped = stripSqlComments(ddl);
  const upper = stripped.toUpperCase();
  const compact = upper.replace(/\s+/g, "");
  const match =
    /CREATE\s+(?:(?:TEMP|TEMPORARY|UNLOGGED)\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?((?:"[^"]+"|[A-Za-z_]\w*)(?:\.(?:"[^"]+"|[A-Za-z_]\w*))?)/i.exec(
      stripped,
    );
  const tableName = match?.[1] ?? "tenant_records";
  const findings: RlsAuditFinding[] = [];

  if (!upper.includes("ENABLE ROW LEVEL SECURITY")) {
    findings.push({
      code: "RLS_NOT_ENABLED",
      severity: "critical",
      detail: `Table ${tableName} is missing ALTER TABLE ${tableName} ENABLE ROW LEVEL SECURITY.`,
    });
  }

  if (!upper.includes("FORCE ROW LEVEL SECURITY")) {
    findings.push({
      code: "RLS_NOT_FORCED_FOR_OWNER",
      severity: "high",
      detail: `Missing ALTER TABLE ${tableName} FORCE ROW LEVEL SECURITY. Queries running as the table owner bypass policies without FORCE.`,
    });
  }

  if (upper.includes("CREATE POLICY") && !upper.includes("WITH CHECK")) {
    findings.push({
      code: "MISSING_WITH_CHECK",
      severity: "high",
      detail:
        "Policy defines USING without an explicit WITH CHECK guard for INSERT and UPDATE tenant writes.",
    });
  }

  if (upper.includes("CURRENT_SETTING(") && !compact.includes(",TRUE)")) {
    findings.push({
      code: "UNSAFE_CURRENT_SETTING",
      severity: "medium",
      detail:
        "Wrap session lookup in NULLIF(current_setting('app.tenant_id', true), '') so unset tenant context fails closed.",
    });
  }

  if (upper.includes("SECURITY DEFINER")) {
    findings.push({
      code: "SECURITY_DEFINER_BYPASS",
      severity: "critical",
      detail:
        "SECURITY DEFINER executes under definer privileges and can bypass caller RLS unless the table enforces FORCE ROW LEVEL SECURITY.",
    });
  }

  if (
    /CREATE\s+(?:OR\s+REPLACE\s+)?VIEW\b/i.test(stripped) &&
    !compact.includes("SECURITY_INVOKER=TRUE") &&
    !compact.includes("SECURITY_INVOKER=ON")
  ) {
    findings.push({
      code: "VIEW_WITHOUT_SECURITY_INVOKER",
      severity: "high",
      detail:
        "PostgreSQL views execute with the view owner's permissions by default; add WITH (security_invoker = true) on PostgreSQL 15+ so caller RLS policies apply.",
    });
  }

  if (/\bBYPASSRLS\b/i.test(stripped) && !/\bNOBYPASSRLS\b/i.test(stripped)) {
    findings.push({
      code: "ROLE_BYPASSRLS_GRANTED",
      severity: "critical",
      detail:
        "Role migration grants BYPASSRLS, allowing connections on that role to ignore all row-level security policies even with FORCE RLS.",
    });
  }

  const shortParts = tableName.split(".");
  const rawShort = (
    shortParts[shortParts.length - 1] ?? "tenant_records"
  ).replace(/^"+|"+$/g, "");
  const shortName =
    rawShort.replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") ||
    "tenant_records";
  const hardenedDdl = [
    `ALTER TABLE ${tableName} ENABLE ROW LEVEL SECURITY;`,
    `ALTER TABLE ${tableName} FORCE ROW LEVEL SECURITY;`,
    `CREATE POLICY ${shortName}_tenant_isolation ON ${tableName}`,
    "  FOR ALL",
    "  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)",
    "  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);",
  ].join("\n");

  return {
    safe: findings.length === 0,
    tableName,
    findings,
    hardenedDdl,
  };
}
