// YAPAY ZEKA SESİ (TTS): yazıları sesli okutma penceresi, üretilen sesleri A2 VOICE kanalına koyma.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

/* ---------- AI VOICE ---------- */

/*
  Akış: pencerede okunacak yazıları seç -> ses / hız / perde ayarla -> GENERATE.
  Ana süreç (voice.js + speaker.js) her satırı bilgisayarda seslendirir, WAV dosyası olarak kaydeder.
  Her WAV bir "voice" kaynağı olur, timeline'da yazının başladığı anda bir ses klibi olarak durur.
*/

// İki ses ailesi:
// - Kokoro: sadece İngilizce, çok doğal/insansı (af_ = Amerikan kadın, bf_ = İngiliz kadın, am_/bm_ = erkek)
// - Supertonic: Türkçe + İngilizce (F = kadın, M = erkek; tarifler ölçülen perde/hıza göre)
const EN_VOICES = [
  ['af_heart', 'HEART', 'warm'], ['af_bella', 'BELLA', 'lively'], ['af_sarah', 'SARAH', 'clear'],
  ['af_nicole', 'NICOLE', 'soft'], ['af_sky', 'SKY', 'airy'], ['af_nova', 'NOVA', 'calm'],
  ['af_aoede', 'AOEDE', 'smooth'], ['af_kore', 'KORE', 'low'], ['bf_emma', 'EMMA', 'british'],
  ['am_michael', 'MICHAEL', 'male'], ['am_puck', 'PUCK', 'male'], ['am_fenrir', 'FENRIR', 'male'],
  ['bm_george', 'GEORGE', 'british m']
];
const VOICES = [
  ['F1', 'F1', 'warm'], ['F2', 'F2', 'bright'], ['F3', 'F3', 'soft'], ['F4', 'F4', 'quick'], ['F5', 'F5', 'low'],
  ['M1', 'M1', 'light'], ['M2', 'M2', 'deep'], ['M3', 'M3', 'quick'], ['M4', 'M4', 'calm'], ['M5', 'M5', 'bass']
];
const isEnglishVoice = (id) => /^[ab][fm]_/.test(id || '');
const voiceName = (id) => ([...EN_VOICES, ...VOICES].find((v) => v[0] === id) || [id, id])[1];

// İngilizce ses seçiliyken Türkçe satırları okuyacak Supertonic sesi
const TR_VOICES = {
  hype: { label: 'HYPE (F2 + F4, bright)', voice: 'F2', blendVoice: 'F4', blend: 0.4, pitch: 5 },
  ...Object.fromEntries(VOICES.map(([id, , tag]) => [id, { label: `${id} · ${tag}`, voice: id, blendVoice: null, blend: 0, pitch: 0 }]))
};

// Hazır ayarlar.
// CHEERFUL: neşeli, doğal genç kadın sesi (Kokoro HEART + BELLA karışımı) + %60 SMILE (gülümseyerek konuşma); Türkçe satırlar HYPE ile.
// HYPE: kullanıcının referansı gibi enerjik, tiz, hızlı (Supertonic F2 + F4, +5 yarım ton -> ~280 Hz), Türkçe de okur.
const VOICE_PRESETS = {
  cheerful: { label: 'CHEERFUL', voice: 'af_heart', blendVoice: 'af_bella', blend: 50, smile: 60, speed: 1.08, pitch: 0, crush: false, trVoice: 'hype' },
  hype: { label: 'HYPE', voice: 'F2', blendVoice: 'F4', blend: 40, smile: 40, speed: 1.05, pitch: 5, crush: false },
  narrator: { label: 'NARRATOR', voice: 'am_michael', blendVoice: '', blend: 0, smile: 0, speed: 0.95, pitch: 0, crush: false, trVoice: 'M4' },
  chipmunk: { label: 'CHIPMUNK', voice: 'F4', blendVoice: '', blend: 0, smile: 0, speed: 1.1, pitch: 9, crush: false },
  robot: { label: '8-BIT BOT', voice: 'M3', blendVoice: '', blend: 0, smile: 0, speed: 1, pitch: -2, crush: true }
};
const VOICE_STEPS = { best: 10, fast: 5 }; // kalite = Supertonic'in kaç adımda "temizlediği"

const VOICE_PREF_DEFAULTS = {
  ...VOICE_PRESETS.cheerful, lang: 'auto', quality: 'best', fit: true, oneTake: false
};
let voicePrefs = { ...VOICE_PREF_DEFAULTS };
try {
  voicePrefs = { ...VOICE_PREF_DEFAULTS, ...JSON.parse(localStorage.getItem('pixelEditVoicePrefs2') || '{}') };
} catch (error) {
  // bozuk ayar: varsayılanlar
}
const saveVoicePrefs = () => localStorage.setItem('pixelEditVoicePrefs2', JSON.stringify(voicePrefs));

let voiceRunning = false;
let voiceCancelled = false;
let voicePreviewing = false; // PREVIEW çalışıyor (ilerleme başlığı farklı)
let voiceTarget = null; // EDIT VOICE: yeniden yapılacak ses klibi
let voiceLines = [];    // pencerede listelenen satırlar: { text, start, end, textId, checked }

// Ana sürece gidecek ayarlar
const speakOptions = (text, prefs, fitTo) => ({
  text,
  lang: prefs.lang,
  voice: prefs.voice,
  blendVoice: prefs.blend > 0 && prefs.blendVoice ? prefs.blendVoice : null,
  blend: prefs.blend / 100,
  speed: prefs.speed,
  pitch: prefs.pitch,
  smile: (prefs.smile || 0) / 100,
  steps: VOICE_STEPS[prefs.quality] || VOICE_STEPS.best,
  trVoice: TR_VOICES[prefs.trVoice] || TR_VOICES.hype,
  seed: prefs.seed || 1 + Math.floor(Math.random() * 1e9), // her üretim yeni bir "take"
  fitTo: prefs.fit && fitTo > 0 ? fitTo : 0
});

/* ---------- OKUNACAK SATIRLAR ---------- */

// Pencere açılırken: timeline'daki yazılar (seçili yazı ya da verilen satırlar işaretli) + boş "özel" satır
const buildVoiceLines = ({ only, onlyText } = {}) => {
  const clips = [...textClips].sort((a, b) => a.start - b.start);
  const selected = getSelected();
  voiceLines = clips.map((clip) => ({
    text: only === clip.id && onlyText ? onlyText : clip.text.replace(/\s*\n\s*/g, ' '),
    start: clip.start,
    end: clip.end,
    textId: clip.id,
    checked: only != null ? clip.id === only : selected ? clip.id === selected.id : !clip.subtitle
  }));
  // kendi yazdığın bir cümle: playhead'e konur
  voiceLines.push({ text: '', start: timeline.time, end: 0, textId: null, checked: false, custom: true });
};

const renderVoiceLines = () => {
  const list = document.querySelector('#voiceLines');
  list.innerHTML = '';
  voiceLines.forEach((line) => {
    const row = document.createElement('label');
    row.classList.add('voice-line');
    row.innerHTML = '<input type="checkbox"><span class="voice-time"></span><input class="voice-text" spellcheck="false">';
    const check = row.querySelector('input[type="checkbox"]');
    const input = row.querySelector('.voice-text');
    check.checked = line.checked;
    row.querySelector('.voice-time').textContent = line.custom ? 'NEW' : formatSubTime(line.start);
    input.value = line.text;
    input.placeholder = line.custom ? 'Or type anything to say (placed at the playhead)' : '';
    check.addEventListener('change', () => {
      line.checked = check.checked;
    });
    input.addEventListener('input', () => {
      line.text = input.value;
      if (line.custom) {
        line.checked = !!input.value.trim();
        check.checked = line.checked;
      }
    });
    list.appendChild(row);
  });
};

// İşaretli satırlardan üretilecek işler: { text, start, fitTo, textId }
const voiceJobs = (prefs) => {
  const lines = voiceLines.filter((line) => line.checked && line.text.trim());
  if (!lines.length) return [];
  if (prefs.oneTake && lines.length > 1) {
    // hepsini tek seferde, akıcı bir konuşma olarak oku (cümle sonu yoksa nokta koy ki duraklasın)
    const text = lines.map((l) => l.text.trim()).map((t) => (/[.!?…]$/.test(t) ? t : t + '.')).join(' ');
    const last = lines[lines.length - 1];
    return [{ text, start: lines[0].start, fitTo: Math.max(0, last.end - lines[0].start), textId: null }];
  }
  // fitTo: yazının ekranda kaldığı süre (kendi yazdığın satırda yok: end = 0)
  return lines.map((line) => ({
    text: line.text.trim(), start: line.start, fitTo: Math.max(0, line.end - line.start), textId: line.textId
  }));
};

/* ---------- ÜRETME ---------- */

const showVoiceState = ({ working, title, progress, detail, done }) => {
  if (working !== undefined) {
    document.querySelector('#voiceForm').hidden = working;
    document.querySelector('#voiceWorking').hidden = !working;
  }
  if (title !== undefined) document.querySelector('#voicePhase').textContent = title;
  if (progress !== undefined) document.querySelector('#voiceBar').style.width = Math.round(progress * 100) + '%';
  if (detail !== undefined) document.querySelector('#voiceDetail').textContent = detail;
  if (done !== undefined) {
    document.querySelector('#voiceCancel').hidden = done;
    document.querySelector('#voiceDone').hidden = !done;
  }
};

let voiceJobInfo = { index: 0, count: 1 };
const onVoiceProgress = (p) => {
  if (!voiceRunning) return;
  const { index, count } = voiceJobInfo;
  const bar = document.querySelector('#voiceBar').parentElement;
  if (p.phase === 'download') {
    showVoiceState({ title: `DOWNLOADING ${p.model === 'kokoro-82m' ? 'ENGLISH' : 'TURKISH'} VOICES... ${Math.round(p.progress * 100)}%`, progress: p.progress, detail: 'One-time download, then it works offline.' });
    bar.classList.remove('busy');
    return;
  }
  const overall = (index + p.progress) / count;
  showVoiceState({ title: voicePreviewing ? 'MAKING PREVIEW...' : `SPEAKING... ${index + 1} / ${count}`, progress: overall });
  bar.classList.toggle('busy', p.progress === 0);
};

// Üretilen WAV'ı kaynak olarak yükle ve klibini hazırla (timeline'a eklemeyi çağıran yapar)
const makeVoiceClip = async (result, job, prefs, seed) => {
  const src = await loadSource({
    id: nextSourceId++, name: job.text.slice(0, 40), path: result.path, url: result.url, kind: 'voice'
  });
  sources.push(src);
  analyzeSource(src); // ses dalgası
  return {
    id: nextId++,
    type: 'voice',
    sourceId: src.id,
    start: job.start,
    end: job.start + src.duration,
    in: 0,
    ...AUDIO_DEFAULTS,
    crush: !!prefs.crush,
    voiceText: job.text,
    textId: job.textId,
    voiceSettings: { ...prefs, seed, lang: result.lang }
  };
};

// target: EDIT VOICE ile yeniden yapılan klip (yeni ses onun yerine geçer)
const generateVoices = async (prefs = { ...voicePrefs }, target = voiceTarget) => {
  if (!isReady()) {
    setStatus('ADD A VIDEO FIRST', 'error');
    return { error: 'no project' };
  }
  const jobs = voiceJobs(prefs);
  if (!jobs.length) {
    setStatus('TICK A TEXT TO READ', 'error');
    animateEl(document.querySelector('#voiceLines'), 'shake', 300);
    return { error: 'nothing to read' };
  }
  voiceRunning = true;
  voiceCancelled = false;
  showVoiceState({ working: true, title: 'PREPARING...', progress: 0, detail: '', done: false });
  playSound('start');
  setStatus('MAKING VOICE...');

  const made = [];
  let error = null;
  for (let i = 0; i < jobs.length && !voiceCancelled; i++) {
    voiceJobInfo = { index: i, count: jobs.length };
    showVoiceState({ detail: `"${jobs[i].text.slice(0, 60)}${jobs[i].text.length > 60 ? '...' : ''}"` });
    const options = speakOptions(jobs[i].text, prefs, jobs[i].fitTo);
    const result = await window.pixelEdit.speak(options);
    if (result.cancelled || voiceCancelled) break;
    if (result.error) {
      error = result.error;
      break;
    }
    try {
      made.push(await makeVoiceClip(result, target ? { ...jobs[i], start: target.start } : jobs[i], prefs, options.seed));
    } catch (loadError) {
      error = loadError.message;
      break;
    }
  }
  voiceRunning = false;
  document.querySelector('#voiceBar').parentElement.classList.remove('busy');

  if (made.length) {
    // hepsi tek geri alma adımı
    record(() => {
      if (target) {
        Object.assign(made[0], { volume: target.volume, fadeIn: target.fadeIn, fadeOut: target.fadeOut });
        mediaClips = mediaClips.filter((c) => c !== target);
      }
      mediaClips.push(...made);
      selectedId = made[made.length - 1].id;
    });
    markLanded(made.map((c) => c.id));
    buildTracks();
    fillInspector();
    syncMedia(true);
    // A2 kanalı aşağıda kalmışsa görünür yap
    document.querySelector('#voiceTrack').scrollIntoView({ block: 'nearest' });
    sparkleFx(document.querySelector('#voiceTrack').getBoundingClientRect());
  }

  if (error) {
    showVoiceState({ working: true, title: "COULDN'T MAKE THE VOICE", progress: 0, detail: error, done: true });
    setStatus('VOICE FAILED', 'error');
    return { error, made };
  }
  if (voiceCancelled) {
    showVoiceState({ working: false });
    setStatus(made.length ? `VOICE STOPPED: ${made.length} READY` : 'VOICE CANCELLED');
    return { cancelled: true, made };
  }
  showVoiceState({
    working: true, title: `DONE! ${made.length} VOICE CLIP${made.length > 1 ? 'S' : ''}`, progress: 1,
    detail: 'They are on the A2 VOICE track. Select one to change its volume or add the 8-bit effect.', done: true
  });
  setStatus(`ADDED ${made.length} VOICE CLIP(S)`);
  playSound('done');
  voiceTarget = null;
  return { ok: true, made };
};

/* ---------- ÖNİZLEME (timeline'a koymadan dinle) ---------- */

let previewAudio = null;
const stopVoicePreview = () => {
  if (previewAudio) {
    previewAudio.pause();
    previewAudio = null;
  }
};

const previewVoice = async () => {
  const job = voiceJobs({ ...voicePrefs, oneTake: false })[0];
  if (!job) {
    setStatus('TICK A TEXT TO READ', 'error');
    return;
  }
  stopVoicePreview();
  // ilk seferde model iner: GENERATE gibi ilerleme çubuğu + CANCEL göster
  voiceRunning = true;
  voiceCancelled = false;
  voicePreviewing = true;
  voiceJobInfo = { index: 0, count: 1 };
  showVoiceState({ working: true, title: 'MAKING PREVIEW...', progress: 0, detail: `"${job.text.slice(0, 60)}"`, done: false });
  const result = await window.pixelEdit.speak(speakOptions(job.text, voicePrefs, job.fitTo));
  voiceRunning = false;
  voicePreviewing = false;
  document.querySelector('#voiceBar').parentElement.classList.remove('busy');
  if (!result.ok) {
    if (result.error) {
      showVoiceState({ title: "COULDN'T MAKE THE VOICE", progress: 0, detail: result.error, done: true });
      setStatus('VOICE FAILED', 'error');
    } else {
      showVoiceState({ working: false });
    }
    return;
  }
  showVoiceState({ working: false });
  // 8-bit açıksa önizleme de efektli çalsın
  const ctx = getAudioCtx();
  await ctx.resume();
  previewAudio = new Audio(result.url);
  const node = ctx.createMediaElementSource(previewAudio);
  if (voicePrefs.crush && (await crusherReady)) {
    const crusher = new AudioWorkletNode(ctx, 'pixel-crusher');
    const p = CRUSH_DEFAULTS;
    crusher.parameters.get('bits').value = p.crushBits;
    crusher.parameters.get('rate').value = p.crushRate;
    crusher.parameters.get('mix').value = p.crushMix / 100;
    node.connect(crusher).connect(ctx.destination);
  } else {
    node.connect(ctx.destination);
  }
  previewAudio.play().catch(() => {}); // hemen durdurulursa hata vermesin
  setStatus('PREVIEW: ' + job.text.slice(0, 40));
};

/* ---------- PENCERE ---------- */

const fillVoiceForm = () => {
  const modal = document.querySelector('#voiceModal');
  modal.querySelectorAll('[data-vgroup]').forEach((group) => {
    group.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.value === voicePrefs[group.dataset.vgroup]));
  });
  modal.querySelectorAll('.voice-grid button').forEach((b) => b.classList.toggle('active', b.dataset.voice === voicePrefs.voice));
  // karışım sadece aynı aileden bir sesle olabilir (Kokoro + Kokoro, Supertonic + Supertonic)
  const english = isEnglishVoice(voicePrefs.voice);
  const family = english ? EN_VOICES : VOICES;
  if (voicePrefs.blendVoice && isEnglishVoice(voicePrefs.blendVoice) !== english) voicePrefs.blendVoice = '';
  const blendSelect = document.querySelector('#voiceBlendVoice');
  blendSelect.innerHTML = '<option value="">NONE</option>';
  family.filter(([id]) => id !== voicePrefs.voice).forEach(([id, name, tag]) => {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = `${name} · ${tag}`;
    blendSelect.appendChild(option);
  });
  document.querySelector('#voiceTrRow').hidden = !english;
  document.querySelector('#voiceTrVoice').value = voicePrefs.trVoice || 'hype';
  modal.querySelectorAll('.voice-presets button').forEach((b) => {
    const preset = VOICE_PRESETS[b.dataset.preset];
    b.classList.toggle('active', Object.keys(preset).every((k) => k === 'label' || preset[k] === voicePrefs[k]));
  });
  document.querySelector('#voiceBlendVoice').value = voicePrefs.blendVoice || '';
  document.querySelector('#voiceBlend').value = voicePrefs.blend;
  document.querySelector('#voiceBlend').disabled = !voicePrefs.blendVoice;
  document.querySelector('#voiceBlendLabel').textContent = voicePrefs.blendVoice ? voicePrefs.blend + '%' : '-';
  document.querySelector('#voiceSmile').value = voicePrefs.smile || 0;
  document.querySelector('#voiceSmileLabel').textContent = (voicePrefs.smile || 0) + '%';
  document.querySelector('#voiceSpeed').value = voicePrefs.speed;
  document.querySelector('#voiceSpeedLabel').textContent = Number(voicePrefs.speed).toFixed(2) + 'x';
  document.querySelector('#voicePitch').value = voicePrefs.pitch;
  document.querySelector('#voicePitchLabel').textContent = (voicePrefs.pitch > 0 ? '+' : '') + voicePrefs.pitch + ' st';
  document.querySelector('#voiceFit').checked = voicePrefs.fit;
  document.querySelector('#voiceOneTake').checked = voicePrefs.oneTake;
  document.querySelector('#voiceCrush').checked = voicePrefs.crush;
};

// options.only: sadece bu yazı işaretli; options.onlyText: okunacak kısım (seçilen kelimeler)
const openVoiceDialog = async (options = {}) => {
  if (!window.pixelEdit) return;
  if (!isReady()) {
    setStatus('ADD A VIDEO FIRST', 'error');
    return;
  }
  voiceTarget = options.target || null;
  if (voiceTarget) {
    // EDIT VOICE: o klibin metni ve ayarlarıyla aç
    if (voiceTarget.voiceSettings) {
      const { seed, ...saved } = voiceTarget.voiceSettings;
      voicePrefs = { ...voicePrefs, ...saved };
    }
    voiceLines = [{ text: voiceTarget.voiceText || '', start: voiceTarget.start, end: 0, textId: voiceTarget.textId, checked: true, custom: true }];
    const text = textClips.find((c) => c.id === voiceTarget.textId);
    if (text) voiceLines[0].end = text.end;
  } else {
    buildVoiceLines(options);
  }
  document.querySelector('#voiceHeading').textContent = voiceTarget ? 'EDIT AI VOICE' : 'AI VOICE';
  document.querySelector('#voiceGenerate').textContent = voiceTarget ? 'REPLACE' : 'GENERATE';
  document.querySelector('#voiceOneTake').parentElement.hidden = !!voiceTarget;
  renderVoiceLines();
  fillVoiceForm();
  showVoiceState({ working: false });
  document.querySelector('#voiceModal').hidden = false;
  const status = await window.pixelEdit.getVoiceModel();
  const missing = [];
  if (!status.kokoro.downloaded) missing.push(`English voices ${status.kokoro.sizeMB} MB`);
  if (!status.supertonic.downloaded) missing.push(`Turkish + English voices ${status.supertonic.sizeMB} MB`);
  document.querySelector('#voiceModelInfo').textContent = missing.length
    ? `Runs on your computer, nothing is uploaded. First use downloads: ${missing.join(', ')} (one time).`
    : 'Runs on your computer: nothing is uploaded.';
};

const closeVoiceDialog = () => {
  if (voiceRunning) return; // önce CANCEL
  stopVoicePreview();
  document.querySelector('#voiceModal').hidden = true;
};

// Inspector'daki READ ALOUD: yazının seçili kelimelerini (seçim yoksa tamamını) oku
const readSelectedText = () => {
  const clip = getSelected();
  if (!clip) return;
  const box = document.querySelector('#textProps [data-prop="text"]');
  const part = box.value.slice(box.selectionStart, box.selectionEnd).trim();
  openVoiceDialog({ only: clip.id, onlyText: part || null });
};

const initVoice = () => {
  if (!window.pixelEdit) return;
  window.pixelEdit.onSpeakProgress(onVoiceProgress);
  const modal = document.querySelector('#voiceModal');

  // hazır ayar ve ses düğmeleri
  const presets = document.querySelector('#voicePresets');
  Object.entries(VOICE_PRESETS).forEach(([key, preset]) => {
    const button = document.createElement('button');
    button.dataset.preset = key;
    button.textContent = preset.label;
    button.addEventListener('click', () => {
      const { label, ...values } = preset;
      Object.assign(voicePrefs, values);
      saveVoicePrefs();
      fillVoiceForm();
      playSound('click');
    });
    presets.appendChild(button);
  });
  // ses düğmeleri: üstte İngilizce (Kokoro), altta Türkçe + İngilizce (Supertonic)
  const addVoiceButtons = (grid, list) => {
    list.forEach(([id, name, tag]) => {
      const button = document.createElement('button');
      button.dataset.voice = id;
      button.innerHTML = '<b></b><small></small>';
      button.querySelector('b').textContent = name;
      button.querySelector('small').textContent = tag;
      button.addEventListener('click', () => {
        voicePrefs.voice = id;
        saveVoicePrefs();
        fillVoiceForm();
        playSound('click');
      });
      grid.appendChild(button);
    });
  };
  addVoiceButtons(document.querySelector('#voiceGridEn'), EN_VOICES);
  addVoiceButtons(document.querySelector('#voiceGrid'), VOICES);
  const trSelect = document.querySelector('#voiceTrVoice');
  Object.entries(TR_VOICES).forEach(([key, v]) => {
    const option = document.createElement('option');
    option.value = key;
    option.textContent = v.label;
    trSelect.appendChild(option);
  });

  modal.querySelectorAll('[data-vgroup]').forEach((group) => {
    group.querySelectorAll('button').forEach((button) => {
      button.addEventListener('click', () => {
        voicePrefs[group.dataset.vgroup] = button.dataset.value;
        saveVoicePrefs();
        fillVoiceForm();
        playSound('click');
      });
    });
  });
  const bind = (selector, key, parse, event = 'input') => {
    document.querySelector(selector).addEventListener(event, (e) => {
      voicePrefs[key] = parse(e.target);
      if (key === 'blendVoice' && voicePrefs.blendVoice && !voicePrefs.blend) voicePrefs.blend = 40;
      saveVoicePrefs();
      fillVoiceForm();
    });
  };
  bind('#voiceBlendVoice', 'blendVoice', (el) => el.value, 'change');
  bind('#voiceTrVoice', 'trVoice', (el) => el.value, 'change');
  bind('#voiceBlend', 'blend', (el) => Number(el.value));
  bind('#voiceSmile', 'smile', (el) => Number(el.value));
  bind('#voiceSpeed', 'speed', (el) => Number(el.value));
  bind('#voicePitch', 'pitch', (el) => Number(el.value));
  bind('#voiceFit', 'fit', (el) => el.checked, 'change');
  bind('#voiceOneTake', 'oneTake', (el) => el.checked, 'change');
  bind('#voiceCrush', 'crush', (el) => el.checked, 'change');

  document.querySelector('#voiceAll').addEventListener('click', () => {
    voiceLines.forEach((line) => {
      line.checked = !line.custom || !!line.text.trim();
    });
    renderVoiceLines();
  });
  document.querySelector('#voiceNone').addEventListener('click', () => {
    voiceLines.forEach((line) => {
      line.checked = false;
    });
    renderVoiceLines();
  });

  document.querySelector('#voiceGenerate').addEventListener('click', () => {
    stopVoicePreview();
    generateVoices();
  });
  document.querySelector('#voicePreview').addEventListener('click', previewVoice);
  document.querySelector('#voiceCancel').addEventListener('click', () => {
    voiceCancelled = true;
    window.pixelEdit.cancelSpeak();
  });
  document.querySelector('#voiceDone').addEventListener('click', closeVoiceDialog);
  document.querySelector('#voiceClose').addEventListener('click', closeVoiceDialog);
  document.querySelector('#timelineVoice').addEventListener('click', () => openVoiceDialog());
  document.querySelector('#readAloud').addEventListener('click', readSelectedText);
  document.querySelector('#voiceRedo').addEventListener('click', () => {
    const clip = mediaClips.find((c) => c.id === selectedId && c.type === 'voice');
    if (clip) openVoiceDialog({ target: clip });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeVoiceDialog();
  });
};
