// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import type { InstrumentKind, MysteryCase } from "../../data/cases.ts";
import type { InvariantKernel } from "../../wasm/kernel.ts";
import { NumericalInstrument } from "./NumericalInstruments.tsx";
import { SystemsInstrument } from "./SystemsInstruments.tsx";

interface InstrumentProvenanceNote {
  /** What the instrument computes from its inputs, or null when nothing is computed. */
  readonly live: string | null;
  /** What is fixed text or a fixed formula, shown for illustration. */
  readonly scripted: string;
}

export const INSTRUMENT_PROVENANCE: Readonly<
  Record<InstrumentKind, InstrumentProvenanceNote>
> = {
  "rk4-order": {
    live: null,
    scripted:
      "The error values (0.45 dt^3 and 0.45 dt^4), the PASS badge, the 3.00 slope and the plot lines come from fixed formulas, not from an RK4 run. Only dt follows the slider.",
  },
  "f32-offset": {
    live: "tendency lost and surviving mantissa bits (binary32 arithmetic).",
    scripted: "the snapshot PASS card.",
  },
  "signed-zero-batch": {
    live: "dropped zero rows (total-order compare over the chosen batch order).",
    scripted: "the full-sort ground-truth row count.",
  },
  "kleene-null": {
    live: "the equivalence verdict (three-valued truth table).",
    scripted: "the two result-set cards.",
  },
  "static-chunk-gc": {
    live: null,
    scripted:
      "Retained heap is 4 MB times the slider value by formula and the PASS badge is fixed text. No ChunkStore or garbage collector is run.",
  },
  "ct-hounsfield": {
    live: "the float32 variance error.",
    scripted: "the PASS and 0.00% drift cards.",
  },
  "equivariant-batch": {
    live: null,
    scripted:
      "All three cards are fixed text selected by the toggle, including the 78% misassigned-scans figure. Nothing is computed from a model of the shuffle.",
  },
  "rls-owner": {
    live: null,
    scripted:
      "Every card is fixed text selected by the toggle. No PostgreSQL role or row-level-security rule is evaluated.",
  },
};

function InstrumentProvenance({ kind }: { readonly kind: InstrumentKind }) {
  const note = INSTRUMENT_PROVENANCE[kind];
  return (
    <p className="instrument-provenance" data-testid="instrument-provenance">
      {note.live === null ? null : (
        <>
          <strong>Computed live:</strong> {note.live}{" "}
        </>
      )}
      <strong>Scripted for illustration:</strong> {note.scripted}
    </p>
  );
}

export function CaseInstrument({
  activeCase,
  kernel,
}: {
  readonly activeCase: MysteryCase;
  readonly kernel: InvariantKernel;
}) {
  switch (activeCase.instrumentKind) {
    case "rk4-order":
    case "f32-offset":
    case "ct-hounsfield":
    case "equivariant-batch":
      return (
        <>
          <NumericalInstrument
            activeCase={activeCase}
            kind={activeCase.instrumentKind}
            kernel={kernel}
          />
          <InstrumentProvenance kind={activeCase.instrumentKind} />
        </>
      );
    case "signed-zero-batch":
    case "kleene-null":
    case "static-chunk-gc":
    case "rls-owner":
      return (
        <>
          <SystemsInstrument
            activeCase={activeCase}
            kind={activeCase.instrumentKind}
            kernel={kernel}
          />
          <InstrumentProvenance kind={activeCase.instrumentKind} />
        </>
      );
  }
}
