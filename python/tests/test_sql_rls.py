# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

from __future__ import annotations

from when_tests_pass.probers.models import RlsAuditReport, ScorecardEntry, SqlWitnessReport
from when_tests_pass.probers.scorecard import soundness_scorecard
from when_tests_pass.probers.sql_rls import audit_postgres_rls, probe_sql_equivalence


def test_sql_rls_submodule_covers_witnesses_and_security_definer_bypasses() -> None:
    neq_rep = probe_sql_equivalence("SELECT id FROM events WHERE status <> 'archived'")
    assert isinstance(neq_rep, SqlWitnessReport)
    assert not neq_rep.sound
    assert neq_rep.pattern == "nullable-inequality"

    rls_ddl = (
        "CREATE TABLE records (id uuid, tenant_id uuid);\n"
        "CREATE FUNCTION leak() RETURNS SETOF records LANGUAGE sql SECURITY DEFINER "
        "AS $$ SELECT * FROM records $$;\n"
        "ALTER ROLE batch_worker BYPASSRLS;\n"
    )
    audit = audit_postgres_rls(rls_ddl)
    assert isinstance(audit, RlsAuditReport)
    assert not audit.safe
    codes = {f.code for f in audit.findings}
    assert "RLS_NOT_ENABLED" in codes
    assert "RLS_NOT_FORCED_FOR_OWNER" in codes
    assert "SECURITY_DEFINER_BYPASS" in codes
    assert "ROLE_BYPASSRLS_GRANTED" in codes


def test_scorecard_submodule_returns_nine_verified_entries() -> None:
    entries = soundness_scorecard()
    assert len(entries) == 9
    assert all(isinstance(entry, ScorecardEntry) for entry in entries)
    assert all(entry.proof_ref.startswith("https://") for entry in entries)
