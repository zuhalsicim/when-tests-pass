# SPDX-License-Identifier: Apache-2.0
# Copyright (c) 2026 Zuhal Karadavut

from __future__ import annotations

import json
from pathlib import Path

import pytest
from when_tests_pass import (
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


def test_sql_prober_constructs_null_and_signed_zero_counterexamples() -> None:
    null_rep = probe_sql_equivalence(
        "SELECT id FROM orders WHERE id NOT IN (SELECT id FROM blocked)"
    )
    assert not null_rep.sound
    assert "NULL" in null_rep.witness_description

    zero_rep = probe_sql_equivalence("signed-zero-topk")
    assert not zero_rep.sound
    assert "totalOrder" in zero_rep.broken_invariant

    cnt_rep = probe_sql_equivalence(
        "SELECT c.id, COUNT(*) FROM customers c LEFT JOIN orders o ON c.id = o.id GROUP BY c.id"
    )
    assert not cnt_rep.sound
    assert cnt_rep.pattern == "left-join-count-star"

    ok_rep = probe_sql_equivalence("SELECT id FROM orders WHERE id = 1")
    assert ok_rep.sound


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
