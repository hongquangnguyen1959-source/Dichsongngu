import type { IncomingMessage, ServerResponse } from "http";
import { GoogleGenAI, Modality } from "@google/genai";

interface VercelReq extends IncomingMessage {
  body?: unknown;
}

const BCP47_LANG_MAP: Record<string, string> = {
  vi: "vi-VN",
  en: "en-US",
  "zh-Hans": "zh-CN",
  "zh-Hant": "zh-TW",
  zh: "zh-CN",
  ja: "ja-JP",
  ko: "ko-KR"
};

const GOOGLE_TTS_LANG_MAP: Record<string, string> = {
  vi: "vi",
  en: "en",
  "zh-Hans": "zh-CN",
  "zh-Hant": "zh-TW",
  zh: "zh-CN",
  ja: "ja",
  ko: "ko"
};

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
    // Gemini 3.8 TTS speech generation features require v1beta
    cachedAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: "v1beta",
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

function pcm16ToWav(pcmRaw: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const sampleCount = Math.floor(pcmRaw.length / 2);
  const processed = Buffer.allocUnsafe(sampleCount * 2);

  // Measure peak for warm, consistent, full-bodied volume (never quiet or clipping)
  let peak = 0;
  for (let i = 0; i < sampleCount; i++) {
    const abs = Math.abs(pcmRaw.readInt16LE(i * 2));
    if (abs > peak) peak = abs;
  }
  const targetPeak = 29000; // ~88.5% full scale
  const gain = peak > 400 ? Math.min(2.2, Math.max(0.85, targetPeak / peak)) : 1.0;

  // Apply gentle 6ms fade-in/out to eliminate clicks/pops at edges
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.006), Math.floor(sampleCount / 4));
  for (let i = 0; i < sampleCount; i++) {
    let val = pcmRaw.readInt16LE(i * 2) * gain;
    if (i < fadeSamples) {
      val *= i / fadeSamples;
    } else if (i >= sampleCount - fadeSamples) {
      val *= (sampleCount - 1 - i) / fadeSamples;
    }
    const clamped = Math.max(-32768, Math.min(32767, Math.round(val)));
    processed.writeInt16LE(clamped, i * 2);
  }

  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;
  const dataSize = processed.length;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34); // bits per sample
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, processed]);
}

function splitTextForGoogleTts(text: string, maxLen = 170): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks: string[] = [];
  let remaining = clean;
  while (remaining.length > maxLen) {
    let splitAt = -1;
    const slice = remaining.slice(0, maxLen);
    // Prefer splitting at sentence/clause punctuation
    const punctMatches = [...slice.matchAll(/[.!?。！？;；,，、]\s*/g)];
    if (punctMatches.length > 0) {
      const last = punctMatches[punctMatches.length - 1];
      if (last.index !== undefined && last.index >= Math.floor(maxLen * 0.35)) {
        splitAt = last.index + last[0].length;
      }
    }
    if (splitAt === -1) {
      const spaceIdx = slice.lastIndexOf(" ");
      splitAt = spaceIdx >= Math.floor(maxLen * 0.4) ? spaceIdx + 1 : maxLen;
    }
    const piece = remaining.slice(0, splitAt).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function synthesizeGoogleHdTts(text: string, langCode: string): Promise<Buffer> {
  const tl = GOOGLE_TTS_LANG_MAP[langCode] || "vi";
  const chunks = splitTextForGoogleTts(text, 170).slice(0, 6);
  const buffers: Buffer[] = [];

  for (const chunk of chunks) {
    const url =
      `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob` +
      `&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(chunk)}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(url, {
        method: "GET",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
          Referer: "https://translate.google.com/"
        },
        signal: ctrl.signal
      });
      if (!res.ok) {
        throw new Error(`google-tts HTTP ${res.status}`);
      }
      const arr = await res.arrayBuffer();
      if (arr.byteLength < 100) {
        throw new Error("google-tts empty audio");
      }
      buffers.push(Buffer.from(arr));
    } finally {
      clearTimeout(timer);
    }
  }

  return Buffer.concat(buffers);
}

async function synthesizeGeminiTts(
  ai: GoogleGenAI,
  text: string,
  langCode: string,
  gender: "female" | "male"
): Promise<{ audio: Buffer; mimeType: string; voiceName: string; modelName: string } | null> {
  const candidates = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"];
  const now = Date.now();
  const available = candidates.filter((m) => (modelCooldownUntil.get(m) || 0) <= now);
  if (available.length === 0) return null;

  const voiceName = gender === "male" ? "Charon" : "Aoede";
  const languageCode = BCP47_LANG_MAP[langCode] || "vi-VN";

  for (const modelName of available) {
    try {
      const response = await Promise.race([
        ai.models.generateContent({
          model: modelName,
          contents: [
            {
              role: "user",
              parts: [
                {
                  text,
                  speechMetadata: {
                    style: "warm, natural, clear everyday conversational tone"
                  }
                }
              ]
            }
          ],
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              languageCode,
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName
                }
              }
            }
          }
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("GEMINI_TTS_TIMEOUT")), 8500)
        )
      ]);

      const parts = response.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        const inline = part?.inlineData;
        if (inline && typeof inline.data === "string" && inline.data.length > 100) {
          const rawBuf = Buffer.from(inline.data, "base64");
          const mime = (inline.mimeType || "audio/wav").toLowerCase();
          // Already a RIFF WAV file? Return directly; otherwise wrap raw PCM16 in WAV
          const isRiffWav =
            rawBuf.length > 44 && rawBuf.subarray(0, 4).toString("ascii") === "RIFF";
          if (!isRiffWav && (mime.includes("pcm") || mime.includes("l16") || mime === "audio/raw")) {
            const rateMatch = mime.match(/rate=(\d+)/i);
            const rate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
            const wav = pcm16ToWav(rawBuf, rate, 1);
            return { audio: wav, mimeType: "audio/wav", voiceName, modelName };
          }
          return {
            audio: rawBuf,
            mimeType: isRiffWav ? "audio/wav" : inline.mimeType || "audio/mpeg",
            voiceName,
            modelName
          };
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isQuota = /RESOURCE_EXHAUSTED|429/i.test(msg);
      const isUnavailable = /NOT_FOUND|404|PERMISSION_DENIED|403|not supported|not available/i.test(msg);
      if (isQuota) {
        modelCooldownUntil.set(modelName, Date.now() + parseRetryDelayMs(msg));
        continue;
      }
      if (isUnavailable) {
        modelCooldownUntil.set(modelName, Date.now() + 10 * 60 * 1000);
        continue;
      }
    }
  }
  return null;
}

export default async function handler(req: VercelReq, res: ServerResponse) {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method Not Allowed" });
    return;
  }

  const body = await readJsonBody(req);
  const rawText = typeof body.text === "string" ? body.text.trim() : "";
  if (!rawText) {
    sendJson(res, 400, { error: "Thiếu nội dung cần đọc." });
    return;
  }

  const text = rawText.slice(0, 800);
  const lang = typeof body.lang === "string" && body.lang in GOOGLE_TTS_LANG_MAP ? body.lang : "vi";
  const gender: "female" | "male" = body.gender === "male" ? "male" : "female";
  const mode: "ai" | "fast" = body.mode === "fast" ? "fast" : "ai";

  // 1. Primary: Studio human-like Gemini 3.8 Flash-Lite / Flash TTS (24kHz WAV)
  if (mode === "ai") {
    const ai = getAi();
    if (ai) {
      const gem = await synthesizeGeminiTts(ai, text, lang, gender);
      if (gem) {
        res.setHeader("Content-Type", gem.mimeType);
        res.setHeader("Content-Length", String(gem.audio.length));
        res.setHeader("Cache-Control", "private, max-age=3600");
        res.setHeader("X-TTS-Provider", "gemini-tts");
        res.setHeader("X-TTS-Model", gem.modelName);
        res.setHeader("X-TTS-Voice", gem.voiceName);
        res.statusCode = 200;
        res.end(gem.audio);
        return;
      }
    }
  }

  // 2. Ultra-fast 24kHz HD Neural Fallback: Google Translate TTS
  try {
    const mp3 = await synthesizeGoogleHdTts(text, lang);
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", String(mp3.length));
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("X-TTS-Provider", "google-hd");
    res.statusCode = 200;
    res.end(mp3);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    sendJson(res, 502, { error: "Không thể tạo giọng đọc lúc này.", detail: msg });
  }
}
