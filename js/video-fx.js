// VIDEO FX: videonun kendisine retro efektler. AYNI kod hem önizlemede (tarayıcı) hem export'ta (Node) çalışır,
// böylece önizlemede gördüğün export'ta birebir çıkar. Klasik script olarak yüklenince global "VideoFX" olur,
// Node'da require ile alınır.
/*
  Sıra: 1. PIXELATE (kare bloklar)  2. PALETTE (+ DITHER)  3. VHS  4. CRT
  Bütün boyutlar "proje pikseli" cinsinden tanımlı: önizleme küçük çözünürlükte çizse bile görüntü aynı oranda olur.
  Rastgelelik hash() ile: aynı an = aynı gürültü (önizleme = export).
*/
const VideoFX = (() => {
  const DEFAULTS = {
    fxPixelate: 0, fxPalette: 'none', fxDither: 50, fxCrt: 0, fxVhs: 0,
    // GEÇİŞLER: klibin başında (in) ve sonunda (out), süre saniye
    transIn: 'none', transInDur: 0.6, transOut: 'none', transOutDur: 0.6
  };
  const TRANSITIONS = { none: 'NONE', fade: 'FADE', pixel: 'PIXEL', dissolve: 'DISSOLVE', wipe: 'WIPE' };

  // Retro renk paletleri
  const hex = (list) => list.map((h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]);
  const PALETTES = {
    gameboy: { label: 'GAME BOY', colors: hex(['0f380f', '306230', '8bac0f', '9bbc0f']) },
    pico8: {
      label: 'PICO-8',
      colors: hex(['000000', '1d2b53', '7e2553', '008751', 'ab5236', '5f574f', 'c2c3c7', 'fff1e8',
        'ff004d', 'ffa300', 'ffec27', '00e436', '29adff', '83769c', 'ff77a8', 'ffccaa'])
    },
    nes: {
      label: 'NES',
      colors: hex(['000000', 'fcfcfc', 'bcbcbc', '7c7c7c', 'a80020', 'f83800', 'fca044', 'f8b800', '00b800',
        '58d854', '0058f8', '3cbcfc', '6844fc', 'd800cc', 'f878f8', '503000', '005800', '004058'])
    },
    cga: { label: 'CGA', colors: hex(['000000', '55ffff', 'ff55ff', 'ffffff']) },
    vapor: { label: 'VAPOR', colors: hex(['1a1033', '4b1d6b', 'b8336a', 'ff71ce', '01cdfe', '05ffa1', 'fffb96', 'f6f6f6']) },
    sepia: { label: 'SEPIA', colors: hex(['2b1d0e', '5e4227', '967252', 'c9a77c', 'f2e3c6']) },
    mono: { label: '1-BIT', colors: hex(['000000', 'ffffff']) }
  };

  const hasTransition = (fx) => !!fx && ((fx.transIn && fx.transIn !== 'none') || (fx.transOut && fx.transOut !== 'none'));
  const isVisual = (fx) =>
    !!fx && (fx.fxPixelate > 0 || (fx.fxPalette && fx.fxPalette !== 'none' && PALETTES[fx.fxPalette]) || fx.fxCrt > 0 ||
      fx.fxVhs > 0 || (fx.fxFade != null && fx.fxFade < 1) || !!fx.fxMask);
  // klipte herhangi bir efekt ya da geçiş var mı (export'ta kare kare işlenecek mi)
  const isActive = (fx) => isVisual(fx) || hasTransition(fx);

  /*
    Klibin içindeki "local" saniyede (len = klip uzunluğu) geçişlerin etkisini hesapla.
    Dönüş: geçişleri çözülmüş efekt ayarı (fxFade: parlaklık 0-1, fxMask: { type, p } blok maskesi).
    p = geçişin ilerlemesi: 0 = tamamen gizli, 1 = tamamen görünür
  */
  const resolve = (fx, local, len) => {
    const out = { ...fx, transIn: 'none', transOut: 'none', fxFade: 1, fxMask: null };
    const step = (type, dur, u) => {
      if (!type || type === 'none' || !(dur > 0) || u >= dur) return;
      const p = Math.max(0, Math.min(1, u / dur));
      if (type === 'fade') out.fxFade *= p * p * (3 - 2 * p); // yumuşak
      if (type === 'pixel') {
        out.fxPixelate = Math.max(out.fxPixelate || 0, Math.round((1 - p) * 100));
        if (p < 0.25) out.fxFade *= p / 0.25; // en sonda kararır
      }
      if (type === 'dissolve' || type === 'wipe') {
        if (!out.fxMask || p < out.fxMask.p) out.fxMask = { type, p };
      }
    };
    step(fx.transIn, fx.transInDur, local);
    step(fx.transOut, fx.transOutDur, len - local);
    if (out.fxFade >= 1) out.fxFade = null;
    return out;
  };

  // klibin efekt alanlarını ayıkla (export'a giden)
  const pick = (clip) => Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, clip[k] == null ? DEFAULTS[k] : clip[k]]));

  // 0-100 -> blok boyu (proje pikseli). Üstel: 1 -> ~2px, 100 -> kısa kenarın 1/12'si (720p'de 60px)
  const blockSize = (amount, shortSide) => (amount > 0 ? 2 * Math.pow(shortSide / 24, amount / 100) : 0);

  // Deterministik rastgele sayı [0, 1)
  const hash = (x, y, z) => {
    let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };

  // 4x4 Bayer matrisi (sıralı dithering: piksel-sanat gölgelendirmesi)
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  // Her palet için 32x32x32 hazır tablo: renk -> en yakın palet rengi (hızlı olsun diye)
  const luts = new Map();
  const getLut = (name) => {
    if (luts.has(name)) return luts.get(name);
    const colors = PALETTES[name].colors;
    const lut = new Uint8Array(32768);
    for (let r = 0; r < 32; r++) {
      for (let g = 0; g < 32; g++) {
        for (let b = 0; b < 32; b++) {
          const R = r * 8 + 4;
          const G = g * 8 + 4;
          const B = b * 8 + 4;
          let best = 0;
          let bestD = Infinity;
          colors.forEach(([pr, pg, pb], i) => {
            // insan gözüne göre ağırlıklı uzaklık (yeşile daha duyarlıyız)
            const d = 2 * (R - pr) ** 2 + 4 * (G - pg) ** 2 + 3 * (B - pb) ** 2;
            if (d < bestD) {
              bestD = d;
              best = i;
            }
          });
          lut[(r << 10) | (g << 5) | b] = best;
        }
      }
    }
    luts.set(name, lut);
    return lut;
  };

  const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

  // her x için proje pikseli numarası (mask verilirse & mask): piksel başına bölme yapmamak için
  const projectIndex = (w, s, mask) => {
    const out = new Int32Array(w);
    for (let x = 0; x < w; x++) out[x] = mask ? Math.floor(x / s) & mask : Math.floor(x / s);
    return out;
  };

  // CRT köşe karartması: boyut + güç başına bir kez hesaplanıp saklanır
  const vignettes = new Map();
  const getVignette = (w, h, c) => {
    const key = `${w}x${h}x${c}`;
    if (vignettes.has(key)) return vignettes.get(key);
    const map = new Float32Array(w * h);
    const cx = w / 2;
    const cy = h / 2;
    const maxD = Math.sqrt(cx * cx + cy * cy);
    for (let y = 0; y < h; y++) {
      const dy = (y - cy) / maxD;
      for (let x = 0; x < w; x++) {
        const dx = (x - cx) / maxD;
        map[y * w + x] = 1 - c * 0.65 * Math.pow(dx * dx + dy * dy, 1.25);
      }
    }
    if (vignettes.size > 6) vignettes.clear();
    vignettes.set(key, map);
    return map;
  };

  // Bir rengi palete indir. ditherValue: -0.5..0.5 (Bayer'den), spread: ne kadar karışsın
  const quantize = (lut, colors, r, g, b, offset) => {
    const R = clamp255(r + offset) >> 3;
    const G = clamp255(g + offset) >> 3;
    const B = clamp255(b + offset) >> 3;
    return colors[lut[(R << 10) | (G << 5) | B]];
  };

  /*
    data: RGBA piksel dizisi (Uint8ClampedArray / Buffer), w x h boyutunda. Yerinde değiştirilir.
    ctx: { projectWidth, projectHeight, time (timeline saniyesi) }
  */
  const apply = (data, w, h, fx, ctx) => {
    if (!isVisual(fx)) return data;
    const s = w / ctx.projectWidth; // bu çözünürlükte 1 proje pikseli kaç piksel
    const shortSide = Math.min(ctx.projectWidth, ctx.projectHeight);
    const palette = fx.fxPalette && fx.fxPalette !== 'none' ? PALETTES[fx.fxPalette] : null;
    const lut = palette ? getLut(fx.fxPalette) : null;
    const spread = ((fx.fxDither == null ? 50 : fx.fxDither) / 100) * 96;
    const block = blockSize(fx.fxPixelate, shortSide) * s;

    // 1-2. PIXELATE + PALETTE
    if (block >= 1.5) {
      // her blok: içindeki renklerin ortalaması, palet varsa blok başına bir Bayer değeriyle palete indirilir
      const cols = Math.ceil(w / block);
      const rows = Math.ceil(h / block);
      for (let by = 0; by < rows; by++) {
        const y0 = Math.floor(by * block);
        const y1 = Math.min(h, Math.floor((by + 1) * block));
        for (let bx = 0; bx < cols; bx++) {
          const x0 = Math.floor(bx * block);
          const x1 = Math.min(w, Math.floor((bx + 1) * block));
          if (x1 <= x0 || y1 <= y0) continue;
          let r = 0;
          let g = 0;
          let b = 0;
          let n = 0;
          // büyük bloklarda her pikseli toplamaya gerek yok: en fazla ~8x8 örnek
          const stepX = Math.max(1, Math.floor((x1 - x0) / 8));
          const stepY = Math.max(1, Math.floor((y1 - y0) / 8));
          for (let y = y0; y < y1; y += stepY) {
            for (let x = x0; x < x1; x += stepX) {
              const i = (y * w + x) * 4;
              r += data[i];
              g += data[i + 1];
              b += data[i + 2];
              n++;
            }
          }
          r /= n;
          g /= n;
          b /= n;
          if (palette) {
            const offset = (BAYER[(by & 3) * 4 + (bx & 3)] / 16 - 0.5 + 1 / 32) * spread;
            [r, g, b] = quantize(lut, palette.colors, r, g, b, offset);
          }
          for (let y = y0; y < y1; y++) {
            for (let x = x0; x < x1; x++) {
              const i = (y * w + x) * 4;
              data[i] = r;
              data[i + 1] = g;
              data[i + 2] = b;
            }
          }
        }
      }
    } else if (palette) {
      // pikselize yok: her proje pikseli ayrı palete iner (dithering proje pikseli ızgarasında)
      const colors = palette.colors;
      const pxMod = projectIndex(w, s, 3);
      const offsets = new Float32Array(16);
      for (let k = 0; k < 16; k++) offsets[k] = (BAYER[k] / 16 - 0.5 + 1 / 32) * spread;
      for (let y = 0; y < h; y++) {
        const row = (Math.floor(y / s) & 3) * 4;
        let i = y * w * 4;
        for (let x = 0; x < w; x++, i += 4) {
          const o = offsets[row + pxMod[x]];
          const R = clamp255(data[i] + o) >> 3;
          const G = clamp255(data[i + 1] + o) >> 3;
          const B = clamp255(data[i + 2] + o) >> 3;
          const c = colors[lut[(R << 10) | (G << 5) | B]];
          data[i] = c[0];
          data[i + 1] = c[1];
          data[i + 2] = c[2];
        }
      }
    }

    // 3. VHS: satır kaymaları, renk taşması, karıncalanma, aşağı kayan bozuk şerit, solgun renk
    if (fx.fxVhs > 0) {
      const v = fx.fxVhs / 100;
      const frame = Math.floor(ctx.time * 24); // gürültü saniyede 24 kez değişir (bant hissi)
      const pxOf = projectIndex(w, s, 0);
      const projW = Math.ceil(w / s) + 1;
      const noise = new Float32Array(projW);
      const bandNoise = new Float32Array(Math.ceil(projW / 3) + 1);
      const rowCopy = new Uint8ClampedArray(w * 4);
      const bandY = (((ctx.time * 0.18) % 1.3) - 0.15) * h; // yavaşça aşağı kayan bozuk şerit
      const bandH = 0.05 * h;
      const bleed = Math.round(3 * v * s);
      const fade = 0.25 * v;
      for (let y = 0; y < h; y++) {
        const py = Math.floor(y / s);
        const group = Math.floor(py / 6);
        let shift = Math.sin(py * 0.05 + ctx.time * 3) * 1.5 * v * s; // hafif dalgalanma
        if (hash(group, frame, 11) > 1 - 0.12 * v) shift += (hash(group, frame, 29) - 0.5) * 50 * v * s; // takılma
        shift = Math.round(shift);
        // bu proje satırının karıncalanması (satır başına bir tohumdan hızlı üretilir)
        let seed = (hash(py, frame, 3) * 4294967296) >>> 0 || 1;
        for (let k = 0; k < projW; k++) {
          seed ^= seed << 13;
          seed ^= seed >>> 17;
          seed ^= seed << 5;
          noise[k] = ((seed >>> 0) / 4294967296 - 0.5) * 50 * v;
        }
        const inBand = y > bandY && y < bandY + bandH;
        if (inBand) {
          for (let k = 0; k < bandNoise.length; k++) bandNoise[k] = (hash(k, py, frame + 5) - 0.3) * 90 * v;
        }
        const rowStart = y * w * 4;
        rowCopy.set(data.subarray(rowStart, rowStart + w * 4));
        for (let x = 0; x < w; x++) {
          let sx = x - shift;
          if (sx < 0) sx = 0;
          else if (sx >= w) sx = w - 1;
          const j = sx * 4;
          const jr = (sx - bleed < 0 ? 0 : sx - bleed) * 4; // kırmızı biraz sağa taşar
          let r = rowCopy[jr];
          let g = rowCopy[j + 1];
          let b = rowCopy[j + 2];
          // solgunluk + siyahlar biraz açık (eski bant)
          const lum = 0.3 * r + 0.59 * g + 0.11 * b;
          const px = pxOf[x];
          const add = noise[px] + (inBand ? bandNoise[(px / 3) | 0] : 0);
          r += (lum - r) * fade + 14 * v + add;
          g += (lum - g) * fade + 10 * v + add;
          b += (lum - b) * fade + 18 * v + add;
          const i = rowStart + x * 4;
          data[i] = r;
          data[i + 1] = g;
          data[i + 2] = b;
        }
      }
    }

    // 4. CRT: RGB kayması, tarama çizgileri (3 proje pikselinde bir koyu satır), köşeler karanlık
    if (fx.fxCrt > 0) {
      const c = fx.fxCrt / 100;
      const shift = Math.round(2.5 * c * s);
      const vignette = getVignette(w, h, c);
      const rowCopy = new Uint8ClampedArray(w * 4);
      const dark = 1 - 0.55 * c;
      const light = 1 + 0.12 * c;
      for (let y = 0; y < h; y++) {
        const scan = Math.floor(y / s) % 3 === 2 ? dark : light;
        const rowStart = y * w * 4;
        rowCopy.set(data.subarray(rowStart, rowStart + w * 4));
        for (let x = 0; x < w; x++) {
          const k = scan * vignette[y * w + x];
          const xr = x - shift < 0 ? 0 : x - shift;
          const xb = x + shift >= w ? w - 1 : x + shift;
          const i = rowStart + x * 4;
          data[i] = rowCopy[xr * 4] * k;
          data[i + 1] = rowCopy[x * 4 + 1] * k;
          data[i + 2] = rowCopy[xb * 4 + 2] * k;
        }
      }
    }
    // 5. GEÇİŞ: kararma ve pikselli blok maskesi (8 proje pikseli bloklar)
    if (fx.fxFade != null && fx.fxFade < 1) {
      const k = Math.max(0, fx.fxFade);
      for (let i = 0; i < data.length; i += 4) {
        data[i] *= k;
        data[i + 1] *= k;
        data[i + 2] *= k;
      }
    }
    if (fx.fxMask) {
      const { type, p } = fx.fxMask;
      const block = 8 * s;
      const cols = Math.ceil(w / block);
      const rows = Math.ceil(h / block);
      for (let by = 0; by < rows; by++) {
        for (let bx = 0; bx < cols; bx++) {
          // dissolve: her bloğun rastgele sırası; wipe: soldan sağa basamaklı çapraz
          const order = type === 'dissolve' ? hash(bx, by, 7) : (bx + by * 0.5) / (cols + rows * 0.5);
          if (order < p) continue; // görünür
          const y0 = Math.floor(by * block);
          const y1 = Math.min(h, Math.floor((by + 1) * block));
          const x0 = Math.floor(bx * block);
          const x1 = Math.min(w, Math.floor((bx + 1) * block));
          for (let y = y0; y < y1; y++) {
            for (let x = x0; x < x1; x++) {
              const i = (y * w + x) * 4;
              data[i] = 0;
              data[i + 1] = 0;
              data[i + 2] = 0;
            }
          }
        }
      }
    }
    return data;
  };

  // Hazır görünümler (inspector düğmeleri)
  const PRESETS = {
    gameboy: { label: 'GAMEBOY', fxPixelate: 45, fxPalette: 'gameboy', fxDither: 60, fxCrt: 0, fxVhs: 0 },
    arcade: { label: 'ARCADE', fxPixelate: 35, fxPalette: 'pico8', fxDither: 40, fxCrt: 70, fxVhs: 0 },
    vhs: { label: 'VHS', fxPixelate: 0, fxPalette: 'none', fxDither: 50, fxCrt: 25, fxVhs: 70 },
    nes: { label: 'NES', fxPixelate: 40, fxPalette: 'nes', fxDither: 50, fxCrt: 0, fxVhs: 0 }
  };

  return { DEFAULTS, PALETTES, PRESETS, TRANSITIONS, isActive, isVisual, hasTransition, resolve, pick, apply, blockSize };
})();

if (typeof module !== 'undefined') module.exports = VideoFX;
