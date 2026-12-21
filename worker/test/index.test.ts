// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it, vi } from "vitest";
import worker from "../src/index.ts";

function makeMockEnv(emailShouldFail = false) {
  const sendMock = emailShouldFail
    ? vi.fn().mockRejectedValue(new Error("Domain not onboarded"))
    : vi.fn().mockResolvedValue({ messageId: "msg-123" });

  const runMock = vi.fn().mockResolvedValue({ meta: { last_row_id: 7 } });
  const bindMock = vi.fn().mockReturnValue({ run: runMock });
  const prepareMock = vi.fn().mockReturnValue({ bind: bindMock });

  const env: Env = {
    ALLOWED_ORIGIN: "https://zuhalsicimkaradavut.com",
    SENDER_ADDRESS: "honeypot@zuhalsicimkaradavut.com",
    RECIPIENT_ADDRESS: "sicimzuhal@gmail.com",
    DB: {
      prepare: prepareMock,
    } as unknown as D1Database,
    EMAIL: {
      send: sendMock,
    } as unknown as SendEmail,
  };
  return { env, sendMock, prepareMock, runMock };
}

describe("when-tests-pass Cloudflare Worker pitch inbox", () => {
  it("stores valid R&D problem notes in D1 and forwards via EMAIL.send when onboarded", async () => {
    const { env, sendMock, prepareMock } = makeMockEnv(false);
    const req = new Request("https://inbox.example.com/pitch", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://zuhalsicimkaradavut.com",
      },
      body: JSON.stringify({
        senderName: "Dr. Clara Immerwahr, Lead Simulation Architect",
        teamName: "Fusion Solver Group GmbH",
        replyEmail: "clara@fusion-example.de",
        domain: "AI for Science & Scientific ML",
        contractModel:
          "German legal entity (GmbH / AG / SE) permanent employment",
        problemNote:
          "We are building an implicit MHD solver in JAX and Rust and noticed your raytrax and PhiFlow fixes.",
        solvedCount: 4,
        company_fax: "",
      }),
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);
    expect(prepareMock).toHaveBeenCalled();
    expect(sendMock).toHaveBeenCalledTimes(1);
    const json = (await res.json()) as {
      ok: boolean;
      pitchId: number;
      emailStatus: string;
    };
    expect(json.ok).toBe(true);
    expect(json.pitchId).toBe(7);
    expect(json.emailStatus).toBe("sent");
  });

  it("still returns 200 OK after durable D1 write even when Email Sending domain is not onboarded", async () => {
    const { env, sendMock } = makeMockEnv(true);
    const req = new Request("https://inbox.example.com/pitch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        senderName: "Dr. Emmy Noether, Formal Verification Lead",
        teamName: "Invariant Systems GmbH",
        replyEmail: "emmy@invariant-example.de",
        problemNote:
          "We verify Rust storage engines in Lean 4 and would like to talk about our 2027 R&D team.",
        solvedCount: 6,
      }),
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);
    expect(sendMock).toHaveBeenCalledTimes(1);
    const json = (await res.json()) as {
      ok: boolean;
      pitchId: number;
      stored: string;
      emailStatus: string;
    };
    expect(json.ok).toBe(true);
    expect(json.stored).toBe("d1");
    expect(json.emailStatus).toBe("stored_d1");
  });

  it("silently drops bot honeypot submissions and filters out-of-scope body-leasing pitches", async () => {
    const { env, sendMock, prepareMock } = makeMockEnv(false);
    const botReq = new Request("https://inbox.example.com/pitch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        senderName: "Spam Bot",
        teamName: "Bot Corp",
        replyEmail: "bot@spam.invalid",
        problemNote: "Automated scrape submission filling every input field.",
        company_fax: "+1-555-0199",
      }),
    });
    const botRes = await worker.fetch(botReq, env);
    expect(botRes.status).toBe(202);
    expect(prepareMock).not.toHaveBeenCalled();
    expect(sendMock).not.toHaveBeenCalled();

    const spamReq = new Request("https://inbox.example.com/pitch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        senderName: "Agency Recruiter",
        teamName: "Staffing Ltd",
        replyEmail: "agency@staffing.example",
        problemNote:
          "Urgent body-leasing B2B freelance only contract with no German EOR.",
      }),
    });
    const spamRes = await worker.fetch(spamReq, env);
    expect(spamRes.status).toBe(422);

    const hugeReq = new Request("https://inbox.example.com/pitch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "x".repeat(20_000),
    });
    const hugeRes = await worker.fetch(hugeReq, env);
    expect(hugeRes.status).toBe(413);
  });
});
