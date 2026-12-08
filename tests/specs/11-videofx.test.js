// VIDEO FX (pikselize, palet + dithering, CRT, VHS) ve videonun sesini pikselleştirme:
// efekt matematiği, önizleme, export (önizlemeyle aynı kod), geri alma, kaydet/aç.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const VideoFX = require('../../js/video-fx');

// test görüntüsü: yatay + dikey renk geçişleri (her piksel farklı)
const gradient = (w, h) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      d[i] = (x * 255) / w;
      d[i + 1] = (y * 255) / h;
      d[i + 2] = ((x + y) * 127) / (w + h);
      d[i + 3] = 255;
    }
  }
  return d;
};
const colorsOf = (d) => {
  const set = new Set();
  for (let i = 0; i < d.length; i += 4) set.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
  return set;
};
const near = (rgb, palette, tol) => palette.some((p) => Math.abs(p[0] - rgb[0]) + Math.abs(p[1] - rgb[1]) + Math.abs(p[2] - rgb[2]) <= tol);

// export edilen videodan bir kare (RGB) ve tek satırların ortalama parlaklığı
const frameRGB = (file, t, w, h) => spawnSync(ffmpegPath, ['-loglevel', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 }).stdout.subarray(0, w * h * 3);
const audioSegment = (file, start, dur) => {
  const out = spawnSync(ffmpegPath, ['-loglevel', 'error', '-ss', String(start), '-t', String(dur), '-i', file, '-ac', '1', '-f', 'f32le', '-'], { maxBuffer: 1 << 26 }).stdout;
  return new Float32Array(out.buffer, out.byteOffset, out.length / 4);
};

module.exports = {
  name: 'videofx',
  timeout: 300000,
  run: async ({ js, expect, wait, waitFor, importFixture, work, dialogs, reload }) => {
    // --- efekt matematiği (önizleme ve export'un ortak kodu)
    const ctx = { projectWidth: 320, projectHeight: 180, time: 1 };
    const pix = VideoFX.apply(gradient(320, 180), 320, 180, { ...VideoFX.DEFAULTS, fxPixelate: 60 }, ctx);
    const bs = Math.floor(VideoFX.blockSize(60, 180));
    let blocky = true;
    for (let y = 0; y < bs; y++) for (let x = 0; x < bs; x++) if (pix[(y * 320 + x) * 4] !== pix[0]) blocky = false;
    expect('PIXELATE turns the picture into square blocks', bs >= 4 && blocky, bs);

    const gb = VideoFX.apply(gradient(320, 180), 320, 180, { ...VideoFX.DEFAULTS, fxPalette: 'gameboy' }, ctx);
    const gbColors = [...colorsOf(gb)];
    const palette = VideoFX.PALETTES.gameboy.colors.map(([r, g, b]) => (r << 16) | (g << 8) | b);
    expect('PALETTE: only the 4 Game Boy greens remain', gbColors.length <= 4 && gbColors.every((c) => palette.includes(c)), gbColors.length);
    const mono = VideoFX.apply(gradient(320, 180), 320, 180, { ...VideoFX.DEFAULTS, fxPalette: 'mono', fxDither: 100 }, ctx);
    let mixed = 0;
    for (let x = 140; x < 180; x++) if (mono[(90 * 320 + x) * 4] !== mono[(90 * 320 + x + 1) * 4]) mixed++;
    expect('DITHER mixes the 2 colors in a pixel pattern (1-bit)', colorsOf(mono).size === 2 && mixed > 5, mixed);

    const flat = new Uint8ClampedArray(320 * 180 * 4).fill(200);
    VideoFX.apply(flat, 320, 180, { ...VideoFX.DEFAULTS, fxCrt: 100 }, ctx);
    const rowLum = (d, y) => d[(y * 320 + 160) * 4 + 1];
    expect('CRT: every 3rd line is a dark scanline', rowLum(flat, 92) < rowLum(flat, 90) * 0.6, `${rowLum(flat, 90)} / ${rowLum(flat, 92)}`);
    expect('CRT: corners are darker (vignette)', flat[(2 * 320 + 2) * 4 + 1] < rowLum(flat, 90) * 0.7);

    const vhsA = VideoFX.apply(gradient(320, 180), 320, 180, { ...VideoFX.DEFAULTS, fxVhs: 80 }, ctx);
    const vhsB = VideoFX.apply(gradient(320, 180), 320, 180, { ...VideoFX.DEFAULTS, fxVhs: 80 }, ctx);
    const vhsC = VideoFX.apply(gradient(320, 180), 320, 180, { ...VideoFX.DEFAULTS, fxVhs: 80 }, { ...ctx, time: 2 });
    expect('VHS noise is the same at the same moment (preview = export)', vhsA.every((v, i) => v === vhsB[i]));
    expect('VHS noise moves over time', vhsA.some((v, i) => v !== vhsC[i]));
    const small = VideoFX.apply(gradient(160, 90), 160, 90, { ...VideoFX.DEFAULTS, fxPixelate: 60 }, ctx);
    // yarım boyda bloklar aynı yerde, renkleri aynı (ortalamadaki küçük farkla)
    const same = (a, b) => Math.abs(a - b) <= 12;
    expect('preview at half size shows the same blocks', same(small[0], pix[0]) && same(small[(10 * 160 + 40) * 4], pix[(20 * 320 + 80) * 4]) &&
      same(small[(40 * 160 + 120) * 4 + 1], pix[(80 * 320 + 240) * 4 + 1]));

    // --- inspector + önizleme
    await importFixture('B');
    await js("selectClip(mediaClips.find((c) => c.type === 'video').id); setTime(2); true");
    await wait(200);
    expect('video clip shows VIDEO FX controls', await js("!document.querySelector('#videoFxControls').hidden && !document.querySelector('#linkedSound').hidden"));
    await js("document.querySelector('#fxPresets [data-preset=gameboy]').click(); true");
    await waitFor("!document.querySelector('#fxCanvas').hidden", 15000);
    await wait(200);
    const preview = await js(`(() => {
      const c = document.querySelector('#fxCanvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const set = new Set();
      for (let i = 0; i < d.length; i += 4) set.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]);
      return { hidden: c.hidden, colors: [...set] };
    })()`);
    const gbRgb = VideoFX.PALETTES.gameboy.colors;
    expect('preview shows the effect over the video', !preview.hidden);
    expect('preview uses only the Game Boy palette', preview.colors.length <= 4 && preview.colors.every((c) => near(c.split(',').map(Number), gbRgb, 0)), preview.colors.join(' '));
    expect('preset is one undo step', await js(`(() => { undo(); const off = !VideoFX.isActive(videoFxProps(mediaClips.find((c) => c.type === 'video'))); redo(); return off; })()`));
    expect('timeline marks the clip with effects', await js("document.querySelectorAll('#videoTrack .clip-crushed').length === 1"));

    // slider'lar: palet seçimi, CRT
    await js(`(() => {
      const set = (sel, v) => { const el = document.querySelector(sel); el.value = v; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); };
      set('[data-mprop=fxCrt]', 60);
      return true;
    })()`);
    expect('CRT slider changes the clip', await js("mediaClips.find((c) => c.type === 'video').fxCrt === 60"));

    // --- export: Game Boy renkleri + CRT tarama çizgileri videoda
    const out = path.join(work, 'fx.mp4');
    const res = await js(`runExport(${JSON.stringify(out)})`);
    await js("document.querySelector('#exportClose').click()");
    expect('export with video FX works', res && res.ok, res && res.error);
    const W = 640;
    const H = 480;
    const rgb = frameRGB(out, 3.02, W, H);
    // CRT köşe karartması hariç ortadaki bölge, renk sıkıştırma payıyla
    let inPalette = 0;
    let total = 0;
    for (let y = 120; y < 360; y++) {
      if (y % 3 === 2) continue; // tarama çizgileri koyulaştırılmış satırlar
      for (let x = 160; x < 480; x++) {
        const i = (y * W + x) * 3;
        total++;
        // CRT parlak satırları %7 açar, kenarlar biraz kararır: renk tonunu (yeşil > kırmızı > mavi oranı) kontrol et
        if (rgb[i + 1] >= rgb[i] && rgb[i + 1] >= rgb[i + 2] - 12) inPalette++;
      }
    }
    expect('exported video is Game Boy green', inPalette / total > 0.95, `${((inPalette / total) * 100).toFixed(1)}%`);
    const lum = (y) => {
      let sum = 0;
      for (let x = 200; x < 440; x++) sum += rgb[(y * W + x) * 3 + 1];
      return sum / 240;
    };
    let darkRows = 0;
    for (let y = 150; y < 330; y += 3) if (lum(y + 2) < lum(y) * 0.8 && lum(y + 2) < lum(y + 1) * 0.8) darkRows++;
    expect('exported video has CRT scanlines', darkRows > 40, `${darkRows}/60`);

    // --- videonun sesini pikselleştir (SOUND > Pixelate sound) — export'ta duyulur
    await js("selectClip(mediaClips.find((c) => c.type === 'video').id); true");
    await js("(() => { const el = document.querySelector('#linkedSoundPixelate'); el.value = 80; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); return true; })()");
    const crushed = await js("audioProps(mediaClips.find((c) => c.type === 'audio'))");
    expect('Pixelate sound slider crushes the video sound', crushed.crush && crushed.crushAmount === 80 && crushed.crushBits <= 6 && crushed.crushRate < 4000, JSON.stringify(crushed));
    expect('audio clip shows the same slider value', await js("(() => { selectClip(mediaClips.find((c) => c.type === 'audio').id); return document.querySelector('[data-mprop=crushAmount]').value === '80'; })()"));
    const out2 = path.join(work, 'fx_sound.mp4');
    const res2 = await js(`runExport(${JSON.stringify(out2)})`);
    await js("document.querySelector('#exportClose').click()");
    const clean = audioSegment(out, 2, 1);
    const pixel = audioSegment(out2, 2, 1);
    let diff = 0;
    let power = 0;
    for (let i = 0; i < Math.min(clean.length, pixel.length); i++) {
      diff += (clean[i] - pixel[i]) ** 2;
      power += clean[i] ** 2;
    }
    expect('pixelated sound is in the export', res2.ok && 10 * Math.log10(diff / power) > -20, (10 * Math.log10(diff / power)).toFixed(1));

    // --- kaydet / aç: efektler korunur
    const file = path.join(work, 'fx.pxe');
    dialogs.saveQueue.push(file);
    await js('saveProject(true)');
    await reload();
    await js(`openProject(${JSON.stringify(file)})`);
    await wait(400);
    const reopened = await js("(() => { const v = mediaClips.find((c) => c.type === 'video'); const a = audioProps(mediaClips.find((c) => c.type === 'audio')); return { palette: v.fxPalette, crt: v.fxCrt, sound: a.crushAmount }; })()");
    expect('reopened project keeps video FX + pixelated sound', reopened.palette === 'gameboy' && reopened.crt === 60 && reopened.sound === 80, JSON.stringify(reopened));
    fs.rmSync(file, { force: true });
  }
};
