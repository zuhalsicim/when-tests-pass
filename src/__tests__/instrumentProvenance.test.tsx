// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CaseInstrument } from "../components/mystery/CaseInstrument.tsx";
import { MYSTERY_CASES } from "../data/cases.ts";
import { fallbackKernel } from "../wasm/kernel.ts";

describe("Instrument provenance notes separate computed readouts from scripted ones", () => {
  it("shows a provenance note under every one of the 8 case instruments", () => {
    for (const activeCase of MYSTERY_CASES) {
      const { unmount } = render(
        <CaseInstrument activeCase={activeCase} kernel={fallbackKernel} />,
      );
      const note = screen.getByTestId("instrument-provenance");
      expect(note.textContent).toContain("Scripted for illustration:");
      unmount();
    }
  });

  it("marks the RK4 slope, the 78% scan figure and the RLS and GC cards as scripted", () => {
    const byKind = (kind: string) => {
      const found = MYSTERY_CASES.find((c) => c.instrumentKind === kind);
      if (found === undefined) {
        throw new Error(`missing case for ${kind}`);
      }
      return found;
    };

    const expectations: readonly (readonly [string, RegExp])[] = [
      ["rk4-order", /not from an RK4 run/],
      ["equivariant-batch", /78% misassigned-scans figure/],
      ["static-chunk-gc", /No ChunkStore or garbage collector is run/],
      ["rls-owner", /No PostgreSQL role or row-level-security rule is evaluated/],
    ];
    for (const [kind, pattern] of expectations) {
      const { unmount } = render(
        <CaseInstrument activeCase={byKind(kind)} kernel={fallbackKernel} />,
      );
      const note = screen.getByTestId("instrument-provenance");
      expect(note.textContent).toMatch(pattern);
      expect(note.textContent).not.toContain("Computed live:");
      unmount();
    }
  });

  it("labels the RK4 slope card as illustrative instead of observed", () => {
    const rk4 = MYSTERY_CASES.find((c) => c.instrumentKind === "rk4-order");
    if (rk4 === undefined) {
      throw new Error("missing rk4-order case");
    }
    render(<CaseInstrument activeCase={rk4} kernel={fallbackKernel} />);
    expect(screen.queryByText(/Observed Log-Log Slope/)).toBeNull();
    expect(
      screen.getByText(/Log-Log Slope \(illustrative, not measured\)/),
    ).toBeInTheDocument();
  });

  it("marks the kernel-backed instruments as computed live", () => {
    for (const kind of [
      "f32-offset",
      "signed-zero-batch",
      "kleene-null",
      "ct-hounsfield",
    ]) {
      const activeCase = MYSTERY_CASES.find((c) => c.instrumentKind === kind);
      if (activeCase === undefined) {
        throw new Error(`missing case for ${kind}`);
      }
      const { unmount } = render(
        <CaseInstrument activeCase={activeCase} kernel={fallbackKernel} />,
      );
      expect(screen.getByTestId("instrument-provenance").textContent).toContain(
        "Computed live:",
      );
      unmount();
    }
  });
});
