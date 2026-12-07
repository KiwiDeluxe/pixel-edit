// Proje: kaydet / aç (birebir aynı mı), kaydedilmedi yıldızı, son projeler, eski (v1) dosyalar,
// kayıp video, bozuk dosya, proje boyutu, yeni proje
const fs = require('fs');
const path = require('path');

const summary = "JSON.stringify({ res: [project.width, project.height], media: mediaClips.map((c) => [c.type, getSource(c.sourceId).name, c.start, c.end, c.in, c.volume]), text: textClips.map((c) => [c.text, c.start, c.end, c.inEffect, c.size, c.x]) })";

module.exports = {
  name: 'project',
  run: async ({ js, expect, wait, importFixture, dialogs, work, fixtures, reload }) => {
    await importFixture('A');
    await importFixture('B');
    await js("setTime(3); addText(); Object.assign(textClips[0], { text: 'SAVE ME', inEffect: 'fade' }); document.activeElement.blur(); buildTracks(); true");
    expect('unsaved project shows a star', (await js("document.querySelector('#projectName').textContent")).endsWith('*'));

    const file = path.join(work, 'my_project.pxe');
    dialogs.saveQueue.push(file);
    await js('saveProject()');
    expect('Cmd+S writes the .pxe file', fs.existsSync(file));
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect('file is version 2 with both videos', saved.version === 2 && saved.sources.length === 2);
    expect('relative video paths are stored', saved.sources.every((s) => s.relativePath));
    expect('title = file name, no star', (await js("document.querySelector('#projectName').textContent")) === 'my_project');

    await js("record(() => { textClips[0].text = 'CHANGED'; }); buildTracks()");
    expect('edit -> star again', (await js("document.querySelector('#projectName').textContent")).endsWith('*'));
    await js('undo()');
    expect('undo back to saved state -> star gone', (await js("document.querySelector('#projectName').textContent")) === 'my_project');

    const before = await js(summary);
    await reload();
    await js(`openProject(${JSON.stringify(file)})`);
    await wait(300);
    expect('reopened project is identical', (await js(summary)) === before);
    const recent = await js('window.pixelEdit.getRecentProjects().then((list) => list.map((p) => p.name))');
    expect('project is in the recent list', recent.includes('my_project'), recent.join(','));

    // eski tek videolu proje (version 1)
    const v1 = path.join(work, 'old.pxe');
    fs.writeFileSync(v1, JSON.stringify({
      app: 'pixel-edit', version: 1, source: { name: 'a.mp4', path: fixtures.A },
      mediaClips: [{ id: 1, type: 'video', start: 0, end: 5, in: 0 }, { id: 2, type: 'audio', start: 0, end: 5, in: 0 }],
      textClips: [{ id: 3, type: 'text', text: 'OLD', font: 'Roboto Condensed', weight: '400', size: 80, pixelate: 50, sharp: false, color: '#ffffff', outline: '#000000', outlineW: 0, x: 0.5, y: 0.5, start: 0, end: 2 }],
      nextId: 4
    }));
    await js(`openProject(${JSON.stringify(v1)})`);
    await wait(300);
    const old = await js("({ sources: sources.length, sourceIds: mediaClips.map((c) => c.sourceId).join(), effects: textClips[0].inEffect + '/' + textClips[0].loopEffect })");
    expect('old v1 project opens (converted)', old.sources === 1 && old.sourceIds === '1,1', JSON.stringify(old));
    expect('old texts get default effect settings', old.effects === 'none/none');

    // kayıp video -> "videoyu bul" penceresi
    const lost = path.join(work, 'lost.pxe');
    fs.writeFileSync(lost, JSON.stringify({ ...saved, sources: [{ id: 1, name: 'a.mp4', path: '/nope/a.mp4', relativePath: '../nope/a.mp4' }], mediaClips: saved.mediaClips.filter((c) => c.sourceId === 1) }));
    dialogs.openQueue.push(fixtures.A);
    await js(`openProject(${JSON.stringify(lost)})`);
    await wait(300);
    expect('missing video -> asks to locate it, then opens', (await js('sources.length && sources[0].path')) === fixtures.A);

    // bozuk dosya
    const bad = path.join(work, 'bad.pxe');
    fs.writeFileSync(bad, '{"hello": 1}');
    await js(`window.__alerts = []; openProject(${JSON.stringify(bad)})`);
    await wait(200);
    expect('invalid file -> friendly error', (await js('window.__alerts.join()')).includes('not a valid'));

    // proje boyutu
    await js(`openProject(${JSON.stringify(file)})`);
    await wait(300);
    const size0 = await js('textClips[0].size');
    await js("changeResolution('1080x1920')");
    expect('project size -> 9:16 vertical', (await js("project.width + 'x' + project.height")) === '1080x1920');
    expect('text scales with the short side', (await js('textClips[0].size')) === Math.round(size0 * 1.5));
    await js('undo()');
    expect('undo restores the size', (await js("project.width + 'x' + project.height + ':' + textClips[0].size")) === `1280x720:${size0}`);

    await js('newProject()');
    expect('new project clears everything', (await js("sources.length + mediaClips.length + textClips.length + ':' + document.querySelector('#projectName').textContent")) === '0:untitled_project');
  }
};
