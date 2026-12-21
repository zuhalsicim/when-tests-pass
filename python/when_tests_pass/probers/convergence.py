# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

"""Richardson step-halving convergence-order and IEEE-754 signed-zero symmetry probers."""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence

from when_tests_pass.probers.models import ConvergenceOrderReport, SignedZeroReport


def probe_convergence_order(
    errors_by_step: Sequence[tuple[float, float]],
    expected_order: float,
    tolerance: float = 0.35,
) -> ConvergenceOrderReport:
    """Verify Richardson step-halving convergence order across decreasing step sizes `(h, error)`."""
    if len(errors_by_step) < 2:
        raise ValueError("Provide at least two (step_size, error) pairs to measure convergence order.")
    if not math.isfinite(expected_order) or expected_order <= 0.0:
        raise ValueError("expected_order must be positive and finite.")
    if not math.isfinite(tolerance) or tolerance < 0.0:
        raise ValueError("tolerance must be non-negative and finite.")

    pairs = [(float(h), float(err)) for h, err in errors_by_step]
    for h, err in pairs:
        if not math.isfinite(h) or h <= 0.0:
            return ConvergenceOrderReport(
                steps=[p[0] for p in pairs],
                errors=[p[1] for p in pairs],
                observed_orders=[],
                min_observed_order=0.0,
                expected_order=expected_order,
                tolerance=tolerance,
                passed=False,
                detail="Non-positive or non-finite step size encountered.",
            )
        if not math.isfinite(err) or err < 0.0:
            return ConvergenceOrderReport(
                steps=[p[0] for p in pairs],
                errors=[p[1] for p in pairs],
                observed_orders=[],
                min_observed_order=0.0,
                expected_order=expected_order,
                tolerance=tolerance,
                passed=False,
                detail="Negative or non-finite error encountered.",
            )

    pairs.sort(key=lambda item: item[0], reverse=True)
    steps = [p[0] for p in pairs]
    errors = [p[1] for p in pairs]
    slopes: list[float] = []

    for idx in range(len(pairs) - 1):
        h_coarse, e_coarse = pairs[idx]
        h_fine, e_fine = pairs[idx + 1]
        if h_coarse <= h_fine:
            raise ValueError("Step sizes must be strictly distinct.")
        if e_fine <= 1e-15 and e_coarse <= 1e-15:
            slopes.append(expected_order)
            continue
        if e_fine <= 1e-15:
            est_slope = math.log(max(e_coarse, 1e-15) / 1e-15) / math.log(h_coarse / h_fine)
            slopes.append(max(expected_order, est_slope))
            continue
        if e_coarse <= 0.0:
            slopes.append(0.0)
            continue
        slopes.append(math.log(e_coarse / e_fine) / math.log(h_coarse / h_fine))

    min_order = min(slopes)
    threshold = expected_order - tolerance
    passed = min_order >= threshold
    formatted_slopes = ", ".join(f"{s:.2f}" for s in slopes)
    if passed:
        detail = (
            f"Observed convergence order [{formatted_slopes}] meets expected "
            f"{expected_order:.2f} (threshold {threshold:.2f})."
        )
    else:
        detail = (
            f"Silent convergence order drop: observed [{formatted_slopes}] "
            f"(min {min_order:.2f}) fell below expected "
            f"{expected_order:.2f} - {tolerance:.2f} = {threshold:.2f}."
        )
    return ConvergenceOrderReport(
        steps=steps,
        errors=errors,
        observed_orders=slopes,
        min_observed_order=min_order,
        expected_order=expected_order,
        tolerance=tolerance,
        passed=passed,
        detail=detail,
    )


def measure_step_convergence(
    error_at_step: Callable[[float], float],
    steps: Sequence[float] = (0.1, 0.05, 0.025),
    expected_order: float = 4.0,
    tolerance: float = 0.35,
) -> ConvergenceOrderReport:
    """Evaluate `error_at_step(h)` across `steps` and verify the empirical convergence slope."""
    samples = [(float(h), float(error_at_step(float(h)))) for h in steps]
    return probe_convergence_order(samples, expected_order=expected_order, tolerance=tolerance)


def _values_match_modulo_zero_sign(lhs: object, rhs: object, check_float_signbit: bool) -> bool:
    if type(lhs) is not type(rhs):
        return False
    if isinstance(lhs, float) and isinstance(rhs, float):
        if math.isnan(lhs) and math.isnan(rhs):
            return True
        if lhs != rhs:
            return False
        if check_float_signbit and lhs == 0.0:
            return math.copysign(1.0, lhs) == math.copysign(1.0, rhs)
        return True
    if isinstance(lhs, tuple) and isinstance(rhs, tuple):
        return len(lhs) == len(rhs) and all(
            _values_match_modulo_zero_sign(a, b, check_float_signbit)
            for a, b in zip(lhs, rhs, strict=True)
        )
    if isinstance(lhs, list) and isinstance(rhs, list):
        return len(lhs) == len(rhs) and all(
            _values_match_modulo_zero_sign(a, b, check_float_signbit)
            for a, b in zip(lhs, rhs, strict=True)
        )
    return bool(lhs == rhs)


def probe_signed_zero_symmetry(
    fn: Callable[[float], object],
    *,
    check_float_signbit: bool = False,
) -> SignedZeroReport:
    """Check whether `fn(+0.0)` and `fn(-0.0)` produce equivalent outputs without signbit divergence."""
    pos_exc: str | None = None
    neg_exc: str | None = None
    pos_val: object = None
    neg_val: object = None

    try:
        pos_val = fn(0.0)
    except Exception as exc:  # pragma: no cover - defensive exception capture
        pos_exc = f"{type(exc).__name__}: {exc}"

    try:
        neg_val = fn(-0.0)
    except Exception as exc:  # pragma: no cover - defensive exception capture
        neg_exc = f"{type(exc).__name__}: {exc}"

    if pos_exc is not None or neg_exc is not None:
        same_exc = pos_exc == neg_exc
        return SignedZeroReport(
            symmetric=same_exc,
            pos_zero_repr=pos_exc or repr(pos_val),
            neg_zero_repr=neg_exc or repr(neg_val),
            detail=(
                "Both +0.0 and -0.0 raised identical exceptions."
                if same_exc
                else f"Signed-zero exception asymmetry: fn(+0.0) -> {pos_exc or repr(pos_val)}, "
                f"fn(-0.0) -> {neg_exc or repr(neg_val)}."
            ),
        )

    matched = _values_match_modulo_zero_sign(pos_val, neg_val, check_float_signbit)
    pos_repr = (
        f"{pos_val!r} (signbit={'-' if math.copysign(1.0, pos_val) < 0 else '+'})"
        if isinstance(pos_val, float)
        else repr(pos_val)
    )
    neg_repr = (
        f"{neg_val!r} (signbit={'-' if math.copysign(1.0, neg_val) < 0 else '+'})"
        if isinstance(neg_val, float)
        else repr(neg_val)
    )
    return SignedZeroReport(
        symmetric=matched,
        pos_zero_repr=pos_repr,
        neg_zero_repr=neg_repr,
        detail=(
            f"fn(+0.0) and fn(-0.0) agree ({pos_repr})."
            if matched
            else f"IEEE-754 signed-zero divergence: fn(+0.0) = {pos_repr} vs fn(-0.0) = {neg_repr}."
        ),
    )
