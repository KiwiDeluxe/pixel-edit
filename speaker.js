// YAPAY ZEKA SESİ (TTS) MOTORU: ayrı bir süreçte (utilityProcess) çalışır, arayüzü dondurmaz.
// Model: Supertonic 3 (ONNX, 31 dil, Türkçe + İngilizce dahil). Tamamen bilgisayarda çalışır.
/*
  Yazı -> ses 4 adımda:
  1. duration_predictor: bu yazı kaç saniye sürer?
  2. text_encoder: yazıyı + ses rengini (stil) modelin anlayacağı vektörlere çevirir.
  3. vector_estimator: rastgele "gürültüden" başlayıp birkaç adımda (steps) konuşmanın özünü (latent) çıkarır.
     Adım arttıkça kalite artar, süre uzar.
  4. vocoder: o özden duyulabilir sesi (44.1 kHz dalga) üretir.
  Ses rengi (voice style) = iki küçük vektör (style_ttl, style_dp). İki sesi karıştırınca (blend) yeni bir ses çıkar.
*/
const fs = require('fs');
const path = require('path');
const ort = require('onnxruntime-node');

let engine = null; // { dir, cfg, indexer, dp, enc, est, voc }
const styleCache = new Map();

const loadEngine = async (dir) => {
  if (engine && engine.dir === dir) return engine;
  const onnxDir = path.join(dir, 'onnx');
  const session = (name) => ort.InferenceSession.create(path.join(onnxDir, name));
  const [dp, enc, est, voc] = await Promise.all([
    session('duration_predictor.onnx'),
    session('text_encoder.onnx'),
    session('vector_estimator.onnx'),
    session('vocoder.onnx')
  ]);
  engine = {
    dir,
    cfg: JSON.parse(fs.readFileSync(path.join(onnxDir, 'tts.json'), 'utf8')),
    indexer: JSON.parse(fs.readFileSync(path.join(onnxDir, 'unicode_indexer.json'), 'utf8')),
    dp, enc, est, voc
  };
  return engine;
};

// Ses rengi dosyası: { style_ttl: {dims, data}, style_dp: {dims, data} }
const loadStyle = (dir, name) => {
  const file = path.join(dir, 'voice_styles', `${name}.json`);
  if (!styleCache.has(file)) {
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    const part = (p) => ({ dims: p.dims, data: Float32Array.from(p.data.flat(Infinity)) });
    styleCache.set(file, { ttl: part(json.style_ttl), dp: part(json.style_dp) });
  }
  return styleCache.get(file);
};

// İki sesi karıştır: mix = 0 -> tamamen a, 1 -> tamamen b
const blendStyles = (a, b, mix) => {
  if (!b || mix <= 0) return a;
  const lerp = (x, y) => ({ dims: x.dims, data: x.data.map((v, i) => v + (y.data[i] - v) * mix) });
  return { ttl: lerp(a.ttl, b.ttl), dp: lerp(a.dp, b.dp) };
};

/* --- YAZIYI HAZIRLA --- */

// Dil verilmemişse tahmin et: Türkçe harf ya da sık Türkçe kelime varsa Türkçe
const TR_WORDS = /\b(ve|bir|bu|da|de|ne|için|ile|çok|gibi|ama|sen|ben|biz|mi|mı|var|yok|nasıl|neden|şimdi|evet|hayır)\b/i;
const detectLanguage = (text) => (/[çğıöşüÇĞİÖŞÜ]/.test(text) || TR_WORDS.test(text) ? 'tr' : 'en');

const REPLACEMENTS = [
  [/[–‑—]/g, '-'], [/_/g, ' '], [/[“”]/g, '"'], [/[‘’´`]/g, "'"],
  [/[[\]|/#→←]/g, ' '], [/[♥☆♡©\\]/g, ''], [/@/g, ' at '], [/&/g, ' and ']
];

const cleanText = (text) => {
  let t = text.normalize('NFKD');
  t = t.replace(/\p{Extended_Pictographic}/gu, ''); // emojiler okunmaz
  REPLACEMENTS.forEach(([pattern, value]) => {
    t = t.replace(pattern, value);
  });
  t = t.replace(/\s+([,.!?;:])/g, '$1').replace(/\s+/g, ' ').trim();
  if (t && !/[.!?;:,'")\]}…]$/.test(t)) t += '.'; // cümle sonu yoksa nokta: doğal bitiş tonlaması
  return t;
};

// Uzun yazıyı cümlelerden ~300 harflik parçalara böl (model bir seferde bu kadarını iyi okuyor)
const chunkText = (text, maxLen = 300) => {
  const chunks = [];
  text.split(/\n\s*\n+/).forEach((paragraph) => {
    let current = '';
    paragraph.trim().split(/(?<=[.!?])\s+/).forEach((sentence) => {
      if (current && current.length + sentence.length + 1 > maxLen) {
        chunks.push(current);
        current = sentence;
      } else {
        current = current ? `${current} ${sentence}` : sentence;
      }
    });
    if (current.trim()) chunks.push(current.trim());
  });
  return chunks;
};

/* --- SENTEZ --- */

// Tekrarlanabilir rastgelelik: aynı ayar + aynı "seed" = aynı ses (testler ve "TAKE" seçimi için)
const makeRandom = (seed) => {
  let a = seed >>> 0 || 1;
  const uniform = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // normal dağılım (Box-Muller)
  return () => Math.sqrt(-2 * Math.log(Math.max(1e-10, uniform()))) * Math.cos(2 * Math.PI * uniform());
};

const tensor = (data, dims) => new ort.Tensor('float32', data, dims);

// Yazıyı modelin girdilerine çevir (her harf bir sayı)
const prepare = (eng, text, lang, style) => {
  const tagged = `<${lang}>${text}</${lang}>`;
  const ids = [];
  for (const char of tagged) {
    const id = eng.indexer[char.codePointAt(0)];
    if (id != null && id >= 0) ids.push(id); // modelin tanımadığı karakterler atlanır
  }
  const L = ids.length;
  return {
    textIds: new ort.Tensor('int64', BigInt64Array.from(ids, (x) => BigInt(x)), [1, L]),
    textMask: tensor(new Float32Array(L).fill(1), [1, 1, L]),
    styleTtl: tensor(style.ttl.data, style.ttl.dims),
    styleDp: tensor(style.dp.data, style.dp.dims)
  };
};

// Bu parça normal hızda kaç saniye sürer? (sadece küçük süre modelini çalıştırır, hızlıdır)
const predictSeconds = async (eng, input) => {
  const { duration } = await eng.dp.run({ text_ids: input.textIds, style_dp: input.styleDp, text_mask: input.textMask });
  return duration.data[0];
};

// Tek parça yazıyı seslendir
const synthChunk = async (eng, input, { speed, steps, random }) => {
  const { textIds, textMask, styleTtl } = input;
  const seconds = (await predictSeconds(eng, input)) / speed;
  const { text_emb: textEmb } = await eng.enc.run({ text_ids: textIds, style_ttl: styleTtl, text_mask: textMask });

  const sampleRate = eng.cfg.ae.sample_rate;
  const chunkSize = eng.cfg.ae.base_chunk_size * eng.cfg.ttl.chunk_compress_factor;
  const latentDim = eng.cfg.ttl.latent_dim * eng.cfg.ttl.chunk_compress_factor;
  const wavLen = Math.floor(seconds * sampleRate);
  const latentLen = Math.max(1, Math.ceil(wavLen / chunkSize));

  let latent = new Float32Array(latentDim * latentLen);
  for (let i = 0; i < latent.length; i++) latent[i] = random();
  const latentMask = tensor(new Float32Array(latentLen).fill(1), [1, 1, latentLen]);
  const totalStep = tensor(Float32Array.of(steps), [1]);

  for (let step = 0; step < steps; step++) {
    const result = await eng.est.run({
      noisy_latent: tensor(latent, [1, latentDim, latentLen]),
      text_emb: textEmb,
      style_ttl: styleTtl,
      text_mask: textMask,
      latent_mask: latentMask,
      total_step: totalStep,
      current_step: tensor(Float32Array.of(step), [1])
    });
    latent = Float32Array.from(result.denoised_latent.data);
  }
  const { wav_tts: wav } = await eng.voc.run({ latent: tensor(latent, [1, latentDim, latentLen]) });
  return wav.data.subarray(0, Math.min(wav.data.length, wavLen));
};

// Baştaki/sondaki sessizliği kırp (ses klibi yazıyla tam aynı anda başlasın), 30ms pay bırak
const trimSilence = (wav, sampleRate) => {
  const threshold = 0.01;
  let start = 0;
  let end = wav.length - 1;
  while (start < end && Math.abs(wav[start]) < threshold) start++;
  while (end > start && Math.abs(wav[end]) < threshold) end--;
  const pad = Math.round(0.03 * sampleRate);
  return wav.subarray(Math.max(0, start - pad), Math.min(wav.length, end + pad));
};

// Ses seviyesini toparla: en yüksek nokta -1 dB civarı (her ses benzer yükseklikte duyulsun)
const normalize = (wav) => {
  let peak = 0;
  for (let i = 0; i < wav.length; i++) peak = Math.max(peak, Math.abs(wav[i]));
  const gain = peak > 0 ? 0.89 / peak : 1;
  return wav.map((v) => v * gain);
};

/*
  options: { dir, text, lang ('auto'|'tr'|'en'), voice ('F1'...), blendVoice, blend (0-1),
             speed (1 = normal), steps, seed, fitTo (saniye, isteğe bağlı), maxSpeed }
  Dönüş: { samples: Float32Array, sampleRate, lang, speed }
*/
const synthesize = async (options, onProgress = () => {}) => {
  const eng = await loadEngine(options.dir);
  const lang = options.lang && options.lang !== 'auto' ? options.lang : detectLanguage(options.text);
  const style = blendStyles(
    loadStyle(options.dir, options.voice || 'F1'),
    options.blendVoice ? loadStyle(options.dir, options.blendVoice) : null,
    options.blend || 0
  );
  const chunks = chunkText(cleanText(options.text));
  if (!chunks.length) throw new Error('There is nothing to read.');
  const sampleRate = eng.cfg.ae.sample_rate;
  let speed = options.speed || 1;
  const steps = options.steps || 8;
  const random = makeRandom(options.seed || 1);

  const inputs = chunks.map((chunk) => prepare(eng, chunk, lang, style));

  // FIT TO TEXT: konuşma yazının ekranda kaldığı süreye sığmıyorsa biraz hızlı oku
  if (options.fitTo > 0) {
    let total = 0;
    for (const input of inputs) total += await predictSeconds(eng, input);
    total += 0.25 * (inputs.length - 1);
    const needed = total / (options.fitTo * 0.97);
    speed = Math.min(Math.max(speed, needed), Math.max(speed, options.maxSpeed || 1.6));
  }

  const parts = [];
  for (let i = 0; i < inputs.length; i++) {
    parts.push(await synthChunk(eng, inputs[i], { speed, steps, random }));
    onProgress((i + 1) / chunks.length);
  }
  // parçalar arasında kısa bir nefes payı
  const gap = Math.round((0.25 / speed) * sampleRate);
  let samples = new Float32Array(parts.reduce((sum, p) => sum + p.length, 0) + gap * (parts.length - 1));
  let offset = 0;
  parts.forEach((part, i) => {
    samples.set(part, offset);
    offset += part.length + (i < parts.length - 1 ? gap : 0);
  });
  samples = normalize(trimSilence(samples, sampleRate));
  return { samples, sampleRate, lang, speed };
};

module.exports = { synthesize, cleanText, chunkText, detectLanguage };

// utilityProcess olarak çalışıyorsak ana süreçten gelen işleri dinle
if (process.parentPort) {
  process.parentPort.on('message', async ({ data }) => {
    if (data.type !== 'speak') return;
    try {
      const result = await synthesize(data.options, (progress) => {
        process.parentPort.postMessage({ type: 'progress', progress });
      });
      fs.writeFileSync(data.outPath, Buffer.from(result.samples.buffer, result.samples.byteOffset, result.samples.byteLength));
      process.parentPort.postMessage({
        type: 'result', sampleRate: result.sampleRate, lang: result.lang, length: result.samples.length
      });
    } catch (error) {
      process.parentPort.postMessage({ type: 'error', message: error.message || String(error) });
    }
  });
}
