// Yazı efektleri: giriş/çıkış/sürekli efekt motoru ve önizleme katmanı.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

/* ---------- TEXT EFFECTS ---------- */

const EFFECTS_IN = [
  ['none', 'NONE'], ['depixelate', 'DEPIXELATE'], ['fade', 'FADE IN'], ['typewriter', 'TYPEWRITER'],
  ['slide-left', 'SLIDE FROM LEFT'], ['slide-right', 'SLIDE FROM RIGHT'], ['slide-up', 'SLIDE FROM BOTTOM'],
  ['slide-down', 'SLIDE FROM TOP'], ['pop', 'POP / ZOOM IN'], ['glitch', 'GLITCH IN'], ['scramble', 'SCRAMBLE (DECODE)'],
  ['dissolve', 'DISSOLVE (PIXELS)']
];
const EFFECTS_OUT = [
  ['none', 'NONE'], ['pixelate', 'PIXELATE OUT'], ['fade', 'FADE OUT'], ['untype', 'UNTYPE'],
  ['slide-left', 'SLIDE TO LEFT'], ['slide-right', 'SLIDE TO RIGHT'], ['slide-up', 'SLIDE UP'],
  ['slide-down', 'SLIDE DOWN'], ['shrink', 'SHRINK / ZOOM OUT'], ['glitch', 'GLITCH OUT'],
  ['dissolve', 'DISSOLVE (PIXELS)']
];
const EFFECTS_LOOP = [
  ['none', 'NONE'], ['shake', 'SHAKE'], ['blink', 'BLINK'], ['float', 'BOUNCE / FLOAT'], ['wave', 'WAVE'],
  ['rainbow', 'RAINBOW'], ['pulse', 'PIXEL PULSE'], ['glitch', 'GLITCH']
];

// Eski projelerdeki yazılarda efekt alanları yok: varsayılanları doldur
const EFFECT_DEFAULTS = {
  inEffect: 'none', inDur: 0.6, outEffect: 'none', outDur: 0.6, loopEffect: 'none',
  fxEase: 'smooth',   // giriş/çıkış hareket eğrisi
  loopSpeed: 1,       // sürekli efekt hızı (x)
  loopStrength: 100,  // sürekli efekt şiddeti (%)
  pixelSnap: true,    // hareket yazının piksel ızgarasına otursun (retro adımlı hareket)
  typeCursor: true    // daktilo efektinde imleç bloğu
};
const withEffectDefaults = (clip) => ({ ...EFFECT_DEFAULTS, ...clip });

// Her zaman aynı sonucu veren "rastgele" sayı (0-1): önizleme ve export aynı titremeyi görsün
const hash = (n) => {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInCubic = (t) => t * t * t;
const easeOutBack = (t) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2); // hafif "zıplama"
const easeOutBounce = (x) => {
  const n = 7.5625;
  const d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x - 1.5 / d) * (x - 1.5 / d) + 0.75;
  if (x < 2.5 / d) return n * (x - 2.25 / d) * (x - 2.25 / d) + 0.9375;
  return n * (x - 2.625 / d) * (x - 2.625 / d) + 0.984375;
};

// Giriş/çıkışın hareket eğrisi (p: 0 -> 1)
const EASINGS = {
  smooth: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2), // yavaş başla, hızlan, yavaş bitir
  linear: (p) => p,
  bounce: easeOutBounce, // sona gelince zıplayarak oturur
  stepped: (p) => Math.floor(p * 6) / 6 // retro: 6 kesik adım
};

const hslToHex = (h, s, l) => {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
};

// Giriş/çıkış süreleri klipten uzunsa ikisini orantılı kısalt
const getTransitionDurations = (clip) => {
  const len = clip.end - clip.start;
  let inDur = clip.inEffect && clip.inEffect !== 'none' ? clip.inDur : 0;
  let outDur = clip.outEffect && clip.outEffect !== 'none' ? clip.outDur : 0;
  if (inDur + outDur > len) {
    const k = len / (inDur + outDur);
    inDur *= k;
    outDur *= k;
  }
  return { inDur, outDur };
};

/*
  EFEKT MOTORU: yazının t anındaki "durumu".
  Önce sürekli efekt, sonra giriş, sonra çıkış bu durumu değiştirir.
  qIn: girişin ilerlemesi (0 = başlangıç, 1 = yerine oturdu), qOut: çıkışın ilerlemesi (0 = başladı, 1 = bitti).
  İkisi de seçilen hareket eğrisinden (easing) geçer.
*/
const computeTextState = (clip, t) => {
  const { inDur, outDur } = getTransitionDurations(clip);
  const pIn = inDur ? clamp((t - clip.start) / inDur, 0, 1) : 1;
  const pOut = outDur ? clamp((clip.end - t) / outDur, 0, 1) : 1;
  const curve = EASINGS[clip.fxEase] || EASINGS.smooth;
  const qIn = curve(pIn);
  const qOut = curve(1 - pOut);
  const local = t - clip.start;
  const lt = local * (clip.loopSpeed || 1); // hız ayarlı loop zamanı
  const k = (clip.loopStrength != null ? clip.loopStrength : 100) / 100; // loop şiddeti
  const W = project.width;
  const H = project.height;
  const S = clip.size;
  const st = {
    alpha: 1, pixelate: clip.pixelate, dx: 0, dy: 0, scale: 1, reveal: 1, scramble: 0,
    wave: null, waveAmp: 1, rainbow: null, color: clip.color, glitch: 0, dissolve: 1, cursor: false
  };

  // --- SÜREKLİ
  switch (clip.loopEffect) {
    case 'shake': {
      const step = Math.floor(lt * 20); // saniyede 20 kez yeni konum
      st.dx += (hash(clip.id * 7 + step) - 0.5) * S * 0.08 * k;
      st.dy += (hash(clip.id * 11 + step) - 0.5) * S * 0.08 * k;
      break;
    }
    case 'blink':
      if (lt % 1 > 0.6) st.alpha = 0; // 0.6 görünür, 0.4 kapalı (hıza göre)
      break;
    case 'float':
      st.dy += Math.sin(lt * Math.PI * 2 * 0.7) * S * 0.12 * k;
      break;
    case 'wave':
      st.wave = lt * Math.PI * 2 * 1.2;
      st.waveAmp = k;
      break;
    case 'rainbow':
      st.rainbow = (lt * 120) % 360; // her harf farklı renk, renkler kayar
      break;
    case 'pulse':
      st.pixelate = clamp(clip.pixelate + Math.sin(lt * Math.PI * 2 * 0.8) * 35 * k, 0, 100);
      break;
    case 'glitch':
      // ara ara kısa bozulma patlamaları
      if (hash(clip.id * 13 + Math.floor(lt * 10)) < 0.18) st.glitch = 0.8 * k;
      break;
    default:
  }

  // Kayma mesafeleri: yazı tam ekranın dışından gelsin / tam dışına çıksın
  const box = getTextBox(clip, getRes());
  const margin = S * 0.1;
  const off = {
    left: box.x + box.w + margin,
    right: W - box.x + margin,
    up: box.y + box.h + margin,
    down: H - box.y + margin
  };
  const slide = (dir, amount) => {
    if (dir === 'left') st.dx -= off.left * amount;
    if (dir === 'right') st.dx += off.right * amount;
    if (dir === 'up') st.dy -= off.up * amount;
    if (dir === 'down') st.dy += off.down * amount;
  };
  const flicker = (seed, amount) => {
    if (hash(seed) < amount * 0.6) st.alpha *= 0.25;
  };

  // --- GİRİŞ
  if (pIn < 1) {
    const rest = 1 - qIn; // girişin kalan kısmı
    switch (clip.inEffect) {
      case 'depixelate':
        st.pixelate = lerp(st.pixelate, 100, rest);
        st.alpha *= Math.min(1, pIn * 4);
        break;
      case 'fade': st.alpha *= qIn; break;
      case 'dissolve': st.dissolve = qIn; break;
      case 'typewriter':
        st.reveal = pIn; // harfler eşit aralıkla gelsin
        st.cursor = clip.typeCursor !== false;
        break;
      case 'slide-left': slide('left', rest); break;   // soldan gelir
      case 'slide-right': slide('right', rest); break;
      case 'slide-up': slide('down', rest); break;     // aşağıdan yukarı gelir
      case 'slide-down': slide('up', rest); break;     // yukarıdan aşağı gelir
      case 'pop':
        st.scale *= clip.fxEase === 'smooth' || !clip.fxEase ? Math.max(0, easeOutBack(pIn)) : qIn;
        st.alpha *= Math.min(1, pIn * 5);
        break;
      case 'glitch':
        st.glitch = Math.max(st.glitch, rest);
        flicker(clip.id * 17 + Math.floor(local * 24), rest);
        break;
      case 'scramble': st.scramble = rest; break;
      default:
    }
  }

  // --- ÇIKIŞ
  if (pOut < 1) {
    switch (clip.outEffect) {
      case 'pixelate':
        st.pixelate = lerp(st.pixelate, 100, qOut);
        st.alpha *= Math.min(1, pOut * 4);
        break;
      case 'fade': st.alpha *= 1 - qOut; break;
      case 'dissolve': st.dissolve = Math.min(st.dissolve, 1 - qOut); break;
      case 'untype':
        st.reveal *= pOut;
        st.cursor = clip.typeCursor !== false;
        break;
      case 'slide-left': slide('left', qOut); break;
      case 'slide-right': slide('right', qOut); break;
      case 'slide-up': slide('up', qOut); break;
      case 'slide-down': slide('down', qOut); break;
      case 'shrink': st.scale *= 1 - qOut; break;
      case 'glitch':
        st.glitch = Math.max(st.glitch, qOut);
        flicker(clip.id * 19 + Math.floor(local * 24), qOut);
        break;
      default:
    }
  }
  return st;
};

const SCRAMBLE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&@*?!<>/';

// Daktilo / silme / karıştırma için harf listesi (null = gizli)
const buildChars = (clip, st, t) => {
  const letters = Array.from(clip.text);
  const countable = letters.filter((ch) => ch !== '\n').length;
  const shown = Math.ceil(countable * st.reveal - 1e-9);
  const progress = 1 - st.scramble; // çözülme ilerlemesi
  const step = Math.floor(t * 15); // karışık harfler saniyede 15 kez değişsin
  let n = 0;
  return letters.map((ch, i) => {
    if (ch === '\n') return ch;
    n++;
    if (n > shown) return null;
    // harfler soldan sağa ama biraz rastgele sırayla çözülür
    const order = ((n - 1) / Math.max(1, countable)) * 0.7 + hash(clip.id * 53 + n) * 0.3;
    if (st.scramble > 0 && ch !== ' ' && progress <= order) {
      return SCRAMBLE_CHARS[Math.floor(hash(clip.id * 31 + i * 7 + step) * SCRAMBLE_CHARS.length)];
    }
    return ch;
  });
};

// Efektli sprite'lar için küçük önbellek (aynı görünüm tekrar tekrar çizilmesin)
const spriteCache = new Map();
const getEffectSprite = (style) => {
  if (style.wave != null) {
    return renderTextSprite(style); // dalga her karede farklı: önbelleğe alma
  }
  const key = JSON.stringify([style.text, style.boxW, style.font, style.weight, style.size, style.pixelate, style.sharp,
    style.color, style.outline, style.outlineW, style.chars, style.colors, style.cursor]);
  if (!spriteCache.has(key)) {
    if (spriteCache.size > 400) spriteCache.clear();
    spriteCache.set(key, renderTextSprite(style));
  }
  return spriteCache.get(key);
};

// DISSOLVE: büyük piksellerin bir kısmını rastgele gizle (amount = görünen oran)
const dissolveSprite = (sprite, amount, seed) => {
  const c = document.createElement('canvas');
  c.width = sprite.width;
  c.height = sprite.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(sprite, 0, 0);
  const image = ctx.getImageData(0, 0, c.width, c.height);
  const d = image.data;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      if (hash(x * 127.1 + y * 311.7 + seed * 74.7) > amount) {
        d[(y * c.width + x) * 4 + 3] = 0;
      }
    }
  }
  ctx.putImageData(image, 0, 0);
  c.pixel = sprite.pixel;
  return c;
};

// Glitch için kırmızı ve camgöbeği boyanmış kopyalar
const tintCache = new WeakMap();
const getTinted = (sprite) => {
  if (!tintCache.has(sprite)) {
    const make = (color) => {
      const c = document.createElement('canvas');
      c.width = sprite.width;
      c.height = sprite.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(sprite, 0, 0);
      ctx.globalCompositeOperation = 'source-in'; // sadece yazının olduğu yerleri boya
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, c.width, c.height);
      return c;
    };
    tintCache.set(sprite, { red: make('#ff0040'), cyan: make('#00e5ff') });
  }
  return tintCache.get(sprite);
};

/*
  GLITCH: dijital bozulma
  - RGB split: kırmızı ve camgöbeği kopyalar iki yana kayar
  - dilimler: yazı yatay şeritlere bölünür, bazıları yana kayar
  - dikey sarsıntı + "bozuk veri" blokları
*/
const GLITCH_COLORS = ['#ff0040', '#00e5ff', '#ffffff', '#fffb00'];
const drawGlitch = (ctx, sprite, x, y, w, h, amount, seed, px) => {
  const shift = Math.max(px, w * 0.035) * amount;
  const jitter = (hash(seed * 1.3) - 0.5) * h * 0.15 * amount;
  const { red, cyan } = getTinted(sprite);
  const alpha = ctx.globalAlpha;

  ctx.globalAlpha = alpha * 0.85;
  ctx.drawImage(red, x - shift, y + jitter, w, h);
  ctx.drawImage(cyan, x + shift, y - jitter, w, h);
  ctx.globalAlpha = alpha;

  const slices = 8;
  const sh = sprite.height / slices;
  for (let i = 0; i < slices; i++) {
    const offset = hash(seed + i * 3.1) > 0.5 ? (hash(seed + i * 5.7) - 0.5) * shift * 8 : 0;
    ctx.drawImage(sprite, 0, i * sh, sprite.width, sh, x + offset, y + (i * h) / slices, w, h / slices);
  }

  // bozuk veri blokları (piksel ızgarasına oturan renkli dikdörtgenler)
  const blocks = Math.round(5 * amount);
  ctx.globalAlpha = alpha * 0.7;
  for (let i = 0; i < blocks; i++) {
    const bw = Math.max(px, Math.round((w * (0.05 + hash(seed + i * 9.1) * 0.2)) / px) * px);
    const bh = Math.max(px, Math.round((h * (0.06 + hash(seed + i * 4.3) * 0.12)) / px) * px);
    const bx = x + Math.round(((hash(seed + i * 2.9) * 1.2 - 0.1) * w) / px) * px;
    const by = y + Math.round(((hash(seed + i * 6.7) * 1.1 - 0.05) * h) / px) * px;
    ctx.fillStyle = GLITCH_COLORS[Math.floor(hash(seed + i * 8.3) * GLITCH_COLORS.length)];
    ctx.fillRect(bx, by, bw, bh);
  }
  ctx.globalAlpha = alpha;
};

// Bir yazıyı t anındaki efektleriyle verilen canvas'a çiz (önizleme ve export aynı fonksiyonu kullanır)
const drawTextClip = (ctx, clip, t) => {
  const st = computeTextState(clip, t);
  if (st.alpha <= 0.01 || st.scale <= 0.01 || st.dissolve <= 0) {
    return;
  }

  // Büyüyüp küçülürken resmi esnetmek yerine o boyutta YENİDEN çiz: pikseller hep kare ve eşit kalsın
  const style = {
    ...clip,
    size: st.scale !== 1 ? Math.max(4, Math.round(clip.size * st.scale)) : clip.size,
    // kutu da yazıyla aynı oranda büyüyüp küçülsün: satırlar animasyon boyunca aynı yerden kırılsın
    boxW: clip.boxW > 0 && st.scale !== 1 ? clip.boxW * st.scale : clip.boxW,
    pixelate: Math.round(st.pixelate),
    color: st.color
  };
  style.chars = st.reveal < 1 || st.scramble > 0 ? buildChars(clip, st, t) : null;
  style.wave = st.wave;
  style.waveAmp = st.waveAmp;
  style.cursor = st.cursor;
  if (st.rainbow != null) {
    const hue0 = Math.round(st.rainbow / 10) * 10;
    style.colors = Array.from(clip.text).map((ch, i) => hslToHex((hue0 + i * 30) % 360, 0.95, 0.6));
  } else if (clip.karaoke && clip.words) {
    style.colors = karaokeColors(clip, t); // söylenen kelimeler vurgu renginde
  }

  const changed = style.chars || style.wave != null || style.colors || style.cursor ||
    style.size !== clip.size || style.pixelate !== clip.pixelate || style.color !== clip.color;
  let sprite = changed ? getEffectSprite(style) : getSprite(clip);
  if (st.dissolve < 1) {
    sprite = dissolveSprite(sprite, st.dissolve, clip.id);
  }

  const px = sprite.pixel;
  const w = sprite.width * px;
  const h = sprite.height * px;
  // retro adımlı hareket: kayma miktarı yazının piksel ızgarasına yuvarlanır
  let { dx, dy } = st;
  if (clip.pixelSnap !== false) {
    dx = Math.round(dx / px) * px;
    dy = Math.round(dy / px) * px;
  }
  const x = Math.round(clip.x * project.width - w / 2 + dx);
  const y = Math.round(clip.y * project.height - h / 2 + dy);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = st.alpha;
  if (st.glitch > 0) {
    drawGlitch(ctx, sprite, x, y, w, h, st.glitch, clip.id * 23 + Math.floor((t - clip.start) * 24), px);
  } else {
    ctx.drawImage(sprite, x, y, w, h);
  }
  ctx.restore();
};

const getActiveClips = () => {
  const t = timeline.time;
  return textClips.filter((clip) => t >= clip.start && t < clip.end);
};

// Proje çerçevesini (#frame) önizleme alanına en-boy oranını koruyarak sığdır.
// Videolar ve yazı katmanı (#overlay) bu çerçevenin içinde.
const layoutOverlay = () => {
  const stage = document.querySelector('#stage');
  const frame = document.querySelector('#frame');
  const overlay = document.querySelector('#overlay');
  if (!isReady()) {
    overlay.hidden = true;
    return false;
  }
  overlay.hidden = false;

  const scale = Math.min(stage.clientWidth / project.width, stage.clientHeight / project.height);
  const w = project.width * scale;
  const h = project.height * scale;
  frame.style.width = w + 'px';
  frame.style.height = h + 'px';
  frame.style.left = (stage.clientWidth - w) / 2 + 'px';
  frame.style.top = (stage.clientHeight - h) / 2 + 'px';

  // canvas'ın iç çözünürlüğü = proje çözünürlüğü
  if (overlay.width !== project.width || overlay.height !== project.height) {
    overlay.width = project.width;
    overlay.height = project.height;
  }
  return true;
};

// Ekrandaki 1 CSS pikseli, videoda kaç piksel ediyor
const getPxRatio = () => {
  const overlay = document.querySelector('#overlay');
  return overlay.width / overlay.clientWidth;
};

const HANDLE_SIZE = 10; // köşe tutamaçları (ekran pikseli)

// Seçili yazının çerçevesi ve 4 köşe tutamacının yeri (video pikseli)
const getFrame = (clip) => {
  const res = getRes();
  const box = getTextBox(clip, res);
  const pad = 4 * getPxRatio();
  // yazı kutusu genişliği ayarlıysa çerçeve kutuyu gösterir (yazı kutudan dar olsa bile)
  const boxW = clip.boxW > 0 ? (clip.boxW / 100) * res.videoWidth : 0;
  const w = Math.max(box.w, boxW);
  const x = clip.x * res.videoWidth - w / 2;
  const frame = { x: x - pad, y: box.y - pad, w: w + pad * 2, h: box.h + pad * 2 };
  frame.corners = {
    tl: [frame.x, frame.y],
    tr: [frame.x + frame.w, frame.y],
    bl: [frame.x, frame.y + frame.h],
    br: [frame.x + frame.w, frame.y + frame.h]
  };
  // sağ ve sol kenarın ortası: kutu genişliği tutamaçları (yazı alt satıra geçer)
  frame.sides = {
    l: [frame.x, frame.y + frame.h / 2],
    r: [frame.x + frame.w, frame.y + frame.h / 2]
  };
  return frame;
};

const drawOverlay = () => {
  if (layoutOverlay()) {
    const video = getRes();
    const overlay = document.querySelector('#overlay');
    const ctx = overlay.getContext('2d');
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    ctx.imageSmoothingEnabled = false; // büyütürken bulanıklaştırma -> kare pikseller

    // seçili video/fotoğraf klibinin kadrajı: kesikli çerçeve (sürükleyince nereye gittiği görünsün)
    const visual = mediaClips.find((c) => c.id === selectedId && VISUAL_TYPES.includes(c.type) &&
      timeline.time >= c.start && timeline.time < c.end);
    const src = visual && getSource(visual.sourceId);
    if (src && src.width) {
      const f = frameProps(visual);
      const W = overlay.width;
      const H = overlay.height;
      const fit = Math.min(W / src.width, H / src.height) * (f.tZoom / 100);
      const px = getPxRatio();
      ctx.save();
      ctx.translate(W / 2 + (f.tX / 100) * W, H / 2 + (f.tY / 100) * H);
      ctx.rotate((f.tRot * Math.PI) / 180);
      ctx.setLineDash([8 * px, 6 * px]);
      ctx.lineWidth = 2 * px;
      ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent');
      ctx.strokeRect((-src.width * fit) / 2, (-src.height * fit) / 2, src.width * fit, src.height * fit);
      ctx.restore();
    }

    getActiveClips().forEach((clip) => {
      drawTextClip(ctx, clip, timeline.time);

      if (clip.id === selectedId) {
        // seçili yazının etrafına kesikli çerçeve + köşe tutamaçları (sadece önizlemede)
        const px = getPxRatio();
        const accent2 = getComputedStyle(document.documentElement).getPropertyValue('--accent2');
        const frame = getFrame(clip);
        ctx.setLineDash([6 * px, 4 * px]);
        ctx.lineWidth = 2 * px;
        ctx.strokeStyle = accent2;
        ctx.strokeRect(frame.x, frame.y, frame.w, frame.h);
        ctx.setLineDash([]);

        const hs = HANDLE_SIZE * px;
        Object.values(frame.corners).forEach(([cx, cy]) => {
          ctx.fillStyle = '#000000';
          ctx.fillRect(cx - hs / 2 - px, cy - hs / 2 - px, hs + 2 * px, hs + 2 * px);
          ctx.fillStyle = accent2;
          ctx.fillRect(cx - hs / 2 + px, cy - hs / 2 + px, hs - 2 * px, hs - 2 * px);
        });
        // kenar tutamaçları: dik dikdörtgen (genişlik)
        Object.values(frame.sides).forEach(([cx, cy]) => {
          const sw = hs * 0.6;
          const sh = hs * 1.8;
          ctx.fillStyle = '#000000';
          ctx.fillRect(cx - sw / 2 - px, cy - sh / 2 - px, sw + 2 * px, sh + 2 * px);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(cx - sw / 2 + px, cy - sh / 2 + px, sw - 2 * px, sh - 2 * px);
        });
      }
    });
  }
  requestAnimationFrame(drawOverlay);
};
