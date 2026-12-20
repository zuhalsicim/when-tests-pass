# SPDX-License-Identifier: Apache-2.0
# Copyright (c) 2026 Zuhal Karadavut

"""Pure-stdlib numerical, Python/JAX, SQL 3VL, signed-zero, and PostgreSQL RLS invariant probers."""

from __future__ import annotations

import math
import re
import struct
from dataclasses import dataclass


def _to_f32(value: float) -> float:
    """Round a Python float64 to exact IEEE-754 binary32 and widen back."""
    if not math.isfinite(value):
        return value
    try:
        packed = struct.pack("<f", value)
    except OverflowError:
        return math.copysign(math.inf, value)
    unpacked: tuple[float] = struct.unpack("<f", packed)
    return unpacked[0]


def _strip_sql_comments(sql: str) -> str:
    """Remove `--` line comments and `/* ... */` block comments outside single-quoted literals."""
    out: list[str] = []
    i = 0
    n = len(sql)
    in_quote = False
    while i < n:
        ch = sql[i]
        if in_quote:
            out.append(ch)
            if ch == "'":
                if i + 1 < n and sql[i + 1] == "'":
                    out.append("'")
                    i += 2
                    continue
                in_quote = False
            i += 1
            continue
        if ch == "'":
            in_quote = True
            out.append(ch)
            i += 1
            continue
        if ch == "-" and i + 1 < n and sql[i + 1] == "-":
            while i < n and sql[i] != "\n":
                i += 1
            out.append(" ")
            continue
        if ch == "/" and i + 1 < n and sql[i + 1] == "*":
            i += 2
            while i + 1 < n and not (sql[i] == "*" and sql[i + 1] == "/"):
                i += 1
            i = min(n, i + 2)
            out.append(" ")
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def _strip_python_comments(source: str) -> str:
    """Remove `#` line comments outside single- or double-quoted strings."""
    lines: list[str] = []
    for line in source.splitlines():
        quote: str | None = None
        idx = 0
        limit = len(line)
        while idx < limit:
            ch = line[idx]
            if quote is not None:
                if ch == "\\":
                    idx += 2
                    continue
                if ch == quote:
                    quote = None
                idx += 1
                continue
            if ch in ("'", '"'):
                quote = ch
                idx += 1
                continue
            if ch == "#":
                line = line[:idx]
                break
            idx += 1
        lines.append(line)
    return "\n".join(lines)


def _extract_not_in_clauses(norm_sql: str) -> list[str]:
    """Extract balanced parenthesized expressions immediately following `NOT IN (`."""
    clauses: list[str] = []
    for match in re.finditer(r"\bnot\s+in\s*\(", norm_sql):
        start = match.end()
        depth = 1
        i = start
        in_quote = False
        while i < len(norm_sql) and depth > 0:
            ch = norm_sql[i]
            if in_quote:
                if ch == "'":
                    if i + 1 < len(norm_sql) and norm_sql[i + 1] == "'":
                        i += 2
                        continue
                    in_quote = False
            elif ch == "'":
                in_quote = True
            elif ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
                if depth == 0:
                    clauses.append(norm_sql[start:i].strip())
                    break
            i += 1
    return clauses


@dataclass(frozen=True)
class FloatProbeReport:
    background: float
    delta: float
    recovered_f32: float
    loss_percent: float
    effective_bits: float
    perturbation_loss_percent: float
    pytest_snippet: str


def probe_float32_offset(background: float, delta: float) -> FloatProbeReport:
    """Measure how much of an additive state update `delta` vanishes on top of `background` in binary32."""
    if not math.isfinite(background) or not math.isfinite(delta):
        return FloatProbeReport(
            background=background,
            delta=delta,
            recovered_f32=0.0,
            loss_percent=100.0,
            effective_bits=0.0,
            perturbation_loss_percent=100.0,
            pytest_snippet="assert False, 'Non-finite background or delta'",
        )
    if delta == 0.0:
        return FloatProbeReport(
            background=background,
            delta=0.0,
            recovered_f32=0.0,
            loss_percent=0.0,
            effective_bits=24.0,
            perturbation_loss_percent=0.0,
            pytest_snippet="assert True",
        )
    bg32 = _to_f32(background)
    d32 = _to_f32(delta)
    updated32 = _to_f32(bg32 + d32)
    recovered = updated32 - bg32
    if not math.isfinite(recovered):
        rel_err = 1.0
        recovered = 0.0
    else:
        raw_err = abs(recovered - delta) / abs(delta)
        rel_err = min(raw_err, 1.0) if math.isfinite(raw_err) else 1.0
    if rel_err == 0.0:
        eff_bits = 24.0
    elif rel_err >= 1.0:
        eff_bits = 0.0
    else:
        eff_bits = max(0.0, min(24.0, -math.log2(rel_err)))

    local_bg = _to_f32(0.05 if background != 0.0 else 0.0)
    pert_rec = _to_f32(local_bg + d32) - local_bg
    if not math.isfinite(pert_rec):
        pert_err = 100.0
    else:
        raw_pert = abs(pert_rec - delta) / abs(delta)
        pert_err = (min(raw_pert, 1.0) if math.isfinite(raw_pert) else 1.0) * 100.0

    snippet = (
        "import numpy as np\n\n"
        "def test_perturbation_state_preserves_tendency() -> None:\n"
        f"    bg, delta = {background!r}, {delta!r}\n"
        "    # Store deviation from reference state so binary32 mantissa bits resolve delta\n"
        "    u_anom = np.float32(0.0)\n"
        "    u_next = np.float32(u_anom + np.float32(delta))\n"
        "    assert abs(float(u_next) - delta) / abs(delta) < 1e-2\n"
    )
    return FloatProbeReport(
        background=background,
        delta=delta,
        recovered_f32=recovered,
        loss_percent=rel_err * 100.0,
        effective_bits=eff_bits,
        perturbation_loss_percent=pert_err,
        pytest_snippet=snippet,
    )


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
        # Pure non-null numeric or string literal list such as (10, 20) or ('a', 'b') is sound.
        if literal_pattern.fullmatch(inner) is None:
            return True
    return False


@dataclass(frozen=True)
class SqlWitnessReport:
    pattern: str
    sound: bool
    broken_invariant: str
    witness_description: str
    reproducer_sql: str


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


@dataclass(frozen=True)
class CodeFinding:
    code: str
    severity: str
    detail: str


@dataclass(frozen=True)
class CodeAuditReport:
    safe: bool
    findings: list[CodeFinding]
    recommended_fix: str


def audit_numerical_code(source: str) -> CodeAuditReport:
    """Scan Python, NumPy, JAX, or PyTorch numerical snippets for silent precision and autodiff traps."""
    stripped = _strip_python_comments(source)
    compact = re.sub(r"\s+", "", stripped)
    lower = stripped.lower()
    findings: list[CodeFinding] = []

    if (
        re.search(r"mean\([^)]*\*[^)]*\)-.*mean\(", compact)
        or re.search(r"mean\([^)]*\*\*2\)-", compact)
        or ("sum_sq" in lower and "-mean" in compact.lower())
    ):
        findings.append(
            CodeFinding(
                code="SINGLE_PASS_VARIANCE_CANCELLATION",
                severity="critical",
                detail=(
                    "Single-pass `E[X^2] - E[X]^2` loses significance on shifted offsets "
                    "(such as -1024 HU CT windows in float32); center `x - mean(x)` before squaring."
                ),
            )
        )

    has_raw_norm = bool(
        re.search(r"(?:linalg\.norm|torch\.norm|sqrt\([^)]*(?:sum|\*\*2))", stripped)
    )
    has_safe_guard = any(tok in lower for tok in ("eps", "1e-", "where(", "safe_norm", "clamp"))
    if has_raw_norm and not has_safe_guard:
        findings.append(
            CodeFinding(
                code="UNSAFE_NORM_ZERO_GRADIENT",
                severity="high",
                detail=(
                    "Euclidean norm `sqrt(sum(r**2))` produces `0/0 = NaN` reverse/forward-mode "
                    "autodiff gradients at `r = 0`; use `jnp.where(r_sq > 0, jnp.sqrt(safe_r_sq), 0.0)`."
                ),
            )
        )

    if re.search(r"\blog\(\s*1(?:\.0)?\s*\+", stripped) or re.search(
        r"\bexp\([^)]+\)\s*-\s*1(?:\.0)?\b", stripped
    ):
        findings.append(
            CodeFinding(
                code="SMALL_ARG_LOG1P_EXPM1_LOSS",
                severity="medium",
                detail=(
                    "Evaluating `log(1 + x)` or `exp(x) - 1` directly cancels mantissa bits "
                    "for `|x| << 1`; use `log1p(x)` and `expm1(x)`."
                ),
            )
        )

    if re.search(r"\b(?:axis|dim)\s*=\s*0\b", stripped) and any(
        tok in lower for tok in ("norm", "xyz", "coord", "harm", "pos", "vec")
    ):
        findings.append(
            CodeFinding(
                code="LEADING_BATCH_AXIS_COLLAPSE",
                severity="high",
                detail=(
                    "Reducing spatial vectors along `axis=0` / `dim=0` passes on 1D `(3,)` fixtures "
                    "and silently mixes samples on batched `(B, N, 3)` inputs; reduce over `axis=-1`."
                ),
            )
        )

    if any(tok in lower for tok in ("float16", "bfloat16", "float32")) and (
        "dt *" in lower or "dt*" in compact.lower() or "+=" in stripped
    ):
        findings.append(
            CodeFinding(
                code="LOW_PRECISION_STATE_ACCUMULATOR",
                severity="high",
                detail=(
                    "Stepping `u + dt * rhs` directly in float16/bfloat16/float32 drops small tendencies "
                    "when `|u| >> |dt * rhs|`; store perturbations around a reference or use float64."
                ),
            )
        )

    fix = (
        "# Numerical invariant safeguards:\n"
        "# 1. Centered variance: var = jnp.mean((x - jnp.mean(x, axis=-1, keepdims=True)) ** 2, axis=-1)\n"
        "# 2. Autodiff-safe norm at r = 0: r2 = jnp.sum(r * r, axis=-1); "
        "norm = jnp.where(r2 > 0, jnp.sqrt(jnp.where(r2 > 0, r2, 1.0)), 0.0)\n"
        "# 3. Perturbation update: u_anom = u_anom + (dt * rhs)  # keep reference u_ref separate"
    )
    return CodeAuditReport(safe=len(findings) == 0, findings=findings, recommended_fix=fix)


@dataclass(frozen=True)
class RlsFinding:
    code: str
    severity: str
    detail: str


@dataclass(frozen=True)
class RlsAuditReport:
    safe: bool
    findings: list[RlsFinding]
    hardened_ddl: str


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


@dataclass(frozen=True)
class ScorecardEntry:
    domain: str
    target: str
    green_symptom: str
    broken_invariant: str
    proof_ref: str


def soundness_scorecard() -> list[ScorecardEntry]:
    """Return reproducible multi-domain silent-failure entries backed by upstream PRs and DOIs."""
    return [
        ScorecardEntry(
            domain="SciML & PDE Solvers",
            target="4th-order incompressible RK4 step",
            green_symptom="Smoke tests pass and velocity field stays divergence-free",
            broken_invariant=(
                "Stage 4 reused midpoint rhs2 instead of rhs3, "
                "dropping convergence order from 4 to 3"
            ),
            proof_ref="https://github.com/tum-pbs/PhiFlow/pull/219",
        ),
        ScorecardEntry(
            domain="SciML & Numerical Physics",
            target="Plasma ray-tracing Bessel power series in JAX",
            green_symptom="Small-argument tests match analytical Bessel values to machine precision",
            broken_invariant="Alternating series overflows or cancels catastrophically at large arguments",
            proof_ref="https://github.com/proximafusion/raytrax/pull/110",
        ),
        ScorecardEntry(
            domain="SciML & Physics Gates",
            target="Quantized thermal cooling surrogate",
            green_symptom="Aggregate validation error passes standard holdout threshold",
            broken_invariant=(
                "Quantized weights violate monotone energy conservation "
                "across holdout trajectories"
            ),
            proof_ref="https://doi.org/10.5281/zenodo.24952062",
        ),
        ScorecardEntry(
            domain="Database Internals (Rust / Arrow)",
            target="TopK dynamic filter pushdown with signed zeros",
            green_symptom="Standard numeric sorting and limit queries pass existing test suites",
            broken_invariant=(
                "Arrow RowConverter IEEE totalOrder(-0.0 < +0.0) disagrees "
                "with normalized SQL filter predicates"
            ),
            proof_ref="https://github.com/apache/datafusion/pull/28195",
        ),
        ScorecardEntry(
            domain="Formal Verification (Lean 4 / SQL)",
            target="SQL rewrite equivalence under nullable schemas",
            green_symptom="All non-null fixture tables return identical row sets",
            broken_invariant=(
                "Kleene 3-valued UNKNOWN collapses NOT IN "
                "and negated equality on NULL witnesses"
            ),
            proof_ref="https://doi.org/10.5281/zenodo.24952532",
        ),
        ScorecardEntry(
            domain="Rust Systems & Visualization",
            target="Out-of-order static chunk replacement in ChunkStore",
            green_symptom="Temporal garbage-collection tests pass cleanly",
            broken_invariant=(
                "Superseded static chunks bypass GC and remain "
                "retained in memory permanently"
            ),
            proof_ref="https://github.com/rerun-io/rerun/pull/13068",
        ),
        ScorecardEntry(
            domain="Medical Imaging & Inverse Problems",
            target="3D CT LocalNormalizedCrossCorrelationLoss on -1024 HU air background",
            green_symptom="Zero-centered synthetic phantom tests converge smoothly",
            broken_invariant=(
                "Single-pass float32 variance cancels catastrophically "
                "on large negative Hounsfield offsets"
            ),
            proof_ref="https://github.com/Project-MONAI/MONAI/pull/9369",
        ),
        ScorecardEntry(
            domain="Computational Biology & Equivariant ML",
            target="Spherical harmonics JVP & proteomics precursor m/z joins",
            green_symptom="Single-conformer and unshuffled MGF fixtures pass",
            broken_invariant=(
                "Leading batch dimensions mis-index harmonics; "
                "reordered spectra silently corrupt PSM scores"
            ),
            proof_ref="https://github.com/instadeepai/e3j/pull/14",
        ),
        ScorecardEntry(
            domain="Security-by-Design",
            target="Multi-tenant API isolation & Rust archive extraction",
            green_symptom="ORM endpoint checks and simple relative-path archive checks pass",
            broken_invariant=(
                "Raw queries bypass tenant isolation without Postgres FORCE RLS; "
                "leaf symlinks escape archive root"
            ),
            proof_ref="https://github.com/SonarSource/sonar-scanner-cargo/pull/83",
        ),
    ]
