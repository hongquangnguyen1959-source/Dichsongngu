import "dotenv/config";
import http from "http";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { WebSocketServer, WebSocket } from "ws";
import {
  EndSensitivity,
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  StartSensitivity
} from "@google/genai";
import ttsHandler from "./api/tts.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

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

const apiKey = resolveGeminiApiKey();
const hasValidKey = Boolean(apiKey);

// Standard client for unary generateContent calls
const ai = hasValidKey
  ? new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    })
  : null;

// Dedicated module-scope Live API client (v1beta required for BidiGenerateContent)
const liveAi = hasValidKey
  ? new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    })
  : null;

// Dedicated module-scope v1alpha client for minting constrained ephemeral Live tokens
const tokenAi = hasValidKey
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

// Per-model 429 cooldown tracker so we never hammer an exhausted quota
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

function safeWsSend(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore send on closed socket
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "8mb" }));

  app.get("/api/health", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const aiReady = Boolean(ai && liveAi);
    res.json({
      ok: true,
      aiReady,
      missingKey: !aiReady,
      liveTransport: "ws-proxy"
    });
  });

  app.post("/api/tts", async (req, res) => {
    await ttsHandler(req, res);
  });

  app.post("/api/live-token", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tokenAi) {
      res.status(503).json({
        error: "Chưa cấu hình GEMINI_API_KEY trên máy chủ."
      });
      return;
    }

    const body = (req.body || {}) as {
      languageCodes?: unknown;
      pair?: unknown;
      speed?: unknown;
    };
    const rawLangs = Array.isArray(body.languageCodes) ? body.languageCodes : [];
    const parsedLangs = rawLangs
      .filter((c): c is string => typeof c === "string")
      .map((c) => c.trim())
      .filter((c) => /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,4})?$/.test(c))
      .slice(0, 4);
    // For bilingual auto-detection, pass [] so gemini-3.5-transcribe-live never biases
    // toward whichever language happens to be listed first (e.g. zh-CN overriding vi-VN).
    // Only pass a language code when the user explicitly locked a single language.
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
        res.status(502).json({ error: "Không thể tạo phiên nhận diện trực tiếp." });
        return;
      }

      res.json({
        token: authToken.name,
        model,
        languageCodes,
        systemInstruction,
        realtimeInputConfig
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isQuota = /RESOURCE_EXHAUSTED|429|quota/i.test(msg);
      const isAuth = /API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg);
      res.status(isAuth ? 503 : isQuota ? 429 : 502).json({
        error: isQuota
          ? "Đã đạt giới hạn tốc độ AI miễn phí."
          : isAuth
            ? "GEMINI_API_KEY không hợp lệ hoặc chưa có quyền."
            : "Không thể khởi tạo phiên nhận diện trực tiếp.",
        quota: isQuota,
        fatal: isAuth
      });
    }
  });

  // Fallback unary audio transcription (uses high-throughput gemini-3.5-flash-lite first,
  // with automatic cooldown tracking and fallback so 429s never cause retry storms)
  app.post("/api/transcribe", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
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
      `STRICTLY keep the exact spoken language — NEVER translate Vietnamese speech into Chinese or vice versa, even for place names or Sino-Vietnamese words (e.g., if the speaker says Vietnamese "Bắc Kinh", transcribe "Bắc Kinh", NEVER "北京"). ` +
      `Use accurate diacritics/characters matching the spoken language (if Simplified Chinese, use Simplified characters; if Traditional Chinese, use Traditional characters). ` +
      `Output ONLY the exact transcribed text with natural punctuation. ` +
      `Do NOT translate, do NOT add speaker labels, explanations, or timestamps. ` +
      `If there is no intelligible human speech (only silence, breath, mic click, or background noise), output exactly: [SILENCE]`;

    const startedAt = Date.now();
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
      res.status(429).json({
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
        res.json({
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
          modelCooldownUntil.set(modelName, Date.now() + 10 * 60 * 1000);
          continue;
        }
        if (isInvalidKey) break;
      }
    }

    const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
    console.error("[/api/transcribe] error:", msg);
    const isQuota = /RESOURCE_EXHAUSTED|429/i.test(msg);
    const isInvalidKey = /API_KEY_INVALID|401/i.test(msg);
    res.status(isInvalidKey ? 503 : isQuota ? 429 : 502).json({
      error: isQuota
        ? "Đã đạt giới hạn tốc độ AI miễn phí — tự chuyển sang nhận diện Google Chuẩn."
        : isInvalidKey
          ? "Chưa sẵn sàng khóa API nhận diện giọng nói."
          : "Không thể nhận diện âm thanh lúc này.",
      detail: msg
    });
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === "true" ? false : true
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  // Real-time Live Audio Transcription WebSocket (1 persistent session for entire conversation!)
  // Use noServer + explicit path check so other WebSocket paths are never forcefully aborted.
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (req, socket, head) => {
    try {
      const parsed = new URL(req.url || "/", "http://localhost");
      if (parsed.pathname === "/api/live-transcribe") {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit("connection", ws, req);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on("connection", async (clientWs, req) => {
    if (!liveAi) {
      safeWsSend(clientWs, {
        type: "error",
        fatal: true,
        message: "Chưa cấu hình GEMINI_API_KEY trên máy chủ."
      });
      clientWs.close();
      return;
    }

    // For dual-language listening, leave languageCodes empty ([]) so gemini-3.5-transcribe-live
    // uses unbiased automatic language detection instead of favoring the 1st listed language,
    // while systemInstruction constrains output strictly to the active conversation pair.
    let languageCodes: string[] = [];
    let pairCodes: string[] = [];
    let vadSpeed = "fast";
    try {
      const parsedUrl = new URL(req.url || "/api/live-transcribe", "http://localhost");
      const langsParam = parsedUrl.searchParams.get("langs") || "";
      const parsedLangs = langsParam
        .split(",")
        .map((c) => c.trim())
        .filter((c) => /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,4})?$/.test(c))
        .slice(0, 4);
      languageCodes = parsedLangs.length === 1 ? parsedLangs : [];

      const pairParam = parsedUrl.searchParams.get("pair") || "";
      pairCodes = pairParam
        .split(",")
        .map((c) => c.trim())
        .filter((c) => c in LANG_LABEL_MAP)
        .slice(0, 2);

      if (parsedUrl.searchParams.get("speed") === "natural") {
        vadSpeed = "natural";
      }
    } catch {
      languageCodes = [];
      pairCodes = [];
    }

    const systemInstruction = buildLiveTranscriptionInstruction(pairCodes);
    const realtimeInputConfig = buildLiveVadConfig(vadSpeed);

    let closed = false;
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    const pendingAudio: string[] = [];

    const closeAll = () => {
      if (closed) return;
      closed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore close errors
        }
        liveSession = null;
      }
    };

    clientWs.on("close", closeAll);
    clientWs.on("error", closeAll);

    clientWs.on("message", (raw) => {
      if (closed) return;
      try {
        const msg = JSON.parse(raw.toString()) as { audio?: string };
        if (typeof msg.audio !== "string" || !msg.audio) return;
        if (liveSession) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: "audio/pcm;rate=16000" }
          });
        } else if (pendingAudio.length < 40) {
          pendingAudio.push(msg.audio);
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    try {
      const session = await liveAi.live.connect({
        model: "gemini-3.5-transcribe-live",
        config: {
          responseModalities: [Modality.TEXT],
          systemInstruction,
          realtimeInputConfig,
          inputAudioTranscription: {
            languageCodes
          }
        },
        callbacks: {
          onopen: () => {
            if (!closed) {
              safeWsSend(clientWs, { type: "ready" });
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;
            const content = message.serverContent as
              | (NonNullable<LiveServerMessage["serverContent"]> & {
                  interimInputTranscription?: { text?: string };
                })
              | undefined;

            // Preserve raw spacing & punctuation on streaming tokens so subwords are never dropped
            const interimRaw = content?.interimInputTranscription?.text;
            if (typeof interimRaw === "string" && interimRaw.length > 0) {
              if (!/^\[?(silence|noise|music|inaudible)\]?$/i.test(interimRaw.trim())) {
                safeWsSend(clientWs, { type: "interim", text: interimRaw });
              }
            }

            const finalRaw = content?.inputTranscription?.text;
            if (typeof finalRaw === "string" && finalRaw.length > 0) {
              if (!/^\[?(silence|noise|music|inaudible)\]?$/i.test(finalRaw.trim())) {
                safeWsSend(clientWs, { type: "final", text: finalRaw });
              }
            }

            if (content?.turnComplete || content?.generationComplete) {
              safeWsSend(clientWs, { type: "turnComplete" });
            }
          },
          onerror: (err: unknown) => {
            const msg =
              err && typeof err === "object" && "message" in err
                ? String((err as { message?: unknown }).message)
                : String(err);
            console.error("[/api/live-transcribe] live error:", msg);
            if (!closed) {
              safeWsSend(clientWs, {
                type: "error",
                quota: /RESOURCE_EXHAUSTED|429|quota/i.test(msg),
                message: msg
              });
            }
          },
          onclose: (ev: { code?: number; reason?: string }) => {
            if (!closed) {
              safeWsSend(clientWs, {
                type: "closed",
                code: ev?.code || 1000,
                reason: ev?.reason || ""
              });
              try {
                clientWs.close();
              } catch {
                // Ignore
              }
            }
            closed = true;
            liveSession = null;
          }
        }
      });

      if (closed) {
        try {
          session.close();
        } catch {
          // Ignore
        }
        return;
      }

      liveSession = session;
      while (pendingAudio.length > 0 && !closed) {
        const chunk = pendingAudio.shift();
        if (chunk) {
          session.sendRealtimeInput({
            audio: { data: chunk, mimeType: "audio/pcm;rate=16000" }
          });
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[/api/live-transcribe] connect error:", msg);
      safeWsSend(clientWs, {
        type: "error",
        quota: /RESOURCE_EXHAUSTED|429|quota/i.test(msg),
        fatal: /API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg),
        message: msg
      });
      try {
        clientWs.close();
      } catch {
        // Ignore
      }
      closed = true;
    }
  });

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Hai chiều server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
