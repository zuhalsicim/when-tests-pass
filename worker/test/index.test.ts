// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it, vi } from "vitest";
import worker from "../src/index.ts";

function makeMockEnv() {
  const sendMock = vi.fn().mockResolvedValue({ messageId: "msg-123" });
  const env: Env = {
    ALLOWED_ORIGIN: "https://zuhalsicimkaradavut.com",
    SENDER_ADDRESS: "honeypot@zuhalsicimkaradavut.com",
    RECIPIENT_ADDRESS: "sicimzuhal@gmail.com",
    EMAIL: {
      send: sendMock,
    } as unknown as SendEmail,
  };
  return { env, sendMock };
}

describe("when-tests-pass Cloudflare Worker pitch inbox", () => {
  it("delivers valid R&D problem notes via native EMAIL.send binding", async () => {
    const { env, sendMock } = makeMockEnv();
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
        contractModel: "German legal entity (GmbH / AG / SE) permanent employment",
        problemNote:
          "We are building an implicit MHD solver in JAX and Rust and noticed your raytrax and PhiFlow fixes.",
        solvedCount: 4,
        company_fax: "",
      }),
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);
    expect(sendMock).toHaveBeenCalledTimes(1);
    const json = (await res.json()) as { ok: boolean; messageId: string };
    expect(json.ok).toBe(true);
    expect(json.messageId).toBe("msg-123");
  });

  it("silently drops bot honeypot submissions without calling EMAIL.send", async () => {
    const { env, sendMock } = makeMockEnv();
    const req = new Request("https://inbox.example.com/pitch", {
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

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(202);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("filters out-of-scope body-leasing pitches and oversized bodies", async () => {
    const { env, sendMock } = makeMockEnv();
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
    expect(sendMock).not.toHaveBeenCalled();

    const hugeReq = new Request("https://inbox.example.com/pitch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "x".repeat(20_000),
    });
    const hugeRes = await worker.fetch(hugeReq, env);
    expect(hugeRes.status).toBe(413);
  });
});
