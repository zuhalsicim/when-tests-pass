// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

export {
  auditNumericalCode,
  auditPostgresRlsDdl,
} from "./codeAndRlsAnalyzers.ts";
export { fallbackKernel } from "./fallback.ts";
export { loadWasmKernel } from "./loader.ts";
export { analyzeSqlRewrite, stripSqlComments } from "./sqlAnalyzer.ts";
export type {
  InvariantKernel,
  NumericalCodeAuditResult,
  NumericalCodeFinding,
  RawWasmExports,
  RlsAuditFinding,
  RlsAuditResult,
  SqlProbeResult,
} from "./types.ts";
