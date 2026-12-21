# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

"""IEEE-754 binary32 rounding and comment-aware SQL/Python lexical helpers."""

from __future__ import annotations

import io
import math
import re
import struct
import tokenize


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


def _strip_python_comments_and_strings(source: str) -> str:
    """Strip Python comments and string literals while preserving exact code spacing."""
    try:
        lines = source.splitlines(keepends=True)
        spans: list[tuple[tuple[int, int], tuple[int, int], str]] = []
        for tok in tokenize.generate_tokens(io.StringIO(source).readline):
            if tok.type == tokenize.COMMENT:
                spans.append((tok.start, tok.end, ""))
            elif tok.type == tokenize.STRING:
                spans.append((tok.start, tok.end, '""'))
        if not spans:
            return source
        line_offsets = [0]
        for ln in lines:
            line_offsets.append(line_offsets[-1] + len(ln))
        chars = list(source)
        for (srow, scol), (erow, ecol), repl in reversed(spans):
            start_idx = line_offsets[srow - 1] + scol
            end_idx = line_offsets[erow - 1] + ecol
            newline_count = source[start_idx:end_idx].count("\n")
            chars[start_idx:end_idx] = list(repl + ("\n" * newline_count))
        return "".join(chars)
    except (tokenize.TokenError, IndentationError, SyntaxError):
        return _strip_python_comments(source)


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
