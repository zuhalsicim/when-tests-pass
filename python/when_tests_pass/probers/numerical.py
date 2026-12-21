# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

"""IEEE-754 binary32 offset prober and Python/NumPy/JAX/PyTorch numerical code scanner."""

from __future__ import annotations

import math
import re

from when_tests_pass.probers._parsing import _strip_python_comments_and_strings, _to_f32
from when_tests_pass.probers.models import CodeAuditReport, CodeFinding, FloatProbeReport


def probe_float32_offset(background: float, delta: float) -> FloatProbeReport:
    """Measure how much of an additive state update `delta` vanishes on top of `background` in binary32."""
    if not math.isfinite(background) or not math.isfinite(delta):
        return FloatProbeReport(
            background=background,
            delta=delta,
            recovered_f32=0.0,
            loss_percent=100.0,
            effective_bits=0.0,
            perturbation_loss_percent=100.0,
            pytest_snippet="assert False, 'Non-finite background or delta'",
        )
    if delta == 0.0:
        return FloatProbeReport(
            background=background,
            delta=0.0,
            recovered_f32=0.0,
            loss_percent=0.0,
            effective_bits=24.0,
            perturbation_loss_percent=0.0,
            pytest_snippet="assert True",
        )
    bg32 = _to_f32(background)
    d32 = _to_f32(delta)
    updated32 = _to_f32(bg32 + d32)
    recovered = updated32 - bg32
    if not math.isfinite(recovered):
        rel_err = 1.0
        recovered = 0.0
    else:
        raw_err = abs(recovered - delta) / abs(delta)
        rel_err = min(raw_err, 1.0) if math.isfinite(raw_err) else 1.0
    if rel_err == 0.0:
        eff_bits = 24.0
    elif rel_err >= 1.0:
        eff_bits = 0.0
    else:
        eff_bits = max(0.0, min(24.0, -math.log2(rel_err)))

    local_bg = _to_f32(0.05 if background != 0.0 else 0.0)
    pert_rec = _to_f32(local_bg + d32) - local_bg
    if not math.isfinite(pert_rec):
        pert_err = 100.0
    else:
        raw_pert = abs(pert_rec - delta) / abs(delta)
        pert_err = (min(raw_pert, 1.0) if math.isfinite(raw_pert) else 1.0) * 100.0

    snippet = (
        "import numpy as np\n\n"
        "def test_perturbation_state_preserves_tendency() -> None:\n"
        f"    bg, delta = {background!r}, {delta!r}\n"
        "    # Store deviation from reference state so binary32 mantissa bits resolve delta\n"
        "    u_anom = np.float32(0.0)\n"
        "    u_next = np.float32(u_anom + np.float32(delta))\n"
        "    assert abs(float(u_next) - delta) / abs(delta) < 1e-2\n"
    )
    return FloatProbeReport(
        background=background,
        delta=delta,
        recovered_f32=recovered,
        loss_percent=rel_err * 100.0,
        effective_bits=eff_bits,
        perturbation_loss_percent=pert_err,
        pytest_snippet=snippet,
    )


def audit_numerical_code(source: str) -> CodeAuditReport:
    """Scan Python, NumPy, JAX, or PyTorch numerical snippets for silent precision and autodiff traps."""
    stripped = _strip_python_comments_and_strings(source)
    compact = re.sub(r"\s+", "", stripped)
    lower = stripped.lower()
    findings: list[CodeFinding] = []

    if (
        re.search(r"mean\([^)]*\*[^)]*\)-.*mean\(", compact)
        or re.search(r"mean\([^)]*\*\*2\)-", compact)
        or ("sum_sq" in lower and "-mean" in compact.lower())
    ):
        findings.append(
            CodeFinding(
                code="SINGLE_PASS_VARIANCE_CANCELLATION",
                severity="critical",
                detail=(
                    "Single-pass `E[X^2] - E[X]^2` loses significance on shifted offsets "
                    "(such as -1024 HU CT windows in float32); center `x - mean(x)` before squaring."
                ),
            )
        )

    norm_pattern = re.compile(
        r"(?:linalg\.norm|torch\.norm|sqrt\([^)]*(?:sum|\*\*2)|\b(?:diff|sum_sq|sq_norm)\s*\*\*\s*(?:0\.5|\(\s*1(?:\.0)?\s*/))"
    )
    code_lines = stripped.splitlines()
    lower_lines = lower.splitlines()
    found_unprotected_norm = False
    for line_idx, code_line in enumerate(code_lines):
        if not norm_pattern.search(code_line):
            continue
        window_lines = [
            ln
            for ln in lower_lines[max(0, line_idx - 3) : line_idx + 1]
            if not ln.lstrip().startswith("def ")
        ]
        window_before = "\n".join(window_lines)
        has_pre_guard = any(
            tok in window_before
            for tok in (
                "eps",
                "1e-",
                "where(",
                "safe_norm(",
                "safe_x",
                "safe_r",
                "safe_diff",
                "clamp(",
                "maximum(",
                "clip(",
            )
        )
        if not has_pre_guard:
            found_unprotected_norm = True
            break
    if found_unprotected_norm:
        findings.append(
            CodeFinding(
                code="UNSAFE_NORM_ZERO_GRADIENT",
                severity="high",
                detail=(
                    "Euclidean norm or fractional root `sqrt(sum(r**2))` produces `0/0 = NaN` "
                    "autodiff gradients at `r = 0` (even behind a post-norm `where`); "
                    "substitute `safe_r = where(r == 0, 1.0, r)` before taking the norm."
                ),
            )
        )

    if re.search(r"\blog\(\s*1(?:\.0)?\s*\+", stripped) or re.search(
        r"\bexp\([^)]+\)\s*-\s*1(?:\.0)?\b", stripped
    ):
        findings.append(
            CodeFinding(
                code="SMALL_ARG_LOG1P_EXPM1_LOSS",
                severity="medium",
                detail=(
                    "Evaluating `log(1 + x)` or `exp(x) - 1` directly cancels mantissa bits "
                    "for `|x| << 1`; use `log1p(x)` and `expm1(x)`."
                ),
            )
        )

    if re.search(r"\b(?:axis|dim)\s*=\s*0\b", stripped) and any(
        tok in lower for tok in ("norm", "xyz", "coord", "harm", "pos", "vec")
    ):
        findings.append(
            CodeFinding(
                code="LEADING_BATCH_AXIS_COLLAPSE",
                severity="high",
                detail=(
                    "Reducing spatial vectors along `axis=0` / `dim=0` passes on 1D `(3,)` fixtures "
                    "and silently mixes samples on batched `(B, N, 3)` inputs; reduce over `axis=-1`."
                ),
            )
        )

    low_prec_lines = [
        idx
        for idx, ln in enumerate(lower.splitlines())
        if any(tok in ln for tok in ("float16", "bfloat16", "float32"))
    ]
    accum_lines = [
        idx
        for idx, ln in enumerate(lower.splitlines())
        if "dt *" in ln or "dt*" in re.sub(r"\s+", "", ln) or "+=" in ln
    ]
    has_nearby_low_prec_accum = any(
        abs(lp - ac) <= 6 for lp in low_prec_lines for ac in accum_lines
    )
    if has_nearby_low_prec_accum:
        findings.append(
            CodeFinding(
                code="LOW_PRECISION_STATE_ACCUMULATOR",
                severity="high",
                detail=(
                    "Stepping `u + dt * rhs` directly in float16/bfloat16/float32 drops small tendencies "
                    "when `|u| >> |dt * rhs|`; store perturbations around a reference or use float64."
                ),
            )
        )

    fix = (
        "# Numerical invariant safeguards:\n"
        "# 1. Centered variance: var = jnp.mean((x - jnp.mean(x, axis=-1, keepdims=True)) ** 2, axis=-1)\n"
        "# 2. Autodiff-safe norm at r = 0: r2 = jnp.sum(r * r, axis=-1); "
        "norm = jnp.where(r2 > 0, jnp.sqrt(jnp.where(r2 > 0, r2, 1.0)), 0.0)\n"
        "# 3. Perturbation update: u_anom = u_anom + (dt * rhs)  # keep reference u_ref separate"
    )
    return CodeAuditReport(safe=len(findings) == 0, findings=findings, recommended_fix=fix)
