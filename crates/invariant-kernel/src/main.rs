// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 Zuhal Karadavut

#![forbid(unsafe_code)]

use std::env;
use std::process::ExitCode;

use invariant_kernel::core::{
    frechet_interval_gap_bps, ieee_topk_signed_zero_drop, kleene_not_in_witness,
    offset_effective_bits, offset_loss_pct, window_variance_rel_err,
};

fn print_usage() {
    println!(
        "when-tests-pass-rs {}\n\
         Usage:\n  \
           when-tests-pass-rs probe-float <background> <delta>\n  \
           when-tests-pass-rs probe-variance <offset> <signal_amp>\n  \
           when-tests-pass-rs probe-frechet <p_a_bps> <p_b_bps> <claimed_joint_bps>\n  \
           when-tests-pass-rs scorecard",
        env!("CARGO_PKG_VERSION")
    );
}

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    let Some(cmd) = args.first().map(String::as_str) else {
        print_usage();
        return ExitCode::from(2);
    };

    match cmd {
        "probe-float" => {
            let bg: f64 = args.get(1).and_then(|s| s.parse().ok()).unwrap_or(288.15);
            let delta: f64 = args.get(2).and_then(|s| s.parse().ok()).unwrap_or(1e-5);
            let loss = offset_loss_pct(bg, delta);
            let bits = offset_effective_bits(bg, delta);
            println!(
                "background={bg} delta={delta} binary32_loss_pct={loss:.2} surviving_bits={bits:.1}/24.0"
            );
            if loss >= 50.0 {
                ExitCode::from(1)
            } else {
                ExitCode::SUCCESS
            }
        }
        "probe-variance" => {
            let offset: f64 = args.get(1).and_then(|s| s.parse().ok()).unwrap_or(-1024.0);
            let amp: f64 = args.get(2).and_then(|s| s.parse().ok()).unwrap_or(0.05);
            let err = window_variance_rel_err(offset, amp);
            println!("offset={offset} signal_amp={amp} single_pass_f32_var_err_pct={err:.2}");
            if err >= 10.0 {
                ExitCode::from(1)
            } else {
                ExitCode::SUCCESS
            }
        }
        "probe-frechet" => {
            let pa: i32 = args.get(1).and_then(|s| s.parse().ok()).unwrap_or(7000);
            let pb: i32 = args.get(2).and_then(|s| s.parse().ok()).unwrap_or(7000);
            let joint: i32 = args.get(3).and_then(|s| s.parse().ok()).unwrap_or(2500);
            let gap = frechet_interval_gap_bps(pa, pb, joint);
            println!("p_a_bps={pa} p_b_bps={pb} claimed_joint_bps={joint} violation_bps={gap}");
            if gap > 0 {
                ExitCode::from(1)
            } else {
                ExitCode::SUCCESS
            }
        }
        "scorecard" => {
            println!(
                "1. Binary32 climate offset (288.15 K + 1e-5 K): {:.1}% lost ({:.1}/24 bits)",
                offset_loss_pct(288.15, 1e-5),
                offset_effective_bits(288.15, 1e-5)
            );
            println!(
                "2. CT -1024 HU float32 single-pass variance drift: {:.2}%",
                window_variance_rel_err(-1024.0, 0.05)
            );
            println!(
                "3. Kleene NOT IN vs anti-join divergence on NULL witness: {}",
                kleene_not_in_witness(1, 42)
            );
            println!(
                "4. IEEE-754 TopK signed-zero rows dropped (batch_0 vs batch_1): {} vs {}",
                ieee_topk_signed_zero_drop(0),
                ieee_topk_signed_zero_drop(1)
            );
            println!(
                "5. Frechet joint probability violation (0.70, 0.70 -> 0.25): {} bps",
                frechet_interval_gap_bps(7000, 7000, 2500)
            );
            ExitCode::SUCCESS
        }
        _ => {
            print_usage();
            ExitCode::from(2)
        }
    }
}
