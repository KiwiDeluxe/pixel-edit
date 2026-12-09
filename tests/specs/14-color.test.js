// Renkli arka plan (+ COLOR): ekranı dolduran düz renk klibi, V1 / V2, export, kaydet/aç (renk resmi yeniden üretilir)
const fs = require('fs');
const path = require('path');

const isWhite = ([r, g, b]) => r > 235 && g > 235 && b > 235;
const isBlack = ([r, g, b]) => r + g + b < 30;

module.exports = {
  name: 'color',
  run: async ({ js, expect, wait, work, dialogs, reload, frameColor }) => {
    // boş projede beyaz: 1080p proje başlar, V1'de 5 sn
    await js("document.querySelector('#colorBtn').click(); true");
    expect('+ COLOR opens the color picker with swatches', await js("!document.querySelector('#colorPop').hidden && document.querySelectorAll('#colorSwatches button').length === 8"));
    await js("document.querySelector('#colorSwatches [data-color=\"#ffffff\"]').click(); true");
    await wait(800);
    const info = await js("(() => { const s = sources[0]; const c = mediaClips.find((m) => m.sourceId === s.id); return { res: project.width + 'x' + project.height, color: s.color, type: c.type, len: c.end - c.start, meta: s.item.querySelector('.media-meta').textContent, pop: document.querySelector('#colorPop').hidden }; })()");
    expect('white background clip on V1 (5 s) in a 1080p project', info.res === '1920x1080' && info.color === '#ffffff' && info.type === 'video' && info.len === 5 && info.pop, JSON.stringify(info));
    expect('listed as COLOR in MEDIA', info.meta === 'COLOR  ·  #FFFFFF', info.meta);

    // V2'de siyah renk, PIP
    await js("addColor('#000000').then(() => true)");
    await js("(() => { const black = sources.find((s) => s.color === '#000000'); mediaClips = mediaClips.filter((c) => c.sourceId !== black.id); insertSourceAt(black, 0, { layer: 'overlay' }); selectClip(mediaClips.find((c) => c.type === 'overlay').id); document.querySelector('#framePip').click(); setTime(1); return true; })()");
    await wait(300);
    expect('color fills the frame in the preview (no bars)', await js("getComputedStyle(sources[0].video).objectFit === 'fill'"));

    const out = path.join(work, 'color.mp4');
    const r = await js(`runExport(${JSON.stringify(out)})`);
    await js("document.querySelector('#exportClose').click()");
    expect('export with color clips works', r && r.ok, r && r.error);
    const corner = frameColor(out, 1, 4, 1070);
    const pip = frameColor(out, 1, 960 + 576, 540 - 302);
    expect('exported frame is white edge to edge', isWhite(corner), corner.join(','));
    expect('black color as picture-in-picture on V2', isBlack(pip), pip.join(','));

    // kaydet / aç: renk resmi silinse bile yeniden üretilir
    const file = path.join(work, 'color.pxe');
    dialogs.saveQueue.push(file);
    await js('saveProject(true)');
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect('project saves the color', saved.sources.some((s) => s.color === '#ffffff'));
    fs.rmSync(saved.sources.find((s) => s.color === '#ffffff').path, { force: true });
    await reload();
    await js(`openProject(${JSON.stringify(file)})`);
    await wait(600);
    expect('reopened: color comes back even if its image was deleted', await js("sources.some((s) => s.color === '#ffffff' && s.width > 0) && mediaClips.length === 2"));
  }
};
