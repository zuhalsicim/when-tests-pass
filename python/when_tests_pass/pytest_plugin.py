# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

"""Opt-in pytest plugin (`pytest --invariants`) and `invariant_probe` runtime fixture."""

from __future__ import annotations

import inspect
import re
from collections.abc import Callable, Iterable, Sequence
from pathlib import Path

import pytest

from when_tests_pass.probers import (
    CodeAuditReport,
    ConvergenceOrderReport,
    FloatProbeReport,
    PartialOrdReport,
    RlsAuditReport,
    RollbackIdempotencyReport,
    RustAuditReport,
    SignedZeroReport,
    SqlWitnessReport,
    audit_numerical_code,
    audit_postgres_rls,
    audit_rust_boundaries,
    measure_step_convergence,
    probe_float32_offset,
    probe_partial_ord_laws,
    probe_rollback_idempotency,
    probe_signed_zero_symmetry,
    probe_sql_equivalence,
)

_SKIP_PARTS = frozenset(
    {
        ".git",
        ".hg",
        ".mypy_cache",
        ".pytest_cache",
        ".ruff_cache",
        ".tox",
        ".venv",
        "__pycache__",
        "build",
        "dist",
        "node_modules",
        "site-packages",
        "target",
        "venv",
    }
)


class InvariantViolationError(AssertionError):
    """Raised when a static or runtime invariant check detects a silent bug."""


class InvariantProbe:
    """Runtime invariant assertion helper injected via the `invariant_probe` pytest fixture."""

    def assert_float32_survives(
        self,
        background: float,
        delta: float,
        *,
        max_loss_percent: float = 5.0,
    ) -> FloatProbeReport:
        report = probe_float32_offset(background, delta)
        if report.loss_percent > max_loss_percent:
            raise InvariantViolationError(
                f"Binary32 lost {report.loss_percent:.2f}% of delta={delta} on background={background} "
                f"(surviving mantissa bits: {report.effective_bits:.1f}/24.0; "
                f"max allowed loss: {max_loss_percent:.2f}%).\n{report.pytest_snippet}"
            )
        return report

    def assert_convergence_order(
        self,
        error_at_step: Callable[[float], float],
        *,
        steps: Sequence[float] = (0.1, 0.05, 0.025),
        expected_order: float = 4.0,
        tolerance: float = 0.35,
    ) -> ConvergenceOrderReport:
        report = measure_step_convergence(
            error_at_step,
            steps=steps,
            expected_order=expected_order,
            tolerance=tolerance,
        )
        if not report.passed:
            raise InvariantViolationError(report.detail)
        return report

    def assert_signed_zero_symmetric(
        self,
        fn: Callable[[float], object],
        *,
        check_float_signbit: bool = False,
    ) -> SignedZeroReport:
        report = probe_signed_zero_symmetry(fn, check_float_signbit=check_float_signbit)
        if not report.symmetric:
            raise InvariantViolationError(report.detail)
        return report

    def assert_numerical_code_safe(
        self,
        source_or_fn: str | Callable[..., object],
    ) -> CodeAuditReport:
        source = source_or_fn if isinstance(source_or_fn, str) else inspect.getsource(source_or_fn)
        report = audit_numerical_code(source)
        if not report.safe:
            details = "\n".join(f"- [{f.severity.upper()}] {f.code}: {f.detail}" for f in report.findings)
            raise InvariantViolationError(
                f"Silent numerical/autodiff trap(s) detected:\n{details}\n\n{report.recommended_fix}"
            )
        return report

    def assert_sql_sound(self, sql: str) -> SqlWitnessReport:
        report = probe_sql_equivalence(sql)
        if not report.sound:
            raise InvariantViolationError(
                f"SQL counterexample ({report.pattern}): {report.broken_invariant}\n"
                f"Witness: {report.witness_description}\n{report.reproducer_sql}"
            )
        return report

    def assert_rls_safe(self, ddl: str) -> RlsAuditReport:
        report = audit_postgres_rls(ddl)
        if not report.safe:
            details = "\n".join(f"- [{f.severity.upper()}] {f.code}: {f.detail}" for f in report.findings)
            raise InvariantViolationError(
                f"PostgreSQL Row-Level Security gap(s) detected:\n{details}\n\n"
                f"Hardened policy template:\n{report.hardened_ddl}"
            )
        return report

    def assert_rust_boundaries_safe(self, source: str) -> RustAuditReport:
        report = audit_rust_boundaries(source)
        if not report.safe:
            details = "\n".join(f"- [{f.severity.upper()}] {f.code}: {f.detail}" for f in report.findings)
            raise InvariantViolationError(
                f"Rust boundary trap(s) detected:\n{details}\n\n{report.recommended_fix}"
            )
        return report

    def assert_partial_ord_laws(
        self,
        values: Sequence[object],
        compare: Callable[[object, object], int | None],
        *,
        eq: Callable[[object, object], bool] | None = None,
    ) -> PartialOrdReport:
        report = probe_partial_ord_laws(values, compare, eq=eq)
        if not report.consistent:
            raise InvariantViolationError(report.detail)
        return report

    def assert_rollback_idempotency(
        self,
        run_failed_then_retry: Callable[[str], tuple[bool, int]],
        *,
        idempotency_key: str = "wtpass-rollback-probe-key",
    ) -> RollbackIdempotencyReport:
        report = probe_rollback_idempotency(
            run_failed_then_retry,
            idempotency_key=idempotency_key,
        )
        if not report.preserved:
            raise InvariantViolationError(report.detail)
        return report


@pytest.fixture
def invariant_probe() -> InvariantProbe:
    """Provide runtime numerical, convergence-order, signed-zero, SQL 3VL, and RLS assertions."""
    return InvariantProbe()


def pytest_addoption(parser: pytest.Parser) -> None:
    group = parser.getgroup("when-tests-pass", "Silent numerical, SQL 3VL, and PostgreSQL RLS invariants")
    group.addoption(
        "--invariants",
        action="store_true",
        default=False,
        help="Scan non-test .py and .sql files for silent numerical, autodiff, SQL 3VL, and RLS traps.",
    )
    group.addoption(
        "--invariants-only",
        action="store_true",
        default=False,
        help="Run static .py and .sql invariant checks without importing __init__.py or conftest.py.",
    )


def _invariants_enabled(config: pytest.Config) -> bool:
    return bool(config.getoption("--invariants")) or bool(config.getoption("--invariants-only"))


def _is_test_python_file(path: Path) -> bool:
    name = path.name
    if name == "conftest.py" or name.startswith("test_") or name.endswith("_test.py"):
        return True
    return any(part in ("tests", "test") for part in path.parts)


def _should_skip_path(path: Path) -> bool:
    return any(part in _SKIP_PARTS or part.endswith(".egg-info") for part in path.parts)


def pytest_ignore_collect(collection_path: Path, config: pytest.Config) -> bool | None:
    if not bool(config.getoption("--invariants-only")):
        return None
    if _should_skip_path(collection_path):
        return True
    if (
        collection_path.is_file()
        and collection_path.suffix == ".py"
        and _is_test_python_file(collection_path)
    ):
        return True
    return None


class _NoImportCollector(pytest.File):
    def collect(self) -> Iterable[pytest.Item]:
        return ()


@pytest.hookimpl(tryfirst=True)
def pytest_pycollect_makemodule(module_path: Path, parent: pytest.Collector) -> pytest.Collector | None:
    if not bool(parent.config.getoption("--invariants-only")):
        return None
    empty_col: _NoImportCollector = _NoImportCollector.from_parent(parent, path=module_path)
    return empty_col


def pytest_collect_directory(path: Path, parent: pytest.Collector) -> pytest.Collector | None:
    if not bool(parent.config.getoption("--invariants-only")):
        return None
    if _should_skip_path(path):
        return None
    col_dir: pytest.Dir = pytest.Dir.from_parent(parent, path=path)
    return col_dir


class NumericalSourceItem(pytest.Item):
    def __init__(self, *, source_path: Path, **kwargs: object) -> None:
        super().__init__(**kwargs)  # type: ignore[arg-type]
        self.source_path = source_path

    def runtest(self) -> None:
        source = self.source_path.read_text(encoding="utf-8")
        report = audit_numerical_code(source)
        if not report.safe:
            lines = [f"{self.source_path}: silent numerical/autodiff trap(s) detected:"]
            for finding in report.findings:
                lines.append(f"  [{finding.severity.upper()}] {finding.code}: {finding.detail}")
            lines.append(report.recommended_fix)
            raise InvariantViolationError("\n".join(lines))

    def reportinfo(self) -> tuple[Path, int | None, str]:
        return self.source_path, 0, f"invariant-code-audit: {self.source_path.name}"


class SqlSourceItem(pytest.Item):
    def __init__(self, *, source_path: Path, **kwargs: object) -> None:
        super().__init__(**kwargs)  # type: ignore[arg-type]
        self.source_path = source_path

    def runtest(self) -> None:
        sql_text = self.source_path.read_text(encoding="utf-8")
        errors: list[str] = []
        has_tenant_ddl = bool(
            re.search(r"\bCREATE\s+(?:(?:TEMP|TEMPORARY|UNLOGGED)\s+)?TABLE\b", sql_text, re.IGNORECASE)
            and (
                re.search(r"\btenant_id\b", sql_text, re.IGNORECASE)
                or re.search(r"\bROW\s+LEVEL\s+SECURITY\b", sql_text, re.IGNORECASE)
            )
        )
        if has_tenant_ddl:
            rls = audit_postgres_rls(sql_text)
            if not rls.safe:
                errors.append(f"{self.source_path}: PostgreSQL RLS tenant-isolation gap(s):")
                for finding in rls.findings:
                    errors.append(f"  [{finding.severity.upper()}] {finding.code}: {finding.detail}")
        if re.search(r"\bSELECT\b", sql_text, re.IGNORECASE):
            witness = probe_sql_equivalence(sql_text)
            if not witness.sound:
                errors.append(
                    f"{self.source_path}: SQL counterexample ({witness.pattern}): "
                    f"{witness.broken_invariant} ({witness.witness_description})"
                )
        if errors:
            raise InvariantViolationError("\n".join(errors))

    def reportinfo(self) -> tuple[Path, int | None, str]:
        return self.source_path, 0, f"invariant-sql-audit: {self.source_path.name}"


class InvariantSourceFile(pytest.File):
    def collect(self) -> Iterable[pytest.Item]:
        if self.path.suffix == ".py":
            yield NumericalSourceItem.from_parent(
                self,
                name="numerical_invariants",
                source_path=self.path,
            )
        elif self.path.suffix == ".sql":
            yield SqlSourceItem.from_parent(
                self,
                name="sql_and_rls_invariants",
                source_path=self.path,
            )


def pytest_collect_file(file_path: Path, parent: pytest.Collector) -> pytest.Collector | None:
    if not _invariants_enabled(parent.config):
        return None
    if _should_skip_path(file_path):
        return None
    if file_path.suffix == ".py" and not _is_test_python_file(file_path):
        col_py: InvariantSourceFile = InvariantSourceFile.from_parent(parent, path=file_path)
        return col_py
    if file_path.suffix == ".sql":
        col_sql: InvariantSourceFile = InvariantSourceFile.from_parent(parent, path=file_path)
        return col_sql
    return None
