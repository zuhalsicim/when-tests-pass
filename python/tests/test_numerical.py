# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

from __future__ import annotations

from when_tests_pass.probers.models import CodeAuditReport, FloatProbeReport
from when_tests_pass.probers.numerical import audit_numerical_code, probe_float32_offset


def test_float32_offset_submodule_handles_stagnation_zero_and_overflow() -> None:
    stagnant = probe_float32_offset(288.15, 1e-5)
    assert isinstance(stagnant, FloatProbeReport)
    assert stagnant.loss_percent == 100.0
    assert stagnant.effective_bits == 0.0
    assert stagnant.perturbation_loss_percent < 0.05

    zero_delta = probe_float32_offset(288.15, 0.0)
    assert zero_delta.loss_percent == 0.0
    assert zero_delta.effective_bits == 24.0

    over = probe_float32_offset(1.0e40, 1.0)
    assert over.loss_percent == 100.0
    assert over.effective_bits == 0.0


def test_numerical_code_submodule_detects_all_five_silent_traps() -> None:
    snippet = (
        "var_x = jnp.mean(x * x) - jnp.mean(x) ** 2\n"
        "norm_r = jnp.linalg.norm(r_xyz, axis=0)\n"
        "small_log = jnp.log(1.0 + delta_field)\n"
        "u_next = jnp.float32(u_prev) + dt * rhs\n"
    )
    report = audit_numerical_code(snippet)
    assert isinstance(report, CodeAuditReport)
    assert not report.safe
    codes = {f.code for f in report.findings}
    assert codes == {
        "SINGLE_PASS_VARIANCE_CANCELLATION",
        "UNSAFE_NORM_ZERO_GRADIENT",
        "LEADING_BATCH_AXIS_COLLAPSE",
        "SMALL_ARG_LOG1P_EXPM1_LOSS",
        "LOW_PRECISION_STATE_ACCUMULATOR",
    }

    clean = audit_numerical_code(report.recommended_fix)
    assert clean.safe
