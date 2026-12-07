// Ses klibi: ses seviyesi, fade, bölünce fade'lerin yeri, önizlemedeki kazanç
module.exports = {
  name: 'audio',
  run: async ({ js, expect, wait, importFixture }) => {
    await importFixture('A');
    const audioId = await js("mediaClips.find((c) => c.type === 'audio').id");
    const videoId = await js("mediaClips.find((c) => c.type === 'video').id");

    await js(`selectClip(${videoId})`);
    expect('video clip selected -> volume hint, no audio controls', await js("document.querySelector('#audioControls').hidden && !document.querySelector('#videoHint').hidden"));
    await js(`selectClip(${audioId})`);
    expect('audio clip selected -> audio controls', await js("!document.querySelector('#audioControls').hidden"));

    const set = (prop, value) => js(`(() => { const r = document.querySelector('[data-mprop=${prop}]'); r.value = ${value}; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); })()`);
    const steps = await js('undoStack.length');
    await set('volume', 150);
    expect('volume slider sets 150%', (await js("audioProps(mediaClips.find((c) => c.type === 'audio')).volume")) === 150);
    expect('timeline label shows 150%', (await js("document.querySelector('#audioTrack .clip-label').textContent")).includes('150%'));
    expect('volume change = one undo step', (await js('undoStack.length')) === steps + 1);
    await js('undo()');
    expect('undo restores 100%', (await js("audioProps(mediaClips.find((c) => c.type === 'audio')).volume")) === 100);

    await set('volume', 50);
    await set('fadeIn', 2);
    await set('fadeOut', 2);
    const gains = await js("(() => { const c = mediaClips.find((c) => c.type === 'audio'); return [0, 1, 10, 19, 20].map((t) => +gainAt(c, t).toFixed(2)); })()");
    expect('gain follows volume and fades', gains.join() === '0,0.25,0.5,0.25,0', gains.join());

    await js('setTime(10); play()');
    await wait(400);
    const live = await js('sources[0].gain.gain.value');
    await js('pause()');
    expect('preview gain while playing = 0.5', Math.abs(live - 0.5) < 0.05, live.toFixed(2));

    await js("record(() => splitClip(mediaClips.find((c) => c.type === 'audio'), 10)); buildTracks()");
    const pieces = await js("mediaClips.filter((c) => c.type === 'audio').sort((a, b) => a.start - b.start).map((c) => c.fadeIn + '/' + c.fadeOut).join(' ')");
    expect('split: fade in stays left, fade out goes right', pieces === '2/0 0/2', pieces);
  }
};
