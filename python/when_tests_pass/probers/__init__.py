# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

"""Pure-stdlib numerical, Python/JAX, SQL 3VL, signed-zero, and PostgreSQL RLS invariant probers."""

from __future__ import annotations

from when_tests_pass.probers._parsing import (
    _extract_not_in_clauses,
    _strip_python_comments,
    _strip_python_comments_and_strings,
    _strip_sql_comments,
    _to_f32,
)
from when_tests_pass.probers.convergence import (
    _values_match_modulo_zero_sign,
    measure_step_convergence,
    probe_convergence_order,
    probe_signed_zero_symmetry,
)
from when_tests_pass.probers.models import (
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
)
from when_tests_pass.probers.numerical import audit_numerical_code, probe_float32_offset
from when_tests_pass.probers.scorecard import soundness_scorecard
from when_tests_pass.probers.sql_rls import (
    _not_in_is_nullable,
    audit_postgres_rls,
    probe_sql_equivalence,
)
from when_tests_pass.probers.systems import (
    _strip_rust_comments_and_strings,
    audit_rust_boundaries,
    probe_partial_ord_laws,
    probe_rollback_idempotency,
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
    "_extract_not_in_clauses",
    "_not_in_is_nullable",
    "_strip_python_comments",
    "_strip_python_comments_and_strings",
    "_strip_rust_comments_and_strings",
    "_strip_sql_comments",
    "_to_f32",
    "_values_match_modulo_zero_sign",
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
