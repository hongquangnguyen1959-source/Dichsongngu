import {
  AutoProcessor,
  AutoTokenizer,
  WhisperForConditionalGeneration,
  Tensor,
  env
} from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";

env.allowLocalModels = false;
env.useBrowserCache = true;
if (env.backends && env.backends.onnx && env.backends.onnx.wasm) {
  env.backends.onnx.wasm.simd = true;
}

const MODEL_MAP = {
  small: "onnx-community/whisper-small",
  base: "onnx-community/whisper-base"
};

const HALLUCINATION_RE = /^(thank you( for watching| very much)?[.! ]*|thanks for watching[.! ]*|subtitles by.*|amara\.org.*|hãy đăng ký kênh.*|cảm ơn các bạn đã theo dõi.*|hẹn gặp lại các bạn.*|ご視聴ありがとうございました.*|チャンネル登録.*|字幕.*|시청해\s*주셔서\s*감사합니다.*|구독과\s*좋아요.*|请不吝点赞.*|謝謝觀看.*|\[music\]|\[applause\]|\(nhạc\)|\(音楽\)|♪+)$/i;

let currentModelKey = null;
let loadSeq = 0;
let loadPromise = null;
let loaded = null;
let loadedDevice = "wasm";

let pendingPartial = null;
const finalQueue = [];
let processing = false;
let lastProgressSent = 0;

async function detectWebGPU() {
  try {
    if (!self.navigator || !self.navigator.gpu) return false;
    const adapter = await self.navigator.gpu.requestAdapter();
    return Boolean(adapter);
  } catch (_) {
    return false;
  }
}

function makeProgressCallback(modelKey, seq) {
  return (info) => {
    if (seq !== loadSeq) return;
    const now = performance.now();
    const isDone = info.status === "done" || info.status === "ready";
    if (!isDone && now - lastProgressSent < 80) return;
    lastProgressSent = now;
    self.postMessage({
      type: "progress",
      modelKey,
      status: info.status || "progress",
      file: info.file || "",
      progress: typeof info.progress === "number" ? Math.round(info.progress) : null,
      loaded: info.loaded || 0,
      total: info.total || 0
    });
  };
}

async function loadWhisper(modelKey = "small") {
  const normalizedKey = MODEL_MAP[modelKey] ? modelKey : "small";
  if (loaded && currentModelKey === normalizedKey) {
    return loaded;
  }
  if (loadPromise && currentModelKey === normalizedKey) {
    return loadPromise;
  }

  const seq = ++loadSeq;
  currentModelKey = normalizedKey;
  const modelId = MODEL_MAP[normalizedKey];
  const progress_callback = makeProgressCallback(normalizedKey, seq);

  loadPromise = (async () => {
    loaded = null;
    self.postMessage({ type: "loading", modelKey: normalizedKey, modelId });

    const [tokenizer, processor] = await Promise.all([
      AutoTokenizer.from_pretrained(modelId, { progress_callback }),
      AutoProcessor.from_pretrained(modelId, { progress_callback })
    ]);

    let model = null;
    let device = "wasm";

    const hasWebGPU = await detectWebGPU();
    if (hasWebGPU) {
      try {
        model = await WhisperForConditionalGeneration.from_pretrained(modelId, {
          device: "webgpu",
          dtype: {
            encoder_model: normalizedKey === "small" ? "fp16" : "fp32",
            decoder_model_merged: "q4"
          },
          progress_callback
        });
        device = "webgpu";
      } catch (_) {
        try {
          model = await WhisperForConditionalGeneration.from_pretrained(modelId, {
            device: "webgpu",
            dtype: {
              encoder_model: "fp32",
              decoder_model_merged: "q4"
            },
            progress_callback
          });
          device = "webgpu";
        } catch (_2) {
          model = null;
        }
      }
    }

    if (!model) {
      // On WASM CPU: q8 encoder + q4 merged decoder delivers 2x faster decoding on whisper-small with full accuracy
      model = await WhisperForConditionalGeneration.from_pretrained(modelId, {
        device: "wasm",
        dtype: {
          encoder_model: "q8",
          decoder_model_merged: "q4"
        },
        progress_callback
      });
      device = "wasm";
    }

    if (seq !== loadSeq) {
      return loaded || { tokenizer, processor, model };
    }

    loaded = { tokenizer, processor, model };
    loadedDevice = device;
    self.postMessage({
      type: "ready",
      modelKey: normalizedKey,
      modelId,
      device: loadedDevice
    });
    return loaded;
  })();

  try {
    return await loadPromise;
  } catch (err) {
    if (seq === loadSeq) {
      loadPromise = null;
      currentModelKey = null;
      loaded = null;
    }
    throw err;
  }
}

function isMeaningfulTranscript(text) {
  if (!text) return false;
  const cleaned = text.trim();
  if (!cleaned) return false;
  if (/^[\s.,!?…\-_~'"()\[\]【】「」・。、！？]+$/.test(cleaned)) return false;
  if (HALLUCINATION_RE.test(cleaned)) return false;
  // Reject extreme character/word repetition loops
  if (/(.{3,})\1{4,}/i.test(cleaned)) return false;
  return true;
}

async function transcribeAudio(job) {
  const {
    id,
    audio,
    pairCodes,
    modelKey,
    isPartial,
    hintCloudLang,
    skipDecodeIfLangMatches
  } = job;
  const t0 = performance.now();
  const { tokenizer, processor, model } = await loadWhisper(modelKey || currentModelKey || "small");

  // Drop WASM partials so CPU never stalls final utterance decoding
  if (isPartial && loadedDevice !== "webgpu") {
    self.postMessage({
      type: "result",
      id,
      text: "",
      detectedLang: hintCloudLang || (pairCodes && pairCodes[0]) || "vi",
      langScores: {},
      isPartial: true,
      elapsedMs: 0,
      device: loadedDevice
    });
    return;
  }

  const gc = model.generation_config;
  const uniquePair = Array.from(
    new Set(
      (Array.isArray(pairCodes) && pairCodes.length ? pairCodes : ["vi", "en"])
        .map((c) => String(c || "").toLowerCase().trim())
        .filter((c) => Boolean(gc.lang_to_id[`<|${c}|>`]))
    )
  );
  if (!uniquePair.length) {
    uniquePair.push("vi", "en");
  }

  const audioArr = audio instanceof Float32Array ? audio : new Float32Array(audio);
  const inputs = await processor(audioArr);

  const prep = await model._prepare_encoder_decoder_kwargs_for_generation({
    inputs_tensor: inputs.input_features,
    model_inputs: { ...inputs },
    model_input_name: "input_features",
    generation_config: gc
  });

  let bestLang = uniquePair[0];
  const langScores = {};

  if (uniquePair.length >= 2) {
    const sotTensor = new Tensor(
      "int64",
      BigInt64Array.from([BigInt(gc.decoder_start_token_id)]),
      [1, 1]
    );
    const fwd = await model._call({
      ...prep,
      decoder_input_ids: sotTensor
    });
    const logits = fwd.logits.data;
    let bestScore = -Infinity;
    for (const code of uniquePair) {
      const tokId = gc.lang_to_id[`<|${code}|>`];
      const score = typeof tokId === "number" ? logits[tokId] : -Infinity;
      langScores[code] = Number(score.toFixed(2));
      if (score > bestScore) {
        bestScore = score;
        bestLang = code;
      }
    }

    // Fast Acoustic Verification Path:
    // If browser Cloud SpeechRecognition already captured a high-confidence transcript in hintCloudLang,
    // and Whisper's acoustic language-ID agrees (or the alternative language isn't ahead by >= 1.35 logits),
    // skip the 50-step autoregressive decode and keep the ultra-accurate Cloud transcript!
    if (
      skipDecodeIfLangMatches &&
      hintCloudLang &&
      typeof langScores[hintCloudLang] === "number"
    ) {
      const hintScore = langScores[hintCloudLang];
      if (bestLang === hintCloudLang || bestScore - hintScore < 1.35) {
        self.postMessage({
          type: "verified",
          id,
          detectedLang: hintCloudLang,
          langScores,
          elapsedMs: Math.round(performance.now() - t0),
          device: loadedDevice
        });
        return;
      }
    }
  } else {
    langScores[bestLang] = 0;
  }

  const out = await model.generate({
    ...prep,
    language: bestLang,
    task: "transcribe",
    max_new_tokens: isPartial ? 48 : 112,
    no_repeat_ngram_size: 3
  });

  const rawText = tokenizer.batch_decode(out, { skip_special_tokens: true })[0] || "";
  const text = rawText.replace(/\s+/g, " ").trim();
  const elapsedMs = Math.round(performance.now() - t0);

  self.postMessage({
    type: "result",
    id,
    text: isMeaningfulTranscript(text) ? text : "",
    detectedLang: bestLang,
    langScores,
    isPartial: Boolean(isPartial),
    elapsedMs,
    device: loadedDevice
  });
}

async function pumpQueue() {
  if (processing) return;
  processing = true;
  try {
    while (finalQueue.length > 0 || pendingPartial !== null) {
      let job = null;
      if (finalQueue.length > 0) {
        job = finalQueue.shift();
      } else {
        job = pendingPartial;
        pendingPartial = null;
      }
      if (!job) continue;
      try {
        await transcribeAudio(job);
      } catch (err) {
        self.postMessage({
          type: "error",
          id: job.id,
          isPartial: Boolean(job.isPartial),
          message: err && err.message ? err.message : String(err)
        });
      }
    }
  } finally {
    processing = false;
  }
}

self.addEventListener("message", (event) => {
  const msg = event.data || {};
  if (msg.type === "preload") {
    const requested = MODEL_MAP[msg.modelKey] ? msg.modelKey : "small";
    if (loaded && currentModelKey === requested) {
      self.postMessage({
        type: "ready",
        modelKey: requested,
        modelId: MODEL_MAP[requested],
        device: loadedDevice
      });
      return;
    }
    loadWhisper(requested).catch((err) => {
      self.postMessage({
        type: "error",
        id: msg.id || null,
        message: err && err.message ? err.message : String(err)
      });
    });
    return;
  }

  if (msg.type === "transcribe") {
    if (msg.isPartial) {
      pendingPartial = msg;
    } else {
      pendingPartial = null;
      // Keep final queue bounded to latest 3 utterances so backlog never builds up
      while (finalQueue.length >= 3) {
        const dropped = finalQueue.shift();
        if (dropped) {
          self.postMessage({
            type: "result",
            id: dropped.id,
            text: "",
            detectedLang: "vi",
            langScores: {},
            isPartial: false,
            elapsedMs: 0,
            device: loadedDevice
          });
        }
      }
      finalQueue.push(msg);
    }
    pumpQueue();
  }
});
