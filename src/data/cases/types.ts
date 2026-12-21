// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

export type InstrumentKind =
  | "rk4-order"
  | "f32-offset"
  | "signed-zero-batch"
  | "kleene-null"
  | "static-chunk-gc"
  | "ct-hounsfield"
  | "equivariant-batch"
  | "rls-owner";

export interface ProofLink {
  readonly label: string;
  readonly url: string;
}

export interface DeductionOption {
  readonly id: string;
  readonly text: string;
}

export interface MysteryCase {
  readonly id: string;
  readonly numberLabel: string;
  readonly track: string;
  readonly title: string;
  readonly ciStatusLabel: string;
  readonly greenAssertion: string;
  readonly scenario: string;
  readonly codeSnippet: string;
  readonly instrumentKind: InstrumentKind;
  readonly instrumentPrompt: string;
  readonly invariantOptions: readonly DeductionOption[];
  readonly correctInvariantId: string;
  readonly mechanismOptions: readonly DeductionOption[];
  readonly correctMechanismId: string;
  readonly explanation: string;
  readonly fixSummary: string;
  readonly proofLinks: readonly ProofLink[];
}
