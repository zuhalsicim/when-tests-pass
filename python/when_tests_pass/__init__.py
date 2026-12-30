# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

"""Counterexample probers, pytest invariant plugin, and scorecard for silent bugs behind green tests."""

from when_tests_pass.probers import (
    CodeAuditReport,
    CodeFinding,
    ConvergenceOrderReport,
    FloatProbeReport,
    PartialOrdReport,
    RlsAuditReport,
    RlsFinding,
    RollbackIdempotencyReport,
    RustAuditReport,
    ScorecardEntry,
    SignedZeroReport,
    SqlWitnessReport,
    audit_numerical_code,
    audit_postgres_rls,
    audit_rust_boundaries,
    measure_step_convergence,
    probe_convergence_order,
    probe_float32_offset,
    probe_partial_ord_laws,
    probe_rollback_idempotency,
    probe_signed_zero_symmetry,
    probe_sql_equivalence,
    soundness_scorecard,
)

__all__ = [
    "CodeAuditReport",
    "CodeFinding",
    "ConvergenceOrderReport",
    "FloatProbeReport",
    "PartialOrdReport",
    "RlsAuditReport",
    "RlsFinding",
    "RollbackIdempotencyReport",
    "RustAuditReport",
    "ScorecardEntry",
    "SignedZeroReport",
    "SqlWitnessReport",
    "audit_numerical_code",
    "audit_postgres_rls",
    "audit_rust_boundaries",
    "measure_step_convergence",
    "probe_convergence_order",
    "probe_float32_offset",
    "probe_partial_ord_laws",
    "probe_rollback_idempotency",
    "probe_signed_zero_symmetry",
    "probe_sql_equivalence",
    "soundness_scorecard",
]

__version__ = "1.1.1"
