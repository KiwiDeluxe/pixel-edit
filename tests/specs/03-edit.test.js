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
    await wait(50);
  }
};
