# SPDX-License-Identifier: Apache-2.0
# Copyright (c) 2026 Zuhal Karadavut

"""Command-line entrypoint for `python -m when_tests_pass`."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from dataclasses import asdict
from pathlib import Path

from when_tests_pass.probers import (
    audit_postgres_rls,
    probe_float32_offset,
    probe_sql_equivalence,
    soundness_scorecard,
)


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="when-tests-pass",
        description="Probe silent numerical, SQL 3VL, signed-zero, and PostgreSQL RLS failure modes.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_float = sub.add_parser(
        "probe-float",
        help="Measure binary32 additive update loss on a background offset.",
    )
    p_float.add_argument("--background", type=float, default=288.15)
    p_float.add_argument("--delta", type=float, default=1e-5)
    p_float.add_argument("--json", action="store_true")

    p_sql = sub.add_parser(
        "probe-sql",
        help="Find Kleene 3VL or IEEE-754 signed-zero SQL counterexamples.",
    )
    p_sql.add_argument("--query", default="not-in-vs-anti-join")
    p_sql.add_argument("--json", action="store_true")

    p_rls = sub.add_parser(
        "audit-rls",
        help="Audit PostgreSQL DDL text or SQL file for RLS tenant bypasses.",
    )
    p_rls.add_argument("--sql", help="Inline SQL DDL string to audit.")
    p_rls.add_argument("--file", type=Path, help="Path to SQL migration file.")
    p_rls.add_argument("--json", action="store_true")

    p_score = sub.add_parser(
        "scorecard",
        help="Print the multi-domain silent-failure soundness scorecard.",
    )
    p_score.add_argument("--json", action="store_true")
    return parser


def run(argv: Sequence[str] | None = None) -> int:
    args = _build_parser().parse_args(argv)

    if args.command == "probe-float":
        rep = probe_float32_offset(args.background, args.delta)
        if args.json:
            sys.stdout.write(json.dumps(asdict(rep), indent=2) + "\n")
        else:
            sys.stdout.write(
                f"Background: {rep.background} | Delta: {rep.delta}\n"
                f"Binary32 update loss: {rep.loss_percent:.2f}% "
                f"(surviving bits: {rep.effective_bits:.1f} / 24.0)\n"
                f"Perturbation-state loss: {rep.perturbation_loss_percent:.4f}%\n"
            )
        return 1 if rep.loss_percent >= 50.0 else 0

    if args.command == "probe-sql":
        sql_rep = probe_sql_equivalence(args.query)
        if args.json:
            sys.stdout.write(json.dumps(asdict(sql_rep), indent=2) + "\n")
        else:
            status = "SOUND" if sql_rep.sound else "COUNTEREXAMPLE FOUND"
            sys.stdout.write(
                f"[{status}] {sql_rep.broken_invariant}\n{sql_rep.witness_description}\n"
            )
        return 0 if sql_rep.sound else 1

    if args.command == "audit-rls":
        ddl = ""
        if args.file is not None:
            ddl = args.file.read_text(encoding="utf-8")
        elif args.sql is not None:
            ddl = str(args.sql)
        else:
            sys.stderr.write("Pass either --sql or --file to audit-rls.\n")
            return 2
        rls_rep = audit_postgres_rls(ddl)
        if args.json:
            sys.stdout.write(
                json.dumps(
                    {
                        "safe": rls_rep.safe,
                        "findings": [asdict(f) for f in rls_rep.findings],
                        "hardened_ddl": rls_rep.hardened_ddl,
                    },
                    indent=2,
                )
                + "\n"
            )
        else:
            for f in rls_rep.findings:
                sys.stdout.write(f"[{f.severity.upper()}] {f.code}: {f.detail}\n")
            if rls_rep.safe:
                sys.stdout.write("RLS audit clean.\n")
        return 0 if rls_rep.safe else 1

    entries = soundness_scorecard()
    if args.json:
        sys.stdout.write(json.dumps([asdict(e) for e in entries], indent=2) + "\n")
    else:
        for e in entries:
            sys.stdout.write(
                f"- [{e.domain}] {e.target}: {e.broken_invariant} ({e.proof_ref})\n"
            )
    return 0


def main() -> None:
    sys.exit(run())
