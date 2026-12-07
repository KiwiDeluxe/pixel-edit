// Otomatik altyazı (arayüz tarafı): ayarlar penceresi, kelimeleri okunur satırlara bölme, stiller (klasik / kelime kelime /
// karaoke), SUBS listesi (düzeltme), bütün altyazılara aynı stili uygulama.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

/*
  Altyazılar normal yazı klipleridir (textClips), sadece şu ek alanları vardır:
  - subtitle: true
  - words: [{ t: 'kelime', s: 0.20, e: 0.55 }]  -> kelimelerin klibin BAŞINA göre zamanları (karaoke ve düzeltme için)
  - karaoke: true, karaokeColor: '#ffd319'      -> söylenen kelimeler bu renge döner
*/

const SUB_PREFS_DEFAULTS = { language: 'auto', quality: 'best', style: 'classic', upper: false, replace: true };

const loadSubPrefs = () => {
  try {
    return { ...SUB_PREFS_DEFAULTS, ...JSON.parse(localStorage.getItem('pixelEditSubsPrefs') || '{}') };
  } catch (error) {
    return { ...SUB_PREFS_DEFAULTS };
  }
};

let subPrefs = loadSubPrefs();
const saveSubPrefs = () => localStorage.setItem('pixelEditSubsPrefs', JSON.stringify(subPrefs));

/* ---------- STİLLER ---------- */

// size: proje çerçevesinin KISA kenarına oranla (dikey videoda da doğru boyut)
const SUB_STYLES = {
  classic: {
    font: 'Roboto Condensed', weight: '700', size: 0.062, color: '#ffffff', outline: '#000000', outlineW: 2,
    pixelate: 25, y: 0.86, inEffect: 'fade', inDur: 0.15, outEffect: 'fade', outDur: 0.15
  },
  pop: {
    font: 'Oswald', weight: '700', size: 0.11, color: '#ffffff', outline: '#000000', outlineW: 3,
    pixelate: 30, y: 0.72, inEffect: 'pop', inDur: 0.18, outEffect: 'none'
  },
  karaoke: {
    font: 'Roboto Condensed', weight: '700', size: 0.062, color: '#ffffff', outline: '#000000', outlineW: 2,
    pixelate: 25, y: 0.86, inEffect: 'fade', inDur: 0.15, outEffect: 'fade', outDur: 0.15,
    karaoke: true, karaokeColor: '#ffd319'
  }
};

// "Apply style to all" ile kopyalanan görünüm ayarları (metin ve zaman hariç her şey)
const SUB_STYLE_KEYS = ['font', 'weight', 'size', 'pixelate', 'sharp', 'color', 'outline', 'outlineW', 'x', 'y',
  'inEffect', 'inDur', 'outEffect', 'outDur', 'loopEffect', 'fxEase', 'loopSpeed', 'loopStrength', 'pixelSnap',
  'typeCursor', 'karaoke', 'karaokeColor'];

/* ---------- KELİMELERDEN SATIRLARA ---------- */

// Bir satıra sığacak en fazla harf: yazı boyutuna ve çerçeve genişliğine göre (dar font ~ boyutun yarısı genişlikte)
const maxLineChars = (size) => clamp(Math.floor((project.width * 0.88) / (size * 0.5)), 12, 42);

/*
  Okunur altyazı satırları:
  - satır çok uzarsa, konuşmada uzun bir duraklama varsa, cümle bittiyse ya da satır 6 sn'yi geçtiyse yeni satır
  - satırlar arasındaki küçük boşluklar kapatılır (titreşmesin), her satır en az 0.8 sn ekranda kalır
*/
const buildSubtitleLines = (words, maxChars) => {
  const lines = [];
  let line = null;
  words.forEach((word, i) => {
    const prev = words[i - 1];
    const gap = prev ? word.start - prev.end : 0;
    const sentenceEnded = prev && /[.!?…]$/.test(prev.text);
    const commaBreak = prev && /[,;:]$/.test(prev.text) && line && line.text.length > maxChars * 0.5;
    const tooLong = line && line.text.length + 1 + word.text.length > maxChars;
    const tooSlow = line && word.end - line.start > 6;
    if (!line || gap > 0.6 || sentenceEnded || commaBreak || tooLong || tooSlow) {
      line = { words: [], text: '', start: word.start, end: word.end };
      lines.push(line);
    }
    line.words.push(word);
    line.text = line.text ? `${line.text} ${word.text}` : word.text;
    line.end = word.end;
  });
  lines.forEach((l, i) => {
    const next = lines[i + 1];
    // küçük boşluğu TAMAMEN kapat: arada milisaniyelik boşluk bile kalırsa export'ta o karede altyazı kaybolup titrer
    if (next && next.start - l.end < 0.4) l.end = next.start;
    const limit = next ? next.start : l.end + 1;
    if (l.end - l.start < 0.8) l.end = Math.min(l.start + 0.8, limit);
  });
  return lines;
};

// Kelime kelime (TikTok tarzı): her kelime ayrı, sonraki kelimeye kadar ekranda
const buildWordLines = (words) =>
  words.map((word, i) => {
    const next = words[i + 1];
    // kelimeler arası küçük boşluk tamamen kapatılır (yoksa export'ta kelime geçişlerinde titreme olur)
    let end = next && next.start - word.end < 0.35 ? next.start : word.end + 0.2;
    end = Math.max(end, word.start + 0.25);
    if (next) end = Math.min(end, Math.max(next.start, word.start + 0.1));
    return { words: [word], text: word.text.replace(/[.,;:]+$/, ''), start: word.start, end };
  });

/* ---------- KARAOKE ve KELİME ZAMANLARI ---------- */

// Karaoke: t anında söylenmiş kelimelerin harfleri vurgu renginde
const karaokeColors = (clip, t) => {
  const local = t - clip.start;
  const colors = [];
  let wordIndex = 0;
  let inSpace = false;
  Array.from(clip.text).forEach((ch) => {
    if (/\s/.test(ch)) {
      if (!inSpace) wordIndex++;
      inSpace = true;
      colors.push(clip.color);
      return;
    }
    inSpace = false;
    const word = clip.words[wordIndex];
    colors.push(word && local >= word.s ? clip.karaokeColor || '#ffd319' : clip.color);
  });
  return colors;
};

// Metin elle düzeltilince kelime zamanlarını yeni kelimelere uydur:
// kelime sayısı aynıysa zamanlar korunur, değiştiyse klibin süresine harf uzunluğuna göre dağıtılır
const retimeWords = (clip) => {
  if (!clip.words) return;
  const tokens = clip.text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === clip.words.length) {
    clip.words = clip.words.map((w, i) => ({ ...w, t: tokens[i] }));
    return;
  }
  const total = tokens.reduce((sum, tk) => sum + tk.length, 0) || 1;
  const len = clip.end - clip.start;
  let at = 0;
  clip.words = tokens.map((tk) => {
    const d = (tk.length / total) * len;
    const w = { t: tk, s: at, e: at + d };
    at += d;
    return w;
  });
};

// Bölünen altyazı klibinin kelimelerini iki parçaya dağıt (splitClip çağırır)
const splitWords = (left, right, cut) => {
  if (!left.words) return;
  const offset = cut - left.start;
  const leftWords = left.words.filter((w) => w.s < offset);
  const rightWords = left.words.filter((w) => w.s >= offset).map((w) => ({ ...w, s: w.s - offset, e: w.e - offset }));
  if (!leftWords.length || !rightWords.length) return; // kelime ortasından bölündü: metne dokunma
  left.words = leftWords;
  left.text = leftWords.map((w) => w.t).join(' ');
  right.words = rightWords;
  right.text = rightWords.map((w) => w.t).join(' ');
};

/* ---------- ÜRETME ---------- */

// Timeline'da duyulan ses (export'taki ses karışımının aynısı)
const buildAudioJob = () => {
  const audioClips = mediaClips.filter((c) => c.type === 'audio');
  const used = new Set(audioClips.map((c) => c.sourceId));
  return {
    duration: timeline.duration,
    sources: sources.filter((src) => used.has(src.id)).map(({ id, path }) => ({ id, path })),
    audioClips: audioClips.map((clip) => {
      const { volume, fadeIn, fadeOut } = audioProps(clip);
      return { sourceId: clip.sourceId, start: clip.start, end: clip.end, in: clip.in, volume, fadeIn, fadeOut };
    })
  };
};

// Kelimelerden altyazı kliplerini oluştur
const makeSubtitleClips = (words, prefs) => {
  const style = SUB_STYLES[prefs.style] || SUB_STYLES.classic;
  const size = Math.round(Math.min(project.width, project.height) * style.size);
  const lines = prefs.style === 'pop' ? buildWordLines(words) : buildSubtitleLines(words, maxLineChars(size));
  const upper = (text) => (prefs.upper || prefs.style === 'pop' ? text.toLocaleUpperCase(prefs.language === 'tr' ? 'tr' : undefined) : text);
  return lines.map((line) => {
    const text = upper(line.text);
    const tokens = text.split(/\s+/);
    return newTextClip({
      ...style,
      size,
      text,
      start: line.start,
      end: line.end,
      subtitle: true,
      words: line.words.map((w, i) => ({ t: tokens[i] || w.text, s: w.start - line.start, e: w.end - line.start }))
    });
  });
};

let subsRunning = false;
let subsStartedAt = 0;

const showSubsState = ({ working, title, progress, detail, done }) => {
  document.querySelector('#subsForm').hidden = !!working;
  document.querySelector('#subsWorking').hidden = !working;
  if (title !== undefined) document.querySelector('#subsPhase').textContent = title;
  if (progress !== undefined) document.querySelector('#subsBar').style.width = Math.round(progress * 100) + '%';
  if (detail !== undefined) document.querySelector('#subsDetail').textContent = detail;
  document.querySelector('#subsCancel').hidden = !!done;
  document.querySelector('#subsDone').hidden = !done;
};

// Motordan gelen ilerleme: aşamaya göre okunur yazı (+ dinlerken kalan süre tahmini)
const onSubsProgress = (p) => {
  if (!subsRunning) return;
  const mb = (bytes) => Math.round(bytes / 1e6);
  if (p.phase === 'audio') showSubsState({ working: true, title: 'PREPARING AUDIO...', progress: 0, detail: '' });
  if (p.phase === 'load') showSubsState({ working: true, title: 'LOADING AI MODEL...', progress: 0, detail: 'Getting the speech model ready.' });
  if (p.phase === 'download') {
    showSubsState({
      working: true,
      title: `DOWNLOADING AI MODEL... ${Math.round(p.progress * 100)}%`,
      progress: p.progress,
      detail: `${mb(p.loaded)} / ${mb(p.total)} MB  ·  one-time download`
    });
  }
  if (p.phase === 'listen') {
    if (p.progress === 0) subsStartedAt = performance.now();
    const elapsed = (performance.now() - subsStartedAt) / 1000;
    const left = p.progress > 0.05 && p.progress < 1 ? Math.round((elapsed / p.progress) * (1 - p.progress)) : null;
    showSubsState({
      working: true,
      // yüzde ancak gerçekten ölçülebildiğinde (bir parça bitince) gösterilir
      title: p.progress > 0 ? `LISTENING... ${Math.round(p.progress * 100)}%` : 'LISTENING...',
      progress: p.progress,
      detail: left != null ? `Turning speech into text  ·  about ${left}s left` : 'Turning speech into text'
    });
  }
  // çalışırken çubuğun üstünde kayan şerit: uygulamanın donmadığı belli olsun
  document.querySelector('#subsBar').parentElement.classList.toggle('busy', p.phase === 'listen' || p.phase === 'load' || p.phase === 'audio');
};

const generateSubtitles = async () => {
  if (!isReady() || !mediaClips.some((c) => c.type === 'audio')) {
    setStatus('ADD A VIDEO WITH SOUND FIRST', 'error');
    return;
  }
  const prefs = { ...subPrefs };
  subsRunning = true;
  showSubsState({ working: true, title: 'PREPARING AUDIO...', progress: 0, detail: '', done: false });
  playSound('start');
  setStatus('MAKING SUBTITLES...');

  const result = await window.pixelEdit.transcribe(buildAudioJob(), { quality: prefs.quality, language: prefs.language });
  subsRunning = false;
  document.querySelector('#subsBar').parentElement.classList.remove('busy');

  if (result.cancelled) {
    showSubsState({ working: false });
    setStatus('SUBTITLES CANCELLED');
    return result;
  }
  if (result.error) {
    showSubsState({ working: true, title: "COULDN'T MAKE SUBTITLES", progress: 0, detail: result.error, done: true });
    setStatus('SUBTITLES FAILED', 'error');
    return result;
  }
  if (!result.words.length) {
    showSubsState({ working: true, title: 'NO SPEECH FOUND', progress: 1, detail: 'Could not hear anyone talking on the timeline.', done: true });
    setStatus('NO SPEECH FOUND', 'error');
    return result;
  }

  const clips = makeSubtitleClips(result.words, prefs);
  record(() => {
    if (prefs.replace) textClips = textClips.filter((c) => !c.subtitle);
    textClips.push(...clips);
  });
  markLanded(clips.map((c) => c.id));
  // fontlar ilk kez kullanılıyorsa yüklenince yeniden çiz
  document.fonts.load(`${clips[0].weight} 20px "${clips[0].font}"`).then(() => {
    textClips.forEach((c) => {
      c.sprite = null;
    });
  });
  buildTracks();
  refreshSubsList();
  showTab('subs');

  showSubsState({
    working: true, title: `DONE! ${clips.length} SUBTITLES`, progress: 1,
    detail: 'Check the SUBS tab to fix any mistakes.', done: true
  });
  setStatus(`ADDED ${clips.length} SUBTITLES`);
  playSound('done');
  sparkleFx(document.querySelector('#textTrack').getBoundingClientRect());
  return result;
};

/* ---------- PENCERE ---------- */

const openSubsDialog = async () => {
  if (!window.pixelEdit) return;
  showSubsState({ working: false });
  // seçili seçenekleri işaretle, modellerin indirilip indirilmediğini göster
  document.querySelectorAll('#subsModal .seg').forEach((group) => {
    group.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.value === subPrefs[group.dataset.group]));
  });
  document.querySelector('#subsUpper').checked = subPrefs.upper;
  document.querySelector('#subsReplace').checked = subPrefs.replace;
  document.querySelector('#subsModal').hidden = false;
  const status = await window.pixelEdit.getSubtitleModels();
  document.querySelector('#bestInfo').textContent = status.best.downloaded ? 'Most accurate  ·  ready' : `Most accurate  ·  ${status.best.sizeMB} MB one-time download`;
  document.querySelector('#fastInfo').textContent = status.fast.downloaded ? 'Quick draft  ·  ready' : `Quick draft  ·  ${status.fast.sizeMB} MB one-time download`;
};

const closeSubsDialog = () => {
  if (subsRunning) return; // önce CANCEL
  document.querySelector('#subsModal').hidden = true;
};

/* ---------- SUBS LİSTESİ (düzeltme) ---------- */

const subtitleClips = () => textClips.filter((c) => c.subtitle).sort((a, b) => a.start - b.start);

const formatSubTime = (t) => `${formatTime(t)}.${Math.floor((t % 1) * 10)}`;

let subsEditBefore = null; // listede yazarken tek geri alma adımı

const refreshSubsList = () => {
  const list = document.querySelector('#subsList');
  if (!list) return;
  // kullanıcı bir satırı düzenliyorsa altından çekip alma
  if (list.contains(document.activeElement)) return;
  const subs = subtitleClips();
  document.querySelector('#subsEmpty').hidden = subs.length > 0;
  document.querySelector('#subsTools').hidden = subs.length === 0;
  list.innerHTML = '';
  subs.forEach((clip) => {
    const row = document.createElement('div');
    row.classList.add('sub-row');
    row.dataset.clipId = clip.id;
    row.innerHTML = '<button class="sub-time" title="Jump to this subtitle"></button><input class="sub-text" spellcheck="false"><button class="btn btn-small sub-remove" title="Delete">X</button>';
    row.querySelector('.sub-time').textContent = formatSubTime(clip.start);
    const input = row.querySelector('.sub-text');
    input.value = clip.text;

    row.querySelector('.sub-time').addEventListener('click', () => {
      setTime(clip.start + 0.01);
      selectClip(clip.id, { keepTab: true });
    });
    input.addEventListener('focus', () => {
      subsEditBefore = takeSnapshot();
      setTime(clip.start + 0.01);
    });
    input.addEventListener('input', () => {
      clip.text = input.value;
      retimeWords(clip);
      clip.sprite = null;
      buildTracks();
      updateProjectState();
    });
    input.addEventListener('change', () => {
      if (subsEditBefore) pushHistory(subsEditBefore);
      subsEditBefore = null;
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') input.blur();
    });
    row.querySelector('.sub-remove').addEventListener('click', () => {
      selectClip(clip.id, { keepTab: true });
      deleteSelected();
      refreshSubsList();
    });
    list.appendChild(row);
  });
  highlightCurrentSub();
};

// Oynatılan altyazının satırını vurgula
const highlightCurrentSub = () => {
  document.querySelectorAll('#subsList .sub-row').forEach((row) => {
    const clip = textClips.find((c) => c.id === Number(row.dataset.clipId));
    row.classList.toggle('current', !!clip && timeline.time >= clip.start && timeline.time < clip.end);
  });
};

// Seçili altyazının görünümünü bütün altyazılara uygula
const applySubtitleStyleToAll = () => {
  const source = getSelected();
  if (!source || !source.subtitle) {
    setStatus('SELECT A SUBTITLE FIRST', 'error');
    return;
  }
  record(() => {
    subtitleClips().forEach((clip) => {
      if (clip === source) return;
      SUB_STYLE_KEYS.forEach((key) => {
        if (source[key] !== undefined) clip[key] = source[key];
      });
      if (source.karaoke && !clip.words) {
        clip.words = []; // kelime zamanı yoksa süreye eşit dağıt
        retimeWords(clip);
      }
      clip.sprite = null;
    });
  });
  buildTracks();
  setStatus('STYLE APPLIED TO ALL SUBTITLES');
  playSound('theme');
};

const deleteAllSubtitles = () => {
  const count = subtitleClips().length;
  if (!count || !confirm(`Delete all ${count} subtitles?`)) return;
  record(() => {
    textClips = textClips.filter((c) => !c.subtitle);
    if (!findClip(selectedId)) selectedId = null;
  });
  buildTracks();
  fillInspector();
  refreshSubsList();
  setStatus('SUBTITLES DELETED');
  playSound('remove');
};

const initSubtitles = () => {
  if (!window.pixelEdit) return;
  window.pixelEdit.onTranscribeProgress(onSubsProgress);

  // seçenek butonları (dil / kalite / stil)
  document.querySelectorAll('#subsModal .seg').forEach((group) => {
    group.querySelectorAll('button').forEach((button) => {
      button.addEventListener('click', () => {
        subPrefs[group.dataset.group] = button.dataset.value;
        saveSubPrefs();
        group.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === button));
        playSound('click');
      });
    });
  });
  document.querySelector('#subsUpper').addEventListener('change', (e) => {
    subPrefs.upper = e.target.checked;
    saveSubPrefs();
  });
  document.querySelector('#subsReplace').addEventListener('change', (e) => {
    subPrefs.replace = e.target.checked;
    saveSubPrefs();
  });

  document.querySelector('#subsGenerate').addEventListener('click', generateSubtitles);
  document.querySelector('#subsCancel').addEventListener('click', () => window.pixelEdit.cancelTranscribe());
  document.querySelector('#subsDone').addEventListener('click', closeSubsDialog);
  document.querySelector('#subsClose').addEventListener('click', closeSubsDialog);
  document.querySelector('#timelineSubs').addEventListener('click', openSubsDialog);
  document.querySelector('#subsOpen').addEventListener('click', openSubsDialog);
  document.querySelector('#subsApplyAll').addEventListener('click', applySubtitleStyleToAll);
  document.querySelector('#applySubStyle').addEventListener('click', applySubtitleStyleToAll);
  document.querySelector('#subsDeleteAll').addEventListener('click', deleteAllSubtitles);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSubsDialog();
  });
  refreshSubsList();
};
