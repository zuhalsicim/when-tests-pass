# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

"""Runnable programmatic walkthrough of `when_tests_pass` invariant probers."""

from __future__ import annotations

import math
import sys

from when_tests_pass import (
    audit_numerical_code,
    audit_postgres_rls,
    measure_step_convergence,
    probe_float32_offset,
    probe_signed_zero_symmetry,
    probe_sql_equivalence,
    soundness_scorecard,
)


def main() -> int:
    # 1. Floating-point stagnation on a 288.15 K atmospheric state offset in binary32
    float_report = probe_float32_offset(background=288.15, delta=1.0e-5)
    assert float_report.loss_percent == 100.0
    assert float_report.effective_bits == 0.0
    assert float_report.perturbation_loss_percent < 0.05

    # 2. Richardson step-halving convergence order (catches 4th -> 3rd order RK4 drop)
    order_drop = measure_step_convergence(lambda h: 0.08 * (h**3), expected_order=4.0)
    assert not order_drop.passed
    assert abs(order_drop.min_observed_order - 3.0) < 1e-6

    # 3. Numerical code scan for single-pass variance cancellation and zero-norm NaN JVP
    code_report = audit_numerical_code(
        "var_ct = jnp.mean(win * win) - jnp.mean(win) ** 2\n"
        "r_norm = jnp.linalg.norm(r_xyz, axis=0)\n"
    )
    assert not code_report.safe
    code_ids = {finding.code for finding in code_report.findings}
    assert "SINGLE_PASS_VARIANCE_CANCELLATION" in code_ids
    assert "UNSAFE_NORM_ZERO_GRADIENT" in code_ids
    assert "LEADING_BATCH_AXIS_COLLAPSE" in code_ids

    # 4. Kleene three-valued SQL NOT IN nullable subquery divergence
    not_in_report = probe_sql_equivalence(
        "SELECT cust_id FROM orders WHERE cust_id NOT IN (SELECT cust_id FROM blocked)"
    )
    assert not not_in_report.sound
    assert not_in_report.pattern == "not-in-vs-anti-join"

    # 5. IEEE-754 signed-zero (-0.0 vs +0.0) TopK & branch-cut asymmetry
    signed_zero_sql = probe_sql_equivalence("signed-zero-topk")
    assert not signed_zero_sql.sound
    signed_zero_fn = probe_signed_zero_symmetry(lambda x: math.atan2(x, -1.0))
    assert not signed_zero_fn.symmetric

    # 6. PostgreSQL Row-Level Security migration audit and hardened DDL round-trip
    weak_migration = (
        "CREATE TABLE clinical_notes (id uuid PRIMARY KEY, tenant_id uuid NOT NULL);\n"
        "ALTER TABLE clinical_notes ENABLE ROW LEVEL SECURITY;\n"
        "CREATE POLICY tenant_read ON clinical_notes FOR SELECT "
        "USING (tenant_id = current_setting('app.tenant_id')::uuid);\n"
    )
    rls_report = audit_postgres_rls(weak_migration)
    assert not rls_report.safe
    rls_codes = {finding.code for finding in rls_report.findings}
    assert "RLS_NOT_FORCED_FOR_OWNER" in rls_codes
    assert "MISSING_WITH_CHECK" in rls_codes

    hardened_check = audit_postgres_rls(
        "CREATE TABLE clinical_notes (id uuid PRIMARY KEY, tenant_id uuid NOT NULL);\n"
        + rls_report.hardened_ddl
    )
    assert hardened_check.safe

    # 7. Multi-domain soundness scorecard
    entries = soundness_scorecard()
    assert len(entries) == 9

    sys.stdout.write(
        "[quickstart] All 7 invariant probes verified: "
        f"binary32 loss={float_report.loss_percent:.1f}%, "
        f"RK4 order={order_drop.min_observed_order:.2f} (vs 4.00), "
        f"code findings={len(code_report.findings)}, "
        f"SQL patterns=({not_in_report.pattern}, {signed_zero_sql.pattern}), "
        f"RLS findings={len(rls_report.findings)} -> 0 after hardening, "
        f"scorecard entries={len(entries)}.\n"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
