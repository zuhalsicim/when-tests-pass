# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

from __future__ import annotations

import math

import pytest
from when_tests_pass.probers.convergence import (
    measure_step_convergence,
    probe_convergence_order,
    probe_signed_zero_symmetry,
)
from when_tests_pass.probers.models import ConvergenceOrderReport, SignedZeroReport


def test_convergence_submodule_handles_valid_dropped_and_nonpositive_steps() -> None:
    rk4 = measure_step_convergence(lambda h: 0.1 * (h**4), expected_order=4.0)
    assert isinstance(rk4, ConvergenceOrderReport)
    assert rk4.passed

    bad_step = probe_convergence_order([(-0.1, 1e-4), (0.05, 1e-5)], expected_order=2.0)
    assert not bad_step.passed

    with pytest.raises(ValueError, match="at least two"):
        probe_convergence_order([(0.1, 1e-4)], expected_order=2.0)


def test_signed_zero_submodule_checks_float_signbit_and_tuples() -> None:
    rep_loose = probe_signed_zero_symmetry(lambda x: (x, 1), check_float_signbit=False)
    assert isinstance(rep_loose, SignedZeroReport)
    assert rep_loose.symmetric

    rep_strict = probe_signed_zero_symmetry(lambda x: (x, 1), check_float_signbit=True)
    assert not rep_strict.symmetric

    rep_atan2 = probe_signed_zero_symmetry(lambda x: math.atan2(x, -1.0))
    assert not rep_atan2.symmetric
