# SPDX-License-Identifier: Apache-2.0
# Copyright (c) 2026 Zuhal Karadavut

"""Counterexample probers, pytest invariant plugin, and scorecard for silent bugs behind green tests."""

from when_tests_pass.probers import (
    CodeAuditReport,
    CodeFinding,
    ConvergenceOrderReport,
    FloatProbeReport,
    RlsAuditReport,
    RlsFinding,
    ScorecardEntry,
    SignedZeroReport,
    SqlWitnessReport,
    audit_numerical_code,
    audit_postgres_rls,
    measure_step_convergence,
    probe_convergence_order,
    probe_float32_offset,
    probe_signed_zero_symmetry,
    probe_sql_equivalence,
    soundness_scorecard,
)

__all__ = [
    "CodeAuditReport",
    "CodeFinding",
    "ConvergenceOrderReport",
    "FloatProbeReport",
    "RlsAuditReport",
    "RlsFinding",
    "ScorecardEntry",
    "SignedZeroReport",
    "SqlWitnessReport",
    "audit_numerical_code",
    "audit_postgres_rls",
    "measure_step_convergence",
    "probe_convergence_order",
    "probe_float32_offset",
    "probe_signed_zero_symmetry",
    "probe_sql_equivalence",
    "soundness_scorecard",
]

__version__ = "1.1.1"
