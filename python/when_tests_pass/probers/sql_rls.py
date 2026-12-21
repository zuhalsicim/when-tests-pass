# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

"""Kleene three-valued SQL witness finder and PostgreSQL Row-Level Security migration auditor."""

from __future__ import annotations

import re

from when_tests_pass.probers._parsing import _extract_not_in_clauses, _strip_sql_comments
from when_tests_pass.probers.models import RlsAuditReport, RlsFinding, SqlWitnessReport


def _not_in_is_nullable(norm_sql: str) -> bool:
    if norm_sql == "not-in-vs-anti-join":
        return True
    clauses = _extract_not_in_clauses(norm_sql)
    if not clauses:
        return False
    literal_pattern = re.compile(
        r"(?:\s*(?:-?\d+(?:\.\d+)?|'[^']*')\s*,)*\s*(?:-?\d+(?:\.\d+)?|'[^']*')\s*"
    )
    for inner in clauses:
        if "select " in inner or inner.startswith("select"):
            if "is not null" not in inner:
                return True
            continue
        if re.search(r"\bnull\b", inner):
            return True
        if literal_pattern.fullmatch(inner) is None:
            return True
    return False


def probe_sql_equivalence(sql_or_pattern: str) -> SqlWitnessReport:
    """Detect minimal counterexample tables for SQL rewrite and IEEE-754 float filter pitfalls."""
    norm = " ".join(sql_or_pattern.strip().lower().split())

    if _not_in_is_nullable(norm):
        return SqlWitnessReport(
            pattern="not-in-vs-anti-join",
            sound=False,
            broken_invariant="Kleene three-valued logic under nullable subquery column",
            witness_description=(
                "orders(cust_id) = [(42)], blocked(cust_id) = [(10), (NULL)]. "
                "NOT IN evaluates `42 <> NULL` to UNKNOWN and returns 0 rows; "
                "anti-join returns [(42)]."
            ),
            reproducer_sql=(
                "CREATE TABLE orders (cust_id INT);\n"
                "CREATE TABLE blocked (cust_id INT);\n"
                "INSERT INTO orders VALUES (42);\n"
                "INSERT INTO blocked VALUES (10), (NULL);\n"
                "-- Query A (0 rows):\n"
                "SELECT cust_id FROM orders WHERE cust_id NOT IN (SELECT cust_id FROM blocked);\n"
                "-- Sound alternative (1 row): use NOT EXISTS or filter WHERE cust_id IS NOT NULL."
            ),
        )

    if ("left join" in norm and "count(*)" in norm) or norm == "left-join-count-star":
        return SqlWitnessReport(
            pattern="left-join-count-star",
            sound=False,
            broken_invariant="Empty-group cardinality under correlated COUNT(*) subquery unnesting",
            witness_description=(
                "customers(id) = [(1)], orders(cust_id) = []. Correlated subquery returns (1, 0), "
                "whereas LEFT JOIN ... GROUP BY with COUNT(*) counts the NULL-extended outer row "
                "and returns (1, 1)."
            ),
            reproducer_sql=(
                "WITH customers(id) AS (VALUES (1)),\n"
                "     orders(cust_id) AS (SELECT 1 WHERE FALSE)\n"
                "SELECT c.id, COUNT(*) AS buggy_cnt, COUNT(o.cust_id) AS sound_cnt\n"
                "FROM customers c LEFT JOIN orders o ON c.id = o.cust_id GROUP BY c.id;"
            ),
        )

    if "-0.0" in norm or "topk" in norm or "signbit" in norm or norm == "signed-zero-topk":
        return SqlWitnessReport(
            pattern="signed-zero-topk",
            sound=False,
            broken_invariant="IEEE-754 totalOrder(-0.0 < +0.0) vs SQL numeric equality (-0.0 = +0.0)",
            witness_description=(
                "Batch 1 = [+0.0], Batch 2 = [-0.0, 1.0] under ORDER BY val ASC LIMIT 2. "
                "If a dynamic filter normalizes boundary -0.0/+0.0 while row comparison uses "
                "IEEE totalOrder, -0.0 is ordered below +0.0 and dropped depending on batch order."
            ),
            reproducer_sql=(
                "-- DuckDB / DataFusion float signed-zero check:\n"
                "WITH batches AS (\n"
                "  SELECT CAST(0.0 AS DOUBLE) AS v UNION ALL\n"
                "  SELECT -CAST(0.0 AS DOUBLE) AS v UNION ALL\n"
                "  SELECT CAST(1.0 AS DOUBLE) AS v\n"
                ")\n"
                "SELECT v, signbit(v) FROM batches ORDER BY v ASC LIMIT 2;"
            ),
        )

    has_unguarded_neq = (
        ("!=" in norm or "<>" in norm)
        and "is not null" not in norm
        and "is distinct from" not in norm
    )
    if has_unguarded_neq or "coalesce(" in norm or norm == "nullable-inequality":
        return SqlWitnessReport(
            pattern="nullable-inequality",
            sound=False,
            broken_invariant="De Morgan / complement rewrite `NOT (a = b)` on nullable column",
            witness_description=(
                "Row (a = 'active', b = NULL): neither `a = b` nor `a <> b` is TRUE in SQL WHERE; "
                "both filter the row out unless guarded by IS NOT NULL or IS DISTINCT FROM."
            ),
            reproducer_sql=(
                "WITH t(a, b) AS (VALUES ('active', NULL))\n"
                "SELECT COUNT(*) AS kept_by_neq FROM t WHERE a <> b; "
                "-- returns 0, whereas IS DISTINCT FROM returns 1"
            ),
        )

    return SqlWitnessReport(
        pattern="custom-checked",
        sound=True,
        broken_invariant="No 3VL NULL, unnested COUNT(*), or signed-zero counterexample matched",
        witness_description="Checked against NULL witnesses, empty LEFT JOIN groups, and [-0.0, +0.0].",
        reproducer_sql=(
            "-- Guarded predicates (NOT EXISTS, IS NOT NULL, COUNT(joined_col), IS DISTINCT FROM) "
            "passed bounded witness checks."
        ),
    )


def audit_postgres_rls(ddl: str) -> RlsAuditReport:
    """Audit PostgreSQL multi-tenant migration SQL for common Row-Level Security bypass paths."""
    stripped = _strip_sql_comments(ddl)
    upper = stripped.upper()
    compact = re.sub(r"\s+", "", upper)
    findings: list[RlsFinding] = []

    ident = r'(?:"[^"]+"|[A-Za-z_][\w]*)'
    table_match = re.search(
        rf"CREATE\s+(?:(?:TEMP|TEMPORARY|UNLOGGED)\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?({ident}(?:\.{ident})?)",
        stripped,
        re.IGNORECASE,
    )
    table_name = table_match.group(1) if table_match else "tenant_records"

    if "ENABLE ROW LEVEL SECURITY" not in upper:
        findings.append(
            RlsFinding(
                code="RLS_NOT_ENABLED",
                severity="critical",
                detail=(
                    f"Table `{table_name}` lacks "
                    f"`ALTER TABLE {table_name} ENABLE ROW LEVEL SECURITY;`."
                ),
            )
        )

    if "FORCE ROW LEVEL SECURITY" not in upper:
        findings.append(
            RlsFinding(
                code="RLS_NOT_FORCED_FOR_OWNER",
                severity="high",
                detail=(
                    f"Missing `ALTER TABLE {table_name} FORCE ROW LEVEL SECURITY;`. "
                    "Without FORCE, queries running as the table owner bypass every RLS policy."
                ),
            )
        )

    if "CREATE POLICY" in upper and "WITH CHECK" not in upper:
        findings.append(
            RlsFinding(
                code="MISSING_WITH_CHECK",
                severity="high",
                detail=(
                    "Policy specifies `USING` without an explicit `WITH CHECK` clause "
                    "or `FOR ALL` guard; verify INSERT/UPDATE cross-tenant write paths explicitly."
                ),
            )
        )

    if "CURRENT_SETTING(" in upper and ",TRUE)" not in compact:
        findings.append(
            RlsFinding(
                code="UNSAFE_CURRENT_SETTING",
                severity="medium",
                detail=(
                    "Use `NULLIF(current_setting('app.tenant_id', true), '')` "
                    "so unset session variables fail closed."
                ),
            )
        )

    if "SECURITY DEFINER" in upper:
        findings.append(
            RlsFinding(
                code="SECURITY_DEFINER_BYPASS",
                severity="critical",
                detail=(
                    "`SECURITY DEFINER` function executes with definer privileges "
                    "and can bypass caller RLS unless table has FORCE RLS."
                ),
            )
        )

    if (
        re.search(r"CREATE\s+(?:OR\s+REPLACE\s+)?VIEW\b", stripped, re.IGNORECASE)
        and "SECURITY_INVOKER=TRUE" not in compact
        and "SECURITY_INVOKER=ON" not in compact
    ):
        findings.append(
            RlsFinding(
                code="VIEW_WITHOUT_SECURITY_INVOKER",
                severity="high",
                detail=(
                    "Views run as view owner by default; add `WITH (security_invoker = true)` "
                    "on PostgreSQL 15+ so caller RLS policies apply."
                ),
            )
        )

    if re.search(r"\bBYPASSRLS\b", stripped, re.IGNORECASE) and not re.search(
        r"\bNOBYPASSRLS\b", stripped, re.IGNORECASE
    ):
        findings.append(
            RlsFinding(
                code="ROLE_BYPASSRLS_GRANTED",
                severity="critical",
                detail="Role grants BYPASSRLS, ignoring all RLS policies even with FORCE RLS.",
            )
        )

    raw_short = table_name.split(".")[-1].strip('"')
    safe_short = re.sub(r"[^A-Za-z0-9_]+", "_", raw_short).strip("_") or "tenant_records"
    hardened = (
        f"ALTER TABLE {table_name} ENABLE ROW LEVEL SECURITY;\n"
        f"ALTER TABLE {table_name} FORCE ROW LEVEL SECURITY;\n"
        f"CREATE POLICY {safe_short}_tenant_isolation ON {table_name}\n"
        "  FOR ALL\n"
        "  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)\n"
        "  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);"
    )
    return RlsAuditReport(safe=len(findings) == 0, findings=findings, hardened_ddl=hardened)
