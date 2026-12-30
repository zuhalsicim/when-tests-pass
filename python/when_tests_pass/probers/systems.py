# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

"""Systems boundary, PartialOrd consistency, and rollback-idempotency invariant probers."""

from __future__ import annotations

import re
from collections.abc import Callable, Sequence
from typing import TypeVar

from when_tests_pass.probers.models import (
    CodeFinding,
    PartialOrdReport,
    RollbackIdempotencyReport,
    RustAuditReport,
)

T = TypeVar("T")


def _strip_rust_comments_and_strings(source: str) -> str:
    """Strip Rust comments and string/char literals while preserving line structure and lifetimes."""
    out: list[str] = []
    n = len(source)
    i = 0

    while i < n:
        ch = source[i]
        # Line comment
        if ch == "/" and i + 1 < n and source[i + 1] == "/":
            i += 2
            while i < n and source[i] != "\n":
                i += 1
            continue
        # Nested block comment
        if ch == "/" and i + 1 < n and source[i + 1] == "*":
            depth = 1
            i += 2
            while i < n and depth > 0:
                if source[i] == "/" and i + 1 < n and source[i + 1] == "*":
                    depth += 1
                    i += 2
                elif source[i] == "*" and i + 1 < n and source[i + 1] == "/":
                    depth -= 1
                    i += 2
                else:
                    if source[i] == "\n":
                        out.append("\n")
                    i += 1
            out.append(" ")
            continue
        # Raw string literal: r#"..."# or br#"..."#
        if ch == "r" or (ch == "b" and i + 1 < n and source[i + 1] == "r"):
            start_hashes = i + 2 if ch == "b" else i + 1
            hashes = 0
            while start_hashes + hashes < n and source[start_hashes + hashes] == "#":
                hashes += 1
            if start_hashes + hashes < n and source[start_hashes + hashes] == '"':
                out.append('""')
                i = start_hashes + hashes + 1
                while i < n:
                    if source[i] == "\n":
                        out.append("\n")
                    elif source[i] == '"':
                        matched = 0
                        while (
                            matched < hashes
                            and i + 1 + matched < n
                            and source[i + 1 + matched] == "#"
                        ):
                            matched += 1
                        if matched == hashes:
                            i += 1 + hashes
                            break
                    i += 1
                continue
        # Normal or byte string literal
        if ch == '"' or (ch == "b" and i + 1 < n and source[i + 1] == '"'):
            out.append('""')
            i += 2 if ch == "b" else 1
            while i < n:
                if source[i] == "\\":
                    if i + 1 < n and source[i + 1] == "\n":
                        out.append("\n")
                    i += 2
                elif source[i] == '"':
                    i += 1
                    break
                else:
                    if source[i] == "\n":
                        out.append("\n")
                    i += 1
            continue
        # Char literal vs lifetime ('a vs 'x' or '\n')
        if ch == "'":
            if i + 1 < n and source[i + 1] == "\\":
                out.append("''")
                i += 2
                while i < n and source[i] != "'" and source[i] != "\n":
                    i += 1
                if i < n and source[i] == "'":
                    i += 1
                continue
            if i + 2 < n and source[i + 2] == "'" and source[i + 1] != "\n":
                out.append("''")
                i += 3
                continue
            out.append(ch)
            i += 1
            continue

        out.append(ch)
        i += 1

    return "".join(out)


def audit_rust_boundaries(source: str) -> RustAuditReport:
    """Scan Rust source for NaN partial_cmp unwraps, dim u32 overflow, NaN bound bypasses,
    and multi-byte UTF-8 string slicing traps."""
    stripped = _strip_rust_comments_and_strings(source)
    lines = stripped.splitlines()
    findings: list[CodeFinding] = []
    seen_codes: set[str] = set()

    partial_cmp_re = re.compile(r"\bpartial_cmp\s*\([^)]*\)\s*\.(?:unwrap|expect)\s*\(")
    dim_prod_re = re.compile(r"\.product::<\s*(?:u16|u32|i32)\s*>\s*\(\s*\)")
    float_bound_re = re.compile(r"\bif\b[^{]*?(?:>=|<=|>|<)\s*-?\d+\.\d+")
    str_slice_re = re.compile(r"&\s*[A-Za-z_][A-Za-z0-9_]*\s*\[[^\]]*-\s*1\s*\.\.[^\]]*\]")

    for idx, line in enumerate(lines):
        lineno = idx + 1

        if "PARTIAL_CMP_UNWRAP_PANIC" not in seen_codes and partial_cmp_re.search(line):
            seen_codes.add("PARTIAL_CMP_UNWRAP_PANIC")
            findings.append(
                CodeFinding(
                    code="PARTIAL_CMP_UNWRAP_PANIC",
                    severity="high",
                    detail=(
                        f"Line {lineno}: `.partial_cmp(...).unwrap()` panics on NaN "
                        "(including `inf - inf` from finite f32 overflow); use `f32::total_cmp` "
                        "or `unwrap_or_else` with an explicit NaN ordering."
                    ),
                )
            )

        if "UNCHECKED_DIM_PRODUCT_OVERFLOW" not in seen_codes and dim_prod_re.search(line):
            window = "\n".join(lines[max(0, idx - 2) : min(len(lines), idx + 3)])
            if any(tok in window for tok in (".len()", "dim", "as u32", "as u16", "as usize")):
                seen_codes.add("UNCHECKED_DIM_PRODUCT_OVERFLOW")
                findings.append(
                    CodeFinding(
                        code="UNCHECKED_DIM_PRODUCT_OVERFLOW",
                        severity="critical",
                        detail=(
                            f"Line {lineno}: unchecked `.product::<u32>()` wraps in release "
                            "builds (for example `641 * 6700417 == 1 mod 2^32`), bypassing "
                            "length validation; accumulate with `try_fold` and `checked_mul`."
                        ),
                    )
                )

        if "NAN_BYPASS_FLOAT_BOUND" not in seen_codes and float_bound_re.search(line):
            after = "\n".join(lines[idx : min(len(lines), idx + 4)])
            around = "\n".join(lines[max(0, idx - 5) : idx + 1])
            has_reject = bool(re.search(r"\b(?:bail!|Err\s*\(|ensure!)", after))
            has_nan_guard = any(
                tok in around for tok in ("is_finite()", "is_nan()", "total_cmp(")
            )
            if has_reject and not has_nan_guard:
                seen_codes.add("NAN_BYPASS_FLOAT_BOUND")
                findings.append(
                    CodeFinding(
                        code="NAN_BYPASS_FLOAT_BOUND",
                        severity="high",
                        detail=(
                            f"Line {lineno}: float bound guard rejects via comparison without "
                            "checking `.is_finite()` / `.is_nan()`, so `NaN` silently passes "
                            "validation because comparisons with `NaN` evaluate to `false`."
                        ),
                    )
                )

        if "UTF8_BYTE_OFFSET_STR_SLICE" not in seen_codes and str_slice_re.search(line):
            pair = "\n".join(lines[idx : min(len(lines), idx + 2)])
            if re.search(r'(?:==|!=)\s*""', pair) and ".as_bytes()" not in line:
                seen_codes.add("UTF8_BYTE_OFFSET_STR_SLICE")
                findings.append(
                    CodeFinding(
                        code="UTF8_BYTE_OFFSET_STR_SLICE",
                        severity="high",
                        detail=(
                            f"Line {lineno}: subtracting 1 from a byte offset to slice `&str` "
                            "panics on multi-byte UTF-8 characters before the delimiter; "
                            "inspect `s.as_bytes()[offset - 1]` instead."
                        ),
                    )
                )

    fix = (
        "// Rust boundary safeguards:\n"
        "// 1. NaN-safe ordering: a.total_cmp(&b) or partial_cmp(...).unwrap_or(Ordering::Equal)\n"
        "// 2. Checked dimension product: dims.iter().try_fold(1usize, |a, &d| a.checked_mul(d as usize))\n"
        "// 3. Finite float validation: if !v.is_finite() || v >= limit { return Err(...); }\n"
        "// 4. UTF-8 safe ASCII byte check: s.as_bytes()[idx - 1] == b'.'"
    )
    return RustAuditReport(safe=len(findings) == 0, findings=findings, recommended_fix=fix)


def probe_partial_ord_laws(
    values: Sequence[T],
    compare: Callable[[T, T], int | None],
    *,
    eq: Callable[[T, T], bool] | None = None,
) -> PartialOrdReport:
    """Verify reflexivity, antisymmetry, equality agreement, and transitivity on `values`.

    `compare(a, b)` must return `-1` (`Less`), `0` (`Equal`), `1` (`Greater`), or `None`
    (incomparable), matching Rust `PartialOrd::partial_cmp`.
    """
    eq_fn: Callable[[T, T], bool] = eq if eq is not None else (lambda a, b: bool(a == b))
    violations: list[str] = []
    n = len(values)
    checked = 0

    matrix: list[list[int | None]] = [[None] * n for _ in range(n)]
    for i in range(n):
        for j in range(n):
            raw = compare(values[i], values[j])
            if raw is None:
                norm: int | None = None
            elif raw < 0:
                norm = -1
            elif raw > 0:
                norm = 1
            else:
                norm = 0
            matrix[i][j] = norm
            checked += 1

    for i in range(n):
        same_self = eq_fn(values[i], values[i])
        if same_self and matrix[i][i] != 0:
            violations.append(
                f"Reflexivity broken for {values[i]!r}: eq=True but cmp={matrix[i][i]!r}."
            )
        for j in range(i + 1, n):
            cij = matrix[i][j]
            cji = matrix[j][i]
            expected_rev = None if cij is None else -cij
            if cji != expected_rev:
                violations.append(
                    f"Antisymmetry broken for ({values[i]!r}, {values[j]!r}): "
                    f"cmp(a, b)={cij!r} vs cmp(b, a)={cji!r}."
                )
            is_eq = eq_fn(values[i], values[j])
            if (cij == 0) != is_eq:
                violations.append(
                    f"PartialOrd/Eq mismatch for ({values[i]!r}, {values[j]!r}): "
                    f"cmp={cij!r} but eq={is_eq}."
                )

    for i in range(n):
        for j in range(n):
            cij = matrix[i][j]
            if cij not in (-1, 0):
                continue
            for k in range(n):
                cjk = matrix[j][k]
                if cij == -1 and cjk in (-1, 0) and matrix[i][k] != -1:
                    violations.append(
                        f"Transitivity broken for ({values[i]!r}, {values[j]!r}, {values[k]!r}): "
                        f"cmp(a,b)={cij}, cmp(b,c)={cjk}, cmp(a,c)={matrix[i][k]!r}."
                    )
                elif cij == 0 and cjk == -1 and matrix[i][k] != -1:
                    violations.append(
                        f"Transitivity broken for ({values[i]!r}, {values[j]!r}, {values[k]!r}): "
                        f"cmp(a,b)=0, cmp(b,c)=-1, cmp(a,c)={matrix[i][k]!r}."
                    )

    consistent = len(violations) == 0
    detail = (
        f"Verified PartialOrd/Eq consistency across {checked} pairs."
        if consistent
        else f"Found {len(violations)} PartialOrd/Eq violation(s): {violations[0]}"
    )
    return PartialOrdReport(
        consistent=consistent,
        checked_pairs=checked,
        violations=violations,
        detail=detail,
    )


def probe_rollback_idempotency(
    run_failed_then_retry: Callable[[str], tuple[bool, int]],
    *,
    idempotency_key: str = "wtpass-rollback-probe-key",
) -> RollbackIdempotencyReport:
    """Verify that rolling back a failed transaction clears its idempotency key for clean retry.

    `run_failed_then_retry(key)` must execute one failing transaction (that rolls back) followed
    by one retry with the same `key` once the failure clears, returning
    `(applied_after_retry, total_committed_apply_count)`.
    """
    applied_after_retry, apply_count = run_failed_then_retry(idempotency_key)
    preserved = bool(applied_after_retry) and apply_count == 1
    if preserved:
        detail = (
            f"Rollback cleanly released idempotency key {idempotency_key!r}: "
            "retry applied exactly once."
        )
    elif not applied_after_retry or apply_count == 0:
        detail = (
            f"Leaked idempotency key {idempotency_key!r} after rollback: "
            f"retry silently skipped compensated effect (apply_count={apply_count})."
        )
    else:
        detail = (
            f"Duplicate commit detected for idempotency key {idempotency_key!r}: "
            f"expected apply_count=1 after retry, got {apply_count}."
        )
    return RollbackIdempotencyReport(
        preserved=preserved,
        applied_after_retry=bool(applied_after_retry),
        apply_count=int(apply_count),
        detail=detail,
    )
