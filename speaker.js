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
const { detectLanguage, isKokoroVoice } = require('./voice-text');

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

/* ---------- KOKORO (sadece İngilizce, çok doğal) ---------- */
/*
  Kokoro-82M (Apache-2.0). Adımlar: yazı -> fonetik (espeak, "phonemizer" paketi) -> her fonetik harf bir sayı
  -> ses rengi (voice dosyasında, cümle uzunluğuna göre bir satır) -> model -> 24 kHz ses.
  Yazı düzeltmeleri ve fonetik düzeltmeleri kokoro-js'ten (Apache-2.0) uyarlandı.
*/
let kokoro = null; // { dir, session, vocab }
const kokoroVoices = new Map();

const loadKokoro = async (dir) => {
  if (kokoro && kokoro.dir === dir) return kokoro;
  const tokenizer = JSON.parse(fs.readFileSync(path.join(dir, 'tokenizer.json'), 'utf8'));
  kokoro = {
    dir,
    session: await ort.InferenceSession.create(path.join(dir, 'onnx', 'model.onnx')),
    vocab: tokenizer.model.vocab
  };
  return kokoro;
};

// Ses dosyası: 510 satır x 256 sayı (her satır o uzunluktaki cümleler için ses rengi)
const loadKokoroVoice = (dir, name) => {
  const file = path.join(dir, 'voices', `${name}.bin`);
  if (!kokoroVoices.has(file)) {
    const bytes = fs.readFileSync(file);
    kokoroVoices.set(file, new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)));
  }
  return kokoroVoices.get(file);
};

const blendVoices = (a, b, mix) => (b && mix > 0 ? a.map((v, i) => v + (b[i] - v) * mix) : a);

// Sayılar ve kısaltmalar okunabilir olsun (basit İngilizce düzeltmeler)
const normalizeEnglish = (text) =>
  text
    .replace(/[‘’]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[^\S \n]/g, ' ')
    .replace(/ {2,}/g, ' ')
    .replace(/\bD[Rr]\.(?= [A-Z])/g, 'Doctor')
    .replace(/\b(?:Mr\.|MR\.(?= [A-Z]))/g, 'Mister')
    .replace(/\b(?:Ms\.|MS\.(?= [A-Z]))/g, 'Miss')
    .replace(/\b(?:Mrs\.|MRS\.(?= [A-Z]))/g, 'Mrs')
    .replace(/\betc\.(?! [A-Z])/gi, 'etc')
    .replace(/\b(y)eah?\b/gi, "$1e'a")
    .replace(/(?<=\d),(?=\d)/g, '')
    .replace(/(?<=\d)-(?=\d)/g, ' to ')
    .replace(/\$(\d+)/g, '$1 dollars')
    .replace(/(\d+)%/g, '$1 percent')
    .trim();

const PUNCTUATION = /(\s*[;:,.!?¡¿—…"«»“”(){}[\]]+\s*)+/g;

// Yazı -> fonetik. Noktalama olduğu gibi kalır (model duraklamaları ve tonlamayı ondan öğrenir)
const phonemizeEnglish = async (text) => {
  const { phonemize } = require('phonemizer');
  const clean = normalizeEnglish(text);
  const parts = [];
  let last = 0;
  for (const match of clean.matchAll(PUNCTUATION)) {
    if (last < match.index) parts.push({ punct: false, text: clean.slice(last, match.index) });
    parts.push({ punct: true, text: match[0] });
    last = match.index + match[0].length;
  }
  if (last < clean.length) parts.push({ punct: false, text: clean.slice(last) });
  const phonemes = (await Promise.all(parts.map(async (p) => (p.punct ? p.text : (await phonemize(p.text, 'en-us')).join(' '))))).join('');
  return phonemes
    .replace(/kəkˈoːɹoʊ/g, 'kˈoʊkəɹoʊ')
    .replace(/ʲ/g, 'j')
    .replace(/r/g, 'ɹ')
    .replace(/x/g, 'k')
    .replace(/ɬ/g, 'l')
    .replace(/(?<=[a-zɹː])(?=hˈʌndɹɪd)/g, ' ')
    .replace(/ z(?=[;:,.!?¡¿—…"«»“” ]|$)/g, 'z')
    .replace(/(?<=nˈaɪn)ti(?!ː)/g, 'di')
    .trim();
};

const kokoroChunk = async (eng, phonemes, voice, speed) => {
  const ids = [0];
  for (const char of phonemes) {
    const id = eng.vocab[char];
    if (id != null) ids.push(id);
  }
  ids.push(0);
  const n = Math.min(Math.max(ids.length - 2, 0), 509);
  const style = voice.slice(n * 256, n * 256 + 256);
  const { waveform } = await eng.session.run({
    input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, (x) => BigInt(x)), [1, ids.length]),
    style: new ort.Tensor('float32', style, [1, 256]),
    speed: new ort.Tensor('float32', Float32Array.of(speed), [1])
  });
  return Float32Array.from(waveform.data);
};

// Kokoro ile seslendir. Cümleler ayrı ayrı okunur (model bir seferde ~500 fonetik harf alır)
const synthesizeKokoro = async (options, onProgress) => {
  const eng = await loadKokoro(options.dir);
  const voice = blendVoices(
    loadKokoroVoice(options.dir, options.voice),
    options.blendVoice ? loadKokoroVoice(options.dir, options.blendVoice) : null,
    options.blend || 0
  );
  const chunks = chunkText(options.text.replace(/\s+/g, ' ').trim(), 220);
  if (!chunks.length) throw new Error('There is nothing to read.');
  const phonemes = [];
  for (const chunk of chunks) phonemes.push(await phonemizeEnglish(chunk));
  const sampleRate = 24000;

  const render = async (speed) => {
    const parts = [];
    for (let i = 0; i < phonemes.length; i++) {
      parts.push(trimSilence(await kokoroChunk(eng, phonemes[i], voice, speed), sampleRate));
      onProgress((i + 1) / phonemes.length);
    }
    return joinParts(parts, Math.round((0.2 / speed) * sampleRate));
  };
  let speed = options.speed || 1;
  let samples = await render(speed);
  // FIT TO TEXT: sığmadıysa SIĞAN EN YAVAŞ hızı ara (ikiye bölerek). Kokoro'da süre hızla düzgün değişmiyor:
  // bir noktadan sonra cümle arası duraklamayı atlayıp birden kısalıyor, o yüzden basit oran hesabı ıskalıyor.
  const fits = (wav) => wav.length / sampleRate <= options.fitTo;
  if (options.fitTo > 0 && !fits(samples)) {
    let lo = speed;
    let hi = Math.max(speed, options.maxSpeed || 1.6);
    let best = await render(hi);
    let bestSpeed = hi;
    if (fits(best)) {
      for (let i = 0; i < 3; i++) {
        const mid = (lo + hi) / 2;
        const wav = await render(mid);
        if (fits(wav)) {
          hi = mid;
          best = wav;
          bestSpeed = mid;
        } else {
          lo = mid;
        }
      }
    }
    samples = best;
    speed = bestSpeed;
  }
  return { samples: normalize(trimSilence(samples, sampleRate)), sampleRate, lang: 'en', speed };
};

// Parçaları aralarında kısa sessizlikle birleştir
const joinParts = (parts, gap) => {
  const out = new Float32Array(parts.reduce((sum, p) => sum + p.length, 0) + gap * Math.max(0, parts.length - 1));
  let offset = 0;
  parts.forEach((part, i) => {
    out.set(part, offset);
    offset += part.length + (i < parts.length - 1 ? gap : 0);
  });
  return out;
};

/*
  options: { dir, text, lang ('auto'|'tr'|'en'), voice ('F1'...), blendVoice, blend (0-1),
             speed (1 = normal), steps, seed, fitTo (saniye, isteğe bağlı), maxSpeed }
  Dönüş: { samples: Float32Array, sampleRate, lang, speed }
*/
const synthesize = async (options, onProgress = () => {}) => {
  const lang = options.lang && options.lang !== 'auto' ? options.lang : detectLanguage(options.text);
  // İngilizce + Kokoro sesi seçiliyse Kokoro; Türkçe satırlar Supertonic'in Türkçe sesiyle (trVoice) okunur
  if (isKokoroVoice(options.voice)) {
    if (lang === 'en') return synthesizeKokoro({ ...options, dir: options.kokoroDir }, onProgress);
    const tr = options.trVoice || {};
    options = { ...options, voice: tr.voice || 'F2', blendVoice: tr.blendVoice || null, blend: tr.blend || 0 };
  }
  const eng = await loadEngine(options.dir);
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
  const samples = normalize(trimSilence(joinParts(parts, Math.round((0.25 / speed) * sampleRate)), sampleRate));
  return { samples, sampleRate, lang, speed };
};

module.exports = { synthesize, cleanText, chunkText, detectLanguage, phonemizeEnglish, isKokoroVoice };

// utilityProcess olarak çalışıyorsak ana süreçten gelen işleri dinle
if (process.parentPort) {
  process.parentPort.on('message', async ({ data }) => {
    if (data.type === 'ping') {
      // paket testi: onnxruntime ve fonetik kütüphanesi bu kurulumda çalışıyor mu?
      try {
        const phonemes = await phonemizeEnglish('Hello');
        new ort.Tensor('float32', new Float32Array(1), [1]);
        process.parentPort.postMessage({ type: 'pong', ok: phonemes.length > 0 });
      } catch (error) {
        process.parentPort.postMessage({ type: 'pong', ok: false, message: error.message });
      }
      return;
    }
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
