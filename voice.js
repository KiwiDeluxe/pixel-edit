// YAPAY ZEKA SESİ (ana süreç tarafı): modeli ilk kullanımda indirir, ses motorunu (speaker.js) yönetir,
// çıkan sesi perde (pitch) ayarıyla WAV dosyasına çevirir.
const { app, utilityProcess } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { ffmpegPath } = require('./exporter');

// Supertonic 3: Türkçe + İngilizce (ve 29 dil daha), 5 kadın + 5 erkek ses. Sürümü sabit: hep aynı model iner.
const MODEL = {
  id: 'Supertone/supertonic-3',
  revision: '3cadd1ee6394adea1bd021217a0e650ede09a323',
  folder: 'supertonic-3',
  sizeMB: 400,
  files: [
    'onnx/tts.json',
    'onnx/unicode_indexer.json',
    'onnx/duration_predictor.onnx',
    'onnx/text_encoder.onnx',
    'onnx/vocoder.onnx',
    'onnx/vector_estimator.onnx',
    ...['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5'].map((v) => `voice_styles/${v}.json`)
  ]
};

// Modeller altyazı modelleriyle aynı yere iner (testler PIXEL_EDIT_MODELS_DIR ile yönlendirir)
const modelsDir = () => process.env.PIXEL_EDIT_MODELS_DIR || path.join(app.getPath('userData'), 'models');
const modelDir = () => path.join(modelsDir(), MODEL.folder);
const isDownloaded = () => MODEL.files.every((file) => fs.existsSync(path.join(modelDir(), file)));
const modelStatus = () => ({ sizeMB: MODEL.sizeMB, downloaded: isDownloaded() });

// Üretilen sesler kullanıcının uygulama klasöründe durur (proje dosyası bunların yolunu tutar)
const voicesDir = () => {
  const dir = path.join(app.getPath('userData'), 'voices');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};

let worker = null;
let cancelled = false;
let download = null; // indirilirken iptal edilebilsin (AbortController)

/* --- MODEL İNDİRME --- */

// Eksik dosyaları sırayla indir. Yarım dosya ".part" olarak iner, tamamlanınca adı düzelir.
const downloadModel = async (onProgress) => {
  const missing = MODEL.files.filter((file) => !fs.existsSync(path.join(modelDir(), file)));
  if (!missing.length) return;
  download = new AbortController();
  const base = `https://huggingface.co/${MODEL.id}/resolve/${MODEL.revision}/`;

  // önce boyutları öğren (ilerleme çubuğu için)
  const sizes = await Promise.all(missing.map(async (file) => {
    const head = await fetch(base + file, { method: 'HEAD', signal: download.signal, redirect: 'follow' });
    return Number(head.headers.get('content-length')) || 0;
  }));
  const total = sizes.reduce((a, b) => a + b, 0) || 1;
  let done = 0;

  for (const file of missing) {
    const target = path.join(modelDir(), file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const response = await fetch(base + file, { signal: download.signal, redirect: 'follow' });
    if (!response.ok) throw new Error(`Download failed (${response.status})`);
    const out = fs.createWriteStream(target + '.part');
    try {
      for await (const chunk of response.body) {
        if (!out.write(chunk)) await new Promise((resolve) => out.once('drain', resolve));
        done += chunk.length;
        onProgress({ phase: 'download', progress: Math.min(1, done / total) });
      }
    } finally {
      await new Promise((resolve) => out.end(resolve));
    }
    fs.renameSync(target + '.part', target);
  }
  download = null;
};

/* --- SES MOTORU --- */

const getWorker = () => {
  if (!worker) {
    worker = utilityProcess.fork(path.join(__dirname, 'speaker.js'), [], { serviceName: 'Pixel Edit Voice' });
    worker.on('exit', () => {
      worker = null;
    });
  }
  return worker;
};

const runWorker = (options, outPath, onProgress) =>
  new Promise((resolve) => {
    const proc = getWorker();
    const cleanup = () => {
      proc.off('message', onMessage);
      proc.off('exit', onExit);
    };
    const onMessage = (message) => {
      if (message.type === 'progress') {
        onProgress({ phase: 'speak', progress: message.progress });
        return;
      }
      cleanup();
      resolve(message.type === 'result' ? { ok: true, ...message } : { error: message.message });
    };
    const onExit = () => {
      cleanup();
      resolve(cancelled ? { cancelled: true } : { error: 'The voice engine stopped unexpectedly.' });
    };
    proc.on('message', onMessage);
    proc.on('exit', onExit);
    proc.postMessage({ type: 'speak', options: { ...options, dir: modelDir() }, outPath });
  });

// Ham sesi (32-bit float) WAV'a çevir; perde ayarı varsa rubberband ile (konuşma hızı değişmeden, formant korunarak)
const toWav = (rawPath, sampleRate, pitch, outPath) =>
  new Promise((resolve) => {
    const filters = [];
    if (pitch) filters.push(`rubberband=pitch=${Math.pow(2, pitch / 12).toFixed(5)}:formant=preserved`);
    const args = ['-hide_banner', '-y', '-f', 'f32le', '-ar', String(sampleRate), '-ac', '1', '-i', rawPath];
    if (filters.length) args.push('-af', filters.join(','));
    args.push('-c:a', 'pcm_s16le', outPath);
    const proc = spawn(ffmpegPath, args);
    let log = '';
    proc.stderr.on('data', (chunk) => {
      log = (log + chunk).slice(-2000);
    });
    proc.on('close', (code) => resolve(code === 0 ? { ok: true } : { error: log.trim().split('\n').pop() }));
  });

const friendlyError = (message) => {
  if (/fetch|network|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|getaddrinfo|Download failed/i.test(message)) {
    return "Couldn't download the voice model. Please connect to the internet (only needed the first time).";
  }
  return message;
};

/*
  options: { text, lang, voice, blendVoice, blend, speed, pitch (yarım ton), steps, seed, fitTo }
  Dönüş: { ok, path, duration, lang } ya da { error } / { cancelled }
*/
const speak = async (options, onProgress) => {
  cancelled = false;
  try {
    if (!isDownloaded()) {
      onProgress({ phase: 'download', progress: 0 });
      await downloadModel(onProgress);
    }
    if (cancelled) return { cancelled: true };
    onProgress({ phase: 'speak', progress: 0 });

    const name = `voice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const rawPath = path.join(voicesDir(), name + '.f32');
    const outPath = path.join(voicesDir(), name + '.wav');
    try {
      const result = await runWorker(options, rawPath, onProgress);
      if (!result.ok) return result.cancelled ? result : { error: friendlyError(result.error) };
      if (cancelled) return { cancelled: true };
      const wav = await toWav(rawPath, result.sampleRate, options.pitch || 0, outPath);
      if (!wav.ok) return { error: wav.error || 'Could not save the voice.' };
      return { ok: true, path: outPath, duration: result.length / result.sampleRate, lang: result.lang };
    } finally {
      fs.rmSync(rawPath, { force: true });
    }
  } catch (error) {
    if (cancelled || error.name === 'AbortError') return { cancelled: true };
    return { error: friendlyError(error.message || String(error)) };
  }
};

const cancel = () => {
  cancelled = true;
  if (download) download.abort();
  if (worker) worker.kill();
};

module.exports = { speak, cancel, modelStatus, MODEL };
