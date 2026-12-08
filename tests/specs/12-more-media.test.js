// Müzik dosyası (A3 MUSIC), fotoğraf (V1), klip hızı (slow-mo / hızlı), geçişler (fade / pixel / dissolve / wipe)
const fs = require('fs');
const path = require('path');
const VideoFX = require('../../js/video-fx');

const lum = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;

module.exports = {
  name: 'more-media',
  timeout: 400000,
  run: async ({ js, expect, wait, waitFor, importFixture, fixtures, work, dialogs, reload, frameColor, countPixels, audioFreq, audioLevel, probe }) => {
    /* ---------- MÜZİK ---------- */
    await importFixture('A');
    await js("mediaClips.find((c) => c.type === 'audio').volume = 0; true"); // videonun sesi kapalı: sadece müzik ölçülsün
    await importFixture('MUSIC');
    const music = await js("(() => { const s = sources.find((x) => x.kind === 'music'); const c = mediaClips.filter((m) => m.type === 'music'); return { dur: s.duration, n: c.length, start: c[0].start, end: c[0].end, item: !!s.item, thumb: s.item.querySelector('.media-thumb').textContent, other: mediaClips.filter((m) => m.sourceId === s.id && m.type !== 'music').length }; })()");
    expect('music file goes to the A3 MUSIC track', music.n === 1 && music.start === 0 && Math.abs(music.end - 6) < 0.05 && music.other === 0, JSON.stringify(music));
    expect('music is listed in MEDIA with a note icon', music.item && music.thumb === '♪');
    expect('A3 MUSIC track shows the clip', (await js("document.querySelectorAll('#musicTrack .clip').length")) === 1);
    await js("appendSource(sources.find((x) => x.kind === 'music')); true");
    expect('+ adds music after the last music clip', await js("mediaClips.filter((m) => m.type === 'music').sort((a, b) => a.start - b.start)[1].start > 5.9"));
    await js("selectClip(mediaClips.find((m) => m.type === 'music').id); setTime(1); play(); true");
    await wait(500);
    const playing = await js("(() => { const s = sources.find((x) => x.kind === 'music'); return { paused: s.audio.paused, controls: !document.querySelector('#audioControls').hidden, title: document.querySelector('#mediaTitle').textContent }; })()");
    await js('pause(); true');
    expect('music plays with the timeline', playing.paused === false, JSON.stringify(playing));
    expect('music clip has volume / fade / 8-bit controls', playing.controls && playing.title.startsWith('MUSIC'), playing.title);

    /* ---------- FOTOĞRAF ---------- */
    await importFixture('PHOTO');
    const photo = await js("(() => { const s = sources.find((x) => x.kind === 'image'); const c = mediaClips.filter((m) => m.sourceId === s.id); return { n: c.length, type: c[0].type, start: c[0].start, len: c[0].end - c[0].start, w: s.width, meta: s.item.querySelector('.media-meta').textContent }; })()");
    expect('photo goes on the video track for 5 seconds (no sound clip)', photo.n === 1 && photo.type === 'video' && photo.start === 20 && photo.len === 5, JSON.stringify(photo));
    expect('photo is listed as PHOTO', photo.meta.startsWith('PHOTO') && photo.w === 800, photo.meta);
    await js("(() => { const c = mediaClips.find((m) => m.sourceId === sources.find((x) => x.kind === 'image').id); c.end = c.start + 8; buildTracks(); setTime(21); return true; })()");
    await wait(300);
    expect('photo can be made longer and shows in the preview', await js("sources.find((x) => x.kind === 'image').video.style.visibility === 'visible'"));

    // export: müzik duyulur (660 Hz), fotoğraf görünür (turuncu, yanları siyah)
    const out = path.join(work, 'music_photo.mp4');
    const r1 = await js(`runExport(${JSON.stringify(out)})`);
    await js("document.querySelector('#exportClose').click()");
    expect('export with music + photo works', r1 && r1.ok, r1 && r1.error);
    const freq = audioFreq(out, 2);
    expect('music is in the exported sound (660 Hz)', Math.abs(freq - 660) < 25, freq);
    const orange = frameColor(out, 23, 640, 360);
    const side = frameColor(out, 23, 60, 360);
    expect('photo is in the exported video (orange)', orange[0] > 220 && orange[1] > 100 && orange[1] < 170 && orange[2] < 50, orange.join(','));
    expect('4:3 photo fits with black sides', lum(side) < 20, side.join(','));
    expect('export length includes the longer photo (28 s)', Math.abs(probe(out).duration - 28) < 0.2, probe(out).duration);

    /* ---------- HIZ ---------- */
    await reload();
    await importFixture('A');
    await importFixture('B');
    await js("selectClip(mediaClips.find((c) => c.type === 'video').id); true");
    expect('video clip shows SPEED buttons', await js("!document.querySelector('#speedControls').hidden && document.querySelectorAll('#speedButtons button').length === 6"));
    await js("document.querySelector('#speedButtons [data-speed=\"2\"]').click(); true");
    const fast = await js("(() => { const byStart = (t) => mediaClips.filter((c) => c.type === t).sort((a, b) => a.start - b.start); const v = byStart('video'); const a = byStart('audio'); return { v0: [v[0].start, v[0].end, v[0].speed], a0: [a[0].end, a[0].speed], v1: v[1].start, a1: a[1].start, label: document.querySelector('#videoTrack .clip').textContent }; })()");
    expect('2x: the clip and its sound become half as long', fast.v0[1] === 10 && fast.v0[2] === 2 && fast.a0[0] === 10 && fast.a0[1] === 2, JSON.stringify(fast));
    expect('2x: the next clips move up (no gap)', fast.v1 === 10 && fast.a1 === 10);
    expect('timeline shows the speed on the clip', fast.label.includes('2x'), fast.label);
    await js('setTime(3); true');
    await wait(400);
    const sync = await js("(() => { const v = sources[0].video; return { t: v.currentTime, rate: v.playbackRate }; })()");
    expect('preview plays the source twice as fast', Math.abs(sync.t - 6) < 0.1 && sync.rate === 2, JSON.stringify(sync));
    await js('record(() => splitClip(mediaClips.find((c) => c.type === "video" && c.start === 0), 5)); buildTracks(); true');
    expect('splitting a 2x clip keeps the right source time', await js("mediaClips.some((c) => c.type === 'video' && c.start === 5 && c.in === 10 && c.speed === 2)"));
    await js('undo(); true');
    expect('speed change is one undo step', await js("(() => { undo(); const ok = mediaClips.find((c) => c.type === 'video').end === 20 && !(mediaClips.find((c) => c.type === 'video').speed > 1); redo(); return ok; })()"));

    const out2 = path.join(work, 'speed.mp4');
    const r2 = await js(`runExport(${JSON.stringify(out2)})`);
    await js("document.querySelector('#exportClose').click()");
    expect('export with a 2x clip works', r2 && r2.ok, r2 && r2.error);
    expect('2x export is shorter (10 s + 8 s)', Math.abs(probe(out2).duration - 18) < 0.2, probe(out2).duration);
    const f2 = audioFreq(out2, 3);
    expect('2x sound keeps its pitch (440 Hz)', Math.abs(f2 - 440) < 20, f2);

    // yavaş: 0.5x -> 40 sn, arkadaki 30 sn kayar
    await js("selectClip(mediaClips.find((c) => c.type === 'video' && c.sourceId === 1).id); document.querySelector('#speedButtons [data-speed=\"0.5\"]').click(); true");
    expect('0.5x: slow motion makes the clip twice as long', await js("(() => { const v = mediaClips.find((c) => c.type === 'video' && c.sourceId === 1); const n = mediaClips.find((c) => c.type === 'video' && c.sourceId === 2); return v.end === 40 && n.start === 40; })()"));

    /* ---------- GEÇİŞLER ---------- */
    const fx = { ...VideoFX.DEFAULTS, transIn: 'fade', transInDur: 1, transOut: 'pixel', transOutDur: 1 };
    expect('FADE in: starts black', VideoFX.resolve(fx, 0, 10).fxFade === 0);
    expect('no transition in the middle of the clip', !VideoFX.isVisual(VideoFX.resolve(fx, 5, 10)));
    expect('PIXEL out: blocks grow toward the end', VideoFX.resolve(fx, 9.9, 10).fxPixelate >= 85);
    const dis = VideoFX.apply(new Uint8ClampedArray(320 * 180 * 4).fill(200), 320, 180, VideoFX.resolve({ ...VideoFX.DEFAULTS, transOut: 'dissolve', transOutDur: 1 }, 9.5, 10), { projectWidth: 320, projectHeight: 180, time: 1 });
    let black = 0;
    for (let i = 0; i < dis.length; i += 4) if (dis[i + 3] === 0) black++; // gizlenen bloklar saydam
    expect('DISSOLVE halfway hides about half the blocks', black / (320 * 180) > 0.3 && black / (320 * 180) < 0.7, (black / (320 * 180)).toFixed(2));

    await reload();
    await importFixture('C'); // düz yeşil, 4 sn
    await js("(() => { const c = mediaClips.find((m) => m.type === 'video'); selectClip(c.id); return true; })()");
    await js(`(() => {
      const set = (sel, v) => { const el = document.querySelector(sel); el.value = v; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); };
      set('[data-mprop=transIn]', 'fade'); set('[data-mprop=transInDur]', 1);
      set('[data-mprop=transOut]', 'wipe'); set('[data-mprop=transOutDur]', 1);
      return true;
    })()`);
    const clip = await js("(() => { const c = mediaClips.find((m) => m.type === 'video'); return { transIn: c.transIn, inDur: c.transInDur, transOut: c.transOut, mark: document.querySelectorAll('#videoTrack .clip-crushed').length }; })()");
    expect('inspector sets IN / OUT transitions', clip.transIn === 'fade' && clip.inDur === 1 && clip.transOut === 'wipe' && clip.mark === 1, JSON.stringify(clip));
    await js('setTime(0.25); true');
    await waitFor("!document.querySelector('#fxCanvas').hidden", 15000);
    await wait(200);
    // kararma saydamlıkla: piksel neredeyse saydam -> alttaki siyah çerçeve görünür
    const dark = await js("(() => { const c = document.querySelector('#fxCanvas'); const d = c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data; return Math.round(d[1] * d[3] / 255); })()");
    expect('preview: fading in from black', dark < 60, dark);
    await js('setTime(2); true');
    await wait(400);
    expect('preview: normal video in the middle', await js("document.querySelector('#fxCanvas').hidden"));

    const out3 = path.join(work, 'transitions.mp4');
    const r3 = await js(`runExport(${JSON.stringify(out3)})`);
    await js("document.querySelector('#exportClose').click()");
    expect('export with transitions works', r3 && r3.ok, r3 && r3.error);
    const start = frameColor(out3, 0.1, 640, 360);
    const mid = frameColor(out3, 2, 640, 360);
    expect('exported video fades in from black', lum(start) < 40 && lum(mid) > 90, `${start} -> ${mid}`);
    const wipedBlack = countPixels(out3, 3.5, 0, 0, 1280, 720, (r, g, b) => r + g + b < 40);
    expect('exported video wipes out at the end', wipedBlack > 1280 * 720 * 0.2 && wipedBlack < 1280 * 720 * 0.9, wipedBlack);

    /* ---------- KAYDET / AÇ ---------- */
    await importFixture('MUSIC');
    await importFixture('PHOTO');
    await js("(() => { const v = mediaClips.find((c) => c.type === 'video' && c.sourceId === 1); v.speed = 1; return true; })()");
    const file = path.join(work, 'more.pxe');
    dialogs.saveQueue.push(file);
    await js('saveProject(true)');
    await reload();
    await js(`openProject(${JSON.stringify(file)})`);
    await wait(500);
    const back = await js("({ kinds: sources.map((s) => s.kind || 'video').sort().join(','), trans: mediaClips.find((c) => c.type === 'video').transIn, music: mediaClips.filter((c) => c.type === 'music').length, items: document.querySelectorAll('#mediaList .media-item').length })");
    expect('reopened: music, photo and transitions are back', back.kinds === 'image,music,video' && back.trans === 'fade' && back.music === 1 && back.items === 3, JSON.stringify(back));
    fs.rmSync(file, { force: true });

    /* ---------- İLK EKLENEN FOTOĞRAF / MÜZİK ---------- */
    await reload();
    await importFixture('PHOTO');
    expect('a project can start with a photo (photo size)', (await js("project.width + 'x' + project.height")) === '800x600');
    await reload();
    await importFixture('MUSIC');
    expect('a project can start with music (1920x1080)', (await js("project.width + 'x' + project.height")) === '1920x1080');
  }
};
