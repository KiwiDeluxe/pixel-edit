// Yazı: ekleme, inspector, pikselleşme, efekt motoru, bütün efektlerin çizimi, PLAY THIS TEXT
module.exports = {
  name: 'text',
  run: async ({ js, expect, wait, importFixture }) => {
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
  }
};
