// SPDX-License-Identifier: Apache-2.0
// Cloudflare Worker pitch inbox using native Email Sending binding (`env.EMAIL.send`).

const MAX_BODY_BYTES = 16_384;

const OUT_OF_SCOPE_PATTERNS: readonly RegExp[] = [
  /\bbody[-\s]?leasing\b/i,
  /\barbeitnehmer[uü]berlassung\b/i,
  /\bb2b\s+freelance\s+only\b/i,
  /\bno\s+german\s+(?:eor|entity|payroll)\b/i,
  /\bcrypto\s+casino\b/i,
  /\bad[-\s]?tech\s+bidding\b/i,
];

interface PitchPayload {
  readonly senderName?: unknown;
  readonly teamName?: unknown;
  readonly replyEmail?: unknown;
  readonly domain?: unknown;
  readonly contractModel?: unknown;
  readonly problemNote?: unknown;
  readonly solvedCount?: unknown;
  readonly company_fax?: unknown;
}

function resolveCorsOrigin(requestOrigin: string | null, allowedOrigin: string): string {
  if (!requestOrigin) {
    return allowedOrigin;
  }
  if (
    requestOrigin === allowedOrigin ||
    requestOrigin.startsWith("http://localhost:") ||
    requestOrigin.startsWith("http://127.0.0.1:")
  ) {
    return requestOrigin;
  }
  return allowedOrigin;
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  origin: string,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(origin),
    },
  });
}

async function readBoundedUtf8Body(
  request: Request,
  maxBytes: number,
): Promise<{ readonly ok: true; readonly text: string } | { readonly ok: false; readonly status: number }> {
  const declaredLen = request.headers.get("content-length");
  if (declaredLen !== null) {
    const parsedLen = Number(declaredLen);
    if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
      return { ok: false, status: 413 };
    }
  }

  if (!request.body) {
    return { ok: true, text: "" };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  for (;;) {
    const step = await reader.read();
    if (step.done) {
      break;
    }
    const value = step.value;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel("Payload exceeds limit");
      return { ok: false, status: 413 };
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

function cleanField(raw: unknown, maxLen: number): string {
  if (typeof raw !== "string") {
    return "";
  }
  return raw.replace(/\r\n/g, "\n").trim().slice(0, maxLen);
}

function isPlausibleEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const requestId = request.headers.get("cf-ray") ?? crypto.randomUUID();
    const origin = resolveCorsOrigin(
      request.headers.get("Origin"),
      env.ALLOWED_ORIGIN,
    );
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse({ ok: true, service: "when-tests-pass-inbox" }, 200, origin);
    }

    if (request.method !== "POST" || (url.pathname !== "/" && url.pathname !== "/pitch")) {
      return jsonResponse({ ok: false, error: "Not found" }, 404, origin);
    }

    const bodyRead = await readBoundedUtf8Body(request, MAX_BODY_BYTES);
    if (!bodyRead.ok) {
      console.warn(
        JSON.stringify({
          level: "warn",
          event: "payload_too_large",
          requestId,
        }),
      );
      return jsonResponse({ ok: false, error: "Payload exceeds 16 KB limit" }, bodyRead.status, origin);
    }

    let payload: PitchPayload;
    try {
      const parsed: unknown = JSON.parse(bodyRead.text);
      if (typeof parsed !== "object" || parsed === null) {
        return jsonResponse({ ok: false, error: "Invalid JSON object" }, 400, origin);
      }
      payload = parsed as PitchPayload;
    } catch {
      return jsonResponse({ ok: false, error: "Malformed JSON body" }, 400, origin);
    }

    // Silent bot-trap drop
    const botTrap = cleanField(payload.company_fax, 128);
    if (botTrap.length > 0) {
      console.log(
        JSON.stringify({
          level: "info",
          event: "honeypot_bot_dropped",
          requestId,
        }),
      );
      return jsonResponse({ ok: true, accepted: true }, 202, origin);
    }

    const senderName = cleanField(payload.senderName, 140);
    const teamName = cleanField(payload.teamName, 140);
    const replyEmail = cleanField(payload.replyEmail, 254);
    const domain = cleanField(payload.domain, 180);
    const contractModel = cleanField(payload.contractModel, 180);
    const problemNote = cleanField(payload.problemNote, 4000);
    const solvedCount =
      typeof payload.solvedCount === "number" &&
      Number.isInteger(payload.solvedCount) &&
      payload.solvedCount >= 0 &&
      payload.solvedCount <= 20
        ? payload.solvedCount
        : 0;

    if (!senderName || !teamName || !isPlausibleEmail(replyEmail) || problemNote.length < 15) {
      return jsonResponse(
        {
          ok: false,
          error: "Please include name, team, valid reply email, and a short technical note.",
        },
        400,
        origin,
      );
    }

    const combinedText = `${domain}\n${contractModel}\n${problemNote}`;
    if (OUT_OF_SCOPE_PATTERNS.some((re) => re.test(combinedText))) {
      console.log(
        JSON.stringify({
          level: "info",
          event: "out_of_scope_filtered",
          requestId,
        }),
      );
      return jsonResponse(
        {
          ok: false,
          error:
            "Out of scope: this inbox only accepts permanent German-entity or compliant German-EOR engineering roles across the five scientific, formal, imaging, bio, and security tracks.",
        },
        422,
        origin,
      );
    }

    const subject = `[When Tests Pass] ${teamName} (${String(solvedCount)}/8 solved)`;
    const textBody = [
      `Sender: ${senderName}`,
      `Team / Organization: ${teamName}`,
      `Reply Email: ${replyEmail}`,
      `Domain Track: ${domain || "Unspecified"}`,
      `German Payroll Setup: ${contractModel || "Unspecified"}`,
      `Deduction Cases Verified: ${String(solvedCount)} / 8`,
      "",
      "Problem / Role Note:",
      problemNote,
    ].join("\n");

    const htmlBody = [
      "<h2>When Tests Pass: Engineering Team Note</h2>",
      "<ul>",
      `<li><strong>Sender:</strong> ${escapeHtml(senderName)}</li>`,
      `<li><strong>Team:</strong> ${escapeHtml(teamName)}</li>`,
      `<li><strong>Reply Email:</strong> ${escapeHtml(replyEmail)}</li>`,
      `<li><strong>Track:</strong> ${escapeHtml(domain || "Unspecified")}</li>`,
      `<li><strong>German Payroll Setup:</strong> ${escapeHtml(contractModel || "Unspecified")}</li>`,
      `<li><strong>Cases Verified:</strong> ${String(solvedCount)} / 8</li>`,
      "</ul>",
      `<pre style="white-space:pre-wrap;font-family:monospace">${escapeHtml(problemNote)}</pre>`,
    ].join("\n");

    try {
      const result = await env.EMAIL.send({
        from: {
          name: "When Tests Pass Bench",
          email: env.SENDER_ADDRESS,
        },
        to: env.RECIPIENT_ADDRESS,
        replyTo: {
          name: senderName,
          email: replyEmail,
        },
        subject,
        text: textBody,
        html: htmlBody,
      });

      console.log(
        JSON.stringify({
          level: "info",
          event: "pitch_delivered",
          requestId,
          solvedCount,
          messageId: result.messageId,
        }),
      );

      return jsonResponse(
        { ok: true, messageId: result.messageId },
        200,
        origin,
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Email send failed";
      console.error(
        JSON.stringify({
          level: "error",
          event: "email_send_error",
          requestId,
          error: message,
        }),
      );
      return jsonResponse(
        { ok: false, error: "Email delivery unavailable; use direct mailto fallback." },
        502,
        origin,
      );
    }
  },
} satisfies ExportedHandler<Env>;
