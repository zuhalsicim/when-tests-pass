// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import type { MysteryCase } from "../../data/cases.ts";
import type { InvariantKernel } from "../../wasm/kernel.ts";
import { NumericalInstrument } from "./NumericalInstruments.tsx";
import { SystemsInstrument } from "./SystemsInstruments.tsx";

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
        <NumericalInstrument
          activeCase={activeCase}
          kind={activeCase.instrumentKind}
          kernel={kernel}
        />
      );
    case "signed-zero-batch":
    case "kleene-null":
    case "static-chunk-gc":
    case "rls-owner":
      return (
        <SystemsInstrument
          activeCase={activeCase}
          kind={activeCase.instrumentKind}
          kernel={kernel}
        />
      );
  }
}
