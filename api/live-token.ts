import type { IncomingMessage, ServerResponse } from "http";
import { EndSensitivity, GoogleGenAI, Modality, StartSensitivity } from "@google/genai";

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

function buildLiveTranscriptionInstruction(pairCodes: string[]): string {
  const labels = Array.from(
    new Set(
      pairCodes
        .map((c) => LANG_LABEL_MAP[c])
        .filter((v): v is string => Boolean(v))
    )
  );
  if (labels.length === 1) {
    return (
      `Transcribe spoken human speech verbatim in ${labels[0]} only. ` +
      `Use accurate diacritics and natural punctuation. ` +
      `Never translate into another language and never output unrelated languages.`
    );
  }
  const activeDesc = labels.length >= 2 ? labels.join(" and ") : "Vietnamese (Tiếng Việt) and English";
  return (
    `Transcribe spoken human speech verbatim in its original spoken language only. ` +
    `Active conversation languages: ${activeDesc}. ` +
    `Strictly preserve the exact language spoken by the speaker with accurate diacritics and script ` +
    `(never translate Vietnamese into Chinese or vice versa, even for place names like "Bắc Kinh"), ` +
    `and never output unrelated languages outside the active conversation.`
  );
}

function buildLiveVadConfig(speed?: string) {
  return {
    automaticActivityDetection: {
      disabled: false,
      startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
      endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
      prefixPaddingMs: 350,
      silenceDurationMs: speed === "natural" ? 950 : 650
    }
  };
}

function resolveGeminiApiKey(): string {
  const raw =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    "";
  const cleaned = raw.trim().replace(/^["']+|["']+$/g, "");
  return cleaned && cleaned !== "MY_GEMINI_API_KEY" ? cleaned : "";
}

const apiKey = resolveGeminiApiKey();

const tokenAi = apiKey
  ? new GoogleGenAI({
      apiKey,
      apiVersion: "v1alpha",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    })
  : null;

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

  if (!tokenAi) {
    sendJson(res, 503, {
      error: "Chưa cấu hình GEMINI_API_KEY trên Vercel Environment Variables.",
      missingKey: true
    });
    return;
  }

  const body = await readJsonBody(req);
  const rawLangs = Array.isArray(body.languageCodes) ? body.languageCodes : [];
  const parsedLangs = rawLangs
    .filter((c): c is string => typeof c === "string")
    .map((c) => c.trim())
    .filter((c) => /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,4})?$/.test(c))
    .slice(0, 4);
  // Empty array enables unbiased automatic language detection in gemini-3.5-transcribe-live
  const languageCodes = parsedLangs.length === 1 ? parsedLangs : [];
  const pairCodes = Array.isArray(body.pair)
    ? body.pair.filter((c): c is string => typeof c === "string" && c in LANG_LABEL_MAP).slice(0, 2)
    : [];
  const speed = body.speed === "natural" ? "natural" : "fast";
  const systemInstruction = buildLiveTranscriptionInstruction(pairCodes);
  const realtimeInputConfig = buildLiveVadConfig(speed);

  const model = "models/gemini-3.5-transcribe-live";
  const now = Date.now();

  try {
    const authToken = await tokenAi.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 5 * 60 * 1000).toISOString(),
        liveConnectConstraints: {
          model,
          config: {
            responseModalities: [Modality.TEXT],
            systemInstruction,
            realtimeInputConfig,
            inputAudioTranscription: {
              languageCodes
            }
          }
        }
      }
    });

    if (!authToken?.name) {
      sendJson(res, 502, { error: "Không thể tạo phiên nhận diện trực tiếp." });
      return;
    }

    sendJson(res, 200, {
      token: authToken.name,
      model,
      languageCodes,
      systemInstruction,
      realtimeInputConfig
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isQuota = /RESOURCE_EXHAUSTED|429|quota/i.test(msg);
    const isInvalidKey = /API_KEY_INVALID|401/i.test(msg);
    // Note: Do NOT treat v1alpha 403/404 as fatal for the whole app — unary /api/transcribe
    // still supports full 2-language Song ngữ AI!
    sendJson(res, isInvalidKey ? 503 : isQuota ? 429 : 502, {
      error: isQuota
        ? "Đã đạt giới hạn tốc độ AI miễn phí."
        : isInvalidKey
          ? "GEMINI_API_KEY không hợp lệ."
          : "Không thể khởi tạo phiên Live trực tiếp — đang dùng nhận diện Song ngữ AI chuẩn.",
      quota: isQuota,
      fatal: isInvalidKey
    });
  }
}
