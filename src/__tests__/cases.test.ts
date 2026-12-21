// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { MYSTERY_CASES as BARREL_CASES } from "../data/cases.ts";
import { DOMAIN_CASES } from "../data/cases/domainCases.ts";
import { MYSTERY_CASES } from "../data/cases/index.ts";
import { SCIML_CASES } from "../data/cases/scimlCases.ts";
import { SYSTEMS_CASES } from "../data/cases/systemsCases.ts";

describe("Modular mystery case catalog and backwards-compatible re-exports", () => {
  it("preserves exact ordering and backwards-compatible exports across 8 cases", () => {
    expect(BARREL_CASES).toBe(MYSTERY_CASES);
    expect(SCIML_CASES).toHaveLength(2);
    expect(SYSTEMS_CASES).toHaveLength(3);
    expect(DOMAIN_CASES).toHaveLength(3);
    expect(MYSTERY_CASES).toHaveLength(8);
  });

  it("ensures every case has unique IDs, valid deduction keys, and upstream proof references", () => {
    const ids = new Set<string>();
    const instruments = new Set<string>();

    for (const [idx, item] of MYSTERY_CASES.entries()) {
      expect(item.numberLabel).toBe(`Case 0${String(idx + 1)}`);
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
      instruments.add(item.instrumentKind);

      const invIds = item.invariantOptions.map((o) => o.id);
      expect(invIds).toContain(item.correctInvariantId);

      const mechIds = item.mechanismOptions.map((o) => o.id);
      expect(mechIds).toContain(item.correctMechanismId);

      expect(item.proofLinks.length).toBeGreaterThan(0);
      for (const link of item.proofLinks) {
        expect(link.url).toMatch(/^https:\/\//);
      }
    }

    expect(instruments.size).toBe(8);
  });
});
