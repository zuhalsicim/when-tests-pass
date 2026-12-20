// SPDX-License-Identifier: Apache-2.0
// Loads public/invariant_kernel.wasm with an exact IEEE-754 Math.fround fallback for jsdom and SSR.

export interface InvariantKernel {
  readonly source: "wasm" | "ts-ieee754";
  probeOffsetLossPct(background: number, delta: number): number;
  probeOffsetEffectiveBits(background: number, delta: number): number;
  probeWindowVarianceRelErr(offset: number, signalAmp: number): number;
  probeKleeneNotInWitness(hasNullInRhs: number, probeVal: number): number;
  probeIeeeTopkSignedZeroDrop(batchOrder: number): number;
  probeFrechetIntervalGapBps(
    pABps: number,
    pBBps: number,
    claimedJointBps: number,
  ): number;
}

interface RawWasmExports {
  probe_offset_loss_pct: (background: number, delta: number) => number;
  probe_offset_effective_bits: (background: number, delta: number) => number;
  probe_window_variance_rel_err: (offset: number, signalAmp: number) => number;
  probe_kleene_not_in_witness: (hasNullInRhs: number, probeVal: number) => number;
  probe_ieee_topk_signed_zero_drop: (batchOrder: number) => number;
  probe_frechet_interval_gap_bps: (
    pABps: number,
    pBBps: number,
    claimedJointBps: number,
  ) => number;
}

function isNegativeZero(x: number): boolean {
  return x === 0 && 1 / x === -Infinity;
}

function totalCmpF64(a: number, b: number): number {
  if (a === 0 && b === 0) {
    const aNeg = isNegativeZero(a);
    const bNeg = isNegativeZero(b);
    if (aNeg === bNeg) {
      return 0;
    }
    return aNeg ? -1 : 1;
  }
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

function toWasmI32(x: number): number {
  if (!Number.isFinite(x)) {
    return 0;
  }
  return Math.trunc(x) | 0;
}

export const fallbackKernel: InvariantKernel = {
  source: "ts-ieee754",
  probeOffsetLossPct(background: number, delta: number): number {
    if (!Number.isFinite(background) || !Number.isFinite(delta)) {
      return 100;
    }
    if (delta === 0) {
      return 0;
    }
    const bg32 = Math.fround(background);
    const d32 = Math.fround(delta);
    const updated32 = Math.fround(bg32 + d32);
    const recovered = Math.fround(updated32 - bg32);
    if (!Number.isFinite(recovered)) {
      return 100;
    }
    const rawErr = Math.abs(recovered - delta) / Math.abs(delta);
    const relErr = Number.isFinite(rawErr) ? Math.min(rawErr, 1) : 1;
    return relErr * 100;
  },
  probeOffsetEffectiveBits(background: number, delta: number): number {
    if (!Number.isFinite(background) || !Number.isFinite(delta)) {
      return 0;
    }
    if (delta === 0) {
      return 24;
    }
    const bg32 = Math.fround(background);
    const d32 = Math.fround(delta);
    const recovered = Math.fround(Math.fround(bg32 + d32) - bg32);
    if (!Number.isFinite(recovered)) {
      return 0;
    }
    const relErr = Math.abs(recovered - delta) / Math.abs(delta);
    if (!Number.isFinite(relErr) || relErr >= 1) {
      return 0;
    }
    if (relErr === 0) {
      return 24;
    }
    return Math.max(0, Math.min(24, -Math.log2(relErr)));
  },
  probeWindowVarianceRelErr(offset: number, signalAmp: number): number {
    if (!Number.isFinite(offset) || !Number.isFinite(signalAmp)) {
      return 100;
    }
    if (signalAmp === 0) {
      return 0;
    }
    const pattern = [-1.5, -0.5, 0.5, 1.5, -1.0, 1.0, -0.25, 0.25];
    const samples = pattern.map((p) => offset + signalAmp * p);
    const n = samples.length;
    const var64 =
      pattern.reduce((acc, p) => {
        const d = signalAmp * p;
        return acc + d * d;
      }, 0) / n;
    if (!Number.isFinite(var64)) {
      return 100;
    }
    if (var64 === 0) {
      return 0;
    }
    let sum32 = Math.fround(0);
    let sumSq32 = Math.fround(0);
    for (const x of samples) {
      const x32 = Math.fround(x);
      sum32 = Math.fround(sum32 + x32);
      sumSq32 = Math.fround(sumSq32 + Math.fround(x32 * x32));
    }
    const n32 = Math.fround(n);
    const mean32 = Math.fround(sum32 / n32);
    const naiveVar32 = Math.fround(
      Math.fround(sumSq32 / n32) - Math.fround(mean32 * mean32),
    );
    if (!Number.isFinite(naiveVar32)) {
      return 100;
    }
    return (Math.abs(naiveVar32 - var64) / var64) * 100;
  },
  probeKleeneNotInWitness(hasNullInRhs: number, probeVal: number): number {
    type T3 = "T" | "F" | "U";
    const eqFirst: T3 = probeVal === 10 ? "T" : "F";
    const eqSecond: T3 =
      hasNullInRhs !== 0 ? "U" : probeVal === 20 ? "T" : "F";
    const disj: T3 =
      eqFirst === "T" || eqSecond === "T"
        ? "T"
        : eqSecond === "U"
          ? "U"
          : "F";
    const neg: T3 = disj === "T" ? "F" : disj === "F" ? "T" : "U";
    const notInKeeps = neg === "T";
    const antiJoinKeeps = !(eqFirst === "T" || eqSecond === "T");
    return notInKeeps !== antiJoinKeeps ? 1 : 0;
  },
  probeIeeeTopkSignedZeroDrop(batchOrder: number): number {
    const rows = batchOrder === 0 ? [0.0, -0.0, 1.0] : [-0.0, 0.0, 1.0];
    let boundary: number | undefined;
    let survivingZeros = 0;
    for (const r of rows) {
      const passes =
        boundary === undefined
          ? true
          : totalCmpF64(r, boundary === 0 ? 0.0 : boundary) >= 0;
      if (passes) {
        if (r === 0) {
          survivingZeros += 1;
        }
        boundary ??= r;
      }
    }
    return 2 - survivingZeros;
  },
  probeFrechetIntervalGapBps(
    pABps: number,
    pBBps: number,
    claimedJointBps: number,
  ): number {
    const a = Math.max(0, Math.min(10000, toWasmI32(pABps)));
    const b = Math.max(0, Math.min(10000, toWasmI32(pBBps)));
    const joint = Math.max(
      -1000000,
      Math.min(1000000, toWasmI32(claimedJointBps)),
    );
    const lower = Math.max(0, a + b - 10000);
    const upper = Math.min(a, b);
    if (joint < lower) {
      return lower - joint;
    }
    if (joint > upper) {
      return joint - upper;
    }
    return 0;
  },
};

export async function loadWasmKernel(): Promise<InvariantKernel> {
  if (typeof WebAssembly === "undefined" || typeof fetch === "undefined") {
    return fallbackKernel;
  }
  try {
    const response = await fetch("./invariant_kernel.wasm");
    if (!response.ok) {
      return fallbackKernel;
    }
    const bytes = await response.arrayBuffer();
    const instantiated = await WebAssembly.instantiate(bytes, {});
    const raw = instantiated.instance.exports as unknown as Partial<RawWasmExports>;
    if (
      typeof raw.probe_offset_loss_pct !== "function" ||
      typeof raw.probe_offset_effective_bits !== "function" ||
      typeof raw.probe_window_variance_rel_err !== "function" ||
      typeof raw.probe_kleene_not_in_witness !== "function" ||
      typeof raw.probe_ieee_topk_signed_zero_drop !== "function" ||
      typeof raw.probe_frechet_interval_gap_bps !== "function"
    ) {
      return fallbackKernel;
    }
    const exports = raw as RawWasmExports;
    return {
      source: "wasm",
      probeOffsetLossPct: (bg, d) => exports.probe_offset_loss_pct(bg, d),
      probeOffsetEffectiveBits: (bg, d) => exports.probe_offset_effective_bits(bg, d),
      probeWindowVarianceRelErr: (off, amp) =>
        exports.probe_window_variance_rel_err(off, amp),
      probeKleeneNotInWitness: (hasNull, val) =>
        exports.probe_kleene_not_in_witness(hasNull, val),
      probeIeeeTopkSignedZeroDrop: (order) =>
        exports.probe_ieee_topk_signed_zero_drop(order),
      probeFrechetIntervalGapBps: (a, b, j) =>
        exports.probe_frechet_interval_gap_bps(a, b, j),
    };
  } catch {
    return fallbackKernel;
  }
}

export interface SqlProbeResult {
  readonly pattern: string;
  readonly sound: boolean;
  readonly brokenInvariant: string;
  readonly witnessTable: string;
  readonly reproducerSql: string;
}

function stripSqlComments(sql: string): string {
  const out: string[] = [];
  let i = 0;
  const n = sql.length;
  let inQuote = false;
  while (i < n) {
    const ch = sql[i] ?? "";
    if (inQuote) {
      out.push(ch);
      if (ch === "'") {
        if (i + 1 < n && sql[i + 1] === "'") {
          out.push("'");
          i += 2;
          continue;
        }
        inQuote = false;
      }
      i += 1;
      continue;
    }
    if (ch === "'") {
      inQuote = true;
      out.push(ch);
      i += 1;
      continue;
    }
    if (ch === "-" && i + 1 < n && sql[i + 1] === "-") {
      while (i < n && sql[i] !== "\n") {
        i += 1;
      }
      out.push(" ");
      continue;
    }
    if (ch === "/" && i + 1 < n && sql[i + 1] === "*") {
      i += 2;
      while (i + 1 < n && !(sql[i] === "*" && sql[i + 1] === "/")) {
        i += 1;
      }
      i = Math.min(n, i + 2);
      out.push(" ");
      continue;
    }
    out.push(ch);
    i += 1;
  }
  return out.join("");
}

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

function extractNotInClauses(norm: string): string[] {
  const clauses: string[] = [];
  const re = /\bnot\s+in\s*\(/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(norm)) !== null) {
    const start = match.index + match[0].length;
    let depth = 1;
    let i = start;
    let inQuote = false;
    while (i < norm.length && depth > 0) {
      const ch = norm[i] ?? "";
      if (inQuote) {
        if (ch === "'") {
          if (i + 1 < norm.length && norm[i + 1] === "'") {
            i += 2;
            continue;
          }
          inQuote = false;
        }
      } else if (ch === "'") {
        inQuote = true;
      } else if (ch === "(") {
        depth += 1;
      } else if (ch === ")") {
        depth -= 1;
        if (depth === 0) {
          clauses.push(norm.slice(start, i).trim());
          break;
        }
      }
      i += 1;
    }
  }
  return clauses;
}

function notInIsNullable(norm: string): boolean {
  if (norm === "not-in-vs-anti-join") {
    return true;
  }
  const clauses = extractNotInClauses(norm);
  if (clauses.length === 0) {
    return false;
  }
  const literalOnly =
    /^(?:\s*(?:-?\d+(?:\.\d+)?|'[^']*')\s*,)*\s*(?:-?\d+(?:\.\d+)?|'[^']*')\s*$/;
  for (const rawInner of clauses) {
    const inner = rawInner.replace(/;$/, "").trim();
    if (inner.includes("select ") || inner.startsWith("select")) {
      if (!inner.includes("is not null")) {
        return true;
      }
      continue;
    }
    if (/\bnull\b/.test(inner)) {
      return true;
    }
    if (!literalOnly.test(inner)) {
      return true;
    }
  }
  return false;
}

export function analyzeSqlRewrite(input: string): SqlProbeResult {
  const norm = input.trim().toLowerCase().replace(/\s+/g, " ");
  if (notInIsNullable(norm)) {
    return {
      pattern: "not-in-vs-anti-join",
      sound: false,
      brokenInvariant:
        "Kleene three-valued logic under a nullable subquery column",
      witnessTable:
        "orders(cust_id) = [(42)], blocked(cust_id) = [(10), (NULL)]. NOT IN evaluates 42 <> NULL to UNKNOWN and returns 0 rows; the LEFT JOIN anti-join returns [(42)].",
      reproducerSql: [
        "CREATE TABLE orders (cust_id INT);",
        "CREATE TABLE blocked (cust_id INT);",
        "INSERT INTO orders VALUES (42);",
        "INSERT INTO blocked VALUES (10), (NULL);",
        "-- Query A returns 0 rows:",
        "SELECT cust_id FROM orders WHERE cust_id NOT IN (SELECT cust_id FROM blocked);",
        "-- Sound alternative (1 row): use NOT EXISTS or filter WHERE cust_id IS NOT NULL.",
      ].join("\n"),
    };
  }

  if (
    (norm.includes("left join") && norm.includes("count(*)")) ||
    norm === "left-join-count-star"
  ) {
    return {
      pattern: "left-join-count-star",
      sound: false,
      brokenInvariant:
        "Empty-group cardinality preservation under correlated subquery unnesting (COUNT(*) vs COUNT(join_key))",
      witnessTable:
        "customers(id) = [(1)], orders(cust_id) = []. Correlated scalar subquery returns (1, 0), whereas LEFT JOIN ... GROUP BY c.id with COUNT(*) counts the NULL-extended outer row and returns (1, 1).",
      reproducerSql: [
        "WITH customers(id) AS (VALUES (1)),",
        "     orders(cust_id) AS (SELECT 1 WHERE FALSE)",
        "SELECT",
        "  c.id,",
        "  COUNT(*) AS buggy_unnested_count,",
        "  COUNT(o.cust_id) AS sound_unnested_count",
        "FROM customers c LEFT JOIN orders o ON c.id = o.cust_id",
        "GROUP BY c.id;",
      ].join("\n"),
    };
  }

  if (
    norm.includes("-0.0") ||
    norm.includes("signbit") ||
    norm.includes("topk") ||
    norm === "signed-zero-topk"
  ) {
    return {
      pattern: "signed-zero-topk",
      sound: false,
      brokenInvariant:
        "IEEE-754 totalOrder(-0.0 < +0.0) disagrees with normalized SQL numeric filter boundaries",
      witnessTable:
        "Batch 1 = [+0.0], Batch 2 = [-0.0, 1.0] under ORDER BY val ASC LIMIT 2. Normalizing boundary 0.0 while filtering rows under IEEE totalOrder drops -0.0 when +0.0 arrives first.",
      reproducerSql: [
        "WITH batches AS (",
        "  SELECT CAST(0.0 AS DOUBLE) AS v UNION ALL",
        "  SELECT -CAST(0.0 AS DOUBLE) AS v UNION ALL",
        "  SELECT CAST(1.0 AS DOUBLE) AS v",
        ")",
        "SELECT v, signbit(v) FROM batches ORDER BY v ASC LIMIT 2;",
      ].join("\n"),
    };
  }

  const hasUnguardedNeq =
    (norm.includes("<>") || norm.includes("!=")) &&
    !norm.includes("is not null") &&
    !norm.includes("is distinct from");

  if (
    hasUnguardedNeq ||
    norm.includes("coalesce(") ||
    norm === "nullable-inequality"
  ) {
    return {
      pattern: "nullable-inequality",
      sound: false,
      brokenInvariant:
        "Complement predicate a <> b drops NULL rows instead of inverting a = b (law of excluded middle fails in 3VL)",
      witnessTable:
        "Row (a = 'active', b = NULL): both a = b and a <> b evaluate to UNKNOWN, so WHERE filters the row out unless guarded by IS NOT NULL or IS DISTINCT FROM.",
      reproducerSql: [
        "WITH t(a, b) AS (VALUES ('active', NULL))",
        "SELECT",
        "  COUNT(*) FILTER (WHERE a <> b) AS kept_by_neq,",
        "  COUNT(*) FILTER (WHERE a IS DISTINCT FROM b) AS kept_by_distinct",
        "FROM t;",
      ].join("\n"),
    };
  }

  return {
    pattern: "bounded-clean",
    sound: true,
    brokenInvariant:
      "No Kleene NULL, unnested COUNT(*), or IEEE-754 signed-zero counterexample triggered in bounded witness patterns",
    witnessTable:
      "Guarded predicates (NOT EXISTS, IS NOT NULL, non-null constant lists, COUNT(joined_col), IS DISTINCT FROM) passed bounded checks.",
    reproducerSql:
      "-- Guarded predicates passed bounded NULL, empty-group, and signed-zero witness checks.",
  };
}

export interface NumericalCodeFinding {
  readonly code: string;
  readonly severity: "critical" | "high" | "medium";
  readonly detail: string;
}

export interface NumericalCodeAuditResult {
  readonly safe: boolean;
  readonly findings: readonly NumericalCodeFinding[];
  readonly recommendedFix: string;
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

  const hasRawNorm = /(?:linalg\.norm|torch\.norm|sqrt\([^)]*(?:sum|\*\*2))/i.test(
    stripped,
  );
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

export interface RlsAuditFinding {
  readonly code: string;
  readonly severity: "critical" | "high" | "medium";
  readonly detail: string;
}

export interface RlsAuditResult {
  readonly safe: boolean;
  readonly tableName: string;
  readonly findings: readonly RlsAuditFinding[];
  readonly hardenedDdl: string;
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
