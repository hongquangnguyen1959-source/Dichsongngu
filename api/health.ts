import type { IncomingMessage, ServerResponse } from "http";

function resolveGeminiApiKey(): string {
  const raw =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    "";
  const cleaned = raw.trim().replace(/^["']+|["']+$/g, "");
  return cleaned && cleaned !== "MY_GEMINI_API_KEY" ? cleaned : "";
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

export default function handler(_req: IncomingMessage, res: ServerResponse) {
  const aiReady = Boolean(resolveGeminiApiKey());
  sendJson(res, 200, {
    ok: true,
    aiReady,
    missingKey: !aiReady,
    liveTransport: "ephemeral-token"
  });
}
