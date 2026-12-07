// Export: çıkan videoyu gerçekten ölçer (süre, boyut, piksel renkleri, ses seviyesi ve frekansı)
const fs = require('fs');
const path = require('path');

module.exports = {
  name: 'export',
  run: async ({ js, expect, wait, importFixture, work, frameColor, countPixels, audioLevel, audioFreq, probe }) => {
    await importFixture('A');
    await importFixture('B');
    await importFixture('C');
    // A'yı 6 ve 12'den kes, ortasını sil -> 6-12 arası siyah boşluk
    await js(`record(() => {
      const a = mediaClips.find((c) => c.type === 'video');
      splitClip(a, 6);
      splitClip(mediaClips.find((c) => c.type === 'video' && c.start === 6), 12);
      mediaClips = mediaClips.filter((c) => !(c.type === 'video' && c.start === 6));
      // A'nın sesi %50
      mediaClips.find((c) => c.type === 'audio').volume = 50;
    }); buildTracks()`);
    // yazı: 1-4 sn, fade in + pixelate out
    await js("setTime(1); addText(); Object.assign(textClips[0], { text: 'EXPORT', start: 1, end: 4, inEffect: 'fade', inDur: 1, outEffect: 'pixelate', outDur: 1, color: '#ff00ff', y: 0.2, sprite: null }); document.activeElement.blur(); true");

    const out = path.join(work, 'out.mp4');
    const result = await js(`runExport(${JSON.stringify(out)})`);
    expect('export finishes', result.ok, JSON.stringify(result));
    await js("document.querySelector('#exportClose').click()");

    const info = probe(out);
    expect('length = timeline length (32s)', Math.abs(info.duration - 32) < 0.15, info.duration);
    expect('size = project size with audio', info.width === 1280 && info.height === 720 && info.hasAudio, `${info.width}x${info.height}`);

    const isBlack = ([r, g, b]) => r + g + b < 40;
    expect('deleted part (6-12s) is black', isBlack(frameColor(out, 8, 640, 360)), frameColor(out, 8, 640, 360).join());
    const green = frameColor(out, 30, 640, 360);
    expect('silent green video at 30s', green[1] > green[0] + 60 && green[1] > green[2] + 60, green.join());
    expect('4:3 video is pillarboxed (black sides)', isBlack(frameColor(out, 24, 30, 360)) && !isBlack(frameColor(out, 24, 640, 200)));
    expect('video A continues from the right place after the gap', !isBlack(frameColor(out, 15, 640, 360)));
    // yazının bölgesinde (y = %20) magenta pikselleri say: 2.5 sn = tam görünür, 0.5 sn = henüz yok
    const magenta = (r, g, b) => r > 170 && b > 170 && g < 90;
    const shown = countPixels(out, 2.5, 440, 104, 400, 80, magenta);
    const before = countPixels(out, 0.5, 440, 104, 400, 80, magenta);
    expect('text is burned in (magenta pixels at 2.5s, none before it starts)', shown > 500 && before < 20, `${shown} vs ${before}`);

    const level = audioLevel(out, 2, 1);
    expect('A audio at 50% volume (~ -30 dB)', Math.abs(level + 30.1) < 1.5, level);
    const freq = audioFreq(out, 24);
    expect("B's own sound in B's part (880 Hz)", Math.abs(freq - 880) < 20, freq);
    expect('silent video part is silent', audioLevel(out, 29.5, 1) < -80, audioLevel(out, 29.5, 1));

    // iptal
    const cancelled = path.join(work, 'cancel.mp4');
    // 1) hazırlık sırasında (yazı kareleri çizilirken) iptal
    let pending = js(`runExport(${JSON.stringify(cancelled)})`);
    await wait(60);
    await js("document.querySelector('#exportCancel').click()");
    let res = await pending;
    expect('cancel while preparing stops the export', res.cancelled && !fs.existsSync(cancelled), JSON.stringify(res));
    // 2) FFmpeg çalışırken iptal
    pending = js(`runExport(${JSON.stringify(cancelled)})`);
    await js("new Promise((ok) => { const t = setInterval(() => { if (exportRunning) { clearInterval(t); ok(); } }, 20); })");
    await wait(400);
    await js("document.querySelector('#exportCancel').click()");
    res = await pending;
    expect('cancel while rendering stops ffmpeg and leaves no file', res.cancelled && !fs.existsSync(cancelled), JSON.stringify(res));
  }
};
