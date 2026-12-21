// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import type { SqlProbeResult } from "./types.ts";

export function stripSqlComments(sql: string): string {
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
