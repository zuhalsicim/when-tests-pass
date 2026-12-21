// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "../App.tsx";
import { LiveProber } from "../components/LiveProber.tsx";
import { MantissaBitStrip, MysteryBench } from "../components/MysteryBench.tsx";

describe("When Tests Pass interactive UI, modular barrels, and reward-gated navigation", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("re-exports MysteryBench, MantissaBitStrip, and LiveProber cleanly", () => {
    expect(typeof MysteryBench).toBe("function");
    expect(typeof MantissaBitStrip).toBe("function");
    expect(typeof LiveProber).toBe("function");
  });

  it("keeps top nav purely technical on cold load and reveals Tab 4 + share controls after solving cases", async () => {
    window.history.replaceState(
      null,
      "",
      "/?case=datafusion-signed-zero-topk",
    );
    const user = userEvent.setup();
    render(<App />);

    expect(
      screen.queryByRole("button", {
        name: /4\. For R&D & Engineering Teams/i,
      }),
    ).not.toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        name: /Case 03: The Order-Dependent Signed Zero/i,
      }),
    ).toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText(/1\. Broken Physical or Formal Invariant/i),
      "inv-partition",
    );
    await user.selectOptions(
      screen.getByLabelText(/2\. Concrete Failure Mechanism/i),
      "mech-totalorder",
    );
    await user.click(screen.getByRole("button", { name: /Verify Deduction/i }));
    expect(screen.getByText(/DEDUCTION VERIFIED/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Share Score \(1\/8\)/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Copy Snippet/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Next: Case 01/i }));
    await user.selectOptions(
      screen.getByLabelText(/1\. Broken Physical or Formal Invariant/i),
      "inv-order",
    );
    await user.selectOptions(
      screen.getByLabelText(/2\. Concrete Failure Mechanism/i),
      "mech-rhs2",
    );
    await user.click(screen.getByRole("button", { name: /Verify Deduction/i }));

    expect(
      screen.getByText(/Bench note opened \(2 cases verified\)/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: /4\. For R&D & Engineering Teams/i,
      }),
    ).toBeInTheDocument();
  });

  it("renders Python/JAX scanner, RLS auditor, step-halving order panel, and quiet footer CTO shortcut", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole("button", { name: /2\. Live WASM Diagnostic Bench/i }),
    );
    await user.click(
      screen.getByRole("tab", {
        name: /2\. Python \/ JAX \/ PyTorch Code Scanner/i,
      }),
    );
    expect(
      screen.getByText(/SILENT NUMERICAL \/ AUTODIFF TRAP\(S\) DETECTED/i),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("tab", { name: /4\. PostgreSQL RLS Migration Auditor/i }),
    );
    expect(
      screen.getByText(/TENANT ISOLATION GAP\(S\) DETECTED/i),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("tab", {
        name: /5\. Step-Halving Order & pytest Plugin/i,
      }),
    );
    expect(screen.getByText(/SILENT ORDER DROP/i)).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: /Classical 4th-Order RK4 \(rhs3 in Stage 4\)/i,
      }),
    );
    expect(screen.getByText(/ORDER VERIFIED/i)).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /About & For R&D Teams/i }),
    );
    expect(
      screen.getByText(
        /I am a computer scientist and software engineer in Germany\. I like problems with elegant solutions/i,
      ),
    ).toBeInTheDocument();

    const linkedInLink = screen.getByRole("link", { name: /^LinkedIn$/i });
    expect(linkedInLink).toHaveAttribute(
      "href",
      "https://www.linkedin.com/in/zuhal-sicim-70908b167",
    );

    await user.selectOptions(
      screen.getByLabelText(
        /1\. Which technical track describes your team best\?/i,
      ),
      "out-of-scope",
    );
    expect(
      screen.getByText(/pass on LLM serving, generic RAG, CRUD SaaS/i),
    ).toBeInTheDocument();
  });

  it("keeps offline install button hidden until beforeinstallprompt fires", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(
      screen.queryByRole("button", { name: /Install offline app/i }),
    ).not.toBeInTheDocument();

    let prompted = false;
    const evt = new Event("beforeinstallprompt");
    Object.defineProperty(evt, "prompt", {
      value: () => {
        prompted = true;
        return Promise.resolve();
      },
    });
    Object.defineProperty(evt, "userChoice", {
      value: Promise.resolve({ outcome: "accepted" as const, platform: "web" }),
    });
    window.dispatchEvent(evt);

    const installBtn = await screen.findByRole("button", {
      name: /Install offline app/i,
    });
    await user.click(installBtn);
    expect(prompted).toBe(true);
  });
});
