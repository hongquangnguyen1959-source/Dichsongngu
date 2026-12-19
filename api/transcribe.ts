import type { IncomingMessage, ServerResponse } from "http";
import { GoogleGenAI } from "@google/genai";

interface VercelReq extends IncomingMessage {
  body?: unknown;
}

const LANG_LABEL_MAP: Record<string, string> = {
  vi: "Vietnamese (Tiếng Việt)",
  en: "English",
  "zh-Hans": "Simplified Chinese (简体中文)",
  "zh-Hant": "Traditional Chinese (繁體中文)",
  zh: "Chinese (中文)",
  ja: "Japanese (日本語)",
  ko: "Korean (한국어)"
};

const SILENCE_NOISE_RE =
  /^(\[?silence\]?|\[?no speech\]?|\[?noise\]?|\[?music\]?|\[?applause\]?|\[?inaudible\]?|\(silence\)|\(music\)|\(nhạc\)|\(音楽\)|♪+|\d{1,2}:\d{2}(?::\d{2})?|[\s.,!?…\-_~'"()[\]【】「」・。、！？]+)$/i;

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

let cachedKey = "";
let cachedAi: GoogleGenAI | null = null;

function getAi(): GoogleGenAI | null {
  const key = resolveGeminiApiKey();
  if (!key) return null;
  if (!cachedAi || cachedKey !== key) {
    cachedKey = key;
    cachedAi = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return cachedAi;
}

const modelCooldownUntil = new Map<string, number>();

function parseRetryDelayMs(errMsg: string): number {
  const match = errMsg.match(/retry in\s+([\d.]+)s|"retryDelay"\s*:\s*"(\d+)s"/i);
  const sec = match ? Number(match[1] || match[2]) : 35;
  return Math.max(15000, Math.min(90000, Math.ceil((Number.isFinite(sec) ? sec : 35) * 1000)));
}

function cleanTranscript(raw: string): string {
  const cleaned = raw
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  if (SILENCE_NOISE_RE.test(cleaned)) return "";
  return cleaned;
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: VercelReq): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === "object") {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
    req.on("error", () => resolve({}));
  });
}

export default async function handler(req: VercelReq, res: ServerResponse) {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method Not Allowed" });
    return;
  }

  const ai = getAi();
  if (!ai) {
    sendJson(res, 503, {
      error: "Chưa cấu hình GEMINI_API_KEY trên Vercel Environment Variables.",
      missingKey: true
    });
    return;
  }

  const body = await readJsonBody(req);
  if (typeof body.audioBase64 !== "string" || body.audioBase64.length < 100) {
    sendJson(res, 400, { error: "Dữ liệu âm thanh không hợp lệ." });
    return;
  }

  const mimeType =
    typeof body.mimeType === "string" && body.mimeType.startsWith("audio/")
      ? body.mimeType
      : "audio/wav";

  const rawCodes = Array.isArray(body.langCodes)
    ? body.langCodes.filter((c): c is string => typeof c === "string")
    : ["vi", "zh-Hans"];

  const pairLabels = Array.from(new Set(rawCodes.map((c) => LANG_LABEL_MAP[c] || c)));
  const langHint = pairLabels.length ? pairLabels.join(" or ") : "Vietnamese or English";

  const prompt =
    `Transcribe the spoken human speech in this audio verbatim in its original spoken language. ` +
    `The speaker is speaking ${langHint}. ` +
    `STRICTLY keep the exact spoken language — NEVER translate Vietnamese speech into Chinese or vice versa, even for place names or Sino-Vietnamese words (e.g., if the speaker says Vietnamese "Bắc Kinh", transcribe "Bắc Kinh", NEVER "北京"). ` +
    `Use accurate diacritics/characters matching the spoken language (if Simplified Chinese, use Simplified characters; if Traditional Chinese, use Traditional characters). ` +
    `Output ONLY the exact transcribed text with natural punctuation. ` +
    `Do NOT translate, do NOT add speaker labels, explanations, or timestamps. ` +
    `If there is no intelligible human speech (only silence, breath, mic click, or background noise), output exactly: [SILENCE]`;

  const startedAt = Date.now();
  // Primary approved models first, followed by GA gemini-2.5-flash so external public
  // Gemini API keys deployed on Vercel always keep 2-language Song ngữ AI working!
  const candidates = [
    "gemini-3.5-flash-lite",
    "gemini-4-hydrogen",
    "gemini-3.5-transcribe",
    "gemini-2.5-flash"
  ];
  const now = Date.now();
  const available = candidates.filter((m) => (modelCooldownUntil.get(m) || 0) <= now);

  if (available.length === 0) {
    const soonest = Math.min(...candidates.map((m) => modelCooldownUntil.get(m) || now));
    const retryAfterSec = Math.max(1, Math.ceil((soonest - now) / 1000));
    sendJson(res, 429, {
      error: `Đã đạt giới hạn tốc độ miễn phí, vui lòng chờ ${retryAfterSec}s hoặc dùng Google Chuẩn.`,
      retryAfterSec
    });
    return;
  }

  let lastErr: unknown = null;
  for (const modelName of available) {
    try {
      const response = await Promise.race([
        ai.models.generateContent({
          model: modelName,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: body.audioBase64
                }
              },
              { text: prompt }
            ]
          }
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("TRANSCRIBE_TIMEOUT")), 12000)
        )
      ]);

      let rawText = "";
      try {
        rawText = (response.text ?? "").trim();
      } catch {
        rawText = "";
      }
      const text = cleanTranscript(rawText);
      sendJson(res, 200, {
        text,
        model: modelName,
        elapsedMs: Date.now() - startedAt
      });
      return;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isQuota = /RESOURCE_EXHAUSTED|429/i.test(msg);
      const isInvalidKey = /API_KEY_INVALID|401/i.test(msg);
      const isModelUnavailable = /NOT_FOUND|404|PERMISSION_DENIED|403|not supported|not available/i.test(msg);
      if (isQuota) {
        modelCooldownUntil.set(modelName, Date.now() + parseRetryDelayMs(msg));
        continue;
      }
      if (isModelUnavailable) {
        // Cache unavailable preview models for 10 minutes on external Vercel keys so
        // subsequent utterances hit gemini-2.5-flash immediately on the first try!
        modelCooldownUntil.set(modelName, Date.now() + 10 * 60 * 1000);
        continue;
      }
      if (isInvalidKey) break;
    }
  }

  const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
  const isQuota = /RESOURCE_EXHAUSTED|429/i.test(msg);
  const isInvalidKey = /API_KEY_INVALID|401/i.test(msg);
  sendJson(res, isInvalidKey ? 503 : isQuota ? 429 : 502, {
    error: isQuota
      ? "Đã đạt giới hạn tốc độ AI miễn phí — tạm dùng nhận diện Google Chuẩn."
      : isInvalidKey
        ? "GEMINI_API_KEY không hợp lệ hoặc bị thu hồi."
        : "Không thể nhận diện âm thanh lúc này."
  });
}
