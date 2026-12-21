# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

"""Reproducible multi-domain silent-failure soundness scorecard."""

from __future__ import annotations

from when_tests_pass.probers.models import ScorecardEntry


def soundness_scorecard() -> list[ScorecardEntry]:
    """Return reproducible multi-domain silent-failure entries backed by upstream PRs and DOIs."""
    return [
        ScorecardEntry(
            domain="SciML & PDE Solvers",
            target="4th-order incompressible RK4 step",
            green_symptom="Smoke tests pass and velocity field stays divergence-free",
            broken_invariant=(
                "Stage 4 reused midpoint rhs2 instead of rhs3, "
                "dropping convergence order from 4 to 3"
            ),
            proof_ref="https://github.com/tum-pbs/PhiFlow/pull/219",
        ),
        ScorecardEntry(
            domain="SciML & Numerical Physics",
            target="Plasma ray-tracing Bessel power series in JAX",
            green_symptom="Small-argument tests match analytical Bessel values to machine precision",
            broken_invariant="Alternating series overflows or cancels catastrophically at large arguments",
            proof_ref="https://github.com/proximafusion/raytrax/pull/110",
        ),
        ScorecardEntry(
            domain="SciML & Physics Gates",
            target="Quantized thermal cooling surrogate",
            green_symptom="Aggregate validation error passes standard holdout threshold",
            broken_invariant=(
                "Quantized weights violate monotone energy conservation "
                "across holdout trajectories"
            ),
            proof_ref="https://doi.org/10.5281/zenodo.24952062",
        ),
        ScorecardEntry(
            domain="Database Internals (Rust / Arrow)",
            target="TopK dynamic filter pushdown with signed zeros",
            green_symptom="Standard numeric sorting and limit queries pass existing test suites",
            broken_invariant=(
                "Arrow RowConverter IEEE totalOrder(-0.0 < +0.0) disagrees "
                "with normalized SQL filter predicates"
            ),
            proof_ref="https://github.com/apache/datafusion/pull/28195",
        ),
        ScorecardEntry(
            domain="Formal Verification (Lean 4 / SQL)",
            target="SQL rewrite equivalence under nullable schemas",
            green_symptom="All non-null fixture tables return identical row sets",
            broken_invariant=(
                "Kleene 3-valued UNKNOWN collapses NOT IN "
                "and negated equality on NULL witnesses"
            ),
            proof_ref="https://doi.org/10.5281/zenodo.24952532",
        ),
        ScorecardEntry(
            domain="Rust Systems & Visualization",
            target="Out-of-order static chunk replacement in ChunkStore",
            green_symptom="Temporal garbage-collection tests pass cleanly",
            broken_invariant=(
                "Superseded static chunks bypass GC and remain "
                "retained in memory permanently"
            ),
            proof_ref="https://github.com/rerun-io/rerun/pull/13068",
        ),
        ScorecardEntry(
            domain="Medical Imaging & Inverse Problems",
            target="3D CT LocalNormalizedCrossCorrelationLoss on -1024 HU air background",
            green_symptom="Zero-centered synthetic phantom tests converge smoothly",
            broken_invariant=(
                "Single-pass float32 variance cancels catastrophically "
                "on large negative Hounsfield offsets"
            ),
            proof_ref="https://github.com/Project-MONAI/MONAI/pull/9369",
        ),
        ScorecardEntry(
            domain="Computational Biology & Equivariant ML",
            target="Spherical harmonics JVP & proteomics precursor m/z joins",
            green_symptom="Single-conformer and unshuffled MGF fixtures pass",
            broken_invariant=(
                "Leading batch dimensions misindex harmonics; "
                "reordered spectra silently corrupt PSM scores"
            ),
            proof_ref="https://github.com/instadeepai/e3j/pull/14",
        ),
        ScorecardEntry(
            domain="Security-by-Design",
            target="Multi-tenant API isolation & Rust archive extraction",
            green_symptom="ORM endpoint checks and simple relative-path archive checks pass",
            broken_invariant=(
                "Raw queries bypass tenant isolation without Postgres FORCE RLS; "
                "leaf symlinks escape archive root"
            ),
            proof_ref="https://github.com/SonarSource/sonar-scanner-cargo/pull/83",
        ),
    ]
