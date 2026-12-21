// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import type { InvariantKernel } from "./types.ts";

function isNegativeZero(x: number): boolean {
  return x === 0 && 1 / x === -Infinity;
}

function totalCmpF64(a: number, b: number): number {
  if (a === 0 && b === 0) {
    const aNeg = isNegativeZero(a);
    const bNeg = isNegativeZero(b);
    if (aNeg === bNeg) {
      return 0;
    }
    return aNeg ? -1 : 1;
  }
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

function toWasmI32(x: number): number {
  if (!Number.isFinite(x)) {
    return 0;
  }
  return Math.trunc(x) | 0;
}

export const fallbackKernel: InvariantKernel = {
  source: "ts-ieee754",
  probeOffsetLossPct(background: number, delta: number): number {
    if (!Number.isFinite(background) || !Number.isFinite(delta)) {
      return 100;
    }
    if (delta === 0) {
      return 0;
    }
    const bg32 = Math.fround(background);
    const d32 = Math.fround(delta);
    const updated32 = Math.fround(bg32 + d32);
    const recovered = Math.fround(updated32 - bg32);
    if (!Number.isFinite(recovered)) {
      return 100;
    }
    const rawErr = Math.abs(recovered - delta) / Math.abs(delta);
    const relErr = Number.isFinite(rawErr) ? Math.min(rawErr, 1) : 1;
    return relErr * 100;
  },
  probeOffsetEffectiveBits(background: number, delta: number): number {
    if (!Number.isFinite(background) || !Number.isFinite(delta)) {
      return 0;
    }
    if (delta === 0) {
      return 24;
    }
    const bg32 = Math.fround(background);
    const d32 = Math.fround(delta);
    const recovered = Math.fround(Math.fround(bg32 + d32) - bg32);
    if (!Number.isFinite(recovered)) {
      return 0;
    }
    const relErr = Math.abs(recovered - delta) / Math.abs(delta);
    if (!Number.isFinite(relErr) || relErr >= 1) {
      return 0;
    }
    if (relErr === 0) {
      return 24;
    }
    return Math.max(0, Math.min(24, -Math.log2(relErr)));
  },
  probeWindowVarianceRelErr(offset: number, signalAmp: number): number {
    if (!Number.isFinite(offset) || !Number.isFinite(signalAmp)) {
      return 100;
    }
    if (signalAmp === 0) {
      return 0;
    }
    const pattern = [-1.5, -0.5, 0.5, 1.5, -1.0, 1.0, -0.25, 0.25];
    const samples = pattern.map((p) => offset + signalAmp * p);
    const n = samples.length;
    const var64 =
      pattern.reduce((acc, p) => {
        const d = signalAmp * p;
        return acc + d * d;
      }, 0) / n;
    if (!Number.isFinite(var64)) {
      return 100;
    }
    if (var64 === 0) {
      return 0;
    }
    let sum32 = Math.fround(0);
    let sumSq32 = Math.fround(0);
    for (const x of samples) {
      const x32 = Math.fround(x);
      sum32 = Math.fround(sum32 + x32);
      sumSq32 = Math.fround(sumSq32 + Math.fround(x32 * x32));
    }
    const n32 = Math.fround(n);
    const mean32 = Math.fround(sum32 / n32);
    const naiveVar32 = Math.fround(
      Math.fround(sumSq32 / n32) - Math.fround(mean32 * mean32),
    );
    if (!Number.isFinite(naiveVar32)) {
      return 100;
    }
    return (Math.abs(naiveVar32 - var64) / var64) * 100;
  },
  probeKleeneNotInWitness(hasNullInRhs: number, probeVal: number): number {
    type T3 = "T" | "F" | "U";
    const eqFirst: T3 = probeVal === 10 ? "T" : "F";
    const eqSecond: T3 =
      hasNullInRhs !== 0 ? "U" : probeVal === 20 ? "T" : "F";
    const disj: T3 =
      eqFirst === "T" || eqSecond === "T"
        ? "T"
        : eqSecond === "U"
          ? "U"
          : "F";
    const neg: T3 = disj === "T" ? "F" : disj === "F" ? "T" : "U";
    const notInKeeps = neg === "T";
    const antiJoinKeeps = !(eqFirst === "T" || eqSecond === "T");
    return notInKeeps !== antiJoinKeeps ? 1 : 0;
  },
  probeIeeeTopkSignedZeroDrop(batchOrder: number): number {
    const rows = batchOrder === 0 ? [0.0, -0.0, 1.0] : [-0.0, 0.0, 1.0];
    let boundary: number | undefined;
    let survivingZeros = 0;
    for (const r of rows) {
      const passes =
        boundary === undefined
          ? true
          : totalCmpF64(r, boundary === 0 ? 0.0 : boundary) >= 0;
      if (passes) {
        if (r === 0) {
          survivingZeros += 1;
        }
        boundary ??= r;
      }
    }
    return 2 - survivingZeros;
  },
  probeFrechetIntervalGapBps(
    pABps: number,
    pBBps: number,
    claimedJointBps: number,
  ): number {
    const a = Math.max(0, Math.min(10000, toWasmI32(pABps)));
    const b = Math.max(0, Math.min(10000, toWasmI32(pBBps)));
    const joint = Math.max(
      -1000000,
      Math.min(1000000, toWasmI32(claimedJointBps)),
    );
    const lower = Math.max(0, a + b - 10000);
    const upper = Math.min(a, b);
    if (joint < lower) {
      return lower - joint;
    }
    if (joint > upper) {
      return joint - upper;
    }
    return 0;
  },
};
