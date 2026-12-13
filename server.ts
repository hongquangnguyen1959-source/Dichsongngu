import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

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
  /^(\[?silence\]?|\[?no speech\]?|\[?noise\]?|\[?music\]?|\[?applause\]?|\[?inaudible\]?|\(silence\)|\(music\)|\(nhạc\)|\(音楽\)|♪+|[\s.,!?…\-_~'"()[\]【】「」・。、！？]+)$/i;

let aiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") return null;
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return aiClient;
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "8mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, aiReady: Boolean(getGeminiClient()) });
  });

  app.post("/api/transcribe", async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: "Chưa cấu hình GEMINI_API_KEY trên máy chủ."
      });
      return;
    }

    const body = req.body as {
      audioBase64?: unknown;
      mimeType?: unknown;
      langCodes?: unknown;
    };

    if (typeof body.audioBase64 !== "string" || body.audioBase64.length < 100) {
      res.status(400).json({ error: "Dữ liệu âm thanh không hợp lệ." });
      return;
    }

    const mimeType =
      typeof body.mimeType === "string" && body.mimeType.startsWith("audio/")
        ? body.mimeType
        : "audio/wav";

    const rawCodes = Array.isArray(body.langCodes)
      ? body.langCodes.filter((c): c is string => typeof c === "string")
      : ["vi", "zh-Hans"];

    const pairLabels = Array.from(
      new Set(rawCodes.map((c) => LANG_LABEL_MAP[c] || c))
    );
    const langHint = pairLabels.length ? pairLabels.join(" or ") : "Vietnamese or English";

    const prompt =
      `Transcribe the spoken human speech in this audio verbatim in its original spoken language. ` +
      `The speaker is speaking ${langHint}. ` +
      `Use accurate diacritics/characters matching the spoken language (if Chinese is requested as Simplified Chinese, use Simplified Chinese characters; if Traditional Chinese, use Traditional Chinese characters). ` +
      `Output ONLY the exact transcribed text with natural punctuation. ` +
      `Do NOT translate, do NOT add speaker labels, explanations, or timestamps. ` +
      `If there is no intelligible human speech (only silence, breath, mic click, or background noise), output exactly: [SILENCE]`;

    const startedAt = Date.now();
    res.setHeader("Cache-Control", "no-store");

    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: "gemini-3.5-transcribe",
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
        });

        const rawText = (response.text ?? "").trim();
        const text = cleanTranscript(rawText);
        res.json({
          text,
          elapsedMs: Date.now() - startedAt
        });
        return;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isAuthErr = /API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg);
        if (isAuthErr || attempt === 1) break;
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    }

    const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
    console.error("[/api/transcribe] error:", msg);
    const isQuota = /RESOURCE_EXHAUSTED|429/i.test(msg);
    const isAuth = /API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg);
    res.status(isAuth ? 503 : isQuota ? 429 : 502).json({
      error: isQuota
        ? "Hệ thống đang bận, vui lòng thử lại sau vài giây."
        : isAuth
          ? "Chưa sẵn sàng khóa API nhận diện giọng nói."
          : "Không thể nhận diện âm thanh lúc này.",
      detail: msg
    });
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Hai chiều server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
