# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

"""Typed report and finding data models for `when_tests_pass` invariant probers."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class FloatProbeReport:
    background: float
    delta: float
    recovered_f32: float
    loss_percent: float
    effective_bits: float
    perturbation_loss_percent: float
    pytest_snippet: str


@dataclass(frozen=True)
class SqlWitnessReport:
    pattern: str
    sound: bool
    broken_invariant: str
    witness_description: str
    reproducer_sql: str


@dataclass(frozen=True)
class CodeFinding:
    code: str
    severity: str
    detail: str


@dataclass(frozen=True)
class CodeAuditReport:
    safe: bool
    findings: list[CodeFinding]
    recommended_fix: str


@dataclass(frozen=True)
class RlsFinding:
    code: str
    severity: str
    detail: str


@dataclass(frozen=True)
class RlsAuditReport:
    safe: bool
    findings: list[RlsFinding]
    hardened_ddl: str


@dataclass(frozen=True)
class ConvergenceOrderReport:
    steps: list[float]
    errors: list[float]
    observed_orders: list[float]
    min_observed_order: float
    expected_order: float
    tolerance: float
    passed: bool
    detail: str


@dataclass(frozen=True)
class SignedZeroReport:
    symmetric: bool
    pos_zero_repr: str
    neg_zero_repr: str
    detail: str


@dataclass(frozen=True)
class ScorecardEntry:
    domain: str
    target: str
    green_symptom: str
    broken_invariant: str
    proof_ref: str


@dataclass(frozen=True)
class RustAuditReport:
    safe: bool
    findings: list[CodeFinding]
    recommended_fix: str


@dataclass(frozen=True)
class PartialOrdReport:
    consistent: bool
    checked_pairs: int
    violations: list[str]
    detail: str


@dataclass(frozen=True)
class RollbackIdempotencyReport:
    preserved: bool
    applied_after_retry: bool
    apply_count: int
    detail: str
