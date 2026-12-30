// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

#![deny(unsafe_code)]

/// Pure invariant-probing arithmetic and three-valued logic with `unsafe_code` strictly forbidden.
#[forbid(unsafe_code)]
pub mod core {
    use std::cmp::Ordering;

    /// Kleene three-valued truth table values used by SQL WHERE predicates.
    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub enum Truth3 {
        False = 0,
        True = 1,
        Unknown = 2,
    }

    impl Truth3 {
        pub fn negate(self) -> Self {
            match self {
                Self::False => Self::True,
                Self::True => Self::False,
                Self::Unknown => Self::Unknown,
            }
        }

        pub fn or(self, other: Self) -> Self {
            match (self, other) {
                (Self::True, _) | (_, Self::True) => Self::True,
                (Self::Unknown, _) | (_, Self::Unknown) => Self::Unknown,
                (Self::False, Self::False) => Self::False,
            }
        }

        /// SQL WHERE keeps a row if and only if the predicate evaluates to TRUE.
        pub fn keeps_row_in_where(self) -> bool {
            matches!(self, Self::True)
        }
    }

    /// Percentage of a small additive state update `delta` lost when stored on top of `background` in IEEE-754 binary32.
    pub fn offset_loss_pct(background: f64, delta: f64) -> f64 {
        if !background.is_finite() || !delta.is_finite() {
            return 100.0;
        }
        if delta == 0.0 {
            return 0.0;
        }
        let bg32 = background as f32;
        let d32 = delta as f32;
        let updated32 = bg32 + d32;
        let recovered = f64::from(updated32 - bg32);
        if !recovered.is_finite() {
            return 100.0;
        }
        let rel_err = ((recovered - delta).abs() / delta.abs()).min(1.0);
        rel_err * 100.0
    }

    /// Surviving effective mantissa bits (0..=24) for an additive update `delta` on `background` in binary32.
    pub fn offset_effective_bits(background: f64, delta: f64) -> f64 {
        if !background.is_finite() || !delta.is_finite() {
            return 0.0;
        }
        if delta == 0.0 {
            return 24.0;
        }
        let bg32 = background as f32;
        let d32 = delta as f32;
        let recovered = f64::from((bg32 + d32) - bg32);
        if !recovered.is_finite() {
            return 0.0;
        }
        let rel_err = (recovered - delta).abs() / delta.abs();
        if !rel_err.is_finite() || rel_err >= 1.0 {
            return 0.0;
        }
        if rel_err == 0.0 {
            return 24.0;
        }
        (-rel_err.log2()).clamp(0.0, 24.0)
    }

    /// Relative variance error (%) of naive single-pass float32 `E[X^2] - E[X]^2` on an offset window
    /// (such as -1024 HU CT air regions) compared against centered two-pass float64 variance.
    pub fn window_variance_rel_err(offset: f64, signal_amp: f64) -> f64 {
        if !offset.is_finite() || !signal_amp.is_finite() {
            return 100.0;
        }
        if signal_amp == 0.0 {
            return 0.0;
        }
        let pattern: [f64; 8] = [-1.5, -0.5, 0.5, 1.5, -1.0, 1.0, -0.25, 0.25];
        let n64 = pattern.len() as f64;
        let samples: [f64; 8] = pattern.map(|p| offset + signal_amp * p);

        // Exact translation-invariant reference variance Var(offset + amp * P) = amp^2 * Var(P)
        let var64 = pattern
            .iter()
            .map(|p| {
                let d = signal_amp * *p;
                d * d
            })
            .sum::<f64>()
            / n64;
        if !var64.is_finite() {
            return 100.0;
        }
        if var64 == 0.0 {
            return 0.0;
        }

        let n32 = pattern.len() as f32;
        let mut sum32 = 0.0_f32;
        let mut sum_sq32 = 0.0_f32;
        for x in samples {
            let x32 = x as f32;
            sum32 += x32;
            sum_sq32 += x32 * x32;
        }
        let mean32 = sum32 / n32;
        let naive_var32 = (sum_sq32 / n32) - (mean32 * mean32);
        if !naive_var32.is_finite() {
            return 100.0;
        }
        ((f64::from(naive_var32) - var64).abs() / var64) * 100.0
    }

    /// Kleene 3VL witness check for `x NOT IN (10, rhs_second)` versus anti-join `LEFT JOIN ... WHERE b.val IS NULL`.
    /// Returns 1 when the two queries return different row counts on `x = probe_val`, and 0 when they agree.
    pub fn kleene_not_in_witness(has_null_in_rhs: i32, probe_val: i32) -> i32 {
        let eq_first = if probe_val == 10 {
            Truth3::True
        } else {
            Truth3::False
        };
        let eq_second = if has_null_in_rhs != 0 {
            Truth3::Unknown
        } else if probe_val == 20 {
            Truth3::True
        } else {
            Truth3::False
        };

        // `x NOT IN (a, b)` is `NOT ((x = a) OR (x = b))`
        let not_in_keeps = eq_first.or(eq_second).negate().keeps_row_in_where();

        // Anti-join matches on `x = b.val` (only TRUE joins a row); unmatched probe keeps the row.
        let join_matched = matches!(eq_first, Truth3::True) || matches!(eq_second, Truth3::True);
        let anti_join_keeps = !join_matched;

        i32::from(not_in_keeps != anti_join_keeps)
    }

    /// Models IEEE-754 `totalOrder(-0.0 < +0.0)` heap selection combined with a pushed-down SQL dynamic filter
    /// that normalizes `-0.0` to `+0.0` using strict `totalOrder` comparison (`x < threshold`).
    /// `batch_order == 0`: `[+0.0]` arrives before `[-0.0]` (drops `-0.0` after `+0.0` sets the normalized boundary).
    /// `batch_order != 0`: `[-0.0]` arrives before `[+0.0]` (both zero rows survive after `-0.0` normalizes to `+0.0`).
    pub fn ieee_topk_signed_zero_drop(batch_order: i32) -> i32 {
        let rows: [f64; 3] = if batch_order == 0 {
            [0.0_f64, -0.0_f64, 1.0_f64]
        } else {
            [-0.0_f64, 0.0_f64, 1.0_f64]
        };

        let expected_zero_rows = 2;
        let mut boundary: Option<f64> = None;
        let mut surviving_zeros = 0;
        for r in rows {
            let passes_filter = match boundary {
                None => true,
                Some(b) => {
                    let normalized = if b == 0.0 { 0.0_f64 } else { b };
                    r.total_cmp(&normalized) != Ordering::Less
                }
            };
            if passes_filter {
                if r == 0.0 {
                    surviving_zeros += 1;
                }
                if boundary.is_none() {
                    boundary = Some(r);
                }
            }
        }
        expected_zero_rows - surviving_zeros
    }

    /// Exact integer Frechet-Hoeffding joint probability bound check in basis points (`0..=10_000`).
    /// Returns `0` when `claimed_joint_bps` is coherent with marginals `P(A)` and `P(B)`, or the positive
    /// basis-point distance outside `[max(0, P(A) + P(B) - 10_000), min(P(A), P(B))]`.
    pub fn frechet_interval_gap_bps(p_a_bps: i32, p_b_bps: i32, claimed_joint_bps: i32) -> i32 {
        let a = i64::from(p_a_bps.clamp(0, 10_000));
        let b = i64::from(p_b_bps.clamp(0, 10_000));
        let joint = i64::from(claimed_joint_bps.clamp(-1_000_000, 1_000_000));
        let lower = (a + b - 10_000).max(0);
        let upper = a.min(b);
        if joint < lower {
            (lower - joint) as i32
        } else if joint > upper {
            (joint - upper) as i32
        } else {
            0
        }
    }

    /// Returns `true` when multiplying `dims` in `u32` wraps past `u32::MAX` (for example
    /// `[641, 6_700_417]` wraps `2^32 + 1` to `1` in release builds, bypassing validation).
    pub fn dim_product_overflows_u32(dims: &[u32]) -> bool {
        let mut exact: u128 = 1;
        for &d in dims {
            if d == 0 {
                return false;
            }
            exact = exact.saturating_mul(u128::from(d));
            if exact > u128::from(u32::MAX) {
                return true;
            }
        }
        false
    }

    /// Verify Rust `PartialOrd` + `PartialEq` laws across `values`: reflexivity, antisymmetry,
    /// equality agreement (`(a.partial_cmp(b) == Some(Equal)) == (a == b)`), and transitivity.
    pub fn check_partial_ord_laws<T: PartialEq + PartialOrd>(values: &[T]) -> Result<(), String> {
        let n = values.len();
        for i in 0..n {
            let vi = &values[i];
            if PartialEq::eq(vi, vi) && vi.partial_cmp(vi) != Some(Ordering::Equal) {
                return Err(format!("reflexivity broken at index {i}"));
            }
            for j in (i + 1)..n {
                let ab = values[i].partial_cmp(&values[j]);
                let rev_cmp = values[j].partial_cmp(&values[i]);
                let expected_rev = ab.map(Ordering::reverse);
                if rev_cmp != expected_rev {
                    return Err(format!(
                        "antisymmetry broken for indices ({i}, {j}): {ab:?} vs {rev_cmp:?}"
                    ));
                }
                let is_eq = values[i] == values[j];
                if (ab == Some(Ordering::Equal)) != is_eq {
                    return Err(format!(
                        "PartialOrd/PartialEq mismatch for indices ({i}, {j}): cmp={ab:?}, eq={is_eq}"
                    ));
                }
            }
        }
        for i in 0..n {
            for j in 0..n {
                let ab = values[i].partial_cmp(&values[j]);
                if !matches!(ab, Some(Ordering::Less | Ordering::Equal)) {
                    continue;
                }
                for k in 0..n {
                    let bc = values[j].partial_cmp(&values[k]);
                    let ac = values[i].partial_cmp(&values[k]);
                    if ab == Some(Ordering::Less)
                        && matches!(bc, Some(Ordering::Less | Ordering::Equal))
                        && ac != Some(Ordering::Less)
                    {
                        return Err(format!(
                            "transitivity broken for indices ({i}, {j}, {k}): {ab:?}, {bc:?}, {ac:?}"
                        ));
                    }
                    if ab == Some(Ordering::Equal)
                        && bc == Some(Ordering::Less)
                        && ac != Some(Ordering::Less)
                    {
                        return Err(format!(
                            "transitivity broken for indices ({i}, {j}, {k}): {ab:?}, {bc:?}, {ac:?}"
                        ));
                    }
                }
            }
        }
        Ok(())
    }
}

/// Thin WebAssembly C-ABI symbol exports forwarding directly into the `#[forbid(unsafe_code)]` core module.
#[allow(unsafe_code)]
mod wasm_abi {
    #[unsafe(no_mangle)]
    pub extern "C" fn probe_offset_loss_pct(background: f64, delta: f64) -> f64 {
        crate::core::offset_loss_pct(background, delta)
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn probe_offset_effective_bits(background: f64, delta: f64) -> f64 {
        crate::core::offset_effective_bits(background, delta)
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn probe_window_variance_rel_err(offset: f64, signal_amp: f64) -> f64 {
        crate::core::window_variance_rel_err(offset, signal_amp)
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn probe_kleene_not_in_witness(has_null_in_rhs: i32, probe_val: i32) -> i32 {
        crate::core::kleene_not_in_witness(has_null_in_rhs, probe_val)
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn probe_ieee_topk_signed_zero_drop(batch_order: i32) -> i32 {
        crate::core::ieee_topk_signed_zero_drop(batch_order)
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn probe_frechet_interval_gap_bps(
        p_a_bps: i32,
        p_b_bps: i32,
        claimed_joint_bps: i32,
    ) -> i32 {
        crate::core::frechet_interval_gap_bps(p_a_bps, p_b_bps, claimed_joint_bps)
    }
}

pub use wasm_abi::{
    probe_frechet_interval_gap_bps, probe_ieee_topk_signed_zero_drop, probe_kleene_not_in_witness,
    probe_offset_effective_bits, probe_offset_loss_pct, probe_window_variance_rel_err,
};

#[cfg(test)]
#[forbid(unsafe_code)]
mod tests {
    use super::*;

    #[test]
    fn climate_stencil_offset_drops_small_updates_in_f32() {
        let loss = probe_offset_loss_pct(288.15, 1e-5);
        assert_eq!(loss, 100.0);
        assert_eq!(probe_offset_effective_bits(288.15, 1e-5), 0.0);

        let pert_loss = probe_offset_loss_pct(0.05, 1e-5);
        assert!(pert_loss < 0.05);
        assert!(probe_offset_effective_bits(0.05, 1e-5) > 12.0);
    }

    #[test]
    fn ct_offset_window_variance_cancels_in_f32() {
        let err_air = probe_window_variance_rel_err(-1024.0, 0.05);
        let err_centered = probe_window_variance_rel_err(0.0, 0.05);
        assert!(err_air > 50.0);
        assert!(err_centered < 1e-3);
    }

    #[test]
    fn kleene_not_in_diverges_from_anti_join_on_null_witness() {
        assert_eq!(probe_kleene_not_in_witness(0, 42), 0);
        assert_eq!(probe_kleene_not_in_witness(1, 42), 1);
        assert_eq!(probe_kleene_not_in_witness(1, 10), 0);
    }

    #[test]
    fn signed_zero_order_dependence_detected() {
        assert_eq!(probe_ieee_topk_signed_zero_drop(0), 1);
        assert_eq!(probe_ieee_topk_signed_zero_drop(1), 0);
    }

    #[test]
    fn frechet_bounds_catch_incoherent_joint_probability() {
        assert_eq!(probe_frechet_interval_gap_bps(7000, 7000, 5000), 0);
        assert_eq!(probe_frechet_interval_gap_bps(7000, 7000, 2500), 1500);
        assert_eq!(probe_frechet_interval_gap_bps(7000, 7000, 8200), 1200);
    }

    #[test]
    fn binary32_overflow_and_non_finite_inputs_never_produce_nan() {
        assert_eq!(probe_offset_loss_pct(1.0e40, 1.0), 100.0);
        assert_eq!(probe_offset_effective_bits(1.0e40, 1.0), 0.0);
        assert_eq!(probe_offset_loss_pct(f64::NAN, 1.0e-5), 100.0);
        assert_eq!(probe_offset_effective_bits(f64::INFINITY, 1.0e-5), 0.0);
        assert_eq!(probe_window_variance_rel_err(-1.0e20, 1.0), 100.0);
        assert_eq!(probe_window_variance_rel_err(f64::NAN, 0.05), 100.0);
    }

    #[test]
    fn dim_product_overflow_and_partial_ord_laws_catch_silent_violations() {
        assert!(crate::core::dim_product_overflows_u32(&[641, 6_700_417]));
        assert!(!crate::core::dim_product_overflows_u32(&[33, 33, 33, 3]));
        assert!(!crate::core::dim_product_overflows_u32(&[
            641, 0, 6_700_417
        ]));

        #[derive(PartialEq)]
        struct BuggyOrd {
            count: u32,
            sha: &'static str,
        }
        impl PartialOrd for BuggyOrd {
            fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {
                Some(self.count.cmp(&other.count))
            }
        }

        let buggy = [
            BuggyOrd {
                count: 1,
                sha: "aaa",
            },
            BuggyOrd {
                count: 1,
                sha: "bbb",
            },
        ];
        assert!(crate::core::check_partial_ord_laws(&buggy).is_err());
        assert!(crate::core::check_partial_ord_laws(&[1i32, 2, 3, 3]).is_ok());
    }
}
