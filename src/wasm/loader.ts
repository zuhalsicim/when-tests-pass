// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import { fallbackKernel } from "./fallback.ts";
import type { InvariantKernel, RawWasmExports } from "./types.ts";

export async function loadWasmKernel(): Promise<InvariantKernel> {
  if (typeof WebAssembly === "undefined" || typeof fetch === "undefined") {
    return fallbackKernel;
  }
  try {
    const response = await fetch("./invariant_kernel.wasm");
    if (!response.ok) {
      return fallbackKernel;
    }
    const bytes = await response.arrayBuffer();
    const instantiated = await WebAssembly.instantiate(bytes, {});
    const raw =
      instantiated.instance.exports as unknown as Partial<RawWasmExports>;
    if (
      typeof raw.probe_offset_loss_pct !== "function" ||
      typeof raw.probe_offset_effective_bits !== "function" ||
      typeof raw.probe_window_variance_rel_err !== "function" ||
      typeof raw.probe_kleene_not_in_witness !== "function" ||
      typeof raw.probe_ieee_topk_signed_zero_drop !== "function" ||
      typeof raw.probe_frechet_interval_gap_bps !== "function"
    ) {
      return fallbackKernel;
    }
    const exports = raw as RawWasmExports;
    return {
      source: "wasm",
      probeOffsetLossPct: (bg, d) => exports.probe_offset_loss_pct(bg, d),
      probeOffsetEffectiveBits: (bg, d) =>
        exports.probe_offset_effective_bits(bg, d),
      probeWindowVarianceRelErr: (off, amp) =>
        exports.probe_window_variance_rel_err(off, amp),
      probeKleeneNotInWitness: (hasNull, val) =>
        exports.probe_kleene_not_in_witness(hasNull, val),
      probeIeeeTopkSignedZeroDrop: (order) =>
        exports.probe_ieee_topk_signed_zero_drop(order),
      probeFrechetIntervalGapBps: (a, b, j) =>
        exports.probe_frechet_interval_gap_bps(a, b, j),
    };
  } catch {
    return fallbackKernel;
  }
}
