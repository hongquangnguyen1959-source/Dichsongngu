import type { IncomingMessage, ServerResponse } from "http";

interface VercelRes extends ServerResponse {
  status?: (code: number) => VercelRes;
  json?: (body: unknown) => void;
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

export default function handler(_req: IncomingMessage, res: ServerResponse) {
  const apiKey = process.env.GEMINI_API_KEY;
  const aiReady = Boolean(apiKey && apiKey !== "MY_GEMINI_API_KEY");
  sendJson(res, 200, {
    ok: true,
    aiReady,
    liveTransport: "ephemeral-token"
  });
}
