// Yapay zeka sesi (TTS) + 8-bit ses efekti (bitcrusher):
// model indirme, Türkçe/İngilizce anlaşılırlık (Whisper ile geri dinleme), perde/hız ayarları, "yazıya sığdır",
// timeline (A2 VOICE), oynatma, geri alma, yeniden yapma (EDIT VOICE), iptal, kaydet/aç, export,
// 8-bit efektin önizleme (AudioWorklet) ile export hesabının birebir aynı olması.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const { crushSamples } = require('../../exporter');

const norm = (s, lang) => s.toLocaleLowerCase(lang).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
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

// Ses dosyasını 16 kHz tek kanal sayılara çevir
const samples16k = (file) => {
  const out = spawnSync(ffmpegPath, ['-loglevel', 'error', '-i', file, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }).stdout;
  return new Float32Array(out.buffer, out.byteOffset, out.length / 4);
};

// Konuşmanın ortalama perdesi (Hz): 40ms pencerelerde otokorelasyon, sesli pencerelerin medyanı
const pitchOf = (file) => {
  const x = samples16k(file);
  const sr = 16000;
  const W = 640;
  const found = [];
  for (let s = 0; s + W * 2 < x.length; s += 320) {
    let energy = 0;
    for (let i = 0; i < W; i++) energy += x[s + i] * x[s + i];
    if (energy / W < 1e-3) continue;
    let best = 0;
    let lag = 0;
    for (let L = Math.floor(sr / 500); L <= Math.floor(sr / 70); L++) {
      let c = 0;
      let n1 = 0;
      let n2 = 0;
      for (let i = 0; i < W; i++) {
        c += x[s + i] * x[s + i + L];
        n1 += x[s + i] * x[s + i];
        n2 += x[s + i + L] * x[s + i + L];
      }
      c /= Math.sqrt(n1 * n2) + 1e-9;
      if (c > best) {
        best = c;
        lag = L;
      }
    }
    if (best > 0.6) found.push(sr / lag);
  }
  found.sort((a, b) => a - b);
  return found[Math.floor(found.length / 2)] || 0;
};

const EN = 'Hello everyone! This is my new pixel video editor.';
const TR = 'Merhaba arkadaşlar, bugün yeni bir şey deneyeceğiz.';
const voiceClips = "mediaClips.filter((c) => c.type === 'voice').sort((a, b) => a.start - b.start)";
const setPrefs = (js, prefs) => js(`Object.assign(voicePrefs, ${JSON.stringify(prefs)}); saveVoicePrefs(); true`);
// tek satırlık hızlı üretim (pencereyi kullanmadan): { ok, path, duration, lang }
const speak = (js, options) => js(`window.pixelEdit.speak(${JSON.stringify({ seed: 3, steps: 5, lang: 'auto', voice: 'F2', speed: 1, pitch: 0, ...options })})`);

module.exports = {
  name: 'voice',
  timeout: 900000, // ilk çalıştırmada ses modeli (400 MB) iner
  run: async ({ js, expect, wait, importFixture, work, dialogs, reload, audioLevel, drag }) => {
    // --- 8-bit efekt: önizleme (AudioWorklet) ile export (exporter.js) AYNI sesi üretmeli
    const sine = Array.from({ length: 4800 }, (_, i) => 0.8 * Math.sin((2 * Math.PI * 440 * i) / 48000));
    const settings = { bits: 4, rate: 6000, mix: 1 };
    const fromWorklet = await js(`(async () => {
      const ctx = new OfflineAudioContext(1, 4800, 48000);
      await ctx.audioWorklet.addModule('js/crusher-worklet.js');
      const buffer = ctx.createBuffer(1, 4800, 48000);
      buffer.copyToChannel(Float32Array.from(${JSON.stringify(sine)}), 0);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const crusher = new AudioWorkletNode(ctx, 'pixel-crusher');
      crusher.parameters.get('bits').value = ${settings.bits};
      crusher.parameters.get('rate').value = ${settings.rate};
      crusher.parameters.get('mix').value = ${settings.mix};
      source.connect(crusher).connect(ctx.destination);
      source.start();
      return Array.from((await ctx.startRendering()).getChannelData(0));
    })()`);
    const fromExport = crushSamples(Float32Array.from(sine), 1, 48000, settings);
    const maxDiff = Math.max(...fromWorklet.map((v, i) => Math.abs(v - fromExport[i])));
    expect('8-bit: preview and export compute the exact same sound', maxDiff < 1e-5, maxDiff);
    expect('8-bit: 4 bits = at most 16 sound levels', new Set(Array.from(fromExport, (v) => v.toFixed(5))).size <= 16);
    const runs = fromExport.reduce((n, v, i) => n + (i > 0 && v === fromExport[i - 1] ? 1 : 0), 0);
    expect('8-bit: low sample rate holds each sample (6 kHz of 48 kHz = ~8x)', runs > 4800 * 0.8, runs);
    const half = crushSamples(Float32Array.from(sine), 1, 48000, { ...settings, mix: 0.5 });
    expect('8-bit: MIX blends the clean and crushed sound', Math.abs(half[123] - (sine[123] + fromExport[123]) / 2) < 1e-5);

    // --- proje: 20 sn video, sesini kısalım ki sadece yapay zeka sesi ölçülsün
    await importFixture('A');
    await js("mediaClips.find((c) => c.type === 'audio').volume = 0; true");
    await js(`(() => {
      textClips.push(newTextClip({ text: ${JSON.stringify(EN)}, start: 1, end: 5.5 }));
      textClips.push(newTextClip({ text: ${JSON.stringify(TR)}, start: 8, end: 13 }));
      textClips.push(newTextClip({ text: 'ignored line', start: 15, end: 17 }));
      buildTracks();
      return true;
    })()`);
    await setPrefs(js, { voice: 'F2', blendVoice: 'F4', blend: 40, smile: 40, speed: 1.05, pitch: 5, crush: false, lang: 'auto', quality: 'fast', fit: true, oneTake: false, seed: 11 });

    // --- pencere: yazılar listelenir, sadece işaretliler okunur
    await js('selectClip(null); openVoiceDialog()');
    await wait(200);
    expect('AI VOICE dialog lists every text + a custom line', (await js("document.querySelectorAll('#voiceLines .voice-line').length")) === 4);
    expect('nothing selected: all texts are ticked', (await js("voiceLines.filter((l) => l.checked).length")) === 3);
    expect('HYPE preset is highlighted', await js("!!document.querySelector('#voicePresets .active') && document.querySelector('#voicePresets .active').dataset.preset === 'hype'"));
    // anlaşılırlık ölçümü gülümsemesiz (testteki küçük Whisper modeli tiz sesi zor anlıyor; büyük model gülümsemeliyi de %0 hatayla anlıyor)
    await setPrefs(js, { smile: 0 });
    await js("voiceLines[2].checked = false; renderVoiceLines(); true");

    const t0 = Date.now();
    const made = await js('generateVoices()');
    expect('voices generated (model downloaded by the app on first use)', made && made.ok && made.made.length === 2, made && (made.error || made.made.length));
    expect('dialog shows DONE', await js("document.querySelector('#voicePhase').textContent.startsWith('DONE')"));
    console.log(`    (generated 2 lines in ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    await js('closeVoiceDialog()');

    const clips = await js(`${voiceClips}.map((c) => ({ start: c.start, end: c.end, text: c.voiceText, lang: c.voiceSettings.lang, textId: c.textId, src: getSource(c.sourceId).path }))`);
    expect('each voice starts exactly when its text appears', clips[0].start === 1 && clips[1].start === 8, JSON.stringify(clips.map((c) => c.start)));
    expect('language detected: English / Turkish', clips[0].lang === 'en' && clips[1].lang === 'tr', clips.map((c) => c.lang).join(','));
    expect('voices fit inside their texts', clips[0].end <= 5.5 + 0.05 && clips[1].end <= 13 + 0.05, clips.map((c) => c.end.toFixed(2)).join(','));
    expect('voice files saved in the app folder', clips.every((c) => fs.existsSync(c.src) && c.src.includes('voices')));
    expect('A2 VOICE track shows the clips', (await js("document.querySelectorAll('#voiceTrack .clip').length")) === 2);
    expect('voice sources stay out of the MEDIA list', (await js("document.querySelectorAll('#mediaList .media-item').length")) === 1);
    expect('generation is one undo step', await js(`(() => { undo(); const gone = ${voiceClips}.length === 0; redo(); return gone && ${voiceClips}.length === 2; })()`));

    // --- anlaşılırlık: uygulamanın kendi altyazı motoru (Whisper FAST) sesi geri dinlesin
    // her ses ayrı dinlenir (Whisper tek dile zorlanınca öbür dildeki kısmı çevirip duruyor)
    const onlyVoice = (i) => `(() => { const job = buildAudioJob(); const c = ${voiceClips}[${i}];
      job.audioClips = job.audioClips.filter((a) => a.sourceId === c.sourceId); return job; })()`;
    const heardEn = await js(`window.pixelEdit.transcribe(${onlyVoice(0)}, { quality: 'fast', language: 'en' })`);
    const en = heardEn.words.map((w) => w.text).join(' ');
    expect('English voice is understood (Whisper word error < 20%)', wer(EN, en, 'en') < 0.2, `${(wer(EN, en, 'en') * 100).toFixed(0)}% "${en}"`);
    const heardTr = await js(`window.pixelEdit.transcribe(${onlyVoice(1)}, { quality: 'fast', language: 'tr' })`);
    const tr = heardTr.words.map((w) => w.text).join(' ');
    expect('Turkish voice is understood (Whisper word error < 35%)', wer(TR, tr, 'tr') < 0.35,
      `${(wer(TR, tr, 'tr') * 100).toFixed(0)}% "${tr}" ${heardTr.error || ''}`);

    // --- perde ve hız ayarları gerçekten etkili
    const base = await speak(js, { text: EN });
    const high = await speak(js, { text: EN, pitch: 5 });
    const fast = await speak(js, { text: EN, speed: 1.4 });
    const ratio = pitchOf(high.path) / pitchOf(base.path);
    expect('PITCH +5 semitones raises the voice ~1.33x', Math.abs(ratio - 1.335) < 0.12, ratio.toFixed(3));
    expect('PITCH keeps the length', Math.abs(high.duration - base.duration) < 0.05, `${base.duration.toFixed(2)} / ${high.duration.toFixed(2)}`);
    expect('SPEED 1.4x reads faster', fast.duration < base.duration / 1.25, `${base.duration.toFixed(2)} -> ${fast.duration.toFixed(2)}`);
    const fitted = await speak(js, { text: EN, fitTo: base.duration * 0.75 });
    expect('FIT TO TEXT speeds up to fit a short text', fitted.duration <= base.duration * 0.78, `${base.duration.toFixed(2)} -> ${fitted.duration.toFixed(2)}`);
    const same = await speak(js, { text: EN });
    expect('same settings + same take = same voice', Math.abs(same.duration - base.duration) < 1e-3);
    const blended = await speak(js, { text: EN, voice: 'F2', blendVoice: 'M5', blend: 0.6 });
    expect('BLEND with a male voice lowers the pitch', pitchOf(blended.path) < pitchOf(base.path) * 0.85, `${pitchOf(base.path).toFixed(0)} -> ${pitchOf(blended.path).toFixed(0)} Hz`);

    // --- SMILE: gülümseyerek konuşma (tını + perde birlikte ~%9 yukarı, süre aynı, anlaşılır)
    const smiling = await speak(js, { text: EN, smile: 1 });
    const smileRatio = pitchOf(smiling.path) / pitchOf(base.path);
    expect('SMILE raises the voice a little (~1.09x)', smileRatio > 1.04 && smileRatio < 1.15, smileRatio.toFixed(3));
    expect('SMILE keeps the length', Math.abs(smiling.duration - base.duration) < 0.05);

    // --- KOKORO: İngilizce için çok doğal sesler (ilk kullanımda uygulama indirir)
    const kokoro = await speak(js, { text: EN, voice: 'af_heart', blendVoice: 'af_bella', blend: 0.5 });
    expect('Kokoro English voice works (model downloaded by the app)', kokoro && kokoro.ok && kokoro.lang === 'en', kokoro && kokoro.error);
    expect('Kokoro voice is a girl voice (pitch ~200 Hz)', pitchOf(kokoro.path) > 170, pitchOf(kokoro.path).toFixed(0));
    const kFast = await speak(js, { text: EN, voice: 'af_heart', speed: 1.4 });
    expect('Kokoro SPEED works', kFast.duration < kokoro.duration / 1.2, `${kokoro.duration.toFixed(2)} -> ${kFast.duration.toFixed(2)}`);
    const kFit = await speak(js, { text: EN, voice: 'af_heart', fitTo: kokoro.duration * 0.8 });
    expect('Kokoro FIT TO TEXT fits, without reading faster than needed', kFit.duration <= kokoro.duration * 0.8 && kFit.duration > kokoro.duration * 0.6, `${kokoro.duration.toFixed(2)} -> ${kFit.duration.toFixed(2)}`);
    const trFallback = await speak(js, { text: TR, voice: 'af_heart', trVoice: { voice: 'F2', blendVoice: 'F4', blend: 0.4, pitch: 5 } });
    expect('Turkish line with an English-only voice is read by the Turkish voice', trFallback.ok && trFallback.lang === 'tr', trFallback.error || trFallback.lang);
    // uygulamanın altyazı motoru Kokoro sesini anlıyor mu?
    await js(`(async () => {
      const clip = ${voiceClips}[0];
      const src = await loadSource({ id: nextSourceId++, name: 'k', path: ${JSON.stringify(kokoro.path)}, url: 'file://' + ${JSON.stringify(kokoro.path)}, kind: 'voice' });
      sources.push(src);
      window.__kokoroJob = { duration: timeline.duration, sources: [{ id: src.id, path: src.path }],
        audioClips: [{ sourceId: src.id, start: 1, end: 1 + src.duration, in: 0, volume: 100, fadeIn: 0, fadeOut: 0, crush: null }] };
      return true;
    })()`);
    const heardK = await js("window.pixelEdit.transcribe(window.__kokoroJob, { quality: 'fast', language: 'en' })");
    const kText = heardK.words.map((w) => w.text).join(' ');
    expect('Kokoro voice is understood (Whisper word error < 20%)', wer(EN, kText, 'en') < 0.2, `${(wer(EN, kText, 'en') * 100).toFixed(0)}% "${kText}"`);

    // pencere: iki ses grubu, İngilizce ses seçiliyken "Türkçe satırları kim okusun" görünür
    await js("Object.assign(voicePrefs, VOICE_PRESETS.cheerful); openVoiceDialog()");
    await wait(200);
    expect('dialog shows English (13) + Turkish/English (10) voices', await js("document.querySelectorAll('#voiceGridEn button').length === 13 && document.querySelectorAll('#voiceGrid button').length === 10"));
    expect('CHEERFUL: English girl voice, Turkish fallback shown', await js("document.querySelector('#voiceGridEn .active').dataset.voice === 'af_heart' && !document.querySelector('#voiceTrRow').hidden"));
    expect('blend list only has voices of the same kind', await js("[...document.querySelectorAll('#voiceBlendVoice option')].every((o) => !o.value || isEnglishVoice(o.value))"));
    await js("document.querySelector('#voiceGrid [data-voice=F3]').click(); true");
    expect('picking a Turkish voice hides the fallback + clears an English blend', await js("document.querySelector('#voiceTrRow').hidden && voicePrefs.blendVoice === ''"));
    await js("closeVoiceDialog(); Object.assign(voicePrefs, { voice: 'F2', blendVoice: 'F4', blend: 40, pitch: 5 }); true");

    // --- oynatma: ses klibinin olduğu yerde sesi çalar, 8-bit açılınca efekt devreye girer
    await js(`(() => { const c = ${voiceClips}[0]; c.crush = true; selectClip(c.id); setTime(c.start + 0.4); play(); return true; })()`);
    await wait(500);
    const playing = await js(`(() => { const c = ${voiceClips}[0]; const s = getSource(c.sourceId); return { paused: s.audio.paused, mix: s.crusher && s.crusher.parameters.get('mix').value, gain: s.gain.gain.value }; })()`);
    await js('pause(); true');
    expect('voice plays on the timeline', playing.paused === false && playing.gain > 0.5, JSON.stringify(playing));
    expect('8-bit effect is live in the preview', playing.mix === 1, JSON.stringify(playing));
    expect('inspector shows the voice + 8-bit controls', await js("!document.querySelector('#voiceControls').hidden && document.querySelector('[data-mprop=crush]').checked"));
    expect('crushed clip is marked on the timeline', await js("document.querySelectorAll('#voiceTrack .clip-crushed').length === 1"));
    await js("document.querySelector('#crushPresets [data-preset=crunch]').click(); true");
    expect('8-bit presets set bits + rate', await js(`(() => { const c = ${voiceClips}[0]; return c.crushBits === 3 && c.crushRate === 3000; })()`));

    // --- yazıyı kaydırınca sesi de beraber kayar
    await js('fitZoom(); true');
    await wait(100);
    const grab = await js(`(() => {
      const text = textClips.find((t) => t.text === ${JSON.stringify(EN)});
      const r = clipEl(text.id).getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), pps: timeline.pps, voice: ${voiceClips}[0].start };
    })()`);
    await drag(grab.x, grab.y, Math.round(grab.pps), 0);
    const shifted = await js(`(() => ({ text: textClips.find((t) => t.text === ${JSON.stringify(EN)}).start, voice: ${voiceClips}[0].start }))()`);
    expect('dragging a text moves its voice too', shifted.text > 1.5 && Math.abs((shifted.voice - grab.voice) - (shifted.text - 1)) < 1e-6, JSON.stringify(shifted));
    await js('undo()');
    expect('undo puts both back', await js(`${voiceClips}[0].start === 1`));

    // --- export: sesler videoda, 8-bit efekt sesi değiştiriyor
    const out1 = path.join(work, 'voice_crushed.mp4');
    const r1 = await js(`runExport(${JSON.stringify(out1)})`);
    await js("document.querySelector('#exportClose').click()");
    await js(`${voiceClips}[0].crush = false; true`);
    const out2 = path.join(work, 'voice_clean.mp4');
    const r2 = await js(`runExport(${JSON.stringify(out2)})`);
    await js("document.querySelector('#exportClose').click()");
    expect('export with AI voices works', r1.ok && r2.ok, (r1.error || '') + (r2.error || ''));
    const speechLevel = audioLevel(out2, 1.2, 1.5);
    const silent = audioLevel(out2, 6.2, 1);
    expect('voice is heard in the exported video', speechLevel > -35, speechLevel);
    expect('silence between the voices (video sound muted)', silent < -60 || silent === null, silent);
    // aynı yerin dalgalarını karşılaştır: fark, sesin kendisine göre belirgin olmalı (efektsiz = birebir aynı)
    const segment = (file) => {
      const out = spawnSync(ffmpegPath, ['-loglevel', 'error', '-ss', '1.2', '-t', '1.5', '-i', file, '-ac', '1', '-f', 'f32le', '-'], { maxBuffer: 1 << 26 }).stdout;
      return new Float32Array(out.buffer, out.byteOffset, out.length / 4);
    };
    const crushed = segment(out1);
    const clean = segment(out2);
    let diff = 0;
    let power = 0;
    for (let i = 0; i < Math.min(crushed.length, clean.length); i++) {
      diff += (crushed[i] - clean[i]) ** 2;
      power += clean[i] ** 2;
    }
    const changeDb = 10 * Math.log10(diff / power);
    expect('8-bit effect is in the exported sound', changeDb > -25, `difference ${changeDb.toFixed(1)} dB`);

    // --- EDIT VOICE: aynı yerde yeni sesle değiştir (tek geri alma adımı)
    const before = await js(`${voiceClips}.map((c) => c.id)`);
    await js(`openVoiceDialog({ target: ${voiceClips}[1] })`);
    await wait(150);
    expect('EDIT VOICE opens with the clip text', await js(`document.querySelector('#voiceLines .voice-text').value === ${JSON.stringify(TR)}`));
    await js("voicePrefs.voice = 'M1'; true");
    const redone = await js('generateVoices()');
    const after = await js(`${voiceClips}.map((c) => ({ id: c.id, start: c.start, voice: c.voiceSettings.voice }))`);
    expect('EDIT VOICE replaces the clip in place', redone.ok && after.length === 2 && after[1].start === 8 && after[1].voice === 'M1' && after[1].id !== before[1], JSON.stringify(after));
    await js('closeVoiceDialog(); undo()');
    expect('undo brings the old voice back', await js(`${voiceClips}[1].id === ${before[1]}`));

    // --- READ ALOUD: yazının seçili kelimelerini okut
    await js(`(() => {
      const text = textClips.find((t) => t.text === ${JSON.stringify(TR)});
      selectClip(text.id);
      const box = document.querySelector('#textProps [data-prop="text"]');
      box.focus();
      box.setSelectionRange(0, 'Merhaba arkadaşlar'.length);
      document.querySelector('#readAloud').click();
      return true;
    })()`);
    await wait(200);
    const lines = await js('voiceLines.filter((l) => l.checked).map((l) => l.text)');
    expect('READ ALOUD reads only the selected words', lines.length === 1 && lines[0] === 'Merhaba arkadaşlar', JSON.stringify(lines));
    await js('closeVoiceDialog()');

    // --- PREVIEW: çalışırken ilerleme çubuğu görünür (ilk seferde model inerken boş "..." kalmasın), sonra ses çalar
    await js('openVoiceDialog()');
    await wait(200);
    const previewing = js('previewVoice()');
    await wait(150);
    expect('PREVIEW shows the progress screen while working', await js("!document.querySelector('#voiceWorking').hidden && document.querySelector('#voicePhase').textContent.includes('PREVIEW')"));
    await previewing;
    expect('PREVIEW plays the voice and returns to the form', await js("!document.querySelector('#voiceForm').hidden && !!previewAudio"));
    await js('stopVoicePreview(); closeVoiceDialog()');

    // --- iptal
    const pending = js(`window.pixelEdit.speak(${JSON.stringify({ text: (EN + ' ').repeat(6), steps: 10, voice: 'F1' })})`);
    await wait(700);
    await js('window.pixelEdit.cancelSpeak()');
    const cancelled = await pending;
    expect('cancel stops the voice engine', cancelled && cancelled.cancelled, JSON.stringify(cancelled));
    const again = await speak(js, { text: 'Works again.' });
    expect('works again after cancel', again && again.ok, again && again.error);

    // --- kaydet / aç: sesler ve 8-bit ayarları korunur; silinmiş ses dosyası sorun çıkarmaz
    await js(`${voiceClips}[0].crush = true; ${voiceClips}[0].crushBits = 5; true`);
    const file = path.join(work, 'voice.pxe');
    dialogs.saveQueue.push(file);
    await js('saveProject(true)');
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect('project saves voice sources', saved.sources.filter((s) => s.kind === 'voice').length === 2, JSON.stringify(saved.sources.map((s) => s.kind)));
    await reload();
    await js(`openProject(${JSON.stringify(file)})`);
    await wait(500);
    const reopened = await js(`${voiceClips}.map((c) => ({ start: c.start, crush: c.crush, bits: c.crushBits, ok: !!getSource(c.sourceId) && getSource(c.sourceId).duration > 0 }))`);
    expect('reopened: voice clips + 8-bit settings are back', reopened.length === 2 && reopened[0].crush && reopened[0].bits === 5 && reopened.every((c) => c.ok), JSON.stringify(reopened));
    expect('reopened: voices not in the MEDIA list', (await js("document.querySelectorAll('#mediaList .media-item').length")) === 1);

    fs.rmSync(clips[0].src, { force: true });
    await reload();
    await js(`openProject(${JSON.stringify(file)})`);
    await wait(500);
    expect('a deleted voice file is skipped without asking', (await js(`${voiceClips}.length`)) === 1 && (await js('isReady()')));
  }
};
