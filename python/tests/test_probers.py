# SPDX-License-Identifier: Apache-2.0
# Copyright (c) 2026 Zuhal Karadavut

from __future__ import annotations

import json
from pathlib import Path

import pytest
from when_tests_pass import (
    audit_numerical_code,
    audit_postgres_rls,
    probe_float32_offset,
    probe_sql_equivalence,
    soundness_scorecard,
)
from when_tests_pass.cli import run


def test_float32_offset_detects_climate_stencil_underflow() -> None:
    rep = probe_float32_offset(288.15, 1e-5)
    assert rep.loss_percent == 100.0
    assert rep.effective_bits == 0.0
    assert rep.perturbation_loss_percent < 0.05
    assert "test_perturbation_state_preserves_tendency" in rep.pytest_snippet


def test_sql_prober_distinguishes_nullable_counterexamples_from_guarded_queries() -> None:
    null_rep = probe_sql_equivalence(
        "SELECT id FROM orders WHERE id NOT IN (SELECT id FROM blocked)"
    )
    assert not null_rep.sound
    assert "NULL" in null_rep.witness_description

    # Non-null literal NOT IN and NOT NULL-guarded subqueries must NOT trigger false positives
    assert probe_sql_equivalence("SELECT id FROM orders WHERE id NOT IN (10, 20)").sound
    assert probe_sql_equivalence(
        "SELECT id FROM orders WHERE id NOT IN (SELECT id FROM blocked WHERE id IS NOT NULL)"
    ).sound
    assert probe_sql_equivalence(
        "SELECT id FROM events WHERE status <> 'archived' AND status IS NOT NULL"
    ).sound

    zero_rep = probe_sql_equivalence("signed-zero-topk")
    assert not zero_rep.sound
    assert "totalOrder" in zero_rep.broken_invariant

    cnt_rep = probe_sql_equivalence(
        "SELECT c.id, COUNT(*) FROM customers c LEFT JOIN orders o ON c.id = o.id GROUP BY c.id"
    )
    assert not cnt_rep.sound
    assert cnt_rep.pattern == "left-join-count-star"
    assert probe_sql_equivalence(
        "SELECT c.id, COUNT(o.id) FROM customers c LEFT JOIN orders o ON c.id = o.id GROUP BY c.id"
    ).sound


def test_numerical_code_auditor_catches_jax_variance_norm_and_batch_axis_bugs() -> None:
    buggy_jax = (
        "var = jnp.mean(x * x) - jnp.mean(x) ** 2\n"
        "norm_r = jnp.linalg.norm(r_xyz, axis=0)\n"
        "u = jnp.float32(u) + dt * rhs\n"
    )
    rep = audit_numerical_code(buggy_jax)
    assert not rep.safe
    codes = {f.code for f in rep.findings}
    assert "SINGLE_PASS_VARIANCE_CANCELLATION" in codes
    assert "UNSAFE_NORM_ZERO_GRADIENT" in codes
    assert "LEADING_BATCH_AXIS_COLLAPSE" in codes
    assert "LOW_PRECISION_STATE_ACCUMULATOR" in codes


def test_postgres_rls_auditor_catches_missing_force_and_with_check() -> None:
    weak_ddl = (
        "CREATE TABLE invoices (id uuid, tenant_id uuid);\n"
        "ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;\n"
        "CREATE VIEW invoices_v AS SELECT * FROM invoices;\n"
        "CREATE POLICY inv_pol ON invoices FOR SELECT "
        "USING (tenant_id = current_setting('app.tenant_id')::uuid);"
    )
    audit = audit_postgres_rls(weak_ddl)
    assert not audit.safe
    codes = {f.code for f in audit.findings}
    assert "RLS_NOT_FORCED_FOR_OWNER" in codes
    assert "MISSING_WITH_CHECK" in codes
    assert "VIEW_WITHOUT_SECURITY_INVOKER" in codes

    clean_audit = audit_postgres_rls(
        "CREATE TABLE invoices (id uuid, tenant_id uuid);\n" + audit.hardened_ddl
    )
    assert clean_audit.safe


def test_cli_commands_and_exit_codes(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    assert run(["probe-float", "--background", "288.15", "--delta", "1e-5"]) == 1
    assert "100.00%" in capsys.readouterr().out

    assert run(["probe-code", "--code", "v = jnp.mean(x * x) - jnp.mean(x) ** 2"]) == 1
    assert "SINGLE_PASS_VARIANCE_CANCELLATION" in capsys.readouterr().out

    assert run(["probe-sql", "--query", "not-in-vs-anti-join", "--json"]) == 1
    payload = json.loads(capsys.readouterr().out)
    assert payload["sound"] is False

    sql_file = tmp_path / "m.sql"
    sql_file.write_text("CREATE TABLE docs (id int, tenant_id uuid);", encoding="utf-8")
    assert run(["audit-rls", "--file", str(sql_file)]) == 1
    assert "RLS_NOT_ENABLED" in capsys.readouterr().out

    assert run(["scorecard"]) == 0
    assert len(soundness_scorecard()) == 9
    capsys.readouterr()


def test_float32_overflow_and_non_finite_inputs_fail_closed(
    capsys: pytest.CaptureFixture[str],
) -> None:
    over = probe_float32_offset(1.0e40, 1.0)
    assert over.loss_percent == 100.0
    assert over.effective_bits == 0.0

    nan_rep = probe_float32_offset(float("nan"), 1.0e-5)
    assert nan_rep.loss_percent == 100.0
    assert nan_rep.effective_bits == 0.0

    assert run(["probe-float", "--background", "1e40", "--delta", "1.0"]) == 1
    capsys.readouterr()


def test_balanced_not_in_and_comment_stripping_prevent_false_negatives() -> None:
    # Outer IS NOT NULL must not mask a nullable subquery inside NOT IN (...)
    outer_guard = probe_sql_equivalence(
        "SELECT id FROM orders WHERE (id NOT IN (SELECT cust_id FROM blocked)) AND (id IS NOT NULL)"
    )
    assert not outer_guard.sound
    assert outer_guard.pattern == "not-in-vs-anti-join"

    # Non-null literal NOT IN followed by another parenthesized predicate must remain sound
    two_parens = probe_sql_equivalence(
        "SELECT id FROM orders WHERE id NOT IN (10, 20) AND status IN ('open', 'paid')"
    )
    assert two_parens.sound

    # Second NOT IN clause with nullable subquery must still be caught
    second_clause = probe_sql_equivalence(
        "SELECT id FROM orders WHERE status NOT IN ('void') AND id NOT IN (SELECT id FROM blocked)"
    )
    assert not second_clause.sound

    # Commented-out safe guards must not silence numerical or RLS findings
    commented_norm = audit_numerical_code(
        "n = jnp.linalg.norm(r_xyz)  # TODO: add safe_norm with eps = 1e-8"
    )
    assert not commented_norm.safe
    assert any(f.code == "UNSAFE_NORM_ZERO_GRADIENT" for f in commented_norm.findings)

    commented_rls = audit_postgres_rls(
        'CREATE UNLOGGED TABLE "app"."clinical-notes" (id uuid, tenant_id uuid);\n'
        'ALTER TABLE "app"."clinical-notes" ENABLE ROW LEVEL SECURITY;\n'
        '-- TODO: ALTER TABLE "app"."clinical-notes" FORCE ROW LEVEL SECURITY;\n'
    )
    assert not commented_rls.safe
    assert any(f.code == "RLS_NOT_FORCED_FOR_OWNER" for f in commented_rls.findings)
    assert "CREATE POLICY clinical_notes_tenant_isolation" in commented_rls.hardened_ddl


def test_step_halving_convergence_order_catches_rk4_stage_bug(
    capsys: pytest.CaptureFixture[str],
) -> None:
    from when_tests_pass import measure_step_convergence, probe_convergence_order

    # True 4th-order scheme: error scales as 0.08 * h^4
    sound_rk4 = measure_step_convergence(lambda h: 0.08 * (h**4), expected_order=4.0)
    assert sound_rk4.passed
    assert sound_rk4.min_observed_order > 3.95

    # Stage-4 rhs2 reuse bug (PhiFlow #219 pattern): point error at h=0.1 is 8e-5 < 1e-3,
    # yet error scales as 0.08 * h^3 (3rd order instead of 4th order).
    buggy_rk4 = measure_step_convergence(lambda h: 0.08 * (h**3), expected_order=4.0)
    assert buggy_rk4.errors[0] < 1e-3
    assert not buggy_rk4.passed
    assert abs(buggy_rk4.min_observed_order - 3.0) < 1e-6

    assert (
        run(
            [
                "probe-order",
                "--steps",
                "0.1,0.05,0.025",
                "--errors",
                "8e-5,1e-5,1.25e-6",
                "--expected-order",
                "4.0",
            ]
        )
        == 1
    )
    assert "ORDER DROP DETECTED" in capsys.readouterr().out

    exact_zero = probe_convergence_order([(0.1, 0.0), (0.05, 0.0)], expected_order=2.0)
    assert exact_zero.passed


def test_signed_zero_symmetry_catches_branch_and_total_order_divergence() -> None:
    import math

    from when_tests_pass import probe_signed_zero_symmetry

    assert probe_signed_zero_symmetry(lambda x: x * x + 1.0).symmetric
    branch_cut = probe_signed_zero_symmetry(lambda x: math.atan2(x, -1.0))
    assert not branch_cut.symmetric
    assert "signed-zero divergence" in branch_cut.detail


def test_pytest_invariant_probe_fixture_and_cli_collection(
    tmp_path: Path,
) -> None:
    import subprocess
    import sys

    from when_tests_pass.pytest_plugin import InvariantProbe, InvariantViolationError

    probe = InvariantProbe()
    probe.assert_float32_survives(0.05, 1e-5)
    with pytest.raises(InvariantViolationError):
        probe.assert_float32_survives(288.15, 1e-5)

    probe.assert_convergence_order(lambda h: 0.5 * (h**2), expected_order=2.0)
    with pytest.raises(InvariantViolationError):
        probe.assert_convergence_order(lambda h: 0.5 * h, expected_order=2.0)

    probe.assert_signed_zero_symmetric(lambda x: abs(x))
    with pytest.raises(InvariantViolationError):
        probe.assert_signed_zero_symmetric(lambda x: 1.0 if str(x).startswith("-") else 2.0)

    # End-to-end subprocess check for `pytest --invariants` on a synthetic workspace
    pkg_dir = tmp_path / "demo_pkg"
    pkg_dir.mkdir()
    (pkg_dir / "bad_loss.py").write_text(
        "def loss(x):\n    return x.mean(x * x) - x.mean(x) ** 2\n",
        encoding="utf-8",
    )
    (pkg_dir / "001_tenants.sql").write_text(
        "CREATE TABLE notes (id uuid, tenant_id uuid);\n"
        "ALTER TABLE notes ENABLE ROW LEVEL SECURITY;\n",
        encoding="utf-8",
    )
    res_fail = subprocess.run(
        [sys.executable, "-m", "pytest", "--invariants", str(pkg_dir)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res_fail.returncode == 1
    assert "SINGLE_PASS_VARIANCE_CANCELLATION" in res_fail.stdout
    assert "RLS_NOT_FORCED_FOR_OWNER" in res_fail.stdout

    # Clean workspace must pass `pytest --invariants` with exit code 0
    clean_dir = tmp_path / "clean_pkg"
    clean_dir.mkdir()
    (clean_dir / "good_math.py").write_text(
        "def centered_var(x):\n"
        "    mu = sum(x) / len(x)\n"
        "    return sum((v - mu) ** 2 for v in x) / len(x)\n",
        encoding="utf-8",
    )
    res_ok = subprocess.run(
        [sys.executable, "-m", "pytest", "--invariants", str(clean_dir)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res_ok.returncode == 0

    # `--invariants-only` must scan packages whose `__init__.py` imports uninstalled deps,
    # and catch post-norm single-`where` NaN gradient traps (`safe_normalize` pattern).
    uninstalled_pkg = tmp_path / "uninstalled_jax_pkg"
    uninstalled_pkg.mkdir()
    (uninstalled_pkg / "__init__.py").write_text(
        "import nonexistent_gpu_dependency_xyz\n",
        encoding="utf-8",
    )
    (uninstalled_pkg / "sphere.py").write_text(
        "def bad_safe_normalize(x):\n"
        "    norm = jnp.linalg.norm(x, axis=-1, keepdims=True)\n"
        "    out = x / jnp.clip(norm, 1e-38)\n"
        "    return jnp.where(x == 0, 1.0, out)\n",
        encoding="utf-8",
    )
    res_only = subprocess.run(
        [sys.executable, "-m", "pytest", "--invariants-only", str(uninstalled_pkg)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res_only.returncode == 1
    assert "UNSAFE_NORM_ZERO_GRADIENT" in res_only.stdout
    assert "ModuleNotFoundError" not in res_only.stdout
    assert run(["probe-code", "--file", str(uninstalled_pkg)]) == 1
