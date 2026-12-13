import "dotenv/config";
import http from "http";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, LiveServerMessage, Modality } from "@google/genai";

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
  /^(\[?silence\]?|\[?no speech\]?|\[?noise\]?|\[?music\]?|\[?applause\]?|\[?inaudible\]?|\(silence\)|\(music\)|\(nhạc\)|\(音楽\)|♪+|\d{1,2}:\d{2}(?::\d{2})?|[\s.,!?…\-_~'"()[\]【】「」・。、！？]+)$/i;

const apiKey = process.env.GEMINI_API_KEY;
const hasValidKey = Boolean(apiKey && apiKey !== "MY_GEMINI_API_KEY");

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
    res.json({
      ok: true,
      aiReady: Boolean(ai && liveAi),
      liveTransport: "ws-proxy"
    });
  });

  app.post("/api/live-token", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!tokenAi) {
      res.status(503).json({
        error: "Chưa cấu hình GEMINI_API_KEY trên máy chủ."
      });
      return;
    }

    const body = (req.body || {}) as { languageCodes?: unknown };
    const rawLangs = Array.isArray(body.languageCodes) ? body.languageCodes : [];
    const languageCodes = rawLangs
      .filter((c): c is string => typeof c === "string")
      .map((c) => c.trim())
      .filter((c) => /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,4})?$/.test(c))
      .slice(0, 4);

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
        languageCodes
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
      `Use accurate diacritics/characters matching the spoken language (if Simplified Chinese, use Simplified characters; if Traditional Chinese, use Traditional characters). ` +
      `Output ONLY the exact transcribed text with natural punctuation. ` +
      `Do NOT translate, do NOT add speaker labels, explanations, or timestamps. ` +
      `If there is no intelligible human speech (only silence, breath, mic click, or background noise), output exactly: [SILENCE]`;

    const startedAt = Date.now();
    const candidates = ["gemini-3.5-flash-lite", "gemini-4-hydrogen", "gemini-3.5-transcribe"];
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
        const response = await ai.models.generateContent({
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
        });

        const rawText = (response.text ?? "").trim();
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
        const isAuth = /API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg);
        if (isQuota) {
          modelCooldownUntil.set(modelName, Date.now() + parseRetryDelayMs(msg));
          continue; // Try next available model immediately without retrying the rate-limited one
        }
        if (isAuth) break;
      }
    }

    const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
    console.error("[/api/transcribe] error:", msg);
    const isQuota = /RESOURCE_EXHAUSTED|429/i.test(msg);
    const isAuth = /API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg);
    res.status(isAuth ? 503 : isQuota ? 429 : 502).json({
      error: isQuota
        ? "Đã đạt giới hạn tốc độ AI miễn phí — tự chuyển sang nhận diện Google Chuẩn."
        : isAuth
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
        hmr: process.env.DISABLE_HMR === "true" ? false : { server: httpServer }
      },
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

    // Narrow Live API beam search strictly to the user's active language pair for faster,
    // higher-accuracy recognition with zero dropped opening syllables
    let languageCodes: string[] = [];
    try {
      const parsedUrl = new URL(req.url || "/api/live-transcribe", "http://localhost");
      const langsParam = parsedUrl.searchParams.get("langs") || "";
      languageCodes = langsParam
        .split(",")
        .map((c) => c.trim())
        .filter((c) => /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,4})?$/.test(c))
        .slice(0, 4);
    } catch {
      languageCodes = [];
    }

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
            } else if (!interimRaw && content?.modelTurn?.parts?.length) {
              const partText = content.modelTurn.parts
                .map((p) => (typeof p.text === "string" ? p.text : ""))
                .join("");
              if (partText.trim() && !/^\[?(silence|noise|music|inaudible)\]?$/i.test(partText.trim())) {
                safeWsSend(clientWs, { type: "final", text: partText });
              }
            }

            if (content?.turnComplete) {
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
