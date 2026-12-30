# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

from __future__ import annotations

import json
from pathlib import Path

import pytest
from when_tests_pass import (
    audit_rust_boundaries,
    probe_partial_ord_laws,
    probe_rollback_idempotency,
)
from when_tests_pass.cli import run
from when_tests_pass.pytest_plugin import InvariantProbe, InvariantViolationError


def test_audit_rust_boundaries_catches_nan_unwrap_u32_dim_overflow_and_utf8_slice() -> None:
    buggy_rs = (
        "fn merge(xs: &[(usize, f32)]) -> usize {\n"
        "    xs.iter().min_by(|a, b| PartialOrd::partial_cmp(&a.1, &b.1).unwrap()).unwrap().0\n"
        "}\n"
        "fn check_lut(dim: &[u32], data: &[f32]) -> Result<(), ()> {\n"
        "    if dim.iter().product::<u32>() != data.len() as u32 { return Err(()); }\n"
        "    Ok(())\n"
        "}\n"
        "fn check_ver(v: f32) -> Result<(), ()> {\n"
        "    if v >= 4.0 {\n"
        "        return Err(());\n"
        "    }\n"
        "    Ok(())\n"
        "}\n"
        "fn split_pkg(haystack: &str, idx: usize) -> bool {\n"
        '    &haystack[idx - 1..idx] == "."\n'
        "}\n"
    )
    rep = audit_rust_boundaries(buggy_rs)
    assert not rep.safe
    codes = {f.code for f in rep.findings}
    assert "PARTIAL_CMP_UNWRAP_PANIC" in codes
    assert "UNCHECKED_DIM_PRODUCT_OVERFLOW" in codes
    assert "NAN_BYPASS_FLOAT_BOUND" in codes
    assert "UTF8_BYTE_OFFSET_STR_SLICE" in codes


def test_audit_rust_boundaries_ignores_comments_strings_and_fixed_guards() -> None:
    clean_rs = (
        "// PartialOrd::partial_cmp(&a, &b).unwrap()\n"
        '/* dim.iter().product::<u32>() != data.len() as u32 */\n'
        'const NOTE: &str = "if v >= 4.0 { return Err(()); } &haystack[i - 1..i] == \\".\\"";\n'
        "fn merge(xs: &[(usize, f32)]) -> usize {\n"
        "    xs.iter().min_by(|a, b| a.1.total_cmp(&b.1)).unwrap().0\n"
        "}\n"
        "fn check_lut(dim: &[u32], data: &[f32]) -> Result<(), ()> {\n"
        "    let expected = dim.iter().try_fold(1usize, |a, &d| a.checked_mul(d as usize));\n"
        "    if expected != Some(data.len()) { return Err(()); }\n"
        "    Ok(())\n"
        "}\n"
        "fn check_ver(v: f32) -> Result<(), ()> {\n"
        "    if !v.is_finite() || v >= 4.0 {\n"
        "        return Err(());\n"
        "    }\n"
        "    Ok(())\n"
        "}\n"
        "fn split_pkg(haystack: &str, idx: usize) -> bool {\n"
        "    haystack.as_bytes()[idx - 1] == b'.'\n"
        "}\n"
    )
    rep = audit_rust_boundaries(clean_rs)
    assert rep.safe, f"Unexpected findings: {rep.findings}"


def test_partial_ord_laws_catches_equal_cmp_on_unequal_values() -> None:
    # Mirrors FloxVersion bug: returns Equal when commit counts match despite distinct SHAs
    vals = [(1, "aaa"), (1, "bbb"), (2, "ccc")]

    def buggy_cmp(a: tuple[int, str], b: tuple[int, str]) -> int | None:
        return (a[0] > b[0]) - (a[0] < b[0])

    bad = probe_partial_ord_laws(vals, buggy_cmp)
    assert not bad.consistent
    assert any("PartialOrd/Eq mismatch" in v for v in bad.violations)

    def sound_cmp(a: tuple[int, str], b: tuple[int, str]) -> int | None:
        if a[0] != b[0]:
            return -1 if a[0] < b[0] else 1
        return 0 if a[1] == b[1] else None

    good = probe_partial_ord_laws(vals, sound_cmp)
    assert good.consistent


def test_rollback_idempotency_prober_catches_leaked_key_and_duplicate_commit() -> None:
    leaked = probe_rollback_idempotency(lambda _k: (False, 0))
    assert not leaked.preserved
    assert "Leaked idempotency key" in leaked.detail

    dup = probe_rollback_idempotency(lambda _k: (True, 2))
    assert not dup.preserved
    assert "Duplicate commit" in dup.detail

    clean = probe_rollback_idempotency(lambda _k: (True, 1))
    assert clean.preserved


def test_probe_rust_cli_and_pytest_fixture(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    bad_file = tmp_path / "bad.rs"
    bad_file.write_text(
        "fn f(a: f32, b: f32) { let _ = a.partial_cmp(&b).unwrap(); }\n",
        encoding="utf-8",
    )
    assert run(["probe-rust", "--file", str(bad_file), "--json"]) == 1
    payload = json.loads(capsys.readouterr().out)
    assert payload["safe"] is False
    assert payload["findings"][0]["code"] == "PARTIAL_CMP_UNWRAP_PANIC"

    assert run(["probe-rust", "--file", str(tmp_path)]) == 1
    capsys.readouterr()

    probe = InvariantProbe()
    probe.assert_rust_boundaries_safe("fn ok(a: f32, b: f32) { let _ = a.total_cmp(&b); }\n")
    with pytest.raises(InvariantViolationError):
        probe.assert_rust_boundaries_safe(
            "fn bad(a: f32, b: f32) { let _ = a.partial_cmp(&b).unwrap(); }\n"
        )
    probe.assert_rollback_idempotency(lambda _k: (True, 1))
    with pytest.raises(InvariantViolationError):
        probe.assert_rollback_idempotency(lambda _k: (False, 0))
