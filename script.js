const themePresets = {
  neon: {
    '--bg': '#1a1625',
    '--panel': '#2a2140',
    '--accent': '#ff5fa2',
    '--accent2': '#3ee6e6',
    '--text': '#ffffff'
  },
  gameboy: {
    '--bg': '#0f380f',
    '--panel': '#306230',
    '--accent': '#8bac0f',
    '--accent2': '#9bbc0f',
    '--text': '#e0f8d0'
  },
  mono: {
    '--bg': '#111111',
    '--panel': '#222222',
    '--accent': '#ffffff',
    '--accent2': '#ffcc00',
    '--text': '#eeeeee'
  }
};

/* ---------- HELPERS ---------- */

const formatTime = (seconds) => {
  const min = Math.floor(seconds / 60);
  const sec = Math.floor(seconds % 60);
  return String(min).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
};

const setStatus = (text) => {
  document.querySelector('#status').textContent = text;
};

// Kullanıcı bir kutuya yazı yazıyorsa klavye kısayollarını çalıştırma
const isTyping = (el) =>
  el.matches('textarea, select, input[type="text"], input[type="number"]');

// Export penceresi açıksa klavye kısayolları çalışmasın
const isModalOpen = () => !document.querySelector('#exportModal').hidden;

const hexToRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/* ---------- THEME ---------- */

const loadTheme = () => {
  const saved = localStorage.getItem('pixelEditTheme');
  if (saved) {
    return JSON.parse(saved);
  }
  return { ...themePresets.neon };
};

const saveTheme = (theme) => {
  localStorage.setItem('pixelEditTheme', JSON.stringify(theme));
};

const applyTheme = (theme) => {
  const colorInputs = document.querySelectorAll('.color-input[data-var]');

  colorInputs.forEach((input) => {
    const color = theme[input.dataset.var];
    document.documentElement.style.setProperty(input.dataset.var, color);
    input.value = color;
  });
};

const initTheme = () => {
  let theme = loadTheme();
  applyTheme(theme);

  const colorInputs = document.querySelectorAll('.color-input[data-var]');
  colorInputs.forEach((input) => {
    input.addEventListener('input', () => {
      theme[input.dataset.var] = input.value;
      document.documentElement.style.setProperty(input.dataset.var, input.value);
      saveTheme(theme);
    });
  });

  const presetButtons = document.querySelectorAll('.preset');
  presetButtons.forEach((button) => {
    button.addEventListener('click', () => {
      theme = { ...themePresets[button.dataset.preset] };
      applyTheme(theme);
      saveTheme(theme);
      setStatus('THEME: ' + button.textContent);
    });
  });

  document.querySelector('#resetTheme').addEventListener('click', () => {
    localStorage.removeItem('pixelEditTheme');
    theme = { ...themePresets.neon };
    applyTheme(theme);
    setStatus('THEME RESET');
  });
};

/* ---------- STATE ---------- */

// Timeline'ın KENDİ saati var. Video ve ses elemanları bu saate göre ayarlanıyor.
// Böylece kesilmiş/boşluklu bir timeline'ı da oynatabiliyoruz.
const timeline = {
  duration: 0,      // timeline uzunluğu (= yüklenen videonun süresi)
  time: 0,          // playhead'in olduğu an (saniye)
  playing: false,
  lastTick: 0,
  tool: 'select',   // 'select' ya da 'cut'
  src: '',          // hangi video için kuruldu
  pps: 50,          // ZOOM: saniye başına kaç piksel (pixels per second)
  fit: true         // true ise timeline pencereye sığacak şekilde otomatik ayarlanır
};

// Video ve ses klipleri: start/end timeline'daki yeri, "in" kaynağın (videonun) kaçıncı saniyesinden başladığı.
// Örn. {start: 2, end: 5, in: 10} -> timeline'ın 2-5. saniyesinde videonun 10-13. saniyesi oynar.
let mediaClips = [];
// Yazı klipleri (aşağıda TEXT bölümünde)
let textClips = [];
let selectedId = null;
let nextId = 1;

const MIN_CLIP_LEN = 0.2;

const getVideo = () => document.querySelector('#videoPlayer');
const getAudio = () => document.querySelector('#audioPlayer');

const findClip = (id) =>
  textClips.find((clip) => clip.id === id) || mediaClips.find((clip) => clip.id === id) || null;

// Seçili klip yazıysa onu döndürür (inspector için)
const getSelected = () => textClips.find((clip) => clip.id === selectedId) || null;

/* ---------- HISTORY (UNDO / REDO) ---------- */

/*
  Her düzenlemeden ÖNCE timeline'ın bir "fotoğrafını" (snapshot) çekip undoStack'e koyuyoruz.
  Cmd+Z: şimdiki hali redoStack'e at, undoStack'teki son fotoğrafı geri yükle.
  Cmd+Shift+Z: tam tersi.
  Fotoğraf = kliplerin JSON hali (sprite gibi yeniden üretilebilen şeyler hariç).
*/
const HISTORY_LIMIT = 100;
let undoStack = [];
let redoStack = [];

const takeSnapshot = () => ({
  key: JSON.stringify({
    text: textClips.map(({ sprite, ...rest }) => rest), // sprite'ı alma, yeniden çizilir
    media: mediaClips
  }),
  selectedId
});

const restoreSnapshot = (snap) => {
  const data = JSON.parse(snap.key);
  textClips = data.text.map((clip) => ({ ...clip, sprite: null }));
  mediaClips = data.media;
  selectedId = findClip(snap.selectedId) ? snap.selectedId : null;
  fillInspector();
  buildTracks();
  syncMedia(true);
};

const updateHistoryButtons = () => {
  document.querySelector('#undoBtn').disabled = !undoStack.length;
  document.querySelector('#redoBtn').disabled = !redoStack.length;
  updateProjectState(); // geçmiş her değiştiğinde "kaydedilmedi" yıldızını da güncelle
};

// "before" fotoğrafını kaydet, ama sadece gerçekten bir şey değiştiyse
const pushHistory = (before) => {
  if (before.key === takeSnapshot().key) {
    return;
  }
  undoStack.push(before);
  if (undoStack.length > HISTORY_LIMIT) {
    undoStack.shift();
  }
  redoStack = []; // yeni bir düzenleme yapınca ileri alma geçmişi silinir
  updateHistoryButtons();
};

// Tek seferlik işler için: önce fotoğraf çek, işi yap, değiştiyse kaydet
const record = (action) => {
  const before = takeSnapshot();
  action();
  pushHistory(before);
};

const undo = () => {
  if (!undoStack.length) {
    setStatus('NOTHING TO UNDO');
    return;
  }
  redoStack.push(takeSnapshot());
  restoreSnapshot(undoStack.pop());
  updateHistoryButtons();
  setStatus('UNDO');
};

const redo = () => {
  if (!redoStack.length) {
    setStatus('NOTHING TO REDO');
    return;
  }
  undoStack.push(takeSnapshot());
  restoreSnapshot(redoStack.pop());
  updateHistoryButtons();
  setStatus('REDO');
};

const clearHistory = () => {
  undoStack = [];
  redoStack = [];
  updateHistoryButtons();
};

const initHistory = () => {
  document.querySelector('#undoBtn').addEventListener('click', undo);
  document.querySelector('#redoBtn').addEventListener('click', redo);

  document.addEventListener('keydown', (e) => {
    // yazı kutusundayken Cmd+Z kutunun kendi geri almasını yapsın
    if (isTyping(e.target) || isModalOpen() || !(e.metaKey || e.ctrlKey)) {
      return;
    }
    const key = e.key.toLowerCase();
    if (key === 'z' && !e.shiftKey) {
      e.preventDefault();
      undo();
    } else if ((key === 'z' && e.shiftKey) || key === 'y') {
      e.preventDefault();
      redo();
    }
  });
  updateHistoryButtons();
};

/* ---------- MEDIA ---------- */

const loadVideo = (url, name, item, filePath) => {
  pause();
  const video = getVideo();
  video.src = url;
  video.dataset.name = name;
  video.dataset.path = filePath || ''; // export için diskteki yolu lazım
  video.muted = true;
  getAudio().src = url;

  document.querySelectorAll('.media-item').forEach((el) => {
    el.classList.remove('active');
  });
  item.classList.add('active');

  setStatus('LOADED: ' + name);
};

// Medya listesine bir video ekle (aynı dosya zaten listedeyse onu kullan) ve yükle
const addMediaEntry = (url, name, filePath, load = true) => {
  const mediaList = document.querySelector('#mediaList');
  const empty = mediaList.querySelector('.empty');
  if (empty) {
    empty.remove();
  }

  let item = filePath
    ? [...mediaList.querySelectorAll('.media-item')].find((el) => el.dataset.path === filePath)
    : null;

  if (!item) {
    item = document.createElement('div');
    item.classList.add('media-item');
    item.dataset.path = filePath || '';
    item.innerHTML = `
      <div class="media-thumb"></div>
      <div class="media-text">
        <div class="media-name"></div>
        <div class="media-meta">VIDEO</div>
      </div>
    `;
    item.querySelector('.media-name').textContent = name;

    item.addEventListener('click', () => {
      if (item.classList.contains('active')) {
        return;
      }
      // başka videoya geçmek timeline'ı sıfırlar: kaydedilmemiş iş varsa sor
      if (isDirty() && !confirm('You have unsaved changes. Switch video and lose them?')) {
        return;
      }
      loadVideo(url, name, item, filePath);
    });
    mediaList.appendChild(item);
  }

  if (load) {
    loadVideo(url, name, item, filePath);
  }
};

const addMediaItem = (file) => {
  const url = URL.createObjectURL(file);
  const filePath = window.pixelEdit ? window.pixelEdit.getFilePath(file) : '';
  // yeni video timeline'ı sıfırlar: kaydedilmemiş iş varsa sor (hayır derse sadece listeye ekle)
  const load = !isDirty() || confirm('You have unsaved changes. Load the new video and lose them?');
  addMediaEntry(url, file.name, filePath, load);
};

const initMedia = () => {
  const videoInput = document.querySelector('#videoInput');

  videoInput.addEventListener('change', () => {
    const file = videoInput.files[0];
    if (file) {
      addMediaItem(file);
    }
    videoInput.value = '';
  });
};

/* ---------- PLAYER (timeline saati) ---------- */

// t anında o kanalda hangi klip var?
const clipAt = (type, t) =>
  mediaClips.find((clip) => clip.type === type && t >= clip.start && t < clip.end) || null;

// Bir video/ses elemanını timeline saatine uydur
const syncElement = (el, clip, force) => {
  if (!clip) {
    if (!el.paused) el.pause();
    return;
  }
  const sourceTime = clip.in + (timeline.time - clip.start);
  // küçük kaymaları görmezden gel, yoksa sürekli takılır
  if (force || Math.abs(el.currentTime - sourceTime) > 0.25) {
    el.currentTime = sourceTime;
  }
  if (timeline.playing && el.paused) el.play().catch(() => {});
  if (!timeline.playing && !el.paused) el.pause();
};

const syncMedia = (force = false) => {
  const videoClip = clipAt('video', timeline.time);
  // video klibi olmayan yerde ekran siyah kalsın
  getVideo().style.visibility = videoClip ? 'visible' : 'hidden';
  syncElement(getVideo(), videoClip, force);
  syncElement(getAudio(), clipAt('audio', timeline.time), force);
};

const setTime = (t) => {
  timeline.time = clamp(t, 0, timeline.duration);
  syncMedia(true);
};

const play = () => {
  if (!timeline.duration) {
    return;
  }
  if (timeline.time >= timeline.duration - 0.01) {
    timeline.time = 0;
  }
  timeline.playing = true;
  timeline.lastTick = performance.now();
  syncMedia(true);
  document.querySelector('#playBtn').textContent = 'PAUSE';
};

const pause = () => {
  timeline.playing = false;
  syncMedia();
  document.querySelector('#playBtn').textContent = 'PLAY';
};

const togglePlay = () => (timeline.playing ? pause() : play());

const updateTimecode = () => {
  document.querySelector('#timecode').textContent =
    formatTime(timeline.time) + ' / ' + formatTime(timeline.duration);
};

const updatePlayhead = () => {
  const x = timeline.time * timeline.pps;
  document.querySelector('#playhead').style.left = x + 'px';

  // oynarken playhead ekrandan çıkarsa timeline onu takip etsin
  const area = document.querySelector('#trackArea');
  if (timeline.playing && (x > area.scrollLeft + area.clientWidth - 20 || x < area.scrollLeft)) {
    area.scrollLeft = x - 40;
  }
};

// Her karede çalışan döngü: saati ilerlet, playhead ve timecode'u güncelle
const tick = (now) => {
  if (timeline.playing) {
    const video = getVideo();
    const audio = getAudio();
    const videoClip = clipAt('video', timeline.time);
    const audioClip = clipAt('audio', timeline.time);
    const isRunning = (el) => !el.paused && !el.seeking && el.readyState >= 3;

    // Video oynuyorsa saati videodan oku (en akıcısı), yoksa sesten, o da yoksa gerçek zamandan say
    if (videoClip && isRunning(video)) {
      timeline.time = videoClip.start + (video.currentTime - videoClip.in);
    } else if (audioClip && isRunning(audio)) {
      timeline.time = audioClip.start + (audio.currentTime - audioClip.in);
    } else {
      timeline.time += (now - timeline.lastTick) / 1000;
    }

    if (timeline.time >= timeline.duration) {
      timeline.time = timeline.duration;
      pause();
    } else {
      syncMedia();
    }
  }
  timeline.lastTick = now;
  updatePlayhead();
  updateTimecode();
  requestAnimationFrame(tick);
};

// Yeni video yüklenince timeline'ı kur: tam boy bir video + bir ses klibi.
// Bir proje açılıyorsa (pendingProject) onun kliplerini ve görünümünü kullan.
const setupTimeline = () => {
  const video = getVideo();
  timeline.src = video.currentSrc;
  timeline.time = 0;
  selectedId = null;

  const project = pendingProject;
  pendingProject = null;

  if (project) {
    mediaClips = project.mediaClips;
    textClips = project.textClips.map((clip) => ({ ...clip, sprite: null }));
    const ids = [...mediaClips, ...textClips].map((clip) => clip.id);
    nextId = Math.max(nextId, project.nextId || 0, ...ids.map((id) => id + 1));
    projectPath = project.filePath;
    // projedeki fontlar yüklenince yazıları yeniden çiz
    textClips.forEach((clip) => {
      document.fonts.load(`${clip.weight} 20px "${clip.font}"`).then(() => {
        clip.sprite = null;
      });
    });
  } else {
    mediaClips = [
      { id: nextId++, type: 'video', start: 0, end: video.duration, in: 0 },
      { id: nextId++, type: 'audio', start: 0, end: video.duration, in: 0 }
    ];
    // eski yazılar yeni videonun dışına taşmasın
    textClips = textClips.filter((clip) => clip.start < video.duration - MIN_CLIP_LEN);
    textClips.forEach((clip) => {
      clip.end = Math.min(clip.end, video.duration);
    });
    projectPath = ''; // yeni video = yeni (isimsiz) proje
  }
  clearHistory(); // eski videonun geçmişi yeni videoda anlamsız

  updateDuration();
  fitZoom();
  if (project && project.view && !project.view.fit) {
    timeline.fit = false;
    setZoom(project.view.pps);
  }
  if (project && project.view) {
    timeline.time = Math.min(project.view.time || 0, timeline.duration);
    // playhead görünsün diye timeline'ı ona kaydır
    document.querySelector('#trackArea').scrollLeft = Math.max(0, timeline.time * timeline.pps - 40);
  }
  fillInspector();
  syncMedia(true);
  markSaved(); // şu anki hal "kaydedilmiş" sayılır
  if (project) {
    setStatus('OPENED: ' + projectPath.split('/').pop());
  }
};

const initPlayer = () => {
  const video = getVideo();

  document.querySelector('#playBtn').addEventListener('click', togglePlay);
  document.querySelector('#backBtn').addEventListener('click', () => setTime(timeline.time - 5));
  document.querySelector('#forwardBtn').addEventListener('click', () => setTime(timeline.time + 5));

  const onDuration = () => {
    if (video.currentSrc === timeline.src) {
      return;
    }
    // Bazı webm dosyalarında süre bilgisi yok (Infinity). Sona atlayınca tarayıcı süreyi hesaplıyor.
    if (!Number.isFinite(video.duration)) {
      video.currentTime = 1e9;
      return;
    }
    setupTimeline();
  };

  video.addEventListener('loadedmetadata', () => {
    document.querySelector('#videoInfo').textContent = video.videoWidth + 'x' + video.videoHeight;
    onDuration();
  });
  video.addEventListener('durationchange', onDuration);

  document.addEventListener('keydown', (e) => {
    if (isTyping(e.target) || isModalOpen()) {
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      document.activeElement.blur();
      togglePlay();
    }
  });

  requestAnimationFrame(tick);
};

/* ---------- TIMELINE ---------- */

// Timeline'ın uzunluğu = en sondaki klibin bittiği an.
// Klipler sağa taşındıkça timeline uzar, sondakiler silinince kısalır.
const updateDuration = () => {
  const ends = [...mediaClips, ...textClips].map((clip) => clip.end);
  timeline.duration = ends.length ? Math.max(...ends) : 0;
  timeline.time = Math.min(timeline.time, timeline.duration);
};

const getContent = () => document.querySelector('#trackContent');

// Ekrandaki mouse konumu -> timeline'daki saniye (kaydırma ve zoom hesaba katılır)
const xToTime = (clientX) => (clientX - getContent().getBoundingClientRect().left) / timeline.pps;

// Cetvel aralığı: etiketler arası en az ~90px olacak en küçük "güzel" adımı seç
const RULER_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

const formatRulerTime = (t, step) => {
  if (step >= 1) {
    return formatTime(t);
  }
  const min = Math.floor(t / 60);
  const sec = (t % 60).toFixed(1).padStart(4, '0');
  return String(min).padStart(2, '0') + ':' + sec;
};

const buildRuler = (width) => {
  const ruler = document.querySelector('#ruler');
  ruler.innerHTML = '';
  const pps = timeline.pps;
  const step = RULER_STEPS.find((s) => s * pps >= 90) || RULER_STEPS[RULER_STEPS.length - 1];

  // ana çizgiler etiketlerle, ara çizgiler (5'te bir) CSS arka planıyla
  ruler.style.backgroundSize = `${(step / 5) * pps}px 8px`;
  for (let t = 0; t * pps < width; t += step) {
    const label = document.createElement('span');
    label.classList.add('ruler-label');
    label.style.left = t * pps + 'px';
    label.textContent = formatRulerTime(t, step);
    ruler.appendChild(label);
  }
};

// Bir klibin timeline'daki kutusunu oluştur (yazı, video, ses için ortak)
const makeClipEl = (clip, label, extraClass) => {
  const el = document.createElement('div');
  el.classList.add('clip');
  if (extraClass) el.classList.add(extraClass);
  el.classList.toggle('selected', clip.id === selectedId);
  el.style.left = clip.start * timeline.pps + 'px';
  el.style.width = (clip.end - clip.start) * timeline.pps + 'px';
  el.textContent = label || ' ';
  el.innerHTML += '<div class="clip-handle clip-handle-left"></div><div class="clip-handle clip-handle-right"></div>';

  // klibe tıklamak timeline'da "zıplama" yapmasın
  el.addEventListener('click', (e) => e.stopPropagation());
  el.addEventListener('mousedown', (e) => onClipMouseDown(e, clip));
  return el;
};

const buildMediaTrack = (type) => {
  const track = document.querySelector(type === 'video' ? '#videoTrack' : '#audioTrack');
  track.innerHTML = '';
  mediaClips
    .filter((clip) => clip.type === type)
    .forEach((clip) => {
      const label = type === 'video' ? getVideo().dataset.name : 'AUDIO';
      track.appendChild(makeClipEl(clip, label, type === 'audio' ? 'clip-audio' : null));
    });
};

const buildTextTrack = () => {
  const track = document.querySelector('#textTrack');
  track.innerHTML = '';

  // Aynı anda görünen klipler üst üste binmesin diye her klibe bir "şerit" ver:
  // klip, kendinden önce biten ilk şeride yerleşir, yoksa yeni şerit açılır.
  const laneEnds = [];
  const lanes = new Map();
  [...textClips].sort((a, b) => a.start - b.start).forEach((clip) => {
    let lane = laneEnds.findIndex((end) => end <= clip.start);
    if (lane === -1) {
      lane = laneEnds.length;
    }
    laneEnds[lane] = clip.end;
    lanes.set(clip.id, lane);
  });
  const laneH = 100 / Math.max(1, laneEnds.length);

  // şerit başına 24px; T1 kanalı ve soldaki etiketi birlikte büyüsün
  const trackH = Math.max(48, laneEnds.length * 24) + 'px';
  track.style.height = trackH;
  document.querySelector('.track-label').style.height = trackH;

  textClips.forEach((clip) => {
    const el = makeClipEl(clip, clip.text.split('\n')[0], 'clip-text');
    el.style.top = `calc(${lanes.get(clip.id) * laneH}% + 3px)`;
    el.style.height = `calc(${laneH}% - 6px)`;
    track.appendChild(el);
  });
};

const buildTracks = () => {
  if (!timeline.src) {
    return;
  }
  updateDuration();

  // içerik genişliği: en az görünen alan kadar, sonda biraz boşluk
  const area = document.querySelector('#trackArea');
  const width = Math.max(area.clientWidth, timeline.duration * timeline.pps + END_PADDING);
  getContent().style.width = width + 'px';

  buildRuler(width);
  buildTextTrack();
  buildMediaTrack('video');
  buildMediaTrack('audio');
};

const selectClip = (id) => {
  selectedId = id;
  if (getSelected()) {
    showTab('text');
  }
  fillInspector();
  buildTracks();
};

// Klibi t anından ikiye böl (makas)
const splitClip = (clip, t) => {
  if (t <= clip.start + MIN_CLIP_LEN || t >= clip.end - MIN_CLIP_LEN) {
    return false;
  }
  const right = { ...clip, id: nextId++, start: t };
  if (clip.type === 'text') {
    right.sprite = null;
    textClips.push(right);
  } else {
    // sağ parça, kaynağın da ileri bir noktasından başlar
    right.in = clip.in + (t - clip.start);
    mediaClips.push(right);
  }
  clip.end = t;
  return true;
};

// S tuşu: seçili klibi playhead'den böl; seçili yoksa playhead'in altındaki tüm klipleri böl
const splitAtPlayhead = () => {
  const t = timeline.time;
  const selected = findClip(selectedId);
  const targets = selected ? [selected] : [...textClips, ...mediaClips].filter((c) => t > c.start && t < c.end);
  let count = 0;
  record(() => {
    count = targets.filter((clip) => splitClip(clip, t)).length;
  });
  setStatus(count ? `CUT ${count} CLIP(S)` : 'NOTHING TO CUT HERE');
  buildTracks();
  syncMedia(true);
};

const deleteSelected = () => {
  const clip = findClip(selectedId);
  if (!clip) {
    return;
  }
  record(() => {
    textClips = textClips.filter((c) => c !== clip);
    mediaClips = mediaClips.filter((c) => c !== clip);
    selectedId = null;
  });
  fillInspector();
  buildTracks();
  syncMedia(true);
  setStatus(clip.type === 'text' ? 'TEXT DELETED' : clip.type.toUpperCase() + ' CLIP DELETED');
};

// Video/ses klibi bırakıldığı yerde başka kliplerin üstüne geliyorsa nereye girecek?
// MOUSE hangi klibin üstündeyse: o klibin ortasından önceyse ÖNÜNE, sonraysa ARKASINA girer.
// (mouse boşluktaysa klibin ortasına bakılır)
const findInsertTarget = (clip, pointerTime) => {
  const eps = 1e-6;
  const others = mediaClips.filter((c) => c.type === clip.type && c !== clip);
  const overlapped = others.filter((c) => c.start < clip.end - eps && c.end > clip.start + eps);
  if (!overlapped.length) {
    return null;
  }
  const center = (clip.start + clip.end) / 2;
  const target =
    others.find((c) => pointerTime >= c.start && pointerTime < c.end) ||
    overlapped.find((c) => center >= c.start && center < c.end) ||
    overlapped.sort((a, b) => Math.abs(center - (a.start + a.end) / 2) - Math.abs(center - (b.start + b.end) / 2))[0];
  const ref = pointerTime >= target.start && pointerTime < target.end ? pointerTime : center;
  const before = ref < (target.start + target.end) / 2;
  return { target, before, time: before ? target.start : target.end };
};

/*
  ARAYA YERLEŞTİRME (rearrange):
  1) Klibi eski yerinden çıkar: arkasındaki klipler onun boyu kadar sola kayar (delik kapanır).
  2) Hedef noktadan sonraki klipler onun boyu kadar sağa kayar (yer açılır).
  3) Klip açılan yere oturur.
  Örn. A B C sırasında C'yi A'nın önüne bırakırsan: C A B.
*/
const applyRearrange = (clip, orig, insert) => {
  const eps = 1e-6;
  const len = orig.end - orig.start;
  const others = mediaClips.filter((c) => c.type === clip.type && c !== clip);

  others.forEach((c) => {
    if (c.start >= orig.end - eps) {
      c.start -= len;
      c.end -= len;
    }
  });
  const point = insert.before ? insert.target.start : insert.target.end;
  others.forEach((c) => {
    if (c.start >= point - eps) {
      c.start += len;
      c.end += len;
    }
  });
  clip.start = point;
  clip.end = point + len;
};

// Sürüklerken "buraya girecek" çizgisini göster
const showInsertMarker = (track, insert) => {
  let marker = track.querySelector('.insert-marker');
  if (!insert) {
    if (marker) marker.remove();
    return;
  }
  if (!marker) {
    marker = document.createElement('div');
    marker.classList.add('insert-marker');
  }
  marker.style.left = insert.time * timeline.pps + 'px';
  track.appendChild(marker);
};

// Klip üzerinde mouse: CUT aracıyla böl, SELECT aracıyla kaydır / kenarından kısalt-uzat
const onClipMouseDown = (e, clip) => {
  e.preventDefault();
  e.stopPropagation();

  const track = e.currentTarget.parentElement;

  if (timeline.tool === 'cut') {
    const t = xToTime(e.clientX);
    let ok = false;
    record(() => {
      ok = splitClip(clip, t);
    });
    setStatus(ok ? 'CUT' : 'TOO CLOSE TO CLIP EDGE');
    buildTracks();
    syncMedia(true);
    return;
  }

  selectClip(clip.id);

  let mode = 'move';
  if (e.target.classList.contains('clip-handle-left')) mode = 'left';
  if (e.target.classList.contains('clip-handle-right')) mode = 'right';

  const isMedia = clip.type !== 'text';
  const sourceDuration = getVideo().duration;

  // Kısaltıp uzatırken video/ses klipleri komşusunun içine giremez
  let minStart = 0;
  let maxEnd = Infinity;
  if (isMedia) {
    mediaClips
      .filter((c) => c.type === clip.type && c !== clip)
      .forEach((c) => {
        if (c.end <= clip.start + 1e-6) minStart = Math.max(minStart, c.end);
        if (c.start >= clip.end - 1e-6) maxEnd = Math.min(maxEnd, c.start);
      });
  }

  const startX = e.clientX;
  const before = takeSnapshot(); // bırakınca bir şey değiştiyse geçmişe ekle
  const orig = { start: clip.start, end: clip.end, in: clip.in };
  const len = orig.end - orig.start;
  let insert = null;

  const onMove = (moveEvent) => {
    const dt = (moveEvent.clientX - startX) / timeline.pps;

    if (mode === 'move') {
      // serbestçe kaydır (diğer kliplerin üstünden geçebilir)
      clip.start = Math.max(0, orig.start + dt);
      clip.end = clip.start + len;
    } else if (mode === 'left') {
      let start = clamp(orig.start + dt, minStart, orig.end - MIN_CLIP_LEN);
      if (isMedia) {
        // kaynağın başından öncesi yok
        start = Math.max(start, orig.start - orig.in);
        clip.in = orig.in + (start - orig.start);
      }
      clip.start = start;
    } else {
      let end = clamp(orig.end + dt, orig.start + MIN_CLIP_LEN, maxEnd);
      if (isMedia) {
        // kaynağın sonundan sonrası yok
        end = Math.min(end, orig.start + (sourceDuration - orig.in));
      }
      clip.end = end;
    }
    buildTracks();
    if (mode === 'move' && isMedia) {
      // sürüklenen klip en üstte görünsün, girecek yer çizgiyle gösterilsin
      const el = [...track.children].find((child) => child.classList.contains('selected'));
      if (el) el.classList.add('dragging');
      insert = findInsertTarget(clip, xToTime(moveEvent.clientX));
      showInsertMarker(track, insert);
    }
    fillInspector();
    syncMedia(!timeline.playing);
  };

  const onUp = () => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
    if (insert) {
      applyRearrange(clip, orig, insert);
      setStatus('CLIP MOVED');
    }
    buildTracks();
    syncMedia(true);
    pushHistory(before);
  };

  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
};

const setTool = (tool) => {
  timeline.tool = tool;
  document.querySelectorAll('.tool').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tool === tool);
  });
  document.body.classList.toggle('tool-cut', tool === 'cut');
  setStatus('TOOL: ' + tool.toUpperCase());
};

/* --- ZOOM --- */

const MAX_PPS = 400; // en yakın: 1 saniye = 400px (30fps'de bir kare ~13px)
const END_PADDING = 40; // timeline'ın sonunda bırakılan boşluk (px)

// Zoom'u değiştir; anchorX (ekrandaki bir nokta) altındaki an yerinde kalsın
const setZoom = (pps, anchorX) => {
  const area = document.querySelector('#trackArea');
  const areaRect = area.getBoundingClientRect();
  const anchor = anchorX !== undefined ? anchorX : areaRect.left + area.clientWidth / 2;
  const anchorTime = xToTime(anchor);

  const minPps = (area.clientWidth / Math.max(1, timeline.duration)) * 0.5;
  timeline.pps = clamp(pps, minPps, MAX_PPS);
  buildTracks();
  area.scrollLeft = anchorTime * timeline.pps - (anchor - areaRect.left);
  updatePlayhead();
};

const zoomBy = (factor, anchorX) => {
  timeline.fit = false;
  setZoom(timeline.pps * factor, anchorX);
};

// Bütün timeline görünen alana sığsın
const fitZoom = () => {
  const area = document.querySelector('#trackArea');
  timeline.fit = true;
  timeline.pps = (area.clientWidth - END_PADDING) / Math.max(1, timeline.duration);
  buildTracks();
  area.scrollLeft = 0;
  updatePlayhead();
};

const initTimeline = () => {
  const trackArea = document.querySelector('#trackArea');

  document.querySelector('#zoomInBtn').addEventListener('click', () => zoomBy(1.5));
  document.querySelector('#zoomOutBtn').addEventListener('click', () => zoomBy(1 / 1.5));
  document.querySelector('#zoomFitBtn').addEventListener('click', fitZoom);

  // Trackpad'de iki parmakla sıkıştırma (pinch) ya da Cmd + tekerlek: mouse'un olduğu yere zoom
  trackArea.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey) || !timeline.src) {
      return;
    }
    e.preventDefault();
    zoomBy(Math.exp(-e.deltaY * 0.01), e.clientX);
  }, { passive: false });

  // Panel boyutu değişince "sığdır" modundaysak yeniden sığdır.
  // Sadece genişlik değişince ve bir sonraki karede tepki ver (kaydırma çubuğu çıkıp kaybolunca sonsuz döngüye girmesin)
  let lastWidth = 0;
  new ResizeObserver(() => {
    requestAnimationFrame(() => {
      if (!timeline.src || trackArea.clientWidth === lastWidth) return;
      lastWidth = trackArea.clientWidth;
      if (timeline.fit) fitZoom();
      else buildTracks();
    });
  }).observe(trackArea);

  // Boş yere bas-sürükle: playhead'i gezdir (scrub)
  trackArea.addEventListener('mousedown', (e) => {
    // alttaki kaydırma çubuğuna basıldıysa scrub yapma
    if (!timeline.src || e.clientY > trackArea.getBoundingClientRect().top + trackArea.clientHeight) {
      return;
    }
    const seek = (clientX) => setTime(xToTime(clientX));
    seek(e.clientX);
    selectClip(null);

    const onMove = (moveEvent) => seek(moveEvent.clientX);
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });

  document.querySelectorAll('.tool').forEach((btn) => {
    btn.addEventListener('click', () => setTool(btn.dataset.tool));
  });

  document.addEventListener('keydown', (e) => {
    if (isTyping(e.target) || isModalOpen() || e.metaKey || e.ctrlKey) {
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected();
    if (e.key === 'v' || e.key === 'V') setTool('select');
    if (e.key === 'c' || e.key === 'C') setTool('cut');
    if (e.key === 's' || e.key === 'S') splitAtPlayhead();
    if (e.key === '=' || e.key === '+') zoomBy(1.5);
    if (e.key === '-') zoomBy(1 / 1.5);
    if (e.key === '0') fitZoom();
  });
};

/* ---------- TEXT ---------- */

// Yazı klipleri: x/y yazının merkezi (0-1 arası, videoya oranla).
// size ve outlineW video pikseli / "büyük piksel" cinsinden.

/*
  PİKSELİZE YAZININ SIRRI ("kalitesini düşürme"):
  1) Yazıyı düşük çözünürlükte, yani KÜÇÜK bir canvas'a çiz.
     Tarayıcı kenarları yumuşatır (anti-aliasing) -> kenarlarda açık tonlu pikseller oluşur.
  2) Bu küçük resmi yumuşatma KAPALI şekilde büyüterek çiz -> her piksel kocaman bir kare olur.
  Sonuç: kenarları yarı saydam karelerden oluşan, "düşük kaliteli" bir yazı.
  "Hard edges" açıksa yarı saydam pikseller ya tam dolu ya tam boş yapılır (eski keskin stil).
  Çizilen küçük resmi (sprite) önbellekte tutuyoruz, sadece yazı değişince yeniden üretiyoruz.
*/

// PIXELATE 100'deyken yazı en fazla bu kadar piksel yüksekliğe iner
const MIN_FONT_PX = 6;

// Pixelate (0-100) -> bir "büyük piksel"in kaç video pikseli olduğu.
// Üstel (exponential) eşleme: bar'ın her yerinde değişim eşit hissettirsin diye.
// Yazı boyutuna göre hesaplandığı için büyük ve küçük yazı aynı oranda bozuluyor.
const getPixelSize = (clip) => {
  const lowResFont = clip.size * Math.pow(MIN_FONT_PX / clip.size, clip.pixelate / 100);
  return Math.max(1, Math.round(clip.size / lowResFont));
};

const renderTextSprite = (clip) => {
  const pixel = getPixelSize(clip);
  const fontPx = clip.size / pixel;
  const font = `${clip.weight} ${fontPx}px "${clip.font}"`;
  const lines = clip.text.split('\n');
  const lineH = Math.ceil(fontPx * 1.2);
  const pad = clip.outlineW + 2;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  const textW = Math.max(...lines.map((line) => ctx.measureText(line).width));

  canvas.width = Math.max(1, Math.ceil(textW) + pad * 2);
  canvas.height = Math.max(1, lineH * lines.length + pad * 2);

  // canvas boyutu değişince ayarlar sıfırlanır, o yüzden tekrar veriyoruz
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'miter';

  lines.forEach((line, i) => {
    const x = canvas.width / 2;
    const y = pad + lineH * i + lineH / 2;
    if (clip.outlineW > 0) {
      ctx.lineWidth = clip.outlineW * 2;
      ctx.strokeStyle = clip.outline;
      ctx.strokeText(line, x, y);
    }
    ctx.fillStyle = clip.color;
    ctx.fillText(line, x, y);
  });

  canvas.pixel = pixel;
  if (!clip.sharp) {
    return canvas;
  }

  // Keskinleştirme: her pikseli ya tam görünür ya tam saydam yap
  const fill = hexToRgb(clip.color);
  const outline = hexToRgb(clip.outline);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = image.data;

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) {
      d[i + 3] = 0;
      continue;
    }
    const distFill = Math.abs(d[i] - fill[0]) + Math.abs(d[i + 1] - fill[1]) + Math.abs(d[i + 2] - fill[2]);
    const distOut = Math.abs(d[i] - outline[0]) + Math.abs(d[i + 1] - outline[1]) + Math.abs(d[i + 2] - outline[2]);
    const color = clip.outlineW > 0 && distOut < distFill ? outline : fill;
    d[i] = color[0];
    d[i + 1] = color[1];
    d[i + 2] = color[2];
    d[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
};

const getSprite = (clip) => {
  if (!clip.sprite) {
    clip.sprite = renderTextSprite(clip);
  }
  return clip.sprite;
};

// Yazının video üzerindeki kutusu (video pikseli cinsinden)
const getTextBox = (clip, video) => {
  const sprite = getSprite(clip);
  const w = sprite.width * sprite.pixel;
  const h = sprite.height * sprite.pixel;
  return {
    x: Math.round(clip.x * video.videoWidth - w / 2),
    y: Math.round(clip.y * video.videoHeight - h / 2),
    w,
    h
  };
};

const getActiveClips = () => {
  const t = timeline.time;
  return textClips.filter((clip) => t >= clip.start && t < clip.end);
};

// Canvas'ı videonun ekranda göründüğü alanın tam üstüne yerleştir
const layoutOverlay = () => {
  const video = getVideo();
  const overlay = document.querySelector('#overlay');
  if (!video.videoWidth || !timeline.duration) {
    overlay.hidden = true;
    return false;
  }
  overlay.hidden = false;

  // video, kutusunun içine en-boy oranını koruyarak sığıyor (object-fit: contain)
  const scale = Math.min(video.clientWidth / video.videoWidth, video.clientHeight / video.videoHeight);
  const w = video.videoWidth * scale;
  const h = video.videoHeight * scale;
  overlay.style.width = w + 'px';
  overlay.style.height = h + 'px';
  overlay.style.left = video.offsetLeft + (video.clientWidth - w) / 2 + 'px';
  overlay.style.top = video.offsetTop + (video.clientHeight - h) / 2 + 'px';

  // canvas'ın iç çözünürlüğü = videonun gerçek çözünürlüğü
  if (overlay.width !== video.videoWidth || overlay.height !== video.videoHeight) {
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
  }
  return true;
};

// Ekrandaki 1 CSS pikseli, videoda kaç piksel ediyor
const getPxRatio = () => {
  const overlay = document.querySelector('#overlay');
  return overlay.width / overlay.clientWidth;
};

const HANDLE_SIZE = 10; // köşe tutamaçları (ekran pikseli)

// Seçili yazının çerçevesi ve 4 köşe tutamacının yeri (video pikseli)
const getFrame = (clip) => {
  const box = getTextBox(clip, getVideo());
  const pad = 4 * getPxRatio();
  const frame = { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2 };
  frame.corners = {
    tl: [frame.x, frame.y],
    tr: [frame.x + frame.w, frame.y],
    bl: [frame.x, frame.y + frame.h],
    br: [frame.x + frame.w, frame.y + frame.h]
  };
  return frame;
};

const drawOverlay = () => {
  if (layoutOverlay()) {
    const video = getVideo();
    const overlay = document.querySelector('#overlay');
    const ctx = overlay.getContext('2d');
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    ctx.imageSmoothingEnabled = false; // büyütürken bulanıklaştırma -> kare pikseller

    getActiveClips().forEach((clip) => {
      const box = getTextBox(clip, video);
      ctx.drawImage(getSprite(clip), box.x, box.y, box.w, box.h);

      if (clip.id === selectedId) {
        // seçili yazının etrafına kesikli çerçeve + köşe tutamaçları (sadece önizlemede)
        const px = getPxRatio();
        const accent2 = getComputedStyle(document.documentElement).getPropertyValue('--accent2');
        const frame = getFrame(clip);
        ctx.setLineDash([6 * px, 4 * px]);
        ctx.lineWidth = 2 * px;
        ctx.strokeStyle = accent2;
        ctx.strokeRect(frame.x, frame.y, frame.w, frame.h);
        ctx.setLineDash([]);

        const hs = HANDLE_SIZE * px;
        Object.values(frame.corners).forEach(([cx, cy]) => {
          ctx.fillStyle = '#000000';
          ctx.fillRect(cx - hs / 2 - px, cy - hs / 2 - px, hs + 2 * px, hs + 2 * px);
          ctx.fillStyle = accent2;
          ctx.fillRect(cx - hs / 2 + px, cy - hs / 2 + px, hs - 2 * px, hs - 2 * px);
        });
      }
    });
  }
  requestAnimationFrame(drawOverlay);
};

/* --- inspector (sağ panel) --- */

const showTab = (name) => {
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.tab === name);
  });
  document.querySelectorAll('.tab-content').forEach((content) => {
    content.hidden = content.dataset.tab !== name;
  });
};

const fillInspector = () => {
  const clip = getSelected();
  document.querySelector('#textProps').hidden = !clip;
  document.querySelector('#textEmpty').hidden = !!clip;
  if (!clip) {
    return;
  }

  document.querySelectorAll('[data-prop]').forEach((input) => {
    // kullanıcının o an yazdığı kutuyu ezme
    if (input === document.activeElement && isTyping(input)) {
      return;
    }
    const value = clip[input.dataset.prop];
    if (input.type === 'checkbox') {
      input.checked = value;
      return;
    }
    input.value = typeof value === 'number' && input.type === 'number' ? value.toFixed(1) : value;
  });
  document.querySelectorAll('[data-label]').forEach((label) => {
    label.textContent = clip[label.dataset.label] + (label.dataset.label === 'size' ? 'px' : '');
  });
};

const addText = () => {
  const video = getVideo();
  if (!timeline.src) {
    setStatus('IMPORT A VIDEO FIRST');
    return;
  }

  const len = 3;
  const start = timeline.time;
  const clip = {
    id: nextId++,
    type: 'text',
    text: 'hello world',
    font: 'Roboto Condensed',
    weight: '400',
    size: Math.round(video.videoHeight * 0.12),
    pixelate: 50,
    sharp: false,
    color: '#ffffff',
    outline: '#000000',
    outlineW: 0,
    x: 0.5,
    y: 0.8,
    start,
    end: start + len,
    sprite: null
  };
  record(() => {
    textClips.push(clip);
  });
  selectClip(clip.id);

  // font ilk kez kullanılıyorsa yüklenince yazıyı yeniden çiz
  document.fonts.load(`${clip.weight} 20px "${clip.font}"`).then(() => {
    clip.sprite = null;
  });
  setStatus('TEXT ADDED');

  // yazı kutusuna odaklan ki direkt yazmaya başlanabilsin
  const textInput = document.querySelector('[data-prop="text"]');
  textInput.focus();
  textInput.select();
};

let propBefore = null; // inspector'da süren düzenlemenin "önceki" hali

const NUMBER_PROPS = ['size', 'pixelate', 'outlineW', 'start', 'end'];

const onPropInput = (input) => {
  const clip = getSelected();
  if (!clip) {
    return;
  }
  const prop = input.dataset.prop;
  let value = NUMBER_PROPS.includes(prop) ? parseFloat(input.value) : input.value;
  if (input.type === 'checkbox') {
    value = input.checked;
  }
  if (Number.isNaN(value)) {
    return;
  }

  // zamanlar timeline'ın içinde ve start < end kalsın
  if (prop === 'start') value = clamp(value, 0, clip.end - MIN_CLIP_LEN);
  if (prop === 'end') value = Math.max(value, clip.start + MIN_CLIP_LEN);

  clip[prop] = value;
  clip.sprite = null; // görünüm değişti, sprite'ı yeniden üret

  if (prop === 'font' || prop === 'weight') {
    // font henüz yüklenmediyse yüklenince tekrar çiz
    document.fonts.load(`${clip.weight} 20px "${clip.font}"`).then(() => {
      clip.sprite = null;
    });
  }
  fillInspector();
  buildTracks();
  updateProjectState();
};

/* --- önizlemede yazıyı mouse ile taşıma ve köşesinden boyutlandırma --- */

// Mouse'un altında ne var? Önce seçili yazının köşeleri, sonra yazıların kendisi.
const hitTestOverlay = (mx, my) => {
  const selected = getActiveClips().find((clip) => clip.id === selectedId);
  if (selected) {
    const frame = getFrame(selected);
    const reach = HANDLE_SIZE * getPxRatio();
    const corner = Object.keys(frame.corners).find((key) => {
      const [cx, cy] = frame.corners[key];
      return Math.abs(mx - cx) <= reach && Math.abs(my - cy) <= reach;
    });
    if (corner) {
      return { clip: selected, corner };
    }
  }

  // en üstteki (en son eklenen) yazıdan başlayarak tıklanan yazıyı bul
  const clip = getActiveClips().reverse().find((c) => {
    const box = getTextBox(c, getVideo());
    return mx >= box.x && mx <= box.x + box.w && my >= box.y && my <= box.y + box.h;
  });
  return clip ? { clip, corner: null } : null;
};

const CORNER_CURSORS = { tl: 'nwse-resize', br: 'nwse-resize', tr: 'nesw-resize', bl: 'nesw-resize' };

const initOverlayDrag = () => {
  const overlay = document.querySelector('#overlay');

  // ekran koordinatını video pikseline çevir
  const toVideo = (e) => {
    const video = getVideo();
    const rect = overlay.getBoundingClientRect();
    return [
      ((e.clientX - rect.left) / rect.width) * video.videoWidth,
      ((e.clientY - rect.top) / rect.height) * video.videoHeight
    ];
  };

  // üzerine gelince imleç neyi yapabileceğini göstersin
  overlay.addEventListener('mousemove', (e) => {
    if (e.buttons) return;
    const hit = hitTestOverlay(...toVideo(e));
    overlay.style.cursor = !hit ? 'default' : hit.corner ? CORNER_CURSORS[hit.corner] : 'move';
  });

  overlay.addEventListener('mousedown', (e) => {
    const video = getVideo();
    const [mx, my] = toVideo(e);
    const hit = hitTestOverlay(mx, my);

    if (!hit) {
      selectClip(null);
      return;
    }
    e.preventDefault();
    const clip = hit.clip;
    selectClip(clip.id);
    const before = takeSnapshot(); // taşıma/boyutlandırma bitince geçmişe ekle

    let onMove;
    if (hit.corner) {
      // KÖŞEDEN BOYUTLANDIRMA: merkez sabit, mouse merkezden ne kadar uzaklaşırsa yazı o oranda büyür
      const cx = clip.x * video.videoWidth;
      const cy = clip.y * video.videoHeight;
      const startDist = Math.max(1, Math.hypot(mx - cx, my - cy));
      const startSize = clip.size;

      onMove = (moveEvent) => {
        const [x, y] = toVideo(moveEvent);
        const dist = Math.hypot(x - cx, y - cy);
        clip.size = clamp(Math.round(startSize * (dist / startDist)), 8, 600);
        clip.sprite = null;
        fillInspector();
      };
    } else {
      // TAŞIMA
      const offsetX = clip.x - mx / video.videoWidth;
      const offsetY = clip.y - my / video.videoHeight;

      onMove = (moveEvent) => {
        const [x, y] = toVideo(moveEvent);
        clip.x = clamp(x / video.videoWidth + offsetX, 0, 1);
        clip.y = clamp(y / video.videoHeight + offsetY, 0, 1);
      };
    }

    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      pushHistory(before);
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });
};

const initText = () => {
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => showTab(tab.dataset.tab));
  });

  document.querySelector('#addTextBtn').addEventListener('click', addText);
  document.querySelector('#timelineAddText').addEventListener('click', addText);
  document.querySelector('#deleteTextBtn').addEventListener('click', deleteSelected);

  document.querySelector('#centerTextBtn').addEventListener('click', () => {
    const clip = getSelected();
    if (clip) {
      record(() => {
        clip.x = 0.5;
        clip.y = 0.5;
      });
    }
  });

  document.querySelectorAll('[data-prop]').forEach((input) => {
    // Slider'ı sürüklerken ya da yazı yazarken her harf ayrı bir geri alma adımı olmasın:
    // ilk değişiklikte fotoğraf çek, kutudan çıkınca / slider'ı bırakınca (change) tek adım olarak kaydet
    input.addEventListener('input', () => {
      if (!propBefore) propBefore = takeSnapshot();
      onPropInput(input);
    });
    input.addEventListener('change', () => {
      if (propBefore) {
        pushHistory(propBefore);
        propBefore = null;
      }
    });
  });

  // Google fontları yüklenince tüm yazıları doğru fontla yeniden çiz
  document.fonts.ready.then(() => {
    textClips.forEach((clip) => {
      clip.sprite = null;
    });
  });

  initOverlayDrag();
  fillInspector();
  drawOverlay();
};

/* ---------- EXPORT ---------- */

// Bir yazıyı videoyla aynı boyutta şeffaf bir PNG'ye çiz (önizlemedekiyle birebir aynı)
const renderTextPng = async (clip) => {
  const video = getVideo();
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const box = getTextBox(clip, video);
  ctx.drawImage(getSprite(clip), box.x, box.y, box.w, box.h);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
};

const showExportState = ({ title, progress, detail, done }) => {
  document.querySelector('#exportModal').hidden = false;
  if (title !== undefined) document.querySelector('#exportTitle').textContent = title;
  if (progress !== undefined) document.querySelector('#exportBar').style.width = progress * 100 + '%';
  if (detail !== undefined) document.querySelector('#exportDetail').textContent = detail;
  document.querySelector('#exportCancel').hidden = !!done;
  document.querySelector('#exportClose').hidden = !done;
};

let lastExportPath = '';
let exportRunning = false; // geç gelen ilerleme mesajları "DONE!" yazısını ezmesin

// Asıl export: timeline'ı bir "iş" paketine çevirip ana sürece (FFmpeg'e) yolla
const runExport = async (outPath) => {
  const video = getVideo();
  pause();
  document.querySelector('#exportReveal').hidden = true;
  showExportState({ title: 'PREPARING...', progress: 0, detail: outPath, done: false });

  // fontlar yüklü olsun ki yazılar doğru çizilsin
  await document.fonts.ready;
  const byTime = (a, b) => a.start - b.start;
  const job = {
    sourcePath: video.dataset.path,
    outPath,
    width: video.videoWidth,
    height: video.videoHeight,
    duration: timeline.duration,
    videoClips: mediaClips.filter((c) => c.type === 'video').sort(byTime).map(({ start, end, in: inPoint }) => ({ start, end, in: inPoint })),
    audioClips: mediaClips.filter((c) => c.type === 'audio').sort(byTime).map(({ start, end, in: inPoint }) => ({ start, end, in: inPoint })),
    texts: await Promise.all(
      textClips.map(async (clip) => ({ start: clip.start, end: clip.end, png: await renderTextPng(clip) }))
    )
  };

  showExportState({ title: 'RENDERING...' });
  setStatus('EXPORTING...');
  exportRunning = true;
  const result = await window.pixelEdit.exportVideo(job);
  exportRunning = false;

  if (result.ok) {
    lastExportPath = result.outPath;
    document.querySelector('#exportReveal').hidden = false;
    showExportState({ title: 'DONE!', progress: 1, detail: result.outPath, done: true });
    setStatus('EXPORTED: ' + result.outPath.split('/').pop());
  } else if (result.cancelled) {
    showExportState({ title: 'CANCELLED', progress: 0, detail: '', done: true });
    setStatus('EXPORT CANCELLED');
  } else {
    showExportState({ title: 'EXPORT FAILED', detail: result.error, done: true });
    setStatus('EXPORT FAILED');
  }
  return result;
};

const startExport = async () => {
  const video = getVideo();
  if (!timeline.duration) {
    setStatus('IMPORT A VIDEO FIRST');
    return;
  }
  if (!video.dataset.path) {
    setStatus('CANNOT FIND THE SOURCE FILE ON DISK');
    return;
  }
  const baseName = video.dataset.name.replace(/\.[^.]+$/, '');
  const outPath = await window.pixelEdit.chooseExportPath(baseName + '_pixel.mp4');
  if (outPath) {
    runExport(outPath);
  }
};

const initExport = () => {
  if (!window.pixelEdit) {
    return; // köprü yoksa (tarayıcıda açılmışsa) export yok
  }
  document.querySelector('#exportBtn').addEventListener('click', startExport);
  document.querySelector('#exportCancel').addEventListener('click', () => window.pixelEdit.cancelExport());
  document.querySelector('#exportClose').addEventListener('click', () => {
    document.querySelector('#exportModal').hidden = true;
  });
  document.querySelector('#exportReveal').addEventListener('click', () => {
    window.pixelEdit.revealFile(lastExportPath);
  });

  window.pixelEdit.onExportProgress((progress) => {
    if (!exportRunning) return;
    showExportState({ progress, title: `RENDERING... ${Math.round(progress * 100)}%` });
  });
};

/* ---------- PROJECT (kaydet / aç) ---------- */

/*
  Proje dosyası (.pxe) aslında bir JSON: hangi video, klipler, yazılar ve zoom.
  Video dosyasının KENDİSİ projeye girmiyor, sadece yolu (path) kaydediliyor.
*/
const PROJECT_VERSION = 1;
let projectPath = '';      // kayıtlı .pxe dosyası ('' = isimsiz proje)
let savedKey = '';         // en son kaydedilen halin fotoğrafı
let pendingProject = null; // açılan proje; video yüklenince setupTimeline uygular

// Son kayıttan beri bir şey değişti mi? (undo ile kayıtlı hale dönersen yıldız kaybolur)
const isDirty = () => !!timeline.src && takeSnapshot().key !== savedKey;

const getProjectName = () =>
  projectPath ? projectPath.split('/').pop().replace(/\.pxe$/, '') : 'untitled_project';

const updateProjectState = () => {
  const name = getProjectName();
  const mark = isDirty() ? ' *' : '';
  document.querySelector('#projectName').textContent = name + mark;
  document.title = `${name}${mark} - Pixel Edit`;
};

const markSaved = () => {
  savedKey = takeSnapshot().key;
  updateProjectState();
};

const buildProjectData = () => {
  const video = getVideo();
  const clips = JSON.parse(takeSnapshot().key);
  return {
    app: 'pixel-edit',
    version: PROJECT_VERSION,
    savedAt: new Date().toISOString(),
    source: { name: video.dataset.name, path: video.dataset.path },
    mediaClips: clips.media,
    textClips: clips.text,
    nextId,
    view: { pps: timeline.pps, fit: timeline.fit, time: timeline.time }
  };
};

const saveProject = async (saveAs = false) => {
  const video = getVideo();
  if (!timeline.src) {
    setStatus('NOTHING TO SAVE');
    return false;
  }
  if (!video.dataset.path) {
    setStatus('CANNOT FIND THE SOURCE FILE ON DISK');
    return false;
  }
  const baseName = projectPath ? getProjectName() : video.dataset.name.replace(/\.[^.]+$/, '');
  const result = await window.pixelEdit.saveProject({
    filePath: saveAs ? null : projectPath || null,
    defaultName: baseName + '.pxe',
    project: buildProjectData()
  });
  if (!result.ok) {
    return false;
  }
  projectPath = result.filePath;
  markSaved();
  setStatus('SAVED: ' + projectPath.split('/').pop());
  return true;
};

// filePath verilirse (son projeler listesinden) direkt onu aç, yoksa dosya seçme penceresi
const openProject = async (filePath) => {
  if (isDirty() && !confirm('You have unsaved changes. Open another project and lose them?')) {
    return;
  }
  const result = await window.pixelEdit.openProject(filePath);
  if (result.canceled) {
    return;
  }
  if (result.error) {
    setStatus('OPEN FAILED');
    alert(result.error);
    refreshStartScreen();
    return;
  }
  hideStartScreen();

  const project = result.project;
  let { sourcePath, sourceUrl } = result;
  if (!sourcePath) {
    // video taşınmış ya da silinmiş: kullanıcıya yerini sor
    setStatus(`VIDEO NOT FOUND: ${project.source.name} - PLEASE LOCATE IT`);
    const located = await window.pixelEdit.locateVideo(project.source.name);
    if (!located) {
      setStatus('OPEN CANCELLED: VIDEO NOT FOUND');
      return;
    }
    ({ sourcePath, sourceUrl } = located);
  }

  pendingProject = { ...project, filePath: result.filePath };
  timeline.src = ''; // aynı video zaten açık olsa bile timeline projeden yeniden kurulsun
  addMediaEntry(sourceUrl, project.source.name, sourcePath);
};

const initProject = () => {
  if (!window.pixelEdit) {
    return;
  }

  document.addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey) || isModalOpen()) {
      return;
    }
    const key = e.key.toLowerCase();
    if (key === 's') {
      e.preventDefault();
      saveProject(e.shiftKey);
    } else if (key === 'o') {
      e.preventDefault();
      openProject();
    } else if (key === 'e') {
      e.preventDefault();
      startExport();
    }
  });

  // kaydedilmemiş değişiklik varken pencere kapanırsa main.js uyarı gösterir
  window.addEventListener('beforeunload', (e) => {
    if (isDirty()) {
      e.returnValue = false;
    }
  });
  updateProjectState();
};

/* --- BAŞLANGIÇ EKRANI (son projeler) --- */

// "3 hours ago" gibi okunur zaman
const timeAgo = (iso) => {
  const seconds = (Date.now() - new Date(iso).getTime()) / 1000;
  const units = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]];
  const unit = units.find(([, size]) => seconds >= size);
  if (!unit) {
    return 'just now';
  }
  const count = Math.floor(seconds / unit[1]);
  return `${count} ${unit[0]}${count > 1 ? 's' : ''} ago`;
};

const renderRecentList = (projects) => {
  const list = document.querySelector('#recentList');
  list.innerHTML = '';

  if (!projects.length) {
    list.innerHTML = '<p class="recent-empty">No projects yet.<br>Start a new one!</p>';
    return;
  }

  projects.forEach((project) => {
    const item = document.createElement('div');
    item.classList.add('recent-item');
    item.classList.toggle('missing', !project.exists);
    item.innerHTML = `
      <div class="recent-icon"></div>
      <div class="recent-info">
        <div class="recent-name"></div>
        <div class="recent-meta"></div>
        <div class="recent-path"></div>
      </div>
      <button class="btn btn-small recent-remove" title="Remove from list">X</button>
    `;
    // dosya adları kullanıcıdan geldiği için textContent ile yaz (HTML olarak yorumlanmasın)
    item.querySelector('.recent-name').textContent = project.name;
    item.querySelector('.recent-meta').textContent = project.exists
      ? `${project.video || 'video'}  ·  ${timeAgo(project.openedAt)}`
      : 'MISSING - moved or deleted';
    item.querySelector('.recent-path').textContent = project.path;

    item.addEventListener('click', () => {
      if (project.exists) {
        openProject(project.path);
      }
    });
    item.querySelector('.recent-remove').addEventListener('click', async (e) => {
      e.stopPropagation();
      await window.pixelEdit.removeRecentProject(project.path);
      refreshStartScreen();
    });
    list.appendChild(item);
  });
};

const refreshStartScreen = async () => {
  renderRecentList(await window.pixelEdit.getRecentProjects());
};

const showStartScreen = async () => {
  await refreshStartScreen();
  document.querySelector('#startScreen').hidden = false;
};

const hideStartScreen = () => {
  document.querySelector('#startScreen').hidden = true;
};

const initStartScreen = () => {
  if (!window.pixelEdit) {
    return;
  }
  document.querySelector('#startClose').addEventListener('click', hideStartScreen);
  document.querySelector('#startOpen').addEventListener('click', () => openProject());
  document.querySelector('#startNew').addEventListener('click', () => {
    // yeni proje = video import et
    document.querySelector('#videoInput').click();
  });
  // video seçilince başlangıç ekranı kapansın
  document.querySelector('#videoInput').addEventListener('change', hideStartScreen);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideStartScreen();
  });

  showStartScreen(); // uygulama açılınca
};

/* --- FILE menüsü --- */

const initMenus = () => {
  const button = document.querySelector('#fileMenuBtn');
  const menu = document.querySelector('#fileMenu');
  const close = () => {
    menu.hidden = true;
    button.classList.remove('open');
  };

  button.addEventListener('click', (e) => {
    e.stopPropagation();
    menu.hidden = !menu.hidden;
    button.classList.toggle('open', !menu.hidden);
  });

  const actions = {
    recent: showStartScreen,
    open: () => openProject(),
    save: () => saveProject(false),
    saveas: () => saveProject(true),
    export: startExport
  };
  menu.querySelectorAll('[data-action]').forEach((item) => {
    item.addEventListener('click', () => {
      close();
      actions[item.dataset.action]();
    });
  });

  // menünün dışına tıklayınca ya da Esc'ye basınca kapan
  document.addEventListener('mousedown', (e) => {
    if (!menu.hidden && !e.target.closest('.menu-wrap')) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });
};

/* ---------- LAYOUT (PANEL RESIZE) ---------- */

const defaultLayout = {
  '--left-w': 260,
  '--right-w': 280,
  '--bottom-h': 240
};

const PREVIEW_MIN_W = 320;
const PREVIEW_MIN_H = 200;

const loadLayout = () => {
  const saved = localStorage.getItem('pixelEditLayout');
  if (saved) {
    return { ...defaultLayout, ...JSON.parse(saved) };
  }
  return { ...defaultLayout };
};

const saveLayout = (layout) => {
  localStorage.setItem('pixelEditLayout', JSON.stringify(layout));
};

// Her panelin alabileceği en küçük / en büyük boyut.
// En büyük boyut, ortadaki PREVIEW'a yer kalacak şekilde pencereye göre hesaplanır.
const getLimits = (cssVar, layout) => {
  const W = window.innerWidth;
  const H = window.innerHeight;

  if (cssVar === '--left-w') {
    return { min: 160, max: W - layout['--right-w'] - PREVIEW_MIN_W - 40 };
  }
  if (cssVar === '--right-w') {
    return { min: 200, max: W - layout['--left-w'] - PREVIEW_MIN_W - 40 };
  }
  return { min: 120, max: H - 52 - 20 - PREVIEW_MIN_H - 40 };
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const applyLayout = (layout) => {
  Object.keys(layout).forEach((cssVar) => {
    document.documentElement.style.setProperty(cssVar, layout[cssVar] + 'px');
  });
};

const initResize = () => {
  const layout = loadLayout();
  applyLayout(layout);

  document.querySelectorAll('.resizer').forEach((handle) => {
    const cssVar = handle.dataset.var;
    const isRow = cssVar === '--bottom-h';

    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const startSize = layout[cssVar];

      handle.classList.add('dragging');

      const onMove = (moveEvent) => {
        // body class'ını ancak mouse gerçekten hareket edince ekle,
        // yoksa çift tıklama tutamaca ulaşmıyor
        document.body.classList.add(isRow ? 'resizing-row' : 'resizing-col');

        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;

        // sol panel sağa çekince büyür, sağ panel ve timeline ters yönde büyür
        let newSize = startSize + dx;
        if (cssVar === '--right-w') newSize = startSize - dx;
        if (cssVar === '--bottom-h') newSize = startSize - dy;

        const { min, max } = getLimits(cssVar, layout);
        layout[cssVar] = Math.round(clamp(newSize, min, max));
        applyLayout(layout);
      };

      const onUp = () => {
        handle.classList.remove('dragging');
        document.body.classList.remove('resizing-row', 'resizing-col');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        if (layout[cssVar] !== startSize) {
          saveLayout(layout);
          setStatus('LAYOUT SAVED');
        }
      };

      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });

    handle.addEventListener('dblclick', () => {
      layout[cssVar] = defaultLayout[cssVar];
      applyLayout(layout);
      saveLayout(layout);
      setStatus('PANEL SIZE RESET');
    });
  });

  // Pencere küçülünce paneller sığmazsa sınırlara geri çek
  window.addEventListener('resize', () => {
    Object.keys(layout).forEach((cssVar) => {
      const { min, max } = getLimits(cssVar, layout);
      layout[cssVar] = clamp(layout[cssVar], min, Math.max(min, max));
    });
    applyLayout(layout);
  });
};

/* ---------- LAYOUT (PANEL MOVE) ---------- */

// Hangi slotta hangi panel var: [sol, orta, sağ]
const SLOTS = ['left', 'center', 'right'];
const defaultPanelOrder = ['media', 'preview', 'props'];
const DRAG_THRESHOLD = 5;

const loadPanelOrder = () => {
  const saved = JSON.parse(localStorage.getItem('pixelEditPanels') || 'null');
  // Bozuk/eksik kayıt varsa varsayılana dön
  const valid = saved && saved.length === 3 &&
    defaultPanelOrder.every((name) => saved.includes(name));
  return valid ? saved : [...defaultPanelOrder];
};

const applyPanelOrder = (order) => {
  order.forEach((name, i) => {
    document.querySelector(`[data-panel="${name}"]`).style.gridArea = SLOTS[i];
  });
};

const initPanels = () => {
  let order = loadPanelOrder();
  applyPanelOrder(order);

  document.querySelectorAll('[data-panel]').forEach((panel) => {
    const header = panel.querySelector('.panel-header');

    header.addEventListener('mousedown', (e) => {
      // Başlıktaki buton/etiketlere tıklayınca sürükleme başlamasın
      if (e.button !== 0 || e.target.closest('button, label, input')) {
        return;
      }
      e.preventDefault();

      const startX = e.clientX;
      const startY = e.clientY;
      let dragging = false;
      let target = null;
      let ghost = null;

      const clearTarget = () => {
        if (target) target.classList.remove('drop-target');
        target = null;
      };

      const onMove = (moveEvent) => {
        // Küçük titremeleri sürükleme sayma
        if (!dragging) {
          const moved = Math.abs(moveEvent.clientX - startX) + Math.abs(moveEvent.clientY - startY);
          if (moved < DRAG_THRESHOLD) return;
          dragging = true;
          panel.classList.add('drag-source');
          document.body.classList.add('moving-panel');
          ghost = document.createElement('div');
          ghost.classList.add('drag-ghost');
          ghost.textContent = panel.querySelector('h2').textContent;
          document.body.appendChild(ghost);
        }

        ghost.style.left = moveEvent.clientX + 12 + 'px';
        ghost.style.top = moveEvent.clientY + 12 + 'px';

        // Mouse'un altındaki paneli bul
        const under = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY);
        const hovered = under ? under.closest('[data-panel]') : null;
        const newTarget = hovered && hovered !== panel ? hovered : null;

        if (newTarget !== target) {
          clearTarget();
          target = newTarget;
          if (target) target.classList.add('drop-target');
        }
      };

      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        if (!dragging) return;

        panel.classList.remove('drag-source');
        document.body.classList.remove('moving-panel');
        ghost.remove();

        if (target) {
          // İki panelin slotlarını takas et
          const a = order.indexOf(panel.dataset.panel);
          const b = order.indexOf(target.dataset.panel);
          [order[a], order[b]] = [order[b], order[a]];
          applyPanelOrder(order);
          localStorage.setItem('pixelEditPanels', JSON.stringify(order));
          setStatus('SWAPPED: ' + panel.querySelector('h2').textContent +
            ' <> ' + target.querySelector('h2').textContent);
        }
        clearTarget();
      };

      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });

    // Başlığa çift tıklayınca tüm panel yerleşimini sıfırla
    header.addEventListener('dblclick', (e) => {
      if (e.target.closest('button, label, input')) return;
      order = [...defaultPanelOrder];
      applyPanelOrder(order);
      localStorage.removeItem('pixelEditPanels');
      setStatus('PANEL LAYOUT RESET');
    });
  });
};

/* ---------- START ---------- */

const init = () => {
  initTheme();
  initResize();
  initPanels();
  initMedia();
  initPlayer();
  initTimeline();
  initText();
  initExport();
  initHistory();
  initProject();
  initMenus();
  initStartScreen();
};

init();