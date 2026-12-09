// Yazı: ekleme, inspector, pikselleşme, efekt motoru, bütün efektlerin çizimi, PLAY THIS TEXT
module.exports = {
  name: 'text',
  run: async ({ js, expect, wait, importFixture, drag }) => {
    await importFixture('A');
    await js('setTime(2); addText()');
    expect('text clip added at the playhead', (await js("textClips.length + ':' + textClips[0].start")) === '1:2');
    expect('inspector shows text settings', await js("!document.querySelector('#textProps').hidden"));
    expect('text box is focused for typing', (await js('document.activeElement.dataset.prop')) === 'text');
    await js('document.activeElement.blur(); true');

    // slider: çok değişiklik, tek geri alma adımı
    const steps = await js('undoStack.length');
    await js(`(() => { const r = document.querySelector('[data-prop=pixelate]'); [60, 70, 80].forEach((v) => { r.value = v; r.dispatchEvent(new Event('input')); }); r.dispatchEvent(new Event('change')); })()`);
    expect('pixelate slider changes the clip', (await js('textClips[0].pixelate')) === 80);
    expect('slider drag = one undo step', (await js('undoStack.length')) === steps + 1);
    await js('undo()');
    expect('undo restores pixelate', (await js('textClips[0].pixelate')) === 50);

    // pikselleşme derecesi arttıkça kareler büyümeli
    const sizes = await js('[0, 25, 50, 75, 100].map((p) => getPixelSize({ size: 150, pixelate: p }))');
    expect('more pixelate -> bigger pixels', sizes.every((v, i) => i === 0 || v >= sizes[i - 1]) && sizes[0] === 1, sizes.join(' '));

    // efekt motoru (klip 1-4 sn, giriş/çıkış 1 sn)
    const states = await js(`(() => {
      const c = { ...textClips[0], start: 1, end: 4, inDur: 1, outDur: 1, text: 'HELLO WORLD', fxEase: 'linear' };
      const st = (o, t) => computeTextState({ ...c, ...o }, t);
      return {
        fade0: st({ inEffect: 'fade' }, 1).alpha, fadeMid: st({ inEffect: 'fade' }, 1.5).alpha, fadeEnd: st({ inEffect: 'fade' }, 2.5).alpha,
        depix0: st({ inEffect: 'depixelate' }, 1).pixelate, pixOutEnd: st({ outEffect: 'pixelate' }, 3.999).pixelate,
        type: buildChars(c, st({ inEffect: 'typewriter' }, 1.5), 1.5).filter(Boolean).join('').trim(),
        untype: buildChars(c, st({ outEffect: 'untype' }, 3.5), 3.5).filter(Boolean).join('').trim(),
        scaled: getTransitionDurations({ ...c, inEffect: 'fade', outEffect: 'fade', inDur: 3, outDur: 3 })
      };
    })()`);
    expect('fade in: 0 -> 0.5 -> 1', states.fade0 === 0 && Math.abs(states.fadeMid - 0.5) < 0.01 && states.fadeEnd === 1, JSON.stringify([states.fade0, states.fadeMid, states.fadeEnd]));
    expect('depixelate starts fully pixelated', Math.round(states.depix0) === 100);
    expect('pixelate out ends fully pixelated', Math.round(states.pixOutEnd) >= 99);
    expect('typewriter halfway shows half the letters', states.type === 'HELLO', states.type);
    expect('untype halfway', states.untype === 'HELLO', states.untype);
    expect('too long in+out are scaled to fit the clip', states.scaled.inDur === 1.5 && states.scaled.outDur === 1.5);

    // bütün efektler hatasız çizilebilmeli (önizleme ve export aynı fonksiyonu kullanıyor)
    const drawErrors = await js(`(() => {
      const canvas = document.createElement('canvas'); canvas.width = project.width; canvas.height = project.height;
      const ctx = canvas.getContext('2d'); const errors = [];
      const base = { ...textClips[0], start: 0, end: 3, inDur: 1, outDur: 1 };
      const all = [...EFFECTS_IN.map(([v]) => ({ inEffect: v })), ...EFFECTS_OUT.map(([v]) => ({ outEffect: v })), ...EFFECTS_LOOP.map(([v]) => ({ loopEffect: v }))];
      ['smooth', 'linear', 'bounce', 'stepped'].forEach((fxEase) => all.forEach((o) => [0.1, 0.5, 1.5, 2.5, 2.95].forEach((t) => {
        try { drawTextClip(ctx, { ...base, ...o, fxEase, sprite: null }, t); } catch (e) { errors.push(JSON.stringify(o) + ' ' + e.message); }
      })));
      return errors;
    })()`);
    expect('every effect x every easing draws without errors', drawErrors.length === 0, drawErrors.slice(0, 2).join(' | '));

    // PLAY THIS TEXT: yazının sonunda durmalı
    await js("(() => { const c = textClips[0]; c.start = 1; c.end = 1.8; selectClip(c.id); document.querySelector('#previewTextBtn').click(); })()");
    await wait(1400);
    const play = await js('({ playing: timeline.playing, t: timeline.time })');
    expect('PLAY THIS TEXT stops at the end of the text', !play.playing && Math.abs(play.t - 1.8) < 0.05, JSON.stringify(play));
    await js('pause(); true');

    // --- timeline'da yazının uzunluğu: kenarın yakınından tutup çekince uzar (ince tutamacı tam tutturmak gerekmez)
    await js("(() => { textClips = [newTextClip({ text: 'stretch me', start: 2, end: 5 })]; fitZoom(); selectClip(null); return true; })()");
    await wait(200);
    const edge = await js("(() => { const r = clipEl(textClips[0].id).getBoundingClientRect(); return { x: Math.round(r.right - 7), y: Math.round(r.top + r.height / 2), pps: timeline.pps, left: Math.round(r.left + 6) }; })()");
    await drag(edge.x, edge.y, Math.round(edge.pps), 0);
    const grown = await js('[textClips[0].start, textClips[0].end]');
    expect('dragging near the right edge makes the text longer', grown[0] === 2 && Math.abs(grown[1] - 6) < 0.15, JSON.stringify(grown));
    const leftEdge = await js("(() => { const r = clipEl(textClips[0].id).getBoundingClientRect(); return { x: Math.round(r.left + 6), y: Math.round(r.top + r.height / 2) }; })()");
    await drag(leftEdge.x, leftEdge.y, Math.round(edge.pps), 0);
    const shrunk = await js('[textClips[0].start, textClips[0].end]');
    expect('dragging near the left edge makes it start later', Math.abs(shrunk[0] - 3) < 0.15 && Math.abs(shrunk[1] - grown[1]) < 1e-6, JSON.stringify(shrunk));
    const mid = await js("(() => { const r = clipEl(textClips[0].id).getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()");
    const lenBefore = await js('textClips[0].end - textClips[0].start');
    await drag(mid.x, mid.y, Math.round(edge.pps), 0);
    const moved = await js('[textClips[0].start, textClips[0].end]');
    expect('dragging the middle still moves it (same length)', Math.abs(moved[1] - moved[0] - lenBefore) < 1e-6 && moved[0] > shrunk[0] + 0.5, JSON.stringify({ moved, lenBefore, mid }));

    // --- YAZI KUTUSU: uzun yazı kutu genişliğinde alt satıra geçer
    const LONG = 'This is a very long sentence that would never fit on one single line of the video';
    const wrapInfo = await js(`(() => {
      const make = (boxW) => newTextClip({ text: ${JSON.stringify(LONG)}, size: 72, pixelate: 0, boxW, start: 5, end: 8 });
      const wrapped = make(50);
      const open = make(0);
      const w = getTextBox(wrapped, getRes());
      const o = getTextBox(open, getRes());
      return { wrappedW: w.w, wrappedH: w.h, openW: o.w, openH: o.h, video: project.width, isNew: newTextClip().boxW };
    })()`);
    expect('new texts get a box (90% of the video)', wrapInfo.isNew === 90);
    expect('long text wraps inside a 50% box', wrapInfo.wrappedW <= wrapInfo.video * 0.5 + 2 && wrapInfo.wrappedH >= wrapInfo.openH * 2.5, JSON.stringify(wrapInfo));
    expect('box OFF keeps one line (old behaviour)', wrapInfo.openW > wrapInfo.video && wrapInfo.openH < wrapInfo.wrappedH / 2.5);
    const ownBreak = await js("(() => { const a = getTextBox(newTextClip({ text: 'one\\ntwo', boxW: 90 }), getRes()); const b = getTextBox(newTextClip({ text: 'one two', boxW: 90 }), getRes()); return a.h > b.h * 1.8; })()");
    expect('Enter still makes a new line', ownBreak);

    // harf başına efektler (daktilo, gökkuşağı) kaydırılmış yazıda da doğru harfleri gösterir
    const fx = await js(`(() => {
      const clip = newTextClip({ text: ${JSON.stringify(LONG)}, size: 72, pixelate: 0, boxW: 50, start: 5, end: 8, inEffect: 'typewriter', inDur: 2 });
      const half = renderTextSprite({ ...clip, chars: buildChars(clip, { reveal: 0.5, scramble: 0 }, 6) });
      const full = renderTextSprite({ ...clip, chars: Array.from(clip.text) });
      const plain = renderTextSprite(clip);
      const rainbow = renderTextSprite({ ...clip, colors: Array.from(clip.text).map(() => '#ff0000') });
      return { half: [half.width, half.height], full: [full.width, full.height], plain: [plain.width, plain.height], rainbow: [rainbow.width, rainbow.height] };
    })()`);
    expect('typewriter on wrapped text keeps the same box (no jumping)', fx.half.join() === fx.plain.join() && fx.full.join() === fx.plain.join(), JSON.stringify(fx));
    expect('per-letter colors on wrapped text keep the layout', fx.rainbow.join() === fx.plain.join());

    // önizlemede kenar tutamacından sürükle: kutu daralır, yazı daha çok satıra bölünür, tek geri alma adımı
    await js(`(() => {
      textClips = [];
      const clip = newTextClip({ text: ${JSON.stringify(LONG)}, size: 60, pixelate: 0, boxW: 90, x: 0.5, y: 0.5, start: 0, end: 20 });
      textClips.push(clip);
      selectClip(clip.id);
      setTime(1);
      return true;
    })()`);
    await wait(300);
    const handle = await js(`(() => {
      const clip = textClips[0];
      const f = getFrame(clip);
      const r = document.querySelector('#overlay').getBoundingClientRect();
      const k = r.width / project.width;
      return { x: Math.round(r.left + f.sides.r[0] * k), y: Math.round(r.top + f.sides.r[1] * k), h: getTextBox(clip, getRes()).h, half: Math.round(r.width * 0.25) };
    })()`);
    await drag(handle.x, handle.y, -handle.half, 0);
    const after = await js("({ boxW: textClips[0].boxW, h: getTextBox(textClips[0], getRes()).h, label: document.querySelector('[data-label=boxW]').textContent })");
    expect('dragging the side handle narrows the box', after.boxW >= 35 && after.boxW <= 55 && after.label === after.boxW + '%', JSON.stringify(after));
    expect('narrower box = more lines', after.h > handle.h * 1.4, `${handle.h} -> ${after.h}`);
    await js('undo()');
    expect('box resize is one undo step', (await js('textClips[0].boxW')) === 90);
  }
};
