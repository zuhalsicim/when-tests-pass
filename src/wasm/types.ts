// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

export interface InvariantKernel {
  readonly source: "wasm" | "ts-ieee754";
  probeOffsetLossPct(background: number, delta: number): number;
  probeOffsetEffectiveBits(background: number, delta: number): number;
  probeWindowVarianceRelErr(offset: number, signalAmp: number): number;
  probeKleeneNotInWitness(hasNullInRhs: number, probeVal: number): number;
  probeIeeeTopkSignedZeroDrop(batchOrder: number): number;
  probeFrechetIntervalGapBps(
    pABps: number,
    pBBps: number,
    claimedJointBps: number,
  ): number;
}

export interface RawWasmExports {
  probe_offset_loss_pct: (background: number, delta: number) => number;
  probe_offset_effective_bits: (background: number, delta: number) => number;
  probe_window_variance_rel_err: (offset: number, signalAmp: number) => number;
  probe_kleene_not_in_witness: (hasNullInRhs: number, probeVal: number) => number;
  probe_ieee_topk_signed_zero_drop: (batchOrder: number) => number;
  probe_frechet_interval_gap_bps: (
    pABps: number,
    pBBps: number,
    claimedJointBps: number,
  ) => number;
}

export interface SqlProbeResult {
  readonly pattern: string;
  readonly sound: boolean;
  readonly brokenInvariant: string;
  readonly witnessTable: string;
  readonly reproducerSql: string;
}

export interface NumericalCodeFinding {
  readonly code: string;
  readonly severity: "critical" | "high" | "medium";
  readonly detail: string;
}

export interface NumericalCodeAuditResult {
  readonly safe: boolean;
  readonly findings: readonly NumericalCodeFinding[];
  readonly recommendedFix: string;
}

export interface RlsAuditFinding {
  readonly code: string;
  readonly severity: "critical" | "high" | "medium";
  readonly detail: string;
}

export interface RlsAuditResult {
  readonly safe: boolean;
  readonly tableName: string;
  readonly findings: readonly RlsAuditFinding[];
  readonly hardenedDdl: string;
}
