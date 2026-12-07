// Otomatik altyazı: doğruluk (kelime hata oranı), zamanlama, satırlar, stiller, düzeltme, geri alma,
// uydurma (halüsinasyon) koruması, iptal, bölme, kaydet/aç, export.
// FAST model kullanılır (ilk çalıştırmada uygulamanın kendi indirme sistemiyle iner).
// BEST modelin Türkçe doğruluğunu da ölçmek için:  PIXEL_EDIT_FULL_TESTS=1 npm test -- subtitles
const fs = require('fs');
const path = require('path');

const norm = (s, lang) => s.toLocaleLowerCase(lang).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
// kelime hata oranı: (eklenen + silinen + yanlış kelime) / doğru kelime sayısı
const wer = (truth, heard, lang) => {
  const ref = norm(truth, lang);
  const hyp = norm(heard, lang);
  const d = Array.from({ length: ref.length + 1 }, (_, i) => [i, ...Array(hyp.length).fill(0)]);
  for (let j = 1; j <= hyp.length; j++) d[0][j] = j;
  for (let i = 1; i <= ref.length; i++) {
    for (let j = 1; j <= hyp.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (ref[i - 1] === hyp[j - 1] ? 0 : 1));
    }
  }
  return d[ref.length][hyp.length] / ref.length;
};

const allText = "textClips.filter((c) => c.subtitle).sort((a, b) => a.start - b.start).map((c) => c.text).join(' ')";
const setPrefs = (js, prefs) => js(`Object.assign(subPrefs, ${JSON.stringify(prefs)}); saveSubPrefs(); true`);

module.exports = {
  name: 'subtitles',
  // ilk çalıştırmada model indirilir; BEST testi (760 MB) için daha uzun süre
  timeout: process.env.PIXEL_EDIT_FULL_TESTS ? 1800000 : 300000,
  run: async ({ js, expect, wait, importFixture, fixtures, speechText, work, dialogs, reload, countPixels }) => {
    if (!fixtures.SPEECH_EN) {
      expect('speech fixtures need macOS "say" (skipped on this system)', true);
      return;
    }

    // --- İngilizce, klasik stil
    await importFixture('SPEECH_EN');
    await setPrefs(js, { language: 'en', quality: 'fast', style: 'classic', upper: false, replace: true });
    await js('openSubsDialog()');
    await wait(200);
    expect('dialog opens with the saved choices', await js("document.querySelector('#subsModal [data-group=quality] .active').dataset.value === 'fast'"));
    const result = await js('generateSubtitles()');
    expect('subtitles generated', result && result.ok && result.words.length > 20, result && (result.error || result.words.length));
    const textEn = await js(allText);
    const werEn = wer(speechText.en.text, textEn, 'en');
    expect('English accuracy: word error rate under 10%', werEn < 0.1, `${(werEn * 100).toFixed(1)}%  "${textEn.slice(0, 60)}..."`);

    const lines = await js("textClips.filter((c) => c.subtitle).sort((a, b) => a.start - b.start).map((c) => ({ s: c.start, e: c.end, t: c.text, w: c.words.length }))");
    expect('first subtitle starts when speech starts (~2s)', Math.abs(lines[0].s - 2.2) < 0.5, lines[0].s.toFixed(2));
    expect('several readable lines', lines.length >= 3, lines.length);
    expect('every line stays at least 0.8s', lines.every((l) => l.e - l.s >= 0.79));
    expect('lines do not overlap', lines.every((l, i) => i === 0 || l.s >= lines[i - 1].e - 0.001));
    const maxChars = await js('maxLineChars(textClips.find((c) => c.subtitle).size)');
    expect('no line is too long to fit', lines.every((l) => l.t.length <= maxChars + 12), `max ${maxChars}`);
    expect('SUBS tab lists every line', (await js("document.querySelectorAll('#subsList .sub-row').length")) === lines.length);
    expect('generation is one undo step', await js("(() => { const n = textClips.length; undo(); const after = textClips.filter((c) => c.subtitle).length; redo(); return n > 0 && after === 0 && textClips.length === n; })()"));

    // --- SUBS listesinden düzeltme
    await js(`(() => { const input = document.querySelector('#subsList .sub-text'); input.focus(); input.value = 'Hello everybody, today'; input.dispatchEvent(new Event('input')); input.dispatchEvent(new Event('change')); input.blur(); })()`);
    const fixed = await js("(() => { const c = textClips.filter((c) => c.subtitle).sort((a, b) => a.start - b.start)[0]; return { text: c.text, words: c.words.map((w) => w.t).join(' ') }; })()");
    expect('typing in the SUBS list fixes the subtitle', fixed.text === 'Hello everybody, today' && fixed.words === 'Hello everybody, today', JSON.stringify(fixed));
    await js('undo()');

    // --- karaoke: söylenen kelimeler vurgu renginde
    await setPrefs(js, { style: 'karaoke' });
    await js('generateSubtitles()');
    const k = await js(`(() => {
      const c = textClips.filter((c) => c.subtitle).sort((a, b) => a.start - b.start)[1];
      const mid = c.start + (c.words[Math.floor(c.words.length / 2)].s + 0.01);
      const colors = karaokeColors(c, mid);
      return { karaoke: c.karaoke, lit: colors.filter((x) => x === c.karaokeColor).length, plain: colors.filter((x) => x === c.color).length, start: c.start, word0: c.words[0].s };
    })()`);
    expect('karaoke: spoken words light up, the rest wait', k.karaoke && k.lit > 0 && k.plain > 0, JSON.stringify(k));
    expect('replace option swaps the old subtitles', (await js("textClips.filter((c) => c.subtitle && !c.karaoke).length")) === 0);

    // export: karaoke vurgusu (sarı) videoda olmalı
    const out = path.join(work, 'subs.mp4');
    const exported = await js(`runExport(${JSON.stringify(out)})`);
    await js("document.querySelector('#exportClose').click()");
    const ky = await js("(() => { const c = textClips.filter((c) => c.subtitle).sort((a, b) => a.start - b.start)[0]; return { t: c.start + c.words[c.words.length - 1].s + 0.05, y: Math.round(c.y * project.height) }; })()");
    const yellow = countPixels(out, ky.t, 0, Math.max(0, ky.y - 30), 640, 60, (r, g, b) => r > 200 && g > 170 && b < 90);
    expect('exported video shows the karaoke highlight', exported.ok && yellow > 50, `${yellow} yellow px`);

    // --- kelime kelime (WORD POP)
    await setPrefs(js, { style: 'pop' });
    await js('generateSubtitles()');
    const pop = await js("textClips.filter((c) => c.subtitle).map((c) => c.text)");
    expect('word pop: one UPPERCASE word per subtitle', pop.length > 20 && pop.every((t) => !/\s/.test(t) && t === t.toUpperCase()), pop.slice(0, 5).join(' '));

    // --- bölme: kelimeler doğru parçalara
    await setPrefs(js, { style: 'classic' });
    await js('generateSubtitles()');
    const split = await js(`(() => {
      const c = textClips.filter((c) => c.subtitle && c.words.length >= 4).sort((a, b) => a.start - b.start)[0];
      const before = c.text;
      const cut = c.start + (c.words[1].e + c.words[2].s) / 2;
      record(() => splitClip(c, cut));
      const right = textClips.filter((x) => x.subtitle && x.start === cut)[0];
      return { before, left: c.text, right: right && right.text, rightFirstWord: right && right.words[0].s };
    })()`);
    expect('splitting a subtitle splits its words', `${split.left} ${split.right}` === split.before && split.rightFirstWord >= 0, JSON.stringify(split));
    await js('undo()');

    // --- kaydet / aç: altyazı bilgileri korunur
    const file = path.join(work, 'subs.pxe');
    dialogs.saveQueue.push(file);
    await js('saveProject()');
    // alan sırasından bağımsız karşılaştır (açarken eski dosyalar için varsayılanlar eklenince sıra değişebilir)
    const canonical = "(() => { const canon = (v) => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).filter((k) => k !== 'sprite').sort().map((k) => [k, canon(v[k])])) : v; return canon(textClips.filter((c) => c.subtitle)); })()";
    const savedSubs = await js(canonical);
    await reload();
    await js(`openProject(${JSON.stringify(file)})`);
    await wait(300);
    const openedSubs = await js(canonical);
    const diff = [];
    savedSubs.forEach((clip, i) => Object.keys({ ...clip, ...(openedSubs[i] || {}) }).forEach((key) => {
      if (JSON.stringify(clip[key]) !== JSON.stringify((openedSubs[i] || {})[key])) diff.push(`#${i}.${key}`);
    }));
    expect('subtitles survive save and open', savedSubs.length === openedSubs.length && diff.length === 0, diff.slice(0, 5).join(' '));

    // --- uydurma koruması: sesi olan ama konuşmasız video
    await js('markSaved(); newProject(); true');
    await importFixture('HUM');
    const hum = await js('generateSubtitles()');
    expect('no speech -> no made-up subtitles', hum.ok && hum.words.length === 0, JSON.stringify(hum.words || hum.error));
    await js("document.querySelector('#subsDone').click()");

    // --- iptal, sonra tekrar çalışabilmeli
    await js('markSaved(); newProject(); true');
    await importFixture('SPEECH_TR');
    const pending = js('generateSubtitles()');
    await wait(400);
    await js("document.querySelector('#subsCancel').click()");
    const cancelled = await pending;
    expect('cancel stops the AI', cancelled && cancelled.cancelled, JSON.stringify(cancelled));

    // --- Türkçe (FAST) + kaydırılmış klip: zamanlar timeline'a göre
    await js("mediaClips.forEach((c) => { c.start += 5; c.end += 5; }); buildTracks(); true");
    await setPrefs(js, { language: 'tr', quality: 'fast', style: 'classic' });
    const tr = await js('generateSubtitles()');
    const textTr = await js(allText);
    const werTr = wer(speechText.tr.text, textTr, 'tr');
    expect('works again after cancel (Turkish)', tr && tr.ok, tr && tr.error);
    expect('Turkish (FAST) word error rate under 35%', werTr < 0.35, `${(werTr * 100).toFixed(1)}%`);
    expect('subtitles follow the moved clip (+5s)', Math.abs((await js("Math.min(...textClips.filter((c) => c.subtitle).map((c) => c.start))")) - 7.2) < 0.6);

    if (process.env.PIXEL_EDIT_FULL_TESTS) {
      await setPrefs(js, { quality: 'best' });
      const best = await js('generateSubtitles()');
      const heard = await js(allText);
      // harf hata oranı (boşluklar hariç): "alt yazı" / "altyazı" gibi yazım farklarını hata saymaz
      const letters = (t) => norm(t, 'tr').join('').split('');
      const cer = wer(letters(speechText.tr.text).join(' '), letters(heard).join(' '), 'tr');
      expect('Turkish (BEST) letter error rate under 3%', best.ok && cer < 0.03, `${(cer * 100).toFixed(1)}%  "${heard.slice(0, 50)}..."`);
    }
    await js("document.querySelector('#subsDone').click(); true");
    await js("localStorage.removeItem('pixelEditSubsPrefs'); true");
  }
};
