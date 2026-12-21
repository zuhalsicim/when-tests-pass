// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import type { MysteryCase } from "./types.ts";

export const SCIML_CASES: readonly MysteryCase[] = [
  {
    id: "rk4-stage4-order-drop",
    numberLabel: "Case 01",
    track: "SciML & PDE Solvers",
    title: "The Vanishing Fourth Order",
    ciStatusLabel: "CI PASS: incompressible smoke & divergence checks green",
    greenAssertion: "max(|div(u_next)|) < 1e-6 and single-step L2 error < 1e-3",
    scenario:
      "An incompressible fluid solver steps velocity forward with a classical four-stage Runge-Kutta integrator. Every pressure-projection test passes and single-step error at dt = 0.05 looks small.",
    codeSnippet: `def rk4_step(rhs, u, dt):
    rhs1 = rhs(u)
    rhs2 = rhs(u + 0.5 * dt * rhs1)
    rhs3 = rhs(u + 0.5 * dt * rhs2)
    rhs4 = rhs(u + dt * rhs2)  # Stage 4 evaluation point
    return u + (dt / 6.0) * (rhs1 + 2.0 * rhs2 + 2.0 * rhs3 + rhs4)`,
    instrumentKind: "rk4-order",
    instrumentPrompt:
      "Halve the timestep dt across four refinements and inspect the empirical log-log convergence slope.",
    invariantOptions: [
      {
        id: "inv-div",
        text: "Discrete mass conservation (divergence-free projection)",
      },
      {
        id: "inv-order",
        text: "Fourth-order global truncation scaling O(dt^4) under step halving",
      },
      {
        id: "inv-cfl",
        text: "Advective Courant-Friedrichs-Lewy stability limit",
      },
      {
        id: "inv-symplectic",
        text: "Hamiltonian phase-space volume preservation",
      },
    ],
    correctInvariantId: "inv-order",
    mechanismOptions: [
      {
        id: "mech-weights",
        text: "Quadrature weights sum to 5/6 instead of 1 across the four stages",
      },
      {
        id: "mech-rhs2",
        text: "Stage 4 evaluates rhs at u + dt * rhs2 instead of u + dt * rhs3, leaving the O(dt^3) Taylor term uncancelled",
      },
      {
        id: "mech-float32",
        text: "Accumulating dt / 6.0 in binary32 saturates machine epsilon at coarse dt",
      },
      {
        id: "mech-pressure",
        text: "Skipping pressure projection on intermediate stages breaks kinetic energy",
      },
    ],
    correctMechanismId: "mech-rhs2",
    explanation:
      "Because the stage weights (1, 2, 2, 1) / 6 still sum to 1 and maintain lower-order consistency, single-step tolerance assertions at a fixed dt pass cleanly. Step-halving refinement exposes an exact slope drop from 4.00 to 3.00 because Stage 4 evaluated u + dt * rhs2 rather than u + dt * rhs3.",
    fixSummary:
      "Evaluate Stage 4 at u + dt * rhs3 and assert empirical log-log refinement order >= 3.95 in CI alongside fixed-dt smoke tolerances.",
    proofLinks: [
      {
        label: "Upstream fix: tum-pbs/PhiFlow#219 (merged)",
        url: "https://github.com/tum-pbs/PhiFlow/pull/219",
      },
      {
        label: "Related integrator fix: scipy/scipy#26906 (merged)",
        url: "https://github.com/scipy/scipy/pull/26906",
      },
    ],
  },
  {
    id: "stencil-offset-and-physics-gate",
    numberLabel: "Case 02",
    track: "SciML & Numerical Physics",
    title: "The Frozen Tendency & Conservation Gate",
    ciStatusLabel: "CI PASS: holdout relative L2 error < 0.1%",
    greenAssertion:
      "rel_l2_error(T_pred, T_ref) == 0.00055 across validation snapshots",
    scenario:
      "A mixed-precision atmospheric stencil stores absolute temperature T in Kelvin (~288.15 K) in float32 while adding microphysical tendencies dT (~1e-5 K) each step, paired with an int8 quantized thermal surrogate validated by aggregate relative error.",
    codeSnippet: `T_state = np.float32(288.15)          # Absolute Kelvin state
dT_step = np.float32(1.0e-5)          # Sub-grid tendency per step
T_next  = np.float32(T_state + dT_step)

# Surrogate check in CI:
assert mean_rel_error(quantized_surrogate(x_val), y_val) < 1e-3`,
    instrumentKind: "f32-offset",
    instrumentPrompt:
      "Sweep the background reference state in the WebAssembly binary32 kernel from perturbation coordinates (0.05 K) up to absolute Kelvin (288.15 K).",
    invariantOptions: [
      {
        id: "inv-tendency",
        text: "Non-zero state evolution and monotone thermal energy conservation across steps",
      },
      {
        id: "inv-nan",
        text: "Absence of IEEE-754 NaN or +/-Inf overflow in activations",
      },
      {
        id: "inv-batchnorm",
        text: "Running-mean synchronization across distributed data-parallel ranks",
      },
      {
        id: "inv-aliasing",
        text: "Nyquist wavenumber cutoff on the spatial Laplacian stencil",
      },
    ],
    correctInvariantId: "inv-tendency",
    mechanismOptions: [
      {
        id: "mech-exp",
        text: "Binary32 exponent underflows to subnormal zero below 1e-5",
      },
      {
        id: "mech-ulp",
        text: "At 288.15 K, binary32 ULP is ~3.05e-5 K so 1e-5 K rounds to zero losslessly for aggregate L2 metrics while freezing cumulative tendency and violating energy conservation",
      },
      {
        id: "mech-endian",
        text: "Little-endian float32 byte order truncates the sign bit during host-to-device transfer",
      },
      {
        id: "mech-relu",
        text: "Quantized ReLU clips negative Kelvin temperatures below zero",
      },
    ],
    correctMechanismId: "mech-ulp",
    explanation:
      "Relative to a 288.15 K offset, missing a 1e-5 K update looks like a tiny 0.000003% single-step relative error, so aggregate snapshot metrics stay green even when 100% of the physical tendency vanishes. Storing anomalies around a reference profile restores mantissa resolution, and adding a deterministic conservation gate catches quantized surrogates that break physical laws.",
    fixSummary:
      "Formulate float32 state updates as perturbations around a reference state (or Kahan/float64 accumulators) and enforce a deterministic conservation-law gate on model outputs.",
    proofLinks: [
      {
        label: "DOI: When Aggregate Metrics Pass and Physics Breaks",
        url: "https://doi.org/10.5281/zenodo.24952062",
      },
      {
        label: "Upstream JAX physics series fix: proximafusion/raytrax#110 (merged)",
        url: "https://github.com/proximafusion/raytrax/pull/110",
      },
    ],
  },
];
