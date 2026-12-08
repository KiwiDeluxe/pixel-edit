// Ses: Web Audio kazancı ile ses seviyesi ve fade.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

/* ---------- AUDIO (ses seviyesi + fade) ---------- */

/*
  Her kaynağın <audio> elemanı Web Audio'daki bir "kazanç" (GainNode) düğümünden geçerek hoparlöre gider:
  audio -> gain -> hoparlör. gain 1 = %100, 2 = %200. Fade = kazancı zamanla 0'dan 1'e (ya da tersi) götürmek.
  (Normal audio.volume en fazla 1 olabildiği için %100'ün üstüne çıkmak bu yolla mümkün.)
*/
let audioCtx = null;
let crusherReady = null; // 8-bit efekt modülü yüklenince dolan Promise
const getAudioCtx = () => {
  if (!audioCtx) {
    audioCtx = new AudioContext();
    crusherReady = audioCtx.audioWorklet.addModule('js/crusher-worklet.js').then(() => true, () => false);
  }
  return audioCtx;
};

/*
  Zincir: audio -> crusher (8-bit efekt) -> gain (ses seviyesi/fade) -> hoparlör.
  Efekt modülü birkaç milisaniyede yüklenir; o zamana kadar crusher atlanır, yüklenince araya takılır.
*/
const connectAudio = (src) => {
  const ctx = getAudioCtx();
  const node = ctx.createMediaElementSource(src.audio);
  src.gain = ctx.createGain();
  node.connect(src.gain);
  src.gain.connect(ctx.destination);
  crusherReady.then((ok) => {
    if (!ok || !src.gain) return;
    src.crusher = new AudioWorkletNode(ctx, 'pixel-crusher');
    node.disconnect();
    node.connect(src.crusher);
    src.crusher.connect(src.gain);
  });
};

// Ses kliplerinin varsayılan ayarları. crush = 8-bit efekt (bits: ses basamağı, rate: örnek hızı Hz, mix: %)
const CRUSH_DEFAULTS = { crush: false, crushAmount: 0, crushBits: 6, crushRate: 8000, crushMix: 100 };

// PIXELATE SOUND: tek slider (0-100) -> bit ve örnek hızı. Yazıdaki pikselize gibi: arttıkça daha "pikselli" ses
// 0 = temiz, 100 = 3 bit + 2 kHz (çok cızırtılı, eski oyun)
const crushFromAmount = (amount) => ({
  crush: amount > 0,
  crushAmount: amount,
  crushBits: Math.round(16 - (13 * amount) / 100),
  crushRate: Math.round((22000 * Math.pow(2000 / 22000, amount / 100)) / 100) * 100,
  crushMix: 100
});
// bit sayısından geriye: hazır ayarlar ve Bits slider'ı da tek slider'ı güncel tutsun
const amountFromBits = (bits) => clamp(Math.round(((16 - bits) / 13) * 100), 0, 100);
const AUDIO_DEFAULTS = { volume: 100, fadeIn: 0, fadeOut: 0, ...CRUSH_DEFAULTS };

// Hazır 8-bit ayarları (inspector'daki düğmeler)
const CRUSH_PRESETS = {
  lofi: { label: 'LO-FI', crushBits: 8, crushRate: 16000, crushMix: 100 },
  console: { label: '8-BIT', crushBits: 6, crushRate: 8000, crushMix: 100 },
  handheld: { label: 'HANDHELD', crushBits: 4, crushRate: 5500, crushMix: 100 },
  crunch: { label: 'CRUNCH', crushBits: 3, crushRate: 3000, crushMix: 100 }
};

// Kaynağın efekt düğümünü o an çalan klibin ayarına getir (klip yoksa efekt kapalı)
const applyCrush = (src, clip) => {
  if (!src.crusher) return;
  const p = audioProps(clip || {});
  const on = !!clip && p.crush;
  const params = src.crusher.parameters;
  params.get('mix').value = on ? p.crushMix / 100 : 0;
  params.get('bits').value = p.crushBits;
  params.get('rate').value = p.crushRate;
};
const audioProps = (clip) => ({ ...AUDIO_DEFAULTS, ...clip });

// t anında bir ses klibinin kazancı (ses seviyesi x fade)
const gainAt = (clip, t) => {
  const { volume, fadeIn, fadeOut } = audioProps(clip);
  const len = clip.end - clip.start;
  const local = t - clip.start;
  let gain = volume / 100;
  if (fadeIn > 0 && local < fadeIn) gain *= clamp(local / fadeIn, 0, 1);
  if (fadeOut > 0 && local > len - fadeOut) gain *= clamp((len - local) / fadeOut, 0, 1);
  return Math.max(0, gain);
};
