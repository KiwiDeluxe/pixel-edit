// ALTYAZI MOTORU — ayrı bir süreçte (Electron utilityProcess) çalışır, uygulama donmasın diye.
// Whisper yapay zeka modeli ile sesi KELİME KELİME, zamanlarıyla birlikte yazıya çevirir.
//
// Adımlar:
// 1) Model ilk kullanımda internetten bir kere indirilir (kullanıcının uygulama klasörüne), sonra hep oradan yüklenir.
// 2) KONUŞMA ALGILAMA: ses, enerjisine (yüksekliğine) bakılarak konuşma bölgelerine ayrılır.
//    Sessiz yerler modele hiç verilmez -> hem hızlı, hem de Whisper'ın sessizlikte cümle uydurması (halüsinasyon) önlenir.
// 3) Her bölge ayrı ayrı yazıya çevrilir, kelime zamanları bölgenin başlangıcına göre kaydırılır.
// 4) Temizlik: sesi çok düşük yere denk gelen kelimeler ve bilinen uydurma cümleler atılır.
const fs = require('fs');

const SR = 16000; // Whisper 16 kHz ses ister
const FRAME = 480; // 30 ms'lik parçalar halinde ses yüksekliği ölçülür
const MAX_REGION = 25; // Whisper en fazla 30 sn dinleyebilir; bölgeleri 25 sn'de böl

let transformers = null;
let asr = null;
let loadedKey = '';

const post = (message) => process.parentPort.postMessage(message);

/* ---------- 1) MODEL ---------- */

const loadModel = async (model, cacheDir, cached) => {
  const key = `${model.id}|${model.dtype}`;
  if (asr && loadedKey === key) return;
  if (!transformers) transformers = require('@huggingface/transformers');
  const { pipeline, env } = transformers;
  env.cacheDir = cacheDir;
  env.allowLocalModels = false;

  // indirme ilerlemesi: birden fazla dosya var, toplam indirileni say
  const files = {};
  post({ type: 'progress', phase: 'load', progress: 0 });
  asr = await pipeline('automatic-speech-recognition', model.id, {
    dtype: { encoder_model: model.dtype, decoder_model_merged: model.dtype },
    device: 'cpu',
    progress_callback: (info) => {
      if (info.status !== 'progress' || !info.total) return;
      files[info.file] = { loaded: info.loaded, total: info.total };
      const all = Object.values(files);
      const loaded = all.reduce((sum, f) => sum + f.loaded, 0);
      const total = all.reduce((sum, f) => sum + f.total, 0);
      // model zaten indirilmişse "indiriliyor" gösterme; küçük dosyalar (ayarlar) anında biter
      if (!cached && total > 5e6) post({ type: 'progress', phase: 'download', loaded, total, progress: loaded / total });
    }
  });
  loadedKey = key;
};

/* ---------- 2) KONUŞMA ALGILAMA ---------- */

// Her 30 ms'lik parçanın yüksekliği (dB)
const frameLevels = (audio) => {
  const levels = new Float32Array(Math.floor(audio.length / FRAME));
  for (let f = 0; f < levels.length; f++) {
    let sum = 0;
    for (let i = f * FRAME; i < (f + 1) * FRAME; i++) sum += audio[i] * audio[i];
    levels[f] = 20 * Math.log10(Math.sqrt(sum / FRAME) + 1e-9);
  }
  return levels;
};

const percentile = (values, p) => {
  const sorted = Array.from(values).sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
};

// Konuşma eşiği: arka plan gürültüsü ile en yüksek ses arasında bir yer
const speechThreshold = (levels) => {
  const floor = percentile(levels, 10);
  const peak = percentile(levels, 99);
  return Math.max(-50, floor + (peak - floor) * 0.25);
};

// Konuşma bölgeleri: [{ start, end }] (saniye)
const findSpeech = (levels, threshold, duration) => {
  const frameSec = FRAME / SR;
  const raw = [];
  let start = null;
  levels.forEach((db, f) => {
    if (db > threshold && start === null) start = f;
    if (db <= threshold && start !== null) {
      raw.push({ start: start * frameSec, end: f * frameSec });
      start = null;
    }
  });
  if (start !== null) raw.push({ start: start * frameSec, end: levels.length * frameSec });

  // yakın bölgeleri birleştir (kelime arası kısa duraklar), çok kısa tıkırtıları at, kenarlara pay bırak
  const merged = [];
  raw.forEach((r) => {
    const last = merged[merged.length - 1];
    if (last && r.start - last.end < 0.5) last.end = r.end;
    else merged.push({ ...r });
  });
  const padded = merged
    .filter((r) => r.end - r.start >= 0.2)
    .map((r) => ({ start: Math.max(0, r.start - 0.3), end: Math.min(duration, r.end + 0.3) }));

  // pay yüzünden çakışanları tekrar birleştir, uzunları en sessiz yerinden böl
  const regions = [];
  padded.forEach((r) => {
    const last = regions[regions.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else regions.push({ ...r });
  });
  const result = [];
  regions.forEach((r) => {
    let s = r.start;
    while (r.end - s > MAX_REGION) {
      // 12-25 sn arasındaki en sessiz anı bul
      let cut = s + MAX_REGION;
      let quietest = Infinity;
      for (let t = s + 12; t < s + MAX_REGION; t += frameSec) {
        const db = levels[Math.floor(t / frameSec)];
        if (db < quietest) {
          quietest = db;
          cut = t;
        }
      }
      result.push({ start: s, end: cut });
      s = cut;
    }
    result.push({ start: s, end: r.end });
  });
  return result;
};

// Bir zaman aralığının ortalama yüksekliği (dB)
const spanLevel = (levels, start, end) => {
  const frameSec = FRAME / SR;
  const a = Math.max(0, Math.floor(start / frameSec));
  const b = Math.min(levels.length, Math.max(a + 1, Math.ceil(end / frameSec)));
  let max = -Infinity;
  for (let f = a; f < b; f++) max = Math.max(max, levels[f]);
  return max;
};

/* ---------- 4) TEMİZLİK ---------- */

// Whisper'ın sessizlikte/müzikte sık uydurduğu cümleler (tek başına bir bölgeyi oluşturuyorlarsa atılır)
const HALLUCINATIONS = [
  'altyazı mk', 'altyazı m k', 'altyazı', 'izlediğiniz için teşekkür ederim', 'izlediğiniz için teşekkürler',
  'abone olmayı unutmayın', 'bir sonraki videoda görüşmek üzere', 'teşekkürler',
  'thank you', 'thanks for watching', 'thank you for watching', 'please subscribe',
  'subtitles by the amara org community', 'you'
];
const normalize = (text) => text.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

/* ---------- ÇALIŞTIR ---------- */

const LANGUAGES = { tr: 'turkish', en: 'english' };

const transcribe = async ({ audioPath, cacheDir, model, cached, language }) => {
  await loadModel(model, cacheDir, cached);

  const buffer = fs.readFileSync(audioPath);
  const audio = new Float32Array(buffer.buffer, buffer.byteOffset, Math.floor(buffer.length / 4));
  const duration = audio.length / SR;
  const levels = frameLevels(audio);
  const threshold = speechThreshold(levels);
  const regions = findSpeech(levels, threshold, duration);
  // Whisper her parçayı 30 sn'ye tamamlayıp işler: yan yana bölgeleri 25 sn'lik paketlerde birleştir ki
  // her küçük bölge için ayrı ayrı 30 sn'lik iş yapılmasın (aradaki sessizlikte uydurulan kelimeleri
  // aşağıdaki "sesi çok düşük kelimeyi at" filtresi temizler)
  const packed = [];
  regions.forEach((r) => {
    const last = packed[packed.length - 1];
    if (last && r.end - last.start <= MAX_REGION) last.end = r.end;
    else packed.push({ ...r });
  });
  const speechTotal = packed.reduce((sum, r) => sum + (r.end - r.start), 0);

  const words = [];
  let done = 0;
  post({ type: 'progress', phase: 'listen', progress: 0 });
  for (const region of packed) {
    const slice = audio.subarray(Math.floor(region.start * SR), Math.ceil(region.end * SR));
    const options = { task: 'transcribe', return_timestamps: 'word' };
    if (LANGUAGES[language]) options.language = LANGUAGES[language]; // yoksa dili kendisi algılar
    const out = await asr(slice, options);

    const regionWords = (out.chunks || [])
      .map((chunk, i, all) => {
        const start = region.start + (chunk.timestamp[0] || 0);
        const nextStart = all[i + 1] ? region.start + all[i + 1].timestamp[0] : region.end;
        const end = chunk.timestamp[1] != null ? region.start + chunk.timestamp[1] : nextStart;
        return { text: chunk.text.trim(), start, end: Math.max(end, start + 0.05) };
      })
      .filter((w) => w.text)
      // sesi neredeyse hiç olmayan yere denk gelen kelime = uydurma
      .filter((w) => spanLevel(levels, w.start, w.end) > threshold - 6);

    const text = normalize(regionWords.map((w) => w.text).join(' '));
    if (!HALLUCINATIONS.includes(text)) {
      // takılma: aynı kelime üst üste 3'ten fazla tekrarlıyorsa fazlasını at
      regionWords.forEach((w) => {
        const last = words.slice(-3);
        if (last.length === 3 && last.every((x) => normalize(x.text) === normalize(w.text))) return;
        words.push(w);
      });
    }
    done += region.end - region.start;
    post({ type: 'progress', phase: 'listen', progress: speechTotal ? done / speechTotal : 1 });
  }
  return { words, regions: packed.length, speechSeconds: speechTotal, duration };
};

process.parentPort.on('message', async ({ data }) => {
  if (data.type === 'ping') {
    // paket testi: yapay zeka kütüphanesi bu kurulumda yükleniyor mu?
    try {
      require('@huggingface/transformers');
      post({ type: 'pong', ok: true });
    } catch (error) {
      post({ type: 'pong', ok: false, message: error.message });
    }
    return;
  }
  if (data.type !== 'transcribe') return;
  try {
    const result = await transcribe(data);
    post({ type: 'result', ...result });
  } catch (error) {
    post({ type: 'error', message: error.message || String(error) });
  }
});
