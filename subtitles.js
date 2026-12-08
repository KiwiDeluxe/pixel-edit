// ALTYAZI (ana süreç tarafı): timeline sesini hazırlar, yazıya çevirme motorunu (transcriber.js) yönetir.
const { app, utilityProcess } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { renderAudioMix, cancelExport } = require('./exporter');

// Kalite seçenekleri (testlerle ölçüldü: BEST Türkçe ve İngilizcede en doğrusu)
const MODELS = {
  fast: { id: 'onnx-community/whisper-base_timestamped', dtype: 'q8', sizeMB: 80 },
  best: { id: 'onnx-community/whisper-large-v3-turbo_timestamped', dtype: 'q4', sizeMB: 760 }
};

// Modeller kullanıcının uygulama klasörüne iner (testler PIXEL_EDIT_MODELS_DIR ile başka yere yönlendirebilir)
const modelsDir = () => process.env.PIXEL_EDIT_MODELS_DIR || path.join(app.getPath('userData'), 'models');

// transformers.js dosya adları: q8 -> "_quantized", q4 -> "_q4"
const modelFiles = (model) => {
  const suffix = model.dtype === 'q8' ? 'quantized' : model.dtype;
  const dir = path.join(modelsDir(), model.id);
  return [
    path.join(dir, 'config.json'),
    path.join(dir, 'onnx', `encoder_model_${suffix}.onnx`),
    path.join(dir, 'onnx', `decoder_model_merged_${suffix}.onnx`)
  ];
};

const modelStatus = () => {
  const status = {};
  Object.entries(MODELS).forEach(([key, model]) => {
    status[key] = { sizeMB: model.sizeMB, downloaded: modelFiles(model).every((file) => fs.existsSync(file)) };
  });
  return status;
};

let worker = null;
let cancelled = false;

const getWorker = () => {
  if (!worker) {
    worker = utilityProcess.fork(path.join(__dirname, 'transcriber.js'), [], { serviceName: 'Pixel Edit Subtitles' });
    worker.on('exit', () => {
      worker = null;
    });
  }
  return worker;
};

// BOŞTA KAPANMA: modeller motorda 1-2 GB bellek tutar. İş bitince 2 dk boşta kalırsa motor kapanır (bellek boşalır),
// sonraki kullanımda birkaç saniyede yeniden açılır. (testler PIXEL_EDIT_WORKER_IDLE_MS ile kısaltır)
const IDLE_MS = Number(process.env.PIXEL_EDIT_WORKER_IDLE_MS) || 120000;
let idleTimer = null;
let activeJobs = 0;
const withJob = (fn) => async (...args) => {
  activeJobs++;
  clearTimeout(idleTimer);
  try {
    return await fn(...args);
  } finally {
    activeJobs = Math.max(0, activeJobs - 1);
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (!activeJobs && worker) worker.kill();
    }, IDLE_MS);
  }
};

// İnternet hatası gibi teknik mesajları kullanıcının anlayacağı dile çevir
const friendlyError = (message) => {
  if (/fetch|network|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|getaddrinfo|Could not locate file/i.test(message)) {
    return "Couldn't download the AI model. Please connect to the internet (only needed the first time).";
  }
  return message;
};

/*
  job: export'taki gibi { sources, audioClips, duration }
  options: { quality: 'fast' | 'best', language: 'auto' | 'tr' | 'en' }
  Dönüş: { ok, words: [{ text, start, end }] } ya da { error } / { cancelled }
*/
const transcribeJob = async (job, options, onProgress) => {
  cancelled = false;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-edit-subs-'));
  const audioPath = path.join(tempDir, 'audio.f32');
  try {
    onProgress({ phase: 'audio', progress: 0 });
    const mix = await renderAudioMix(job, audioPath);
    if (cancelled) return { cancelled: true };
    if (!mix.hasAudio) return { error: 'There is no sound on the timeline to listen to.' };
    if (!mix.ok) return { error: mix.error || 'Could not prepare the audio.' };

    const model = MODELS[options.quality] || MODELS.best;
    const proc = getWorker();
    return await new Promise((resolve) => {
      const cleanup = () => {
        proc.off('message', onMessage);
        proc.off('exit', onExit);
      };
      const onMessage = (message) => {
        if (message.type === 'progress') {
          onProgress(message);
          return;
        }
        cleanup();
        if (message.type === 'result') resolve({ ok: true, ...message });
        else resolve({ error: friendlyError(message.message) });
      };
      const onExit = () => {
        cleanup();
        resolve(cancelled ? { cancelled: true } : { error: 'The subtitle engine stopped unexpectedly.' });
      };
      proc.on('message', onMessage);
      proc.on('exit', onExit);
      const cached = modelFiles(model).every((file) => fs.existsSync(file));
      proc.postMessage({ type: 'transcribe', audioPath, cacheDir: modelsDir(), model, cached, language: options.language });
    });
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
};

const transcribe = withJob(transcribeJob);

// İptal: ses hazırlanıyorsa FFmpeg'i, dinleniyorsa motoru durdur (model yarım indiyse sonra kaldığı yerden değil baştan iner)
const cancel = () => {
  cancelled = true;
  cancelExport();
  if (worker) worker.kill();
};

// Paket testi: motor süreci açılıp kütüphanelerini yükleyebiliyor mu?
const ping = () =>
  new Promise((resolve) => {
    const proc = getWorker();
    const timer = setTimeout(() => resolve({ ok: false, message: 'timeout' }), 60000);
    const onMessage = (message) => {
      if (message.type !== 'pong') return;
      clearTimeout(timer);
      proc.off('message', onMessage);
      resolve(message);
    };
    proc.on('message', onMessage);
    proc.postMessage({ type: 'ping' });
  });

module.exports = { transcribe, cancel, modelStatus, ping, MODELS };
