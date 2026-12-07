// Ses: Web Audio kazancı ile ses seviyesi ve fade.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

/* ---------- AUDIO (ses seviyesi + fade) ---------- */

/*
  Her kaynağın <audio> elemanı Web Audio'daki bir "kazanç" (GainNode) düğümünden geçerek hoparlöre gider:
  audio -> gain -> hoparlör. gain 1 = %100, 2 = %200. Fade = kazancı zamanla 0'dan 1'e (ya da tersi) götürmek.
  (Normal audio.volume en fazla 1 olabildiği için %100'ün üstüne çıkmak bu yolla mümkün.)
*/
let audioCtx = null;
const getAudioCtx = () => {
  if (!audioCtx) audioCtx = new AudioContext();
  return audioCtx;
};

const connectAudio = (src) => {
  const ctx = getAudioCtx();
  const node = ctx.createMediaElementSource(src.audio);
  src.gain = ctx.createGain();
  node.connect(src.gain);
  src.gain.connect(ctx.destination);
};

// Ses kliplerinin varsayılan ayarları
const AUDIO_DEFAULTS = { volume: 100, fadeIn: 0, fadeOut: 0 };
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
