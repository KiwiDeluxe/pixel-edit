// Ripple delete + Close Gaps, otomatik kayıt + kurtarma, kadraj (zoom / kaydır / döndür / FILL), V2 OVERLAY katmanı
const path = require('path');

const isGreen = ([r, g, b]) => g > 120 && r < 90 && b < 110;
const isBlack = ([r, g, b]) => r + g + b < 45;
const isOrange = ([r, g, b]) => r > 200 && g > 100 && g < 175 && b < 70;
const setInput = (sel, v) => `(() => { const el = document.querySelector('${sel}'); el.value = ${JSON.stringify(v)}; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); return true; })()`;

module.exports = {
  name: 'layout',
  timeout: 400000,
  run: async ({ js, expect, wait, importFixture, work, dialogs, reload, frameColor, drag, key }) => {
    /* ---------- RIPPLE DELETE / CLOSE GAPS ---------- */
    await importFixture('A'); // 0-20
    await importFixture('B'); // 20-28
    await js("textClips.push(newTextClip({ text: 'after', start: 22, end: 24 })); buildTracks(); true");
    expect('RIPPLE is on by default', await js("timeline.ripple && document.querySelector('#rippleBtn').classList.contains('active')"));
    // Delete: sadece görüntü gider, sesi A1'de kalır (ripple da kaydırmaz: aralık hâlâ dolu)
    await js("selectClip(mediaClips.find((c) => c.type === 'video' && c.sourceId === 1).id); document.activeElement.blur(); true");
    expect('video clip shows DELETE VIDEO, KEEP SOUND buttons', await js("!document.querySelector('#videoDelete').hidden"));
    await key('Delete');
    const only = await js("({ media: mediaClips.map((c) => c.type + ':' + c.sourceId + '@' + c.start).sort(), status: document.querySelector('#status').textContent })");
    expect('Delete removes only the video, its sound stays', only.media.join() === 'audio:1@0,audio:2@20,video:2@20', JSON.stringify(only));
    expect('status explains the sound stayed', /SOUND STAYS/.test(only.status), only.status);
    await js('undo(); true');
    // Shift + Delete: görüntü + ses birlikte, ripple boşluğu kapatır
    await js("selectClip(mediaClips.find((c) => c.type === 'video' && c.sourceId === 1).id); document.activeElement.blur(); true");
    await key('Delete', ['shift']);
    const rip = await js("({ media: mediaClips.map((c) => c.type + ':' + c.sourceId + '@' + c.start).sort(), text: textClips[0].start })");
    expect('Shift+Delete removes the video AND its sound (ripple closes the gap)', rip.media.length === 2 && rip.media.every((m) => m.endsWith(':2@0')), JSON.stringify(rip));
    expect('everything after moves left (text stays in sync)', rip.text === 2, rip.text);
    await js('undo(); true');
    expect('ripple delete is one undo step', await js("mediaClips.length === 4 && textClips[0].start === 22"));

    await js("setRipple(false); selectClip(mediaClips.find((c) => c.type === 'video' && c.sourceId === 1).id); deleteSelected(); true");
    expect('ripple OFF: delete leaves a gap (sound stays)', await js("mediaClips.find((c) => c.type === 'video').start === 20 && mediaClips.some((c) => c.type === 'audio' && c.sourceId === 1)"));
    await js("selectClip(mediaClips.find((c) => c.type === 'audio' && c.sourceId === 1).id); deleteSelected(); true");
    const closed = await js('closeGaps()');
    const afterClose = await js("({ v: mediaClips.find((c) => c.type === 'video').start, t: textClips[0].start })");
    expect('Close Gaps moves everything left', closed === 1 && afterClose.v === 0 && afterClose.t === 2, JSON.stringify(afterClose));
    await js('setRipple(true); true');

    /* ---------- OTOMATİK KAYIT + KURTARMA ---------- */
    await reload();
    await importFixture('A');
    await js("textClips.push(newTextClip({ text: 'do not lose me', start: 1, end: 3 })); buildTracks(); updateProjectState(); true");
    expect('autosave writes a backup when there are unsaved changes', await js('autosaveNow()'));
    expect('nothing new to back up -> no extra write', !(await js('autosaveNow()')));
    await reload(); // "çökme"
    await js('showStartScreen()');
    await wait(300);
    expect('start screen offers to RECOVER unsaved work', await js("!document.querySelector('#recoverBox').hidden && document.querySelector('#recoverInfo').textContent.includes('untitled')"));
    await js("document.querySelector('#recoverBtn').click(); true");
    await wait(1500);
    const rec = await js("({ text: textClips.map((c) => c.text), media: mediaClips.length, dirty: isDirty(), path: projectPath, start: document.querySelector('#startScreen').hidden })");
    expect('recovered project is back, still unsaved', rec.text[0] === 'do not lose me' && rec.media === 2 && rec.dirty && rec.path === '' && rec.start, JSON.stringify(rec));
    const file = path.join(work, 'recovered.pxe');
    dialogs.saveQueue.push(file);
    await js('saveProject(true)');
    expect('saving clears the backup', (await js('window.pixelEdit.getAutosave()')) === null);

    /* ---------- KADRAJ ---------- */
    await reload();
    await importFixture('C'); // düz yeşil 1280x720, 4 sn
    await js("selectClip(mediaClips.find((c) => c.type === 'video').id); true");
    expect('video clip shows FRAME controls', await js("!document.querySelector('#frameControls').hidden"));
    await js(setInput('[data-mprop=tZoom]', 200));
    expect('Zoom slider scales the picture in the preview', (await js("sources[0].video.style.transform")).includes('scale(2)'));
    await js(setInput('[data-mprop=tZoom]', 100));

    // dikey proje: FIT'te üst/alt siyah, FILL ile ekran dolu
    await js("changeResolution('720x1280'); true");
    await js("document.querySelector('#frameFill').click(); true");
    const zoomFill = await js("mediaClips.find((c) => c.type === 'video').tZoom");
    expect('FILL zooms a 16:9 video to fill a 9:16 frame', Math.abs(zoomFill - 316.1) < 1, zoomFill);
    const out1 = path.join(work, 'fill.mp4');
    const r1 = await js(`runExport(${JSON.stringify(out1)})`);
    await js("document.querySelector('#exportClose').click()");
    expect('export with FILL works', r1 && r1.ok, r1 && r1.error);
    const top = frameColor(out1, 1, 360, 60);
    expect('exported 9:16 video has no black bars (top is green)', isGreen(top), top.join(','));

    // döndür: 16:9 projede 90° -> yanlar siyah, orta yeşil
    await js("changeResolution('1280x720'); document.querySelector('#frameFit').click(); document.querySelector('#frameRotate').click(); true");
    expect('rotate 90 button', (await js("mediaClips.find((c) => c.type === 'video').tRot")) === 90);
    const out2 = path.join(work, 'rotate.mp4');
    const r2 = await js(`runExport(${JSON.stringify(out2)})`);
    await js("document.querySelector('#exportClose').click()");
    const side = frameColor(out2, 1, 100, 360);
    const mid = frameColor(out2, 1, 640, 360);
    expect('exported rotated video: sides black, middle green', r2.ok && isBlack(side) && isGreen(mid), `${side} / ${mid}`);

    // önizlemede sürükleyerek kaydır (tek geri alma adımı)
    await js("document.querySelector('#frameFit').click(); setTime(1); true");
    await wait(200);
    const at = await js("(() => { const r = document.querySelector('#overlay').getBoundingClientRect(); return { x: Math.round(r.left + r.width * 0.3), y: Math.round(r.top + r.height * 0.5), w: r.width }; })()");
    await drag(at.x, at.y, Math.round(at.w * 0.2), 0);
    const moved = await js("mediaClips.find((c) => c.type === 'video').tX");
    const pointed = await js(`(() => { const el = document.elementFromPoint(${at.x}, ${at.y}); return (el && (el.id || el.className)) + ' sel=' + selectedId + ' t=' + timeline.time; })()`);
    expect('dragging the picture in the preview moves it (~20%)', moved > 15 && moved < 25, `${moved} (under: ${pointed})`);
    await js('undo(); true');
    expect('drag is one undo step', (await js("mediaClips.find((c) => c.type === 'video').tX")) === 0);

    /* ---------- V2 OVERLAY ---------- */
    await reload();
    await importFixture('C'); // V1: yeşil 0-4
    await importFixture('PHOTO');
    await js("(() => { const p = sources.find((s) => s.kind === 'image'); mediaClips = mediaClips.filter((c) => c.sourceId !== p.id); insertSourceAt(p, 0.5, { layer: 'overlay' }); return true; })()");
    const ov = await js("(() => { const c = mediaClips.find((m) => m.type === 'overlay'); return { start: c.start, len: c.end - c.start, track: document.querySelectorAll('#overlayTrack .clip').length }; })()");
    expect('photo goes on V2 OVERLAY', ov.start === 0.5 && ov.len === 5 && ov.track === 1, JSON.stringify(ov));
    await js("selectClip(mediaClips.find((m) => m.type === 'overlay').id); document.querySelector('#framePip').click(); setTime(2); true");
    await wait(300);
    const pv = await js("(() => { const el = sources.find((s) => s.kind === 'image').video2; return { vis: el.style.visibility, tr: el.style.transform, v1: sources[0].video.style.visibility }; })()");
    expect('preview shows V2 on top of V1 (picture in picture)', pv.vis === 'visible' && pv.tr.includes('scale(0.35)') && pv.v1 === 'visible', JSON.stringify(pv));
    expect('V2 clip cannot move to V1 where V1 is busy', await js("(() => { swapLayer(); return mediaClips.find((m) => m.sourceId === sources.find((s) => s.kind === 'image').id).type === 'overlay'; })()"));
    await js("(() => { const c = mediaClips.find((m) => m.type === 'overlay'); selectClip(c.id); return true; })()");
    await js(setInput('[data-mprop=transIn]', 'fade'));
    const out3 = path.join(work, 'overlay.mp4');
    const r3 = await js(`runExport(${JSON.stringify(out3)})`);
    await js("document.querySelector('#exportClose').click()");
    expect('export with V2 overlay works', r3 && r3.ok, r3 && r3.error);
    // PIP: merkez (640 + 30% x 1280, 360 - 28% x 720) = (1024, 158)
    const pip = frameColor(out3, 3, 1024, 158);
    const under = frameColor(out3, 3, 300, 500);
    expect('exported video: photo in the corner, green video under it', isOrange(pip) && isGreen(under), `${pip} / ${under}`);
    const fading = frameColor(out3, 0.6, 1024, 158);
    expect('V2 fade-in shows the video under it (not black)', !isBlack(fading) && !isOrange(fading), fading.join(','));
  }
};
