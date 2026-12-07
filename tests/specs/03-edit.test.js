// Düzenleme: bölme (S), kesme aracı, silme, geri/ileri alma, araya yerleştirme, snap, zoom
const count = (type) => `mediaClips.filter((c) => c.type === '${type}').length`;
const videoStarts = "mediaClips.filter((c) => c.type === 'video').sort((a, b) => a.start - b.start).map((c) => c.start.toFixed(1) + '(in ' + c.in.toFixed(0) + ')').join(' ')";

module.exports = {
  name: 'edit',
  run: async ({ js, expect, wait, key, drag, importFixture }) => {
    await importFixture('A');
    await js('selectClip(null); setTime(5); document.activeElement.blur(); true');
    await key('S');
    expect('S splits video and audio at the playhead', (await js(count('video'))) === 2 && (await js(count('audio'))) === 2);

    // kesme aracı: 12. saniyeye gerçek fare tıklaması
    await js("setTool('cut')");
    const p = await js("(() => { const c = getContent().getBoundingClientRect(); const v = document.querySelector('#videoTrack').getBoundingClientRect(); return [Math.round(c.left + 12 * timeline.pps), Math.round(v.top + v.height / 2)]; })()");
    await drag(p[0], p[1], 0, 0);
    await js("setTool('select')");
    expect('cut tool splits the clicked clip', (await js(count('video'))) === 3, await js(videoStarts));
    expect('right piece continues from the right place in the video', (await js(videoStarts)) === '0.0(in 0) 5.0(in 5) 12.0(in 12)', await js(videoStarts));

    await js("selectClip(mediaClips.filter((c) => c.type === 'video').sort((a, b) => b.start - a.start)[0].id); deleteSelected()");
    expect('delete removes the selected clip', (await js(count('video'))) === 2);

    await js('undo(); undo(); undo()');
    expect('3x undo -> back to one full clip', (await js(count('video'))) === 1 && (await js('timeline.duration')) === 20);
    await js('redo()');
    expect('redo re-applies the split', (await js(count('video'))) === 2);
    await js('undo()');

    // araya yerleştirme: A B C -> C'yi en başa sürükle
    await js("record(() => { splitClip(mediaClips.find((c) => c.type === 'video'), 5); splitClip(mediaClips.find((c) => c.type === 'video' && c.start === 5), 10); }); buildTracks()");
    const geo = await js("(() => { const c = getContent().getBoundingClientRect(); const v = document.querySelector('#videoTrack').getBoundingClientRect(); return { left: c.left, pps: timeline.pps, y: Math.round(v.top + v.height / 2) }; })()");
    const X = (t) => Math.round(geo.left + t * geo.pps);
    await drag(X(15), geo.y, X(1.5) - X(15), 0);
    expect('drag C to the front -> C A B', (await js(videoStarts)) === '0.0(in 10) 10.0(in 0) 15.0(in 5)', await js(videoStarts));
    await js('undo(); undo()');

    // snap
    await js('setSnap(true); setTime(0)');
    const near = await js('JSON.stringify(findSnap([20 - 3 / timeline.pps], null))');
    expect('snap pulls a nearby time onto a clip edge', near.includes('"at":20'), near);
    expect('snap ignores far times', (await js('findSnap([10.5], null)')) === null);
    await js('setSnap(false)');
    expect('snap off -> no snapping', (await js('findSnap([20 - 3 / timeline.pps], null)')) === null);
    await js('setSnap(true)');

    // zoom: mouse'un altındaki an yerinde kalmalı
    const before = await js("(() => { const a = document.querySelector('#trackArea').getBoundingClientRect(); window.__ax = a.left + 200; return { pps: timeline.pps, t: xToTime(window.__ax) }; })()");
    await js('zoomBy(3, window.__ax)');
    const after = await js('({ pps: timeline.pps, t: xToTime(window.__ax) })');
    expect('zoom in multiplies pixels-per-second', Math.abs(after.pps / before.pps - 3) < 0.01, `${before.pps.toFixed(1)} -> ${after.pps.toFixed(1)}`);
    expect('zoom keeps the time under the mouse', Math.abs(after.t - before.t) < 0.02, `${before.t.toFixed(3)} -> ${after.t.toFixed(3)}`);
    await js('fitZoom()');
    expect('fit: no horizontal scroll needed', await js("getContent().offsetWidth <= document.querySelector('#trackArea').clientWidth + 1"));

    // daha uzak zoom: timeline'ın 6 katı (en az 1 dk) sığabilir
    await js('zoomBy(0.001)');
    const far = await js("({ shown: document.querySelector('#trackArea').clientWidth / timeline.pps, duration: timeline.duration })");
    expect('zoom out goes far: 6x the timeline fits on screen', Math.abs(far.shown - Math.max(60, far.duration * 6)) < 0.5, JSON.stringify(far));
    await js('fitZoom()');

    // kanal yükseklikleri: etiketin alt kenarından sürükle, çift tık = varsayılan, kaydedilir
    const handle = await js(`(() => { const r = document.querySelector('#videoLabel .track-resizer').getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), h: document.querySelector('#videoTrack').offsetHeight }; })()`);
    await drag(handle.x, handle.y, 0, 40);
    const grown = await js("({ track: document.querySelector('#videoTrack').offsetHeight, label: document.querySelector('#videoLabel').offsetHeight, saved: JSON.parse(localStorage.getItem('pixelEditTrackHeights')).video, canvas: (document.querySelector('#videoTrack canvas') || {}).height })");
    expect('dragging a track name edge makes the track taller', grown.track >= handle.h + 35 && grown.label === grown.track, JSON.stringify(grown));
    expect('track height is saved', grown.saved === grown.track);
    expect('thumbnails are redrawn for the new height', !grown.canvas || grown.canvas === grown.track - 18, grown.canvas);
    await js("setTrackHeight('text', 50); true");
    expect('text track lanes get taller too', (await js("document.querySelector('#textTrack').offsetHeight")) >= 100);
    await js("document.querySelector('#videoLabel .track-resizer').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); setTrackHeight('text', TRACK_DEFAULTS.text); true");
    expect('double-click resets the track height', (await js("document.querySelector('#videoTrack').offsetHeight")) === 48);

    // playhead tuşları
    await js('pause(); selectClip(null); setTime(5); document.activeElement.blur(); true');
    await key('Right');
    const frame = await js('timeline.time');
    await key('Right', ['shift']);
    const second = await js('timeline.time');
    expect('Right arrow = one frame, Shift + Right = one second', Math.abs(frame - (5 + 1 / 30)) < 1e-6 && Math.abs(second - frame - 1) < 1e-6, `${frame} ${second}`);
    await key('Home');
    const home = await js('timeline.time');
    await key('End');
    expect('Home / End jump to start / end', home === 0 && (await js('timeline.time === timeline.duration')));

    // kopyala / yapıştır / çoğalt (tek geri alma adımı)
    await js("textClips.push(newTextClip({ text: 'copy me', start: 1, end: 3 })); buildTracks(); selectClip(textClips[textClips.length - 1].id); document.activeElement.blur(); true");
    const nText = await js('textClips.length');
    await key('D', ['meta']);
    const dup = await js("(() => { const c = textClips.find((t) => t.id === selectedId); return { n: textClips.length, start: c.start, end: c.end, text: c.text }; })()");
    expect('Cmd + D duplicates the clip right after itself', dup.n === nText + 1 && dup.start === 3 && dup.end === 5 && dup.text === 'copy me', JSON.stringify(dup));
    await key('C', ['meta']);
    await js('setTime(10); true');
    await key('V', ['meta']);
    const pasted = await js("(() => { const c = textClips.find((t) => t.id === selectedId); return { n: textClips.length, start: c.start, text: c.text }; })()");
    expect('Cmd + C / Cmd + V pastes a copy at the playhead', pasted.n === nText + 2 && pasted.start === 10 && pasted.text === 'copy me', JSON.stringify(pasted));
    await js('undo()');
    expect('paste is one undo step', (await js('textClips.length')) === nText + 1);
    await js("selectClip(mediaClips.find((c) => c.type === 'video').id); document.activeElement.blur(); true");
    const vBefore = await js(`(() => { const v = mediaClips.filter((c) => c.type === 'video'); return { n: v.length, end: Math.max(...v.map((c) => c.end)) }; })()`);
    const vSel = await js("(() => { const c = findClip(selectedId); return { start: c.start, end: c.end }; })()");
    await key('D', ['meta']);
    const vAfter = await js(`(() => { const v = mediaClips.filter((c) => c.type === 'video').sort((a, b) => a.start - b.start);
      const overlap = v.some((c, i) => i > 0 && c.start < v[i - 1].end - 1e-6); return { n: v.length, overlap, end: Math.max(...v.map((c) => c.end)) }; })()`);
    expect('duplicating a video clip makes room (no overlap)', vAfter.n === vBefore.n + 1 && !vAfter.overlap && Math.abs(vAfter.end - vBefore.end - (vSel.end - vSel.start)) < 1e-6, JSON.stringify({ vBefore, vAfter }));
    await wait(50);
  }
};
