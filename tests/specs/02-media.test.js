// Birden fazla video: içe aktarma, analiz (kare + dalga), kaynaklar arası oynatma, sürükle-bırak, silme
const videoClips = "mediaClips.filter((c) => c.type === 'video').sort((a, b) => a.start - b.start).map((c) => getSource(c.sourceId).name[0] + ':' + c.start.toFixed(1) + '-' + c.end.toFixed(1)).join(' ')";

module.exports = {
  name: 'media',
  run: async ({ js, expect, wait, waitFor, importFixture, fixtures }) => {
    await importFixture('A');
    await importFixture('B');
    expect('two videos placed back to back', (await js(videoClips)) === 'a:0.0-20.0 b:20.0-28.0', await js(videoClips));
    expect('project size = first video', (await js("project.width + 'x' + project.height")) === '1280x720');

    const analyzed = await waitFor('sources.every((s) => s.thumbs && s.peaks)', 10000);
    expect('thumbnails and waveforms are ready', analyzed);
    expect('clips draw a canvas (thumbs/waveform)', (await js("document.querySelectorAll('.clip.has-canvas').length")) === 4);
    expect('media list thumbnails', await waitFor("[...document.querySelectorAll('.media-thumb')].every((t) => t.style.backgroundImage.includes('data:image'))", 6000));

    // kaynaklar arası oynatma
    await js('setTime(19.3); play()');
    await wait(1500);
    const crossing = await js("({ t: timeline.time, a: sources[0].video.style.visibility, b: sources[1].video.style.visibility, playing: !sources[1].video.paused })");
    await js('pause()');
    expect('playback crosses from video A to B', crossing.t > 20 && crossing.b === 'visible' && crossing.a === 'hidden' && crossing.playing, JSON.stringify(crossing));

    // C: sadece listeye (timeline'a değil)
    const cId = await js(`loadSource({ id: nextSourceId++, name: 'c_green.mp4', path: ${JSON.stringify(fixtures.C)}, url: ${JSON.stringify('file://' + fixtures.C)} })
      .then((s) => { sources.push(s); createMediaItem(s); analyzeSource(s); return s.id; })`);
    const drop = (t) => js(`(() => {
      const area = document.querySelector('#trackArea');
      const x = getContent().getBoundingClientRect().left + ${t} * timeline.pps;
      const y = document.querySelector('#videoTrack').getBoundingClientRect().top + 10;
      const dt = new DataTransfer();
      dt.setData('application/x-pixel-source', '${cId}');
      area.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
      area.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    })()`);

    await drop(12);
    expect('drop on 2nd half of a clip -> goes after it', (await js(videoClips)) === 'a:0.0-20.0 c:20.0-24.0 b:24.0-32.0', await js(videoClips));
    await js('undo()');
    expect('undo removes the dropped clip', (await js(videoClips)) === 'a:0.0-20.0 b:20.0-28.0');
    await drop(5);
    expect('drop on 1st half -> goes before it', (await js(videoClips)) === 'c:0.0-4.0 a:4.0-24.0 b:24.0-32.0', await js(videoClips));
    await js('undo()');
    await drop(40);
    expect('drop in empty space -> stays there', (await js(videoClips)).endsWith('c:40.0-44.0'), await js(videoClips));
    await js('undo()');

    await js("document.querySelectorAll('.media-item')[2].querySelector('.media-add').click()");
    expect('+ button appends to the end', (await js(videoClips)).endsWith('c:28.0-32.0'), await js(videoClips));

    expect('video without sound -> NO AUDIO clip', await waitFor("[...document.querySelectorAll('#audioTrack .clip')].some((c) => c.classList.contains('no-audio'))", 6000));

    // silme + geri alma
    await js("document.querySelectorAll('.media-item')[1].querySelector('.media-remove').click()");
    expect('removing a used video removes its clips', !(await js(videoClips)).includes('b:'), await js(videoClips));
    expect('removed video is hidden in the list', await js("document.querySelectorAll('.media-item')[1].hidden"));
    await js('undo()');
    expect('undo brings the video and clips back', (await js(videoClips)).includes('b:20.0-28.0') && !(await js("document.querySelectorAll('.media-item')[1].hidden")));
  }
};
