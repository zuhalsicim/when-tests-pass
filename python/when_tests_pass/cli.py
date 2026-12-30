# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

"""Command-line entrypoint for `python -m when_tests_pass`."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from dataclasses import asdict
from pathlib import Path

from when_tests_pass.probers import (
    audit_numerical_code,
    audit_postgres_rls,
    audit_rust_boundaries,
    probe_convergence_order,
    probe_float32_offset,
    probe_sql_equivalence,
    soundness_scorecard,
)


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="when-tests-pass",
        description="Probe silent numerical, Python/JAX, SQL 3VL, signed-zero, and PostgreSQL RLS bugs.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_float = sub.add_parser(
        "probe-float",
        help="Measure binary32 additive update loss on a background offset.",
    )
    p_float.add_argument("--background", type=float, default=288.15)
    p_float.add_argument("--delta", type=float, default=1e-5)
    p_float.add_argument("--json", action="store_true")

    p_code = sub.add_parser(
        "probe-code",
        help="Scan Python, NumPy, JAX, or PyTorch numerical code for silent precision and JVP pitfalls.",
    )
    p_code.add_argument("--code", help="Inline Python/JAX/PyTorch snippet to scan.")
    p_code.add_argument("--file", type=Path, help="Path to Python source file to scan.")
    p_code.add_argument("--json", action="store_true")

    p_sql = sub.add_parser(
        "probe-sql",
        help="Find Kleene 3VL, unnested COUNT(*), or IEEE-754 signed-zero SQL counterexamples.",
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

    p_order = sub.add_parser(
        "probe-order",
        help="Verify Richardson step-halving convergence order from comma-separated steps and errors.",
    )
    p_order.add_argument(
        "--steps",
        required=True,
        help="Comma-separated step sizes, e.g. 0.1,0.05,0.025",
    )
    p_order.add_argument(
        "--errors",
        required=True,
        help="Comma-separated errors, e.g. 1e-3,1.25e-4,1.56e-5",
    )
    p_order.add_argument("--expected-order", type=float, default=4.0)
    p_order.add_argument("--tolerance", type=float, default=0.35)
    p_order.add_argument("--json", action="store_true")

    p_rust = sub.add_parser(
        "probe-rust",
        help="Scan Rust source for NaN partial_cmp unwraps, u32 dim overflows, and UTF-8 slicing traps.",
    )
    p_rust.add_argument("--code", help="Inline Rust snippet to scan.")
    p_rust.add_argument("--file", type=Path, help="Path to Rust source file or directory to scan.")
    p_rust.add_argument("--json", action="store_true")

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

    if args.command == "probe-code":
        if args.file is not None and args.file.is_dir():
            dir_findings: list[dict[str, object]] = []
            for py_path in sorted(args.file.rglob("*.py")):
                if any(
                    part in {".git", ".venv", "venv", "tests", "test", "node_modules", "build", "dist"}
                    for part in py_path.parts
                ):
                    continue
                if (
                    py_path.name == "conftest.py"
                    or py_path.name.startswith("test_")
                    or py_path.name.endswith("_test.py")
                ):
                    continue
                rep_item = audit_numerical_code(py_path.read_text(encoding="utf-8", errors="replace"))
                if not rep_item.safe:
                    dir_findings.append(
                        {
                            "file": str(py_path),
                            "findings": [asdict(f) for f in rep_item.findings],
                        }
                    )
            if args.json:
                sys.stdout.write(
                    json.dumps({"safe": len(dir_findings) == 0, "files": dir_findings}, indent=2) + "\n"
                )
            else:
                for item in dir_findings:
                    findings_list = item["findings"]
                    if isinstance(findings_list, list):
                        for f_dict in findings_list:
                            if isinstance(f_dict, dict):
                                sys.stdout.write(
                                    f"{item['file']}: [{str(f_dict.get('severity', '')).upper()}] "
                                    f"{f_dict.get('code')}: {f_dict.get('detail')}\n"
                                )
                if not dir_findings:
                    sys.stdout.write("Numerical directory scan clean.\n")
            return 0 if not dir_findings else 1

        source = ""
        if args.file is not None:
            source = args.file.read_text(encoding="utf-8")
        elif args.code is not None:
            source = str(args.code)
        else:
            sys.stderr.write("Pass either --code or --file to probe-code.\n")
            return 2
        code_rep = audit_numerical_code(source)
        if args.json:
            sys.stdout.write(
                json.dumps(
                    {
                        "safe": code_rep.safe,
                        "findings": [asdict(f) for f in code_rep.findings],
                        "recommended_fix": code_rep.recommended_fix,
                    },
                    indent=2,
                )
                + "\n"
            )
        else:
            for finding in code_rep.findings:
                sys.stdout.write(
                    f"[{finding.severity.upper()}] {finding.code}: {finding.detail}\n"
                )
            if code_rep.safe:
                sys.stdout.write("Numerical code scan clean.\n")
        return 0 if code_rep.safe else 1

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
            for rls_finding in rls_rep.findings:
                sys.stdout.write(
                    f"[{rls_finding.severity.upper()}] {rls_finding.code}: {rls_finding.detail}\n"
                )
            if rls_rep.safe:
                sys.stdout.write("RLS audit clean.\n")
        return 0 if rls_rep.safe else 1

    if args.command == "probe-order":
        try:
            step_vals = [float(x.strip()) for x in str(args.steps).split(",") if x.strip()]
            err_vals = [float(x.strip()) for x in str(args.errors).split(",") if x.strip()]
            if len(step_vals) != len(err_vals):
                sys.stderr.write("--steps and --errors must have the same number of entries.\n")
                return 2
            order_rep = probe_convergence_order(
                list(zip(step_vals, err_vals, strict=True)),
                expected_order=float(args.expected_order),
                tolerance=float(args.tolerance),
            )
        except ValueError as exc:
            sys.stderr.write(f"{exc}\n")
            return 2
        if args.json:
            sys.stdout.write(json.dumps(asdict(order_rep), indent=2) + "\n")
        else:
            verdict = "ORDER VERIFIED" if order_rep.passed else "ORDER DROP DETECTED"
            sys.stdout.write(f"[{verdict}] {order_rep.detail}\n")
        return 0 if order_rep.passed else 1

    if args.command == "probe-rust":
        if args.file is not None and args.file.is_dir():
            rust_dir_findings: list[dict[str, object]] = []
            for rs_path in sorted(args.file.rglob("*.rs")):
                if any(
                    part in {".git", "target", "tests", "benches", "examples"}
                    for part in rs_path.parts
                ):
                    continue
                rep_rs = audit_rust_boundaries(rs_path.read_text(encoding="utf-8", errors="replace"))
                if not rep_rs.safe:
                    rust_dir_findings.append(
                        {
                            "file": str(rs_path),
                            "findings": [asdict(f) for f in rep_rs.findings],
                        }
                    )
            if args.json:
                sys.stdout.write(
                    json.dumps(
                        {"safe": len(rust_dir_findings) == 0, "files": rust_dir_findings},
                        indent=2,
                    )
                    + "\n"
                )
            else:
                for item in rust_dir_findings:
                    f_list = item["findings"]
                    if isinstance(f_list, list):
                        for f_dict in f_list:
                            if isinstance(f_dict, dict):
                                sys.stdout.write(
                                    f"{item['file']}: [{str(f_dict.get('severity', '')).upper()}] "
                                    f"{f_dict.get('code')}: {f_dict.get('detail')}\n"
                                )
                if not rust_dir_findings:
                    sys.stdout.write("Rust boundary scan clean.\n")
            return 0 if not rust_dir_findings else 1

        rs_source = ""
        if args.file is not None:
            rs_source = args.file.read_text(encoding="utf-8")
        elif args.code is not None:
            rs_source = str(args.code)
        else:
            sys.stderr.write("Pass either --code or --file to probe-rust.\n")
            return 2
        rust_rep = audit_rust_boundaries(rs_source)
        if args.json:
            sys.stdout.write(
                json.dumps(
                    {
                        "safe": rust_rep.safe,
                        "findings": [asdict(f) for f in rust_rep.findings],
                        "recommended_fix": rust_rep.recommended_fix,
                    },
                    indent=2,
                )
                + "\n"
            )
        else:
            for rust_finding in rust_rep.findings:
                sys.stdout.write(
                    f"[{rust_finding.severity.upper()}] {rust_finding.code}: {rust_finding.detail}\n"
                )
            if rust_rep.safe:
                sys.stdout.write("Rust boundary scan clean.\n")
        return 0 if rust_rep.safe else 1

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
