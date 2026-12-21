// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import { DOMAIN_CASES } from "./domainCases.ts";
import { SCIML_CASES } from "./scimlCases.ts";
import { SYSTEMS_CASES } from "./systemsCases.ts";
import type { MysteryCase } from "./types.ts";

export type {
  DeductionOption,
  InstrumentKind,
  MysteryCase,
  ProofLink,
} from "./types.ts";
export { DOMAIN_CASES, SCIML_CASES, SYSTEMS_CASES };

export const MYSTERY_CASES: readonly MysteryCase[] = [
  ...SCIML_CASES,
  ...SYSTEMS_CASES,
  ...DOMAIN_CASES,
];
