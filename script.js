// Hazır temalar: [görünen ad, arka plan, panel, vurgu, ikinci vurgu, yazı]
const THEME_LIST = [
  ['neon', 'NEON', '#1a1625', '#2a2140', '#ff5fa2', '#3ee6e6', '#ffffff'],
  ['synthwave', 'SYNTHWAVE', '#120b2e', '#241a52', '#ff6ad5', '#ffd319', '#f5e9ff'],
  ['vapor', 'VAPOR', '#2b1b3d', '#43305e', '#ff9de2', '#8ef6e4', '#fff4fb'],
  ['retroblue', 'RETRO BLUE', '#1e1e78', '#3434a8', '#a5a5ff', '#ffe37a', '#e8e8ff'],
  ['gameboy', 'GAMEBOY', '#0f380f', '#306230', '#8bac0f', '#9bbc0f', '#e0f8d0'],
  ['terminal', 'TERMINAL', '#020d05', '#06200d', '#33ff66', '#a8ff3e', '#b8ffcc'],
  ['amber', 'AMBER CRT', '#140c02', '#2a1a05', '#ffb000', '#ffd57a', '#ffcf6b'],
  ['sunset', 'SUNSET', '#2d1428', '#45203d', '#ff7b54', '#ffd56b', '#ffeede'],
  ['lava', 'LAVA', '#1a0a08', '#2e1410', '#ff4d2e', '#ffb627', '#ffe9dc'],
  ['ocean', 'OCEAN', '#0b1b2b', '#13304a', '#4fc3f7', '#ffd166', '#e6f4ff'],
  ['ice', 'ICE', '#0e1a24', '#1a2e3d', '#9be7ff', '#ff8fab', '#eaf8ff'],
  ['forest', 'FOREST', '#10190f', '#1f2e1c', '#9ccc65', '#ffca28', '#edf5e1'],
  ['midnight', 'MIDNIGHT', '#14141f', '#23233a', '#b48cff', '#5df29a', '#f4f4ee'],
  ['mono', 'MONO', '#111111', '#222222', '#ffffff', '#ffcc00', '#eeeeee'],
  ['paper', 'PAPER', '#e6dccb', '#f6efe2', '#e4572e', '#1f8a70', '#2b2118']
];

const themePresets = {};
THEME_LIST.forEach(([key, , bg, panel, accent, accent2, text]) => {
  themePresets[key] = { '--bg': bg, '--panel': panel, '--accent': accent, '--accent2': accent2, '--text': text };
});

/* ---------- HELPERS ---------- */

const formatTime = (seconds) => {
  const min = Math.floor(seconds / 60);
  const sec = Math.floor(seconds % 60);
  return String(min).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
};

// Durum mesajı. kind = 'error' ise kırmızı yazar, durum çubuğu titrer ve "bzzt" sesi çalar.
let statusTimer = null;
const setStatus = (text, kind) => {
  const status = document.querySelector('#status');
  status.textContent = text;
  status.classList.toggle('error', kind === 'error');
  animateEl(status, 'status-type', 260); // daktilo gibi yazılsın
  if (kind === 'error') {
    playSound('error');
    animateEl(document.querySelector('.statusbar'), 'shake', 320);
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => status.classList.remove('error'), 1800);
  }
};

// Kullanıcı bir kutuya yazı yazıyorsa klavye kısayollarını çalıştırma
const isTyping = (el) =>
  el.matches('textarea, select, input[type="text"], input[type="number"]');

// Export penceresi açıksa klavye kısayolları çalışmasın
const isModalOpen = () =>
  !document.querySelector('#exportModal').hidden || !document.querySelector('#helpModal').hidden;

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

  // Hazır tema kartları: her kartta temanın renk paleti
  const grid = document.querySelector('#presetGrid');
  const markActive = () => {
    grid.querySelectorAll('.preset-card').forEach((card) => {
      const preset = themePresets[card.dataset.preset];
      const same = Object.keys(preset).every((v) => preset[v].toLowerCase() === String(theme[v]).toLowerCase());
      card.classList.toggle('active', same);
    });
  };
  THEME_LIST.forEach(([key, name, bg, panel, accent, accent2, text]) => {
    const card = document.createElement('button');
    card.classList.add('preset-card');
    card.dataset.preset = key;
    card.title = name;
    card.style.background = bg;
    card.innerHTML = `
      <span class="preset-swatches">
        <i style="background:${panel}"></i><i style="background:${accent}"></i><i style="background:${accent2}"></i>
      </span>
      <span class="preset-name" style="color:${text}">${name}</span>
    `;
    card.addEventListener('click', () => {
      playSound('theme');
      // ekran piksellerle kapanır, tam kapalıyken yeni tema uygulanır, sonra açılır
      pixelWipe(() => {
        theme = { ...themePresets[key] };
        applyTheme(theme);
        saveTheme(theme);
        markActive();
      });
      setStatus('THEME: ' + name);
    });
    grid.appendChild(card);
  });
  markActive();

  colorInputs.forEach((input) => input.addEventListener('input', markActive));

  document.querySelector('#resetTheme').addEventListener('click', () => {
    localStorage.removeItem('pixelEditTheme');
    playSound('theme');
    pixelWipe(() => {
      theme = { ...themePresets.neon };
      applyTheme(theme);
      markActive();
    });
    setStatus('THEME RESET');
  });
};

// THEME sekmesindeki FEEDBACK ayarları (juice.js'teki uiPrefs)
const initUiPrefsPanel = () => {
  const sounds = document.querySelector('#prefSounds');
  const volume = document.querySelector('#prefVolume');
  const volumeLabel = document.querySelector('#prefVolumeLabel');
  const animations = document.querySelector('#prefAnimations');
  const cursor = document.querySelector('#prefCursor');
  const crt = document.querySelector('#prefCrt');

  const fill = () => {
    sounds.checked = uiPrefs.sounds;
    volume.value = uiPrefs.volume;
    volume.disabled = !uiPrefs.sounds;
    volumeLabel.textContent = uiPrefs.volume + '%';
    animations.checked = uiPrefs.animations;
    cursor.checked = uiPrefs.pixelCursor;
    crt.checked = uiPrefs.crt;
  };
  const changed = () => {
    saveUiPrefs();
    applyUiPrefs();
    fill();
  };

  sounds.addEventListener('change', () => {
    uiPrefs.sounds = sounds.checked;
    changed();
    playSound('add'); // açınca nasıl duyulduğunu hemen duy
  });
  volume.addEventListener('input', () => {
    uiPrefs.volume = Number(volume.value);
    changed();
  });
  volume.addEventListener('change', () => playSound('add')); // bırakınca örnek ses
  animations.addEventListener('change', () => {
    uiPrefs.animations = animations.checked;
    changed();
  });
  cursor.addEventListener('change', () => {
    uiPrefs.pixelCursor = cursor.checked;
    changed();
  });
  crt.addEventListener('change', () => {
    uiPrefs.crt = crt.checked;
    changed();
  });
  fill();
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
  pps: 50,          // ZOOM: saniye başına kaç piksel (pixels per second)
  snap: true,       // mıknatıs: sürüklenen klip kenarlara/playhead'e yapışsın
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

// Proje çözünürlüğü (ilk eklenen videonun boyutu) ve video kaynakları
const project = { width: 0, height: 0 };
let sources = [];
let nextSourceId = 1;
const getSource = (id) => sources.find((src) => src.id === id) || null;
const isReady = () => project.width > 0;

// Yazı ve export hesapları için "video boyutu" = proje çözünürlüğü
const getRes = () => ({ videoWidth: project.width, videoHeight: project.height });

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
    media: mediaClips,
    res: [project.width, project.height], // proje boyutu değişikliği de geri alınabilsin
    removed: sources.filter((src) => src.removed).map((src) => src.id) // listeden silinen videolar
  }),
  selectedId
});

const restoreSnapshot = (snap) => {
  const data = JSON.parse(snap.key);
  textClips = data.text.map((clip) => ({ ...clip, sprite: null }));
  mediaClips = data.media;
  if (data.res && data.res[0] && (data.res[0] !== project.width || data.res[1] !== project.height)) {
    setResolution(data.res[0], data.res[1]);
    spriteCache.clear();
  }
  sources.forEach((src) => setSourceRemoved(src, (data.removed || []).includes(src.id)));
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
    setStatus('NOTHING TO UNDO', 'error');
    return;
  }
  redoStack.push(takeSnapshot());
  restoreSnapshot(undoStack.pop());
  updateHistoryButtons();
  setStatus('UNDO');
  playSound('undo');
  animateEl(document.querySelector('#trackArea'), 'timeline-flash', 300);
};

const redo = () => {
  if (!redoStack.length) {
    setStatus('NOTHING TO REDO', 'error');
    return;
  }
  undoStack.push(takeSnapshot());
  restoreSnapshot(redoStack.pop());
  updateHistoryButtons();
  setStatus('REDO');
  playSound('redo');
  animateEl(document.querySelector('#trackArea'), 'timeline-flash', 300);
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

/* ---------- MEDIA (video kaynakları) ---------- */

/*
  Her import edilen video bir "kaynak" (source). Timeline'daki klipler sourceId ile kaynağa bağlı.
  Her kaynağın KENDİ video ve ses elemanı var: klipler arası geçişte video yeniden yüklenmesin, takılmasın.
  Video elemanları önizleme çerçevesinin (#frame) içinde üst üste durur, sadece o an çalan görünür.
*/

const formatDuration = (seconds) => formatTime(seconds || 0);

// Medya listesinde bir kaynağın satırı
const createMediaItem = (src) => {
  const mediaList = document.querySelector('#mediaList');
  const empty = mediaList.querySelector('.empty');
  if (empty) {
    empty.remove();
  }

  const item = document.createElement('div');
  item.classList.add('media-item');
  item.draggable = true; // timeline'a sürüklenebilsin
  item.dataset.sourceId = src.id;
  item.title = 'Drag to the timeline, or click + to add it to the end';
  item.innerHTML = `
    <div class="media-thumb"></div>
    <div class="media-text">
      <div class="media-name"></div>
      <div class="media-meta"></div>
    </div>
    <button class="btn btn-small media-add" title="Add to end of timeline">+</button>
    <button class="btn btn-small media-remove" title="Remove from project">X</button>
  `;
  // dosya adı kullanıcıdan geliyor: HTML olarak yorumlanmasın
  item.querySelector('.media-name').textContent = src.name;
  item.querySelector('.media-meta').textContent = `${formatDuration(src.duration)}  ·  ${src.width}x${src.height}`;

  item.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('application/x-pixel-source', String(src.id));
    e.dataTransfer.effectAllowed = 'copy';
  });
  item.querySelector('.media-add').addEventListener('click', (e) => {
    e.stopPropagation();
    appendSource(src);
  });
  animateEl(item, 'pop-in', 320); // listeye kayarak girsin
  item.querySelector('.media-remove').addEventListener('click', (e) => {
    e.stopPropagation();
    removeSource(src);
  });

  mediaList.appendChild(item);
  src.item = item;
  makeThumbnail(src);
};

// Listede görünen video yoksa "No media yet" yazısını göster
const refreshMediaEmpty = () => {
  const mediaList = document.querySelector('#mediaList');
  const anyVisible = sources.some((src) => !src.removed);
  let empty = mediaList.querySelector('.empty');
  if (!anyVisible && !empty) {
    empty = document.createElement('p');
    empty.classList.add('empty');
    empty.innerHTML = 'No media yet.<br>Click + IMPORT to add videos.';
    mediaList.prepend(empty);
  } else if (anyVisible && empty) {
    empty.remove();
  }
};

// Videoyu listeden gizle / geri getir (silme geri alınabilsin diye video tamamen yok edilmiyor)
const setSourceRemoved = (src, removed) => {
  src.removed = removed;
  if (src.item) src.item.hidden = removed;
  refreshMediaEmpty();
};

// Videoyu projeden kaldır: timeline'da kullanılıyorsa sor, kliplerini de sil
const removeSource = (src) => {
  const used = mediaClips.filter((c) => c.sourceId === src.id);
  if (used.length && !confirm(`"${src.name}" is used in ${used.length} clip(s) on the timeline.\nRemove the video and those clips?`)) {
    return;
  }
  const shapes = used.map(clipShape).filter(Boolean);
  record(() => {
    mediaClips = mediaClips.filter((c) => c.sourceId !== src.id);
    setSourceRemoved(src, true);
    if (!findClip(selectedId)) selectedId = null;
  });
  buildTracks();
  fillInspector();
  syncMedia(true);
  setStatus(`REMOVED: ${src.name}`);
  playSound('remove');
  shapes.forEach((shape) => shatterFx(shape.rect, shape.color));
};

// Videodan küçük bir kare yakalayıp medya listesinde göster
const makeThumbnail = (src) => {
  const probe = document.createElement('video');
  probe.muted = true;
  probe.preload = 'auto';
  probe.src = src.url;
  probe.addEventListener('loadeddata', () => {
    probe.currentTime = Math.min(1, src.duration / 3);
  }, { once: true });
  probe.addEventListener('seeked', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 88;
    canvas.height = 60;
    const ctx = canvas.getContext('2d');
    const scale = Math.max(canvas.width / probe.videoWidth, canvas.height / probe.videoHeight);
    const w = probe.videoWidth * scale;
    const h = probe.videoHeight * scale;
    ctx.drawImage(probe, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    src.item.querySelector('.media-thumb').style.backgroundImage = `url(${canvas.toDataURL('image/jpeg', 0.8)})`;
    probe.removeAttribute('src'); // belleği boşalt
    probe.load();
  }, { once: true });
};

// Bir video dosyasını kaynak olarak yükle; süresi ve boyutu belli olunca biter (Promise)
const loadSource = ({ id, name, path, url }) =>
  new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.muted = true; // ses ayrı elemandan çalıyor
    video.preload = 'auto';
    video.src = url;

    const audio = document.createElement('audio');
    audio.preload = 'auto';
    audio.src = url;

    const src = { id, name, path, url, video, audio, duration: 0, width: 0, height: 0, item: null, gain: null };
    connectAudio(src);

    const finish = () => {
      src.duration = video.duration;
      src.width = video.videoWidth;
      src.height = video.videoHeight;
      document.querySelector('#frame').prepend(video);
      document.querySelector('#frame').appendChild(audio);
      resolve(src);
    };

    video.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(video.duration)) {
        finish();
        return;
      }
      // Bazı webm dosyalarında süre bilgisi yok (Infinity). Sona atlayınca tarayıcı süreyi hesaplıyor.
      const onDuration = () => {
        if (Number.isFinite(video.duration)) {
          video.removeEventListener('durationchange', onDuration);
          video.currentTime = 0;
          finish();
        }
      };
      video.addEventListener('durationchange', onDuration);
      video.currentTime = 1e9;
    }, { once: true });

    video.addEventListener('error', () => reject(new Error(`Cannot load "${name}"`)), { once: true });
  });

// Proje çözünürlüğü: ilk eklenen videonun boyutu
const setResolution = (width, height) => {
  project.width = width;
  project.height = height;
  document.querySelector('#videoInfo').textContent = `${width}x${height}`;
};

// Bir track'te P noktasından itibaren "len" saniyelik yer aç:
// P'nin üstünden geçen klibi böl, çakışma varsa P'den sonrakileri sağa kaydır
const makeRoom = (type, point, len) => {
  const eps = 1e-6;
  const onTrack = () => mediaClips.filter((c) => c.type === type);
  const straddling = onTrack().find((c) => c.start < point - eps && c.end > point + eps);
  if (straddling) {
    splitClip(straddling, point);
  }
  const overlaps = onTrack().some((c) => c.start < point + len - eps && c.end > point + eps);
  if (overlaps) {
    onTrack().forEach((c) => {
      if (c.start >= point - eps) {
        c.start += len;
        c.end += len;
      }
    });
  }
};

// Kaynağın tamamını timeline'da "point" anına yerleştir (video + ses klibi)
const insertSourceAt = (src, point) => {
  const len = src.duration;
  const added = [];
  record(() => {
    ['video', 'audio'].forEach((type) => {
      makeRoom(type, point, len);
      const clip = { id: nextId++, type, sourceId: src.id, start: point, end: point + len, in: 0 };
      added.push(clip.id);
      mediaClips.push(type === 'audio' ? { ...clip, ...AUDIO_DEFAULTS } : clip);
    });
  });
  markLanded(added); // yeni klipler yukarıdan düşüp otursun
  buildTracks();
  if (timeline.fit) fitZoom(); // hepsi görünsün
  syncMedia(true);
  setStatus(`ADDED: ${src.name}`);
  playSound('add');
  // klip oturduğu anda altından toz kalksın
  setTimeout(() => {
    const el = clipEl(added[0]);
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dustFx(rect.left, rect.bottom, rect.width);
  }, LAND_MS * 0.55);
};

// Timeline'ın sonuna ekle
const appendSource = (src) => {
  const ends = mediaClips.map((c) => c.end);
  insertSourceAt(src, ends.length ? Math.max(...ends) : 0);
};

// Bir videoyu kaynak yap, listeye koy, timeline'ın sonuna ekle
const importSource = async ({ name, path, url }) => {
  setStatus(`LOADING: ${name}`);
  try {
    const src = await loadSource({ id: nextSourceId++, name, path, url });
    sources.push(src);
    if (!isReady()) {
      setResolution(src.width, src.height); // ilk video projenin boyutunu belirler
      startTimeline();
    }
    createMediaItem(src);
    appendSource(src); // sona ekler (gerekirse timeline'ı sığdırır)
    analyzeSource(src); // beklemeden: hazır olunca timeline'a çizilir
    return src;
  } catch (error) {
    setStatus('IMPORT FAILED', 'error');
    alert(error.message);
    return null;
  }
};

// Bilgisayardan seçilen dosya
const importFile = (file) =>
  importSource({
    name: file.name,
    path: window.pixelEdit ? window.pixelEdit.getFilePath(file) : '',
    url: URL.createObjectURL(file)
  });

const initMedia = () => {
  const videoInput = document.querySelector('#videoInput');
  videoInput.multiple = true; // birden fazla videoyu aynı anda seçebil

  videoInput.addEventListener('change', async () => {
    const files = [...videoInput.files];
    videoInput.value = '';
    for (const file of files) {
      await importFile(file); // sırayla, seçilen sırada sona eklensin
    }
  });
};

/* ---------- AUDIO (ses seviyesi + fade) ---------- */

/*
  Her kaynağın <audio> elemanı Web Audio'daki bir "kazanç" (GainNode) düğümünden geçerek hoparlöre gider:
  audio -> gain -> hoparlör. gain 1 = %100, 2 = %200. Fade = kazancı zamanla 0'dan 1'e (ya da tersi) götürmek.
  (Normal audio.volume en fazla 1 olabildiği için %100'ün üstüne çıkmak bu yolla mümkün.)
*/
let audioCtx = null;
const getAudioCtx = () => {
  if (!audioCtx) audioCtx = new AudioContext();
  return audioCtx;
};

const connectAudio = (src) => {
  const ctx = getAudioCtx();
  const node = ctx.createMediaElementSource(src.audio);
  src.gain = ctx.createGain();
  node.connect(src.gain);
  src.gain.connect(ctx.destination);
};

// Ses kliplerinin varsayılan ayarları
const AUDIO_DEFAULTS = { volume: 100, fadeIn: 0, fadeOut: 0 };
const audioProps = (clip) => ({ ...AUDIO_DEFAULTS, ...clip });

// t anında bir ses klibinin kazancı (ses seviyesi x fade)
const gainAt = (clip, t) => {
  const { volume, fadeIn, fadeOut } = audioProps(clip);
  const len = clip.end - clip.start;
  const local = t - clip.start;
  let gain = volume / 100;
  if (fadeIn > 0 && local < fadeIn) gain *= clamp(local / fadeIn, 0, 1);
  if (fadeOut > 0 && local > len - fadeOut) gain *= clamp((len - local) / fadeOut, 0, 1);
  return Math.max(0, gain);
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

// O an çalması gereken kaynağın videosunu göster ve oynat, diğerlerini durdur
const syncMedia = (force = false) => {
  const videoClip = clipAt('video', timeline.time);
  const audioClip = clipAt('audio', timeline.time);

  sources.forEach((src) => {
    const showVideo = !!videoClip && videoClip.sourceId === src.id;
    const playAudio = !!audioClip && audioClip.sourceId === src.id;
    // video klibi olmayan yerde ekran siyah kalsın
    src.video.style.visibility = showVideo ? 'visible' : 'hidden';
    syncElement(src.video, showVideo ? videoClip : null, force);
    syncElement(src.audio, playAudio ? audioClip : null, force);
    if (playAudio && src.gain) {
      // küçük bir yumuşatmayla (15ms) yeni kazanca geç: cızırtı olmasın
      src.gain.gain.setTargetAtTime(gainAt(audioClip, timeline.time), getAudioCtx().currentTime, 0.015);
    }
  });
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
  getAudioCtx().resume(); // tarayıcı sesi ilk kullanıcı hareketine kadar askıda tutar
  syncMedia(true);
  document.querySelector('#playBtn').textContent = 'PAUSE';
};

const pause = () => {
  timeline.playing = false;
  timeline.stopAt = null;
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
    const videoClip = clipAt('video', timeline.time);
    const audioClip = clipAt('audio', timeline.time);
    const videoEl = videoClip && getSource(videoClip.sourceId).video;
    const audioEl = audioClip && getSource(audioClip.sourceId).audio;
    const isRunning = (el) => el && !el.paused && !el.seeking && el.readyState >= 3;

    // Video oynuyorsa saati videodan oku (en akıcısı), yoksa sesten, o da yoksa gerçek zamandan say
    if (isRunning(videoEl)) {
      timeline.time = videoClip.start + (videoEl.currentTime - videoClip.in);
    } else if (isRunning(audioEl)) {
      timeline.time = audioClip.start + (audioEl.currentTime - audioClip.in);
    } else {
      timeline.time += (now - timeline.lastTick) / 1000;
    }

    if (timeline.stopAt && timeline.time >= timeline.stopAt) {
      // "PLAY THIS TEXT": yazının sonunda dur
      timeline.time = timeline.stopAt;
      pause();
      syncMedia(true);
    } else if (timeline.time >= timeline.duration) {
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

// İlk video gelince (ya da proje açılınca) timeline'ı hazırla
const startTimeline = () => {
  timeline.time = 0;
  selectedId = null;
  clearHistory();
  updateDuration();
  fitZoom();
  fillInspector();
};

// Her şeyi sıfırla: boş, isimsiz proje
const clearProject = () => {
  pause();
  sources.forEach((src) => {
    src.video.remove();
    src.audio.remove();
    if (src.gain) src.gain.disconnect(); // ses düğümü bağlantısını kopar
    URL.revokeObjectURL(src.url);
  });
  sources = [];
  mediaClips = [];
  textClips = [];
  selectedId = null;
  project.width = 0;
  project.height = 0;
  projectPath = '';
  timeline.time = 0;
  timeline.duration = 0;
  document.querySelector('#videoInfo').textContent = 'NO VIDEO';
  document.querySelector('#mediaList').innerHTML =
    '<p class="empty">No media yet.<br>Click + IMPORT to add videos.</p>';
  clearHistory();
  buildTracks();
  fillInspector();
  markSaved();
};

const initPlayer = () => {
  document.querySelector('#playBtn').addEventListener('click', togglePlay);
  document.querySelector('#backBtn').addEventListener('click', () => setTime(timeline.time - 5));
  document.querySelector('#forwardBtn').addEventListener('click', () => setTime(timeline.time + 5));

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
// Yeni eklenen kliplerin "düşüp oturma" animasyonu için eklenme zamanları
const landedAt = new Map();
const LAND_MS = 420;
const markLanded = (ids) => {
  const now = performance.now();
  ids.forEach((id) => landedAt.set(id, now));
};

const clipEl = (id) => document.querySelector(`.clip[data-clip-id="${id}"]`);

const makeClipEl = (clip, label, extraClass) => {
  const el = document.createElement('div');
  el.classList.add('clip');
  el.dataset.clipId = clip.id;
  // timeline sık yeniden çizildiği için animasyon kaldığı yerden devam etsin (negatif gecikme)
  const landed = landedAt.get(clip.id);
  if (landed && uiPrefs.animations) {
    const elapsed = performance.now() - landed;
    if (elapsed < LAND_MS) {
      el.classList.add('clip-land');
      el.style.animationDelay = `${-elapsed}ms`;
    } else {
      landedAt.delete(clip.id);
    }
  }
  if (extraClass) el.classList.add(extraClass);
  el.classList.toggle('selected', clip.id === selectedId);
  el.style.left = clip.start * timeline.pps + 'px';
  el.style.width = (clip.end - clip.start) * timeline.pps + 'px';
  el.innerHTML = '<span class="clip-label"></span><div class="clip-handle clip-handle-left"></div><div class="clip-handle clip-handle-right"></div>';
  el.querySelector('.clip-label').textContent = label || ' ';

  // klibe tıklamak timeline'da "zıplama" yapmasın
  el.addEventListener('click', (e) => e.stopPropagation());
  el.addEventListener('mousedown', (e) => onClipMouseDown(e, clip));
  return el;
};

/* --- KLİP İÇİ GÖRSELLER: video karesi şeridi ve ses dalgası --- */

const CLIP_CANVAS_H = 30;      // klibin iç yüksekliği (px)
const MAX_CANVAS_W = 8000;     // çok geniş kliplerde canvas'ı sınırla (CSS ile esnetilir)
const clipCanvasCache = new Map(); // aynı klip aynı zoom'da tekrar çizilmesin

// Video: klibin içine kaynaktan alınmış küçük kareler diz
const drawThumbStrip = (canvas, clip, src, cssW) => {
  const ctx = canvas.getContext('2d');
  const { interval, images } = src.thumbs;
  const first = images[0];
  const H = canvas.height;
  const scaleX = canvas.width / cssW; // canvas pikseli / ekran pikseli
  const tileCss = Math.max(8, (H * first.width) / first.height); // karenin ekrandaki genişliği
  for (let xCss = 0; xCss < cssW; xCss += tileCss) {
    const time = clip.in + (xCss + tileCss / 2) / timeline.pps; // bu karenin videodaki anı
    const image = images[clamp(Math.round(time / interval), 0, images.length - 1)];
    ctx.drawImage(image, Math.round(xCss * scaleX), 0, Math.ceil(tileCss * scaleX), H);
  }
};

// Ses: her sütunda o aralıktaki en yüksek ses kadar bir çubuk, üstüne ses seviyesi/fade çizgisi
const drawWaveform = (canvas, clip, src, cssW) => {
  const ctx = canvas.getContext('2d');
  const { peaks, perSecond, max } = src.peaks;
  const W = canvas.width;
  const H = canvas.height;
  const cssPerPx = cssW / W;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  for (let x = 0; x < W; x++) {
    const t0 = clip.in + (x * cssPerPx) / timeline.pps;
    const t1 = clip.in + ((x + 1) * cssPerPx) / timeline.pps;
    let peak = 0;
    for (let i = Math.floor(t0 * perSecond); i <= Math.ceil(t1 * perSecond) && i < peaks.length; i++) {
      if (peaks[i] > peak) peak = peaks[i];
    }
    const gain = gainAt(clip, clip.start + (x * cssPerPx) / timeline.pps);
    const h = Math.min(1, (peak / max) * gain) * H * 0.9; // en yüksek ses klibin boyunu doldursun
    ctx.fillRect(x, Math.round((H - h) / 2), 1, Math.max(1, Math.round(h)));
  }
  // ses seviyesi / fade çizgisi (beyaz): %100 = üst kenara yakın, fade'lerde eğimli
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 2) {
    const gain = Math.min(2, gainAt(clip, clip.start + (x * cssPerPx) / timeline.pps));
    const y = H - 2 - (gain / 2) * (H - 4); // 0..%200 -> alt..üst
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
};

// Klibin canvas'ını önbellekten al ya da çiz. Sadece kaydırınca (start değişince) yeniden çizmeye gerek yok.
const getClipCanvas = (clip, src) => {
  const cssW = Math.max(1, (clip.end - clip.start) * timeline.pps - 6); // kenarlıklar hariç
  const props = audioProps(clip);
  const key = [clip.id, clip.type, timeline.pps.toFixed(3), clip.in, clip.end - clip.start,
    props.volume, props.fadeIn, props.fadeOut, !!src.thumbs, !!src.peaks].join('|');
  if (clipCanvasCache.has(key)) {
    return clipCanvasCache.get(key);
  }
  const canvas = document.createElement('canvas');
  canvas.classList.add('clip-canvas');
  canvas.width = Math.min(MAX_CANVAS_W, Math.ceil(cssW));
  canvas.height = CLIP_CANVAS_H;
  if (clip.type === 'video') drawThumbStrip(canvas, clip, src, cssW);
  else drawWaveform(canvas, clip, src, cssW);
  if (clipCanvasCache.size > 300) clipCanvasCache.clear();
  clipCanvasCache.set(key, canvas);
  return canvas;
};

const buildMediaTrack = (type) => {
  const track = document.querySelector(type === 'video' ? '#videoTrack' : '#audioTrack');
  track.innerHTML = '';
  mediaClips
    .filter((clip) => clip.type === type)
    .forEach((clip) => {
      const src = getSource(clip.sourceId) || {};
      const name = src.name || '?';
      const volume = audioProps(clip).volume;
      const noAudio = type === 'audio' && src.peaks && !src.peaks.hasAudio;
      let label = type === 'video' ? name : `AUDIO · ${name}${volume !== 100 ? `  ${volume}%` : ''}`;
      if (noAudio) label = `NO AUDIO · ${name}`;
      const el = makeClipEl(clip, label, type === 'audio' ? 'clip-audio' : null);
      el.classList.toggle('no-audio', !!noAudio);

      // kareler / dalga hazırsa klibin içine çiz
      const ready = type === 'video' ? src.thumbs && src.thumbs.images.length : src.peaks && src.peaks.hasAudio;
      if (ready) {
        el.classList.add('has-canvas');
        el.prepend(getClipCanvas(clip, src));
      }
      track.appendChild(el);
    });
};

// Yeni bir videonun dalga formunu ve karelerini arka planda çıkar (hazır oldukça timeline güncellenir)
const analyzeSource = async (src) => {
  if (!src.path || !window.pixelEdit) {
    return;
  }
  const peaks = await window.pixelEdit.getPeaks(src.path);
  let max = 0;
  peaks.peaks.forEach((p) => {
    if (p > max) max = p;
  });
  src.peaks = { ...peaks, max: max || 1 };
  buildTracks();

  const thumbs = await window.pixelEdit.getThumbnails(src.path, src.duration);
  const images = await Promise.all(
    thumbs.frames.map((bytes) => createImageBitmap(new Blob([bytes], { type: 'image/jpeg' })))
  );
  src.thumbs = { interval: thumbs.interval, images };
  buildTracks();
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
  if (!isReady()) {
    // proje yok: timeline'ı boşalt
    ['#textTrack', '#videoTrack', '#audioTrack', '#ruler'].forEach((sel) => {
      document.querySelector(sel).innerHTML = '';
    });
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
    if (clip.type === 'audio') {
      right.fadeIn = 0;  // fade in baştaki parçada kalır
      clip.fadeOut = 0;  // fade out sondaki parçaya geçer
    }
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
  let done = [];
  record(() => {
    done = targets.filter((clip) => splitClip(clip, t));
  });
  buildTracks();
  syncMedia(true);
  if (done.length) {
    setStatus(`CUT ${done.length} CLIP(S)`);
    playSound('cut');
    done.forEach((clip) => cutEffect(clip, t));
  } else {
    setStatus('NOTHING TO CUT HERE', 'error');
  }
};

// Kesim noktasında piksel "slash" (klibin bulunduğu kanalın yüksekliğinde)
const cutEffect = (clip, t) => {
  const el = clipEl(clip.id);
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const x = getContent().getBoundingClientRect().left + t * timeline.pps;
  slashFx(x, rect.top, rect.bottom);
};

// Klibin ekrandaki yeri ve rengi (silinmeden önce, piksellere ayırmak için)
const clipShape = (clip) => {
  const el = clipEl(clip.id);
  if (!el) return null;
  return { rect: el.getBoundingClientRect(), color: getComputedStyle(el).backgroundColor };
};

const deleteSelected = () => {
  const clip = findClip(selectedId);
  if (!clip) {
    return;
  }
  const shape = clipShape(clip);
  record(() => {
    textClips = textClips.filter((c) => c !== clip);
    mediaClips = mediaClips.filter((c) => c !== clip);
    selectedId = null;
  });
  fillInspector();
  buildTracks();
  syncMedia(true);
  setStatus(clip.type === 'text' ? 'TEXT DELETED' : clip.type.toUpperCase() + ' CLIP DELETED');
  playSound('remove');
  if (shape) shatterFx(shape.rect, shape.color);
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

/* --- SNAP (mıknatıs) --- */

const SNAP_PX = 10; // ekranda bu kadar pikselden yakınsa yapış (zoom'dan bağımsız aynı his)

// Yapışılabilecek noktalar: 0, playhead, diğer bütün kliplerin başı ve sonu
const getSnapPoints = (exclude) => {
  const points = [0, timeline.time];
  [...mediaClips, ...textClips].forEach((c) => {
    if (c !== exclude) points.push(c.start, c.end);
  });
  return points;
};

// times: hareket eden şeyin kenarları (ör. [başı, sonu]). En yakın yapışmayı bul: { delta, at } ya da null
const findSnap = (times, exclude) => {
  if (!timeline.snap) {
    return null;
  }
  const limit = SNAP_PX / timeline.pps;
  let best = null;
  getSnapPoints(exclude).forEach((point) => {
    times.forEach((t) => {
      const delta = point - t;
      if (Math.abs(delta) <= limit && (!best || Math.abs(delta) < Math.abs(best.delta))) {
        best = { delta, at: point };
      }
    });
  });
  return best;
};

// yapışınca o noktada ince bir çizgi göster
const showSnapLine = (time) => {
  const line = document.querySelector('#snapLine');
  line.hidden = time == null;
  if (time != null) {
    line.style.left = time * timeline.pps + 'px';
  }
};

const setSnap = (on) => {
  timeline.snap = on;
  document.querySelector('#snapBtn').classList.toggle('active', on);
  localStorage.setItem('pixelEditSnap', on ? '1' : '0');
  setStatus(on ? 'SNAP ON' : 'SNAP OFF');
  playSound('click');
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
    buildTracks();
    syncMedia(true);
    if (ok) {
      setStatus('CUT');
      playSound('cut');
      cutEffect(clip, t);
    } else {
      setStatus('TOO CLOSE TO CLIP EDGE', 'error');
    }
    return;
  }

  selectClip(clip.id);

  let mode = 'move';
  if (e.target.classList.contains('clip-handle-left')) mode = 'left';
  if (e.target.classList.contains('clip-handle-right')) mode = 'right';

  const isMedia = clip.type !== 'text';
  const sourceDuration = isMedia ? getSource(clip.sourceId).duration : 0;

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
  let moved = false;
  let lastSnap = null; // aynı noktaya yapışırken sesi tekrar tekrar çalma

  const onMove = (moveEvent) => {
    const dt = (moveEvent.clientX - startX) / timeline.pps;
    let snapAt = null;
    moved = true;

    if (mode === 'move') {
      // serbestçe kaydır (diğer kliplerin üstünden geçebilir); başı ya da sonu yakın bir kenara yapışır
      let start = orig.start + dt;
      const snap = findSnap([start, start + len], clip);
      if (snap) {
        start += snap.delta;
        snapAt = snap.at;
      }
      clip.start = Math.max(0, start);
      clip.end = clip.start + len;
    } else if (mode === 'left') {
      let raw = orig.start + dt;
      const snap = findSnap([raw], clip);
      if (snap) {
        raw += snap.delta;
        snapAt = snap.at;
      }
      let start = clamp(raw, minStart, orig.end - MIN_CLIP_LEN);
      if (isMedia) {
        // kaynağın başından öncesi yok
        start = Math.max(start, orig.start - orig.in);
        clip.in = orig.in + (start - orig.start);
      }
      clip.start = start;
    } else {
      let raw = orig.end + dt;
      const snap = findSnap([raw], clip);
      if (snap) {
        raw += snap.delta;
        snapAt = snap.at;
      }
      let end = clamp(raw, orig.start + MIN_CLIP_LEN, maxEnd);
      if (isMedia) {
        // kaynağın sonundan sonrası yok
        end = Math.min(end, orig.start + (sourceDuration - orig.in));
      }
      clip.end = end;
    }
    // sınırlar yüzünden yapışma gerçekleşmediyse çizgiyi gösterme
    const edges = [clip.start, clip.end];
    const snapped = snapAt != null && edges.some((e) => Math.abs(e - snapAt) < 1e-6) ? snapAt : null;
    showSnapLine(snapped);
    if (snapped != null && snapped !== lastSnap) {
      playSound('snap');
      animateEl(document.querySelector('#snapLine'), 'snap-pop', 200);
    }
    lastSnap = snapped;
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
    showSnapLine(null);
    if (insert) {
      applyRearrange(clip, orig, insert);
      setStatus('CLIP MOVED');
    }
    buildTracks();
    syncMedia(true);
    pushHistory(before);
    // bırakınca "küt" sesi (sadece kaydırınca; kısaltırken değil), araya girdiyse toz
    if (moved && mode === 'move' && clip.start !== orig.start) {
      playSound('move');
      const el = clipEl(clip.id);
      if (insert && el) {
        const rect = el.getBoundingClientRect();
        dustFx(rect.left, rect.bottom, rect.width);
      }
    }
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
  playSound('click');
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
    if (!(e.ctrlKey || e.metaKey) || !isReady()) {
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
      if (!isReady() || trackArea.clientWidth === lastWidth) return;
      lastWidth = trackArea.clientWidth;
      if (timeline.fit) fitZoom();
      else buildTracks();
    });
  }).observe(trackArea);

  // Boş yere bas-sürükle: playhead'i gezdir (scrub)
  trackArea.addEventListener('mousedown', (e) => {
    // alttaki kaydırma çubuğuna basıldıysa scrub yapma
    if (!isReady() || e.clientY > trackArea.getBoundingClientRect().top + trackArea.clientHeight) {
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

  document.querySelector('#snapBtn').addEventListener('click', () => setSnap(!timeline.snap));
  timeline.snap = localStorage.getItem('pixelEditSnap') !== '0'; // varsayılan: açık
  document.querySelector('#snapBtn').classList.toggle('active', timeline.snap);

  // MEDYA PANELİNDEN SÜRÜKLE-BIRAK:
  // bir video klibinin üstüne bırakırsan önüne/arkasına girer, boşluğa bırakırsan tam oraya yerleşir
  const MEDIA_TYPE = 'application/x-pixel-source';
  const dropPoint = (clientX) => {
    const t = Math.max(0, xToTime(clientX));
    const under = mediaClips.find((c) => c.type === 'video' && t >= c.start && t < c.end);
    if (!under) {
      const snap = findSnap([t], null); // boşluğa bırakırken de kenarlara yapışsın
      return snap ? snap.at : t;
    }
    return t < (under.start + under.end) / 2 ? under.start : under.end;
  };
  const clearDrop = () => {
    trackArea.classList.remove('drop-hover');
    showInsertMarker(document.querySelector('#videoTrack'), null);
  };

  trackArea.addEventListener('dragover', (e) => {
    if (!isReady() || !e.dataTransfer.types.includes(MEDIA_TYPE)) {
      return;
    }
    e.preventDefault(); // bırakmaya izin ver
    e.dataTransfer.dropEffect = 'copy';
    trackArea.classList.add('drop-hover');
    showInsertMarker(document.querySelector('#videoTrack'), { time: dropPoint(e.clientX) });
  });
  trackArea.addEventListener('dragleave', (e) => {
    if (!trackArea.contains(e.relatedTarget)) clearDrop();
  });
  trackArea.addEventListener('drop', (e) => {
    const id = Number(e.dataTransfer.getData(MEDIA_TYPE));
    clearDrop();
    const src = getSource(id);
    if (!src) {
      return;
    }
    e.preventDefault();
    insertSourceAt(src, dropPoint(e.clientX));
    if (timeline.fit) fitZoom();
  });

  document.addEventListener('keydown', (e) => {
    if (isTyping(e.target) || isModalOpen() || e.metaKey || e.ctrlKey) {
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected();
    if (e.key === 'v' || e.key === 'V') setTool('select');
    if (e.key === 'c' || e.key === 'C') setTool('cut');
    if (e.key === 's' || e.key === 'S') splitAtPlayhead();
    if (e.key === 'n' || e.key === 'N') setSnap(!timeline.snap);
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
  // efektler: chars = harf harf ne çizilecek (null = gizli), wave = dalga fazı,
  // colors = harf başına renk (rainbow), cursor = daktilo imleci
  const charMode = !!clip.chars || clip.wave != null || !!clip.colors || !!clip.cursor;
  const waveAmp = clip.wave != null ? Math.ceil(fontPx * 0.25 * (clip.waveAmp != null ? clip.waveAmp : 1)) : 0;
  const cursorExtra = clip.cursor ? Math.ceil(fontPx * 0.7) : 0; // imlece yer (iki yana eşit, yazı kaymasın)

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  const textW = Math.max(...lines.map((line) => ctx.measureText(line).width));

  canvas.width = Math.max(1, Math.ceil(textW) + pad * 2 + cursorExtra * 2);
  canvas.height = Math.max(1, lineH * lines.length + pad * 2 + waveAmp * 2);

  // canvas boyutu değişince ayarlar sıfırlanır, o yüzden tekrar veriyoruz
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'miter';

  const drawPiece = (piece, x, y, color) => {
    if (clip.outlineW > 0) {
      ctx.lineWidth = clip.outlineW * 2;
      ctx.strokeStyle = clip.outline;
      ctx.strokeText(piece, x, y);
    }
    ctx.fillStyle = color || clip.color;
    ctx.fillText(piece, x, y);
  };

  let k = 0; // bütün metindeki harf sırası (chars / colors dizileriyle aynı)
  let cursorX = null; // imlecin yeri: en son görünen harfin hemen sağı
  let cursorY = null;
  lines.forEach((line, i) => {
    const y = pad + waveAmp + lineH * i + lineH / 2;
    if (!charMode) {
      drawPiece(line, canvas.width / 2, y);
      return;
    }
    // HARF HARF: her harfi, tam metindeki yerine çiz (yazı kaymasın diye genişlik hep tam metne göre)
    ctx.textAlign = 'left';
    const letters = Array.from(line);
    const x0 = (canvas.width - ctx.measureText(line).width) / 2;
    if (cursorX === null) {
      cursorX = x0;
      cursorY = y;
    }
    letters.forEach((letter, j) => {
      const index = k;
      k++;
      const shown = clip.chars ? clip.chars[index] : letter;
      if (shown == null) return;
      const x = x0 + ctx.measureText(letters.slice(0, j).join('')).width;
      cursorX = x + ctx.measureText(letter).width;
      cursorY = y;
      if (shown === ' ') return;
      const dy = clip.wave != null ? Math.sin(clip.wave - index * 0.7) * waveAmp : 0;
      drawPiece(shown, x, y + dy, clip.colors ? clip.colors[index] : null);
    });
    k++; // satır sonu (\n)
  });

  // DAKTİLO İMLECİ: son harfin yanında dolu bir blok
  if (clip.cursor && cursorX !== null) {
    const cw = Math.max(1, Math.round(fontPx * 0.5));
    const ch = Math.max(1, Math.round(fontPx * 0.85));
    ctx.fillStyle = clip.color;
    ctx.fillRect(Math.round(cursorX + fontPx * 0.08), Math.round(cursorY - ch / 2), cw, ch);
  }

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
    if (clip.colors) {
      d[i + 3] = 255; // harf başına renk varsa rengi koru, sadece kenarı keskinleştir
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

/* ---------- TEXT EFFECTS ---------- */

const EFFECTS_IN = [
  ['none', 'NONE'], ['depixelate', 'DEPIXELATE'], ['fade', 'FADE IN'], ['typewriter', 'TYPEWRITER'],
  ['slide-left', 'SLIDE FROM LEFT'], ['slide-right', 'SLIDE FROM RIGHT'], ['slide-up', 'SLIDE FROM BOTTOM'],
  ['slide-down', 'SLIDE FROM TOP'], ['pop', 'POP / ZOOM IN'], ['glitch', 'GLITCH IN'], ['scramble', 'SCRAMBLE (DECODE)'],
  ['dissolve', 'DISSOLVE (PIXELS)']
];
const EFFECTS_OUT = [
  ['none', 'NONE'], ['pixelate', 'PIXELATE OUT'], ['fade', 'FADE OUT'], ['untype', 'UNTYPE'],
  ['slide-left', 'SLIDE TO LEFT'], ['slide-right', 'SLIDE TO RIGHT'], ['slide-up', 'SLIDE UP'],
  ['slide-down', 'SLIDE DOWN'], ['shrink', 'SHRINK / ZOOM OUT'], ['glitch', 'GLITCH OUT'],
  ['dissolve', 'DISSOLVE (PIXELS)']
];
const EFFECTS_LOOP = [
  ['none', 'NONE'], ['shake', 'SHAKE'], ['blink', 'BLINK'], ['float', 'BOUNCE / FLOAT'], ['wave', 'WAVE'],
  ['rainbow', 'RAINBOW'], ['pulse', 'PIXEL PULSE'], ['glitch', 'GLITCH']
];

// Eski projelerdeki yazılarda efekt alanları yok: varsayılanları doldur
const EFFECT_DEFAULTS = {
  inEffect: 'none', inDur: 0.6, outEffect: 'none', outDur: 0.6, loopEffect: 'none',
  fxEase: 'smooth',   // giriş/çıkış hareket eğrisi
  loopSpeed: 1,       // sürekli efekt hızı (x)
  loopStrength: 100,  // sürekli efekt şiddeti (%)
  pixelSnap: true,    // hareket yazının piksel ızgarasına otursun (retro adımlı hareket)
  typeCursor: true    // daktilo efektinde imleç bloğu
};
const withEffectDefaults = (clip) => ({ ...EFFECT_DEFAULTS, ...clip });

// Her zaman aynı sonucu veren "rastgele" sayı (0-1): önizleme ve export aynı titremeyi görsün
const hash = (n) => {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInCubic = (t) => t * t * t;
const easeOutBack = (t) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2); // hafif "zıplama"
const easeOutBounce = (x) => {
  const n = 7.5625;
  const d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x - 1.5 / d) * (x - 1.5 / d) + 0.75;
  if (x < 2.5 / d) return n * (x - 2.25 / d) * (x - 2.25 / d) + 0.9375;
  return n * (x - 2.625 / d) * (x - 2.625 / d) + 0.984375;
};

// Giriş/çıkışın hareket eğrisi (p: 0 -> 1)
const EASINGS = {
  smooth: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2), // yavaş başla, hızlan, yavaş bitir
  linear: (p) => p,
  bounce: easeOutBounce, // sona gelince zıplayarak oturur
  stepped: (p) => Math.floor(p * 6) / 6 // retro: 6 kesik adım
};

const hslToHex = (h, s, l) => {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
};

// Giriş/çıkış süreleri klipten uzunsa ikisini orantılı kısalt
const getTransitionDurations = (clip) => {
  const len = clip.end - clip.start;
  let inDur = clip.inEffect && clip.inEffect !== 'none' ? clip.inDur : 0;
  let outDur = clip.outEffect && clip.outEffect !== 'none' ? clip.outDur : 0;
  if (inDur + outDur > len) {
    const k = len / (inDur + outDur);
    inDur *= k;
    outDur *= k;
  }
  return { inDur, outDur };
};

/*
  EFEKT MOTORU: yazının t anındaki "durumu".
  Önce sürekli efekt, sonra giriş, sonra çıkış bu durumu değiştirir.
  qIn: girişin ilerlemesi (0 = başlangıç, 1 = yerine oturdu), qOut: çıkışın ilerlemesi (0 = başladı, 1 = bitti).
  İkisi de seçilen hareket eğrisinden (easing) geçer.
*/
const computeTextState = (clip, t) => {
  const { inDur, outDur } = getTransitionDurations(clip);
  const pIn = inDur ? clamp((t - clip.start) / inDur, 0, 1) : 1;
  const pOut = outDur ? clamp((clip.end - t) / outDur, 0, 1) : 1;
  const curve = EASINGS[clip.fxEase] || EASINGS.smooth;
  const qIn = curve(pIn);
  const qOut = curve(1 - pOut);
  const local = t - clip.start;
  const lt = local * (clip.loopSpeed || 1); // hız ayarlı loop zamanı
  const k = (clip.loopStrength != null ? clip.loopStrength : 100) / 100; // loop şiddeti
  const W = project.width;
  const H = project.height;
  const S = clip.size;
  const st = {
    alpha: 1, pixelate: clip.pixelate, dx: 0, dy: 0, scale: 1, reveal: 1, scramble: 0,
    wave: null, waveAmp: 1, rainbow: null, color: clip.color, glitch: 0, dissolve: 1, cursor: false
  };

  // --- SÜREKLİ
  switch (clip.loopEffect) {
    case 'shake': {
      const step = Math.floor(lt * 20); // saniyede 20 kez yeni konum
      st.dx += (hash(clip.id * 7 + step) - 0.5) * S * 0.08 * k;
      st.dy += (hash(clip.id * 11 + step) - 0.5) * S * 0.08 * k;
      break;
    }
    case 'blink':
      if (lt % 1 > 0.6) st.alpha = 0; // 0.6 görünür, 0.4 kapalı (hıza göre)
      break;
    case 'float':
      st.dy += Math.sin(lt * Math.PI * 2 * 0.7) * S * 0.12 * k;
      break;
    case 'wave':
      st.wave = lt * Math.PI * 2 * 1.2;
      st.waveAmp = k;
      break;
    case 'rainbow':
      st.rainbow = (lt * 120) % 360; // her harf farklı renk, renkler kayar
      break;
    case 'pulse':
      st.pixelate = clamp(clip.pixelate + Math.sin(lt * Math.PI * 2 * 0.8) * 35 * k, 0, 100);
      break;
    case 'glitch':
      // ara ara kısa bozulma patlamaları
      if (hash(clip.id * 13 + Math.floor(lt * 10)) < 0.18) st.glitch = 0.8 * k;
      break;
    default:
  }

  // Kayma mesafeleri: yazı tam ekranın dışından gelsin / tam dışına çıksın
  const box = getTextBox(clip, getRes());
  const margin = S * 0.1;
  const off = {
    left: box.x + box.w + margin,
    right: W - box.x + margin,
    up: box.y + box.h + margin,
    down: H - box.y + margin
  };
  const slide = (dir, amount) => {
    if (dir === 'left') st.dx -= off.left * amount;
    if (dir === 'right') st.dx += off.right * amount;
    if (dir === 'up') st.dy -= off.up * amount;
    if (dir === 'down') st.dy += off.down * amount;
  };
  const flicker = (seed, amount) => {
    if (hash(seed) < amount * 0.6) st.alpha *= 0.25;
  };

  // --- GİRİŞ
  if (pIn < 1) {
    const rest = 1 - qIn; // girişin kalan kısmı
    switch (clip.inEffect) {
      case 'depixelate':
        st.pixelate = lerp(st.pixelate, 100, rest);
        st.alpha *= Math.min(1, pIn * 4);
        break;
      case 'fade': st.alpha *= qIn; break;
      case 'dissolve': st.dissolve = qIn; break;
      case 'typewriter':
        st.reveal = pIn; // harfler eşit aralıkla gelsin
        st.cursor = clip.typeCursor !== false;
        break;
      case 'slide-left': slide('left', rest); break;   // soldan gelir
      case 'slide-right': slide('right', rest); break;
      case 'slide-up': slide('down', rest); break;     // aşağıdan yukarı gelir
      case 'slide-down': slide('up', rest); break;     // yukarıdan aşağı gelir
      case 'pop':
        st.scale *= clip.fxEase === 'smooth' || !clip.fxEase ? Math.max(0, easeOutBack(pIn)) : qIn;
        st.alpha *= Math.min(1, pIn * 5);
        break;
      case 'glitch':
        st.glitch = Math.max(st.glitch, rest);
        flicker(clip.id * 17 + Math.floor(local * 24), rest);
        break;
      case 'scramble': st.scramble = rest; break;
      default:
    }
  }

  // --- ÇIKIŞ
  if (pOut < 1) {
    switch (clip.outEffect) {
      case 'pixelate':
        st.pixelate = lerp(st.pixelate, 100, qOut);
        st.alpha *= Math.min(1, pOut * 4);
        break;
      case 'fade': st.alpha *= 1 - qOut; break;
      case 'dissolve': st.dissolve = Math.min(st.dissolve, 1 - qOut); break;
      case 'untype':
        st.reveal *= pOut;
        st.cursor = clip.typeCursor !== false;
        break;
      case 'slide-left': slide('left', qOut); break;
      case 'slide-right': slide('right', qOut); break;
      case 'slide-up': slide('up', qOut); break;
      case 'slide-down': slide('down', qOut); break;
      case 'shrink': st.scale *= 1 - qOut; break;
      case 'glitch':
        st.glitch = Math.max(st.glitch, qOut);
        flicker(clip.id * 19 + Math.floor(local * 24), qOut);
        break;
      default:
    }
  }
  return st;
};

const SCRAMBLE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&@*?!<>/';

// Daktilo / silme / karıştırma için harf listesi (null = gizli)
const buildChars = (clip, st, t) => {
  const letters = Array.from(clip.text);
  const countable = letters.filter((ch) => ch !== '\n').length;
  const shown = Math.ceil(countable * st.reveal - 1e-9);
  const progress = 1 - st.scramble; // çözülme ilerlemesi
  const step = Math.floor(t * 15); // karışık harfler saniyede 15 kez değişsin
  let n = 0;
  return letters.map((ch, i) => {
    if (ch === '\n') return ch;
    n++;
    if (n > shown) return null;
    // harfler soldan sağa ama biraz rastgele sırayla çözülür
    const order = ((n - 1) / Math.max(1, countable)) * 0.7 + hash(clip.id * 53 + n) * 0.3;
    if (st.scramble > 0 && ch !== ' ' && progress <= order) {
      return SCRAMBLE_CHARS[Math.floor(hash(clip.id * 31 + i * 7 + step) * SCRAMBLE_CHARS.length)];
    }
    return ch;
  });
};

// Efektli sprite'lar için küçük önbellek (aynı görünüm tekrar tekrar çizilmesin)
const spriteCache = new Map();
const getEffectSprite = (style) => {
  if (style.wave != null) {
    return renderTextSprite(style); // dalga her karede farklı: önbelleğe alma
  }
  const key = JSON.stringify([style.text, style.font, style.weight, style.size, style.pixelate, style.sharp,
    style.color, style.outline, style.outlineW, style.chars, style.colors, style.cursor]);
  if (!spriteCache.has(key)) {
    if (spriteCache.size > 400) spriteCache.clear();
    spriteCache.set(key, renderTextSprite(style));
  }
  return spriteCache.get(key);
};

// DISSOLVE: büyük piksellerin bir kısmını rastgele gizle (amount = görünen oran)
const dissolveSprite = (sprite, amount, seed) => {
  const c = document.createElement('canvas');
  c.width = sprite.width;
  c.height = sprite.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(sprite, 0, 0);
  const image = ctx.getImageData(0, 0, c.width, c.height);
  const d = image.data;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      if (hash(x * 127.1 + y * 311.7 + seed * 74.7) > amount) {
        d[(y * c.width + x) * 4 + 3] = 0;
      }
    }
  }
  ctx.putImageData(image, 0, 0);
  c.pixel = sprite.pixel;
  return c;
};

// Glitch için kırmızı ve camgöbeği boyanmış kopyalar
const tintCache = new WeakMap();
const getTinted = (sprite) => {
  if (!tintCache.has(sprite)) {
    const make = (color) => {
      const c = document.createElement('canvas');
      c.width = sprite.width;
      c.height = sprite.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(sprite, 0, 0);
      ctx.globalCompositeOperation = 'source-in'; // sadece yazının olduğu yerleri boya
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, c.width, c.height);
      return c;
    };
    tintCache.set(sprite, { red: make('#ff0040'), cyan: make('#00e5ff') });
  }
  return tintCache.get(sprite);
};

/*
  GLITCH: dijital bozulma
  - RGB split: kırmızı ve camgöbeği kopyalar iki yana kayar
  - dilimler: yazı yatay şeritlere bölünür, bazıları yana kayar
  - dikey sarsıntı + "bozuk veri" blokları
*/
const GLITCH_COLORS = ['#ff0040', '#00e5ff', '#ffffff', '#fffb00'];
const drawGlitch = (ctx, sprite, x, y, w, h, amount, seed, px) => {
  const shift = Math.max(px, w * 0.035) * amount;
  const jitter = (hash(seed * 1.3) - 0.5) * h * 0.15 * amount;
  const { red, cyan } = getTinted(sprite);
  const alpha = ctx.globalAlpha;

  ctx.globalAlpha = alpha * 0.85;
  ctx.drawImage(red, x - shift, y + jitter, w, h);
  ctx.drawImage(cyan, x + shift, y - jitter, w, h);
  ctx.globalAlpha = alpha;

  const slices = 8;
  const sh = sprite.height / slices;
  for (let i = 0; i < slices; i++) {
    const offset = hash(seed + i * 3.1) > 0.5 ? (hash(seed + i * 5.7) - 0.5) * shift * 8 : 0;
    ctx.drawImage(sprite, 0, i * sh, sprite.width, sh, x + offset, y + (i * h) / slices, w, h / slices);
  }

  // bozuk veri blokları (piksel ızgarasına oturan renkli dikdörtgenler)
  const blocks = Math.round(5 * amount);
  ctx.globalAlpha = alpha * 0.7;
  for (let i = 0; i < blocks; i++) {
    const bw = Math.max(px, Math.round((w * (0.05 + hash(seed + i * 9.1) * 0.2)) / px) * px);
    const bh = Math.max(px, Math.round((h * (0.06 + hash(seed + i * 4.3) * 0.12)) / px) * px);
    const bx = x + Math.round(((hash(seed + i * 2.9) * 1.2 - 0.1) * w) / px) * px;
    const by = y + Math.round(((hash(seed + i * 6.7) * 1.1 - 0.05) * h) / px) * px;
    ctx.fillStyle = GLITCH_COLORS[Math.floor(hash(seed + i * 8.3) * GLITCH_COLORS.length)];
    ctx.fillRect(bx, by, bw, bh);
  }
  ctx.globalAlpha = alpha;
};

// Bir yazıyı t anındaki efektleriyle verilen canvas'a çiz (önizleme ve export aynı fonksiyonu kullanır)
const drawTextClip = (ctx, clip, t) => {
  const st = computeTextState(clip, t);
  if (st.alpha <= 0.01 || st.scale <= 0.01 || st.dissolve <= 0) {
    return;
  }

  // Büyüyüp küçülürken resmi esnetmek yerine o boyutta YENİDEN çiz: pikseller hep kare ve eşit kalsın
  const style = {
    ...clip,
    size: st.scale !== 1 ? Math.max(4, Math.round(clip.size * st.scale)) : clip.size,
    pixelate: Math.round(st.pixelate),
    color: st.color
  };
  style.chars = st.reveal < 1 || st.scramble > 0 ? buildChars(clip, st, t) : null;
  style.wave = st.wave;
  style.waveAmp = st.waveAmp;
  style.cursor = st.cursor;
  if (st.rainbow != null) {
    const hue0 = Math.round(st.rainbow / 10) * 10;
    style.colors = Array.from(clip.text).map((ch, i) => hslToHex((hue0 + i * 30) % 360, 0.95, 0.6));
  }

  const changed = style.chars || style.wave != null || style.colors || style.cursor ||
    style.size !== clip.size || style.pixelate !== clip.pixelate || style.color !== clip.color;
  let sprite = changed ? getEffectSprite(style) : getSprite(clip);
  if (st.dissolve < 1) {
    sprite = dissolveSprite(sprite, st.dissolve, clip.id);
  }

  const px = sprite.pixel;
  const w = sprite.width * px;
  const h = sprite.height * px;
  // retro adımlı hareket: kayma miktarı yazının piksel ızgarasına yuvarlanır
  let { dx, dy } = st;
  if (clip.pixelSnap !== false) {
    dx = Math.round(dx / px) * px;
    dy = Math.round(dy / px) * px;
  }
  const x = Math.round(clip.x * project.width - w / 2 + dx);
  const y = Math.round(clip.y * project.height - h / 2 + dy);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = st.alpha;
  if (st.glitch > 0) {
    drawGlitch(ctx, sprite, x, y, w, h, st.glitch, clip.id * 23 + Math.floor((t - clip.start) * 24), px);
  } else {
    ctx.drawImage(sprite, x, y, w, h);
  }
  ctx.restore();
};

const getActiveClips = () => {
  const t = timeline.time;
  return textClips.filter((clip) => t >= clip.start && t < clip.end);
};

// Proje çerçevesini (#frame) önizleme alanına en-boy oranını koruyarak sığdır.
// Videolar ve yazı katmanı (#overlay) bu çerçevenin içinde.
const layoutOverlay = () => {
  const stage = document.querySelector('#stage');
  const frame = document.querySelector('#frame');
  const overlay = document.querySelector('#overlay');
  if (!isReady()) {
    overlay.hidden = true;
    return false;
  }
  overlay.hidden = false;

  const scale = Math.min(stage.clientWidth / project.width, stage.clientHeight / project.height);
  const w = project.width * scale;
  const h = project.height * scale;
  frame.style.width = w + 'px';
  frame.style.height = h + 'px';
  frame.style.left = (stage.clientWidth - w) / 2 + 'px';
  frame.style.top = (stage.clientHeight - h) / 2 + 'px';

  // canvas'ın iç çözünürlüğü = proje çözünürlüğü
  if (overlay.width !== project.width || overlay.height !== project.height) {
    overlay.width = project.width;
    overlay.height = project.height;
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
  const box = getTextBox(clip, getRes());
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
    const video = getRes();
    const overlay = document.querySelector('#overlay');
    const ctx = overlay.getContext('2d');
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    ctx.imageSmoothingEnabled = false; // büyütürken bulanıklaştırma -> kare pikseller

    getActiveClips().forEach((clip) => {
      drawTextClip(ctx, clip, timeline.time);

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

// Seçili video/ses klibinin ayarları
const fillMediaInspector = (clip) => {
  const panel = document.querySelector('#mediaProps');
  panel.hidden = !clip;
  if (!clip) {
    return;
  }
  const src = getSource(clip.sourceId);
  const isAudio = clip.type === 'audio';
  panel.querySelector('#mediaTitle').textContent = `${isAudio ? 'AUDIO' : 'VIDEO'} · ${src ? src.name : '?'}`;
  panel.querySelector('#mediaInfo').textContent =
    `Length ${(clip.end - clip.start).toFixed(1)}s  ·  from ${clip.in.toFixed(1)}s of the video`;
  panel.querySelector('#audioControls').hidden = !isAudio;
  panel.querySelector('#videoHint').hidden = isAudio;
  if (!isAudio) {
    return;
  }
  const props = audioProps(clip);
  panel.querySelectorAll('[data-mprop]').forEach((input) => {
    input.value = props[input.dataset.mprop];
    input.max = input.dataset.mprop === 'volume' ? 200 : Math.min(5, clip.end - clip.start).toFixed(1);
  });
  panel.querySelector('[data-mlabel="volume"]').textContent = props.volume + '%';
  panel.querySelector('[data-mlabel="fadeIn"]').textContent = props.fadeIn.toFixed(1) + 's';
  panel.querySelector('[data-mlabel="fadeOut"]').textContent = props.fadeOut.toFixed(1) + 's';
};

const fillInspector = () => {
  const clip = getSelected();
  const media = mediaClips.find((c) => c.id === selectedId) || null;
  document.querySelector('#textProps').hidden = !clip;
  document.querySelector('#textEmpty').hidden = !!clip || !!media;
  fillMediaInspector(media);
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
    const key = label.dataset.label;
    const value = clip[key];
    if (key === 'size') label.textContent = value + 'px';
    else if (key === 'inDur' || key === 'outDur') label.textContent = Number(value).toFixed(1) + 's';
    else if (key === 'loopSpeed') label.textContent = Number(value) + 'x';
    else if (key === 'loopStrength') label.textContent = value + '%';
    else label.textContent = value;
  });
};

const addText = () => {
  const video = getRes();
  if (!isReady()) {
    setStatus('IMPORT A VIDEO FIRST', 'error');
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
    ...EFFECT_DEFAULTS,
    x: 0.5,
    y: 0.8,
    start,
    end: start + len,
    sprite: null
  };
  record(() => {
    textClips.push(clip);
  });
  markLanded([clip.id]);
  selectClip(clip.id);
  playSound('text');
  const el = clipEl(clip.id);
  if (el) sparkleFx(el.getBoundingClientRect());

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

// Ses klibi ayarı değişince (ses seviyesi / fade)
const onMediaPropInput = (input) => {
  const clip = mediaClips.find((c) => c.id === selectedId);
  if (!clip) {
    return;
  }
  const len = clip.end - clip.start;
  let value = parseFloat(input.value);
  if (Number.isNaN(value)) {
    return;
  }
  if (input.dataset.mprop !== 'volume') {
    value = clamp(value, 0, len); // fade klipten uzun olamaz
  }
  clip[input.dataset.mprop] = value;
  fillInspector();
  buildTracks();
  syncMedia();
  updateProjectState();
};

const NUMBER_PROPS = ['size', 'pixelate', 'outlineW', 'start', 'end', 'inDur', 'outDur', 'loopSpeed', 'loopStrength'];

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
    const box = getTextBox(c, getRes());
    return mx >= box.x && mx <= box.x + box.w && my >= box.y && my <= box.y + box.h;
  });
  return clip ? { clip, corner: null } : null;
};

const CORNER_CURSORS = { tl: 'nwse-resize', br: 'nwse-resize', tr: 'nesw-resize', bl: 'nesw-resize' };

const initOverlayDrag = () => {
  const overlay = document.querySelector('#overlay');

  // ekran koordinatını video pikseline çevir
  const toVideo = (e) => {
    const video = getRes();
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
    const video = getRes();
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

  // ses klibi ayarları (tek geri alma adımı: kaydırırken fotoğraf, bırakınca kaydet)
  document.querySelectorAll('[data-mprop]').forEach((input) => {
    input.addEventListener('input', () => {
      if (!propBefore) propBefore = takeSnapshot();
      onMediaPropInput(input);
    });
    input.addEventListener('change', () => {
      if (propBefore) {
        pushHistory(propBefore);
        propBefore = null;
      }
    });
  });

  // efekt seçeneklerini listelerden doldur
  const lists = { in: EFFECTS_IN, out: EFFECTS_OUT, loop: EFFECTS_LOOP };
  document.querySelectorAll('[data-options]').forEach((select) => {
    lists[select.dataset.options].forEach(([value, label]) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      select.appendChild(option);
    });
  });

  // Seçili yazıyı baştan sona oynat (efektleri görmek için)
  document.querySelector('#previewTextBtn').addEventListener('click', () => {
    const clip = getSelected();
    if (!clip) return;
    timeline.stopAt = clip.end;
    setTime(clip.start);
    play();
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

const EXPORT_FPS = 30; // hareketli yazı karelerinin hızı

const canvasToPng = async (canvas) => {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
};

/*
  Yazı katmanlarını export için hazırla (önizlemedeki drawTextClip ile birebir aynı çizim).
  Hareketsiz kısım = tek PNG ("still"), efektli kısım = kare kare PNG dizisi ("seq").
  Örn. fade in + fade out olan yazı: [giriş kareleri] [tek resim] [çıkış kareleri].
  Sürekli (loop) efekt varsa yazının tamamı kare kare.
*/
const renderTextLayers = async (onProgress) => {
  const canvas = document.createElement('canvas');
  canvas.width = project.width;
  canvas.height = project.height;
  const ctx = canvas.getContext('2d');
  const drawAt = (clip, t) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawTextClip(ctx, clip, t);
  };

  const plan = [];
  textClips.forEach((clip) => {
    const { inDur, outDur } = getTransitionDurations(clip);
    if (clip.loopEffect && clip.loopEffect !== 'none') {
      plan.push({ clip, anim: true, start: clip.start, end: clip.end });
      return;
    }
    if (inDur > 0) plan.push({ clip, anim: true, start: clip.start, end: clip.start + inDur });
    if (clip.end - outDur - (clip.start + inDur) > 0.001) {
      plan.push({ clip, anim: false, start: clip.start + inDur, end: clip.end - outDur });
    }
    if (outDur > 0) plan.push({ clip, anim: true, start: clip.end - outDur, end: clip.end });
  });

  const frameCount = (seg) => Math.max(1, Math.round((seg.end - seg.start) * EXPORT_FPS));
  const total = plan.reduce((sum, seg) => sum + (seg.anim ? frameCount(seg) : 1), 0);
  let done = 0;
  const layers = [];

  for (const seg of plan) {
    if (!seg.anim) {
      drawAt(seg.clip, (seg.start + seg.end) / 2);
      layers.push({ type: 'still', start: seg.start, end: seg.end, png: await canvasToPng(canvas) });
      done++;
      continue;
    }
    const frames = [];
    for (let i = 0; i < frameCount(seg); i++) {
      drawAt(seg.clip, seg.start + i / EXPORT_FPS);
      frames.push(await canvasToPng(canvas));
      done++;
      if (done % 5 === 0) onProgress(done / total);
    }
    layers.push({ type: 'seq', start: seg.start, end: seg.end, fps: EXPORT_FPS, frames });
  }
  return layers;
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
  const video = getRes();
  pause();
  document.querySelector('#exportReveal').hidden = true;
  showExportState({ title: 'PREPARING...', progress: 0, detail: outPath, done: false });

  // fontlar yüklü olsun ki yazılar doğru çizilsin
  await document.fonts.ready;
  const byTime = (a, b) => a.start - b.start;
  // sadece timeline'da kullanılan videolar FFmpeg'e girdi olarak verilir
  const used = new Set(mediaClips.map((c) => c.sourceId));
  const pick = (clip) => {
    const { volume, fadeIn, fadeOut } = audioProps(clip);
    return { sourceId: clip.sourceId, start: clip.start, end: clip.end, in: clip.in, volume, fadeIn, fadeOut };
  };
  const job = {
    sources: sources.filter((src) => used.has(src.id)).map(({ id, path }) => ({ id, path })),
    outPath,
    width: project.width,
    height: project.height,
    duration: timeline.duration,
    videoClips: mediaClips.filter((c) => c.type === 'video').sort(byTime).map(pick),
    audioClips: mediaClips.filter((c) => c.type === 'audio').sort(byTime).map(pick),
    layers: await renderTextLayers((progress) => {
      showExportState({ title: `PREPARING TEXT... ${Math.round(progress * 100)}%`, progress });
    })
  };

  showExportState({ title: 'RENDERING...' });
  setStatus('EXPORTING...');
  playSound('start');
  exportRunning = true;
  const result = await window.pixelEdit.exportVideo(job);
  exportRunning = false;

  if (result.ok) {
    lastExportPath = result.outPath;
    document.querySelector('#exportReveal').hidden = false;
    showExportState({ title: 'DONE!', progress: 1, detail: result.outPath, done: true });
    setStatus('EXPORTED: ' + result.outPath.split('/').pop());
    playSound('done');
    confettiFx();
  } else if (result.cancelled) {
    showExportState({ title: 'CANCELLED', progress: 0, detail: '', done: true });
    setStatus('EXPORT CANCELLED');
  } else {
    showExportState({ title: 'EXPORT FAILED', detail: result.error, done: true });
    setStatus('EXPORT FAILED', 'error');
  }
  return result;
};

const startExport = async () => {
  if (!timeline.duration) {
    setStatus('IMPORT A VIDEO FIRST', 'error');
    return;
  }
  if (sources.some((src) => !src.removed && !src.path)) {
    setStatus('CANNOT FIND A SOURCE FILE ON DISK', 'error');
    return;
  }
  const baseName = projectPath ? getProjectName() : (sources.find((src) => !src.removed) || sources[0]).name.replace(/\.[^.]+$/, '');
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
const PROJECT_VERSION = 2; // 2: birden fazla video kaynağı
let projectPath = '';      // kayıtlı .pxe dosyası ('' = isimsiz proje)
let savedKey = '';         // en son kaydedilen halin fotoğrafı

// Son kayıttan beri bir şey değişti mi? (undo ile kayıtlı hale dönersen yıldız kaybolur)
const isDirty = () => !!isReady() && takeSnapshot().key !== savedKey;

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
  const clips = JSON.parse(takeSnapshot().key);
  return {
    app: 'pixel-edit',
    version: PROJECT_VERSION,
    savedAt: new Date().toISOString(),
    resolution: { width: project.width, height: project.height },
    sources: sources.filter((src) => !src.removed).map(({ id, name, path }) => ({ id, name, path })),
    mediaClips: clips.media,
    textClips: clips.text,
    nextId,
    view: { pps: timeline.pps, fit: timeline.fit, time: timeline.time }
  };
};

const saveProject = async (saveAs = false) => {
  if (!isReady()) {
    setStatus('NOTHING TO SAVE', 'error');
    return false;
  }
  if (sources.some((src) => !src.removed && !src.path)) {
    setStatus('CANNOT FIND A SOURCE FILE ON DISK', 'error');
    return false;
  }
  const baseName = projectPath ? getProjectName() : (sources.find((src) => !src.removed) || sources[0]).name.replace(/\.[^.]+$/, '');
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
  playSound('save');
  const nameEl = document.querySelector('#projectName');
  const rect = nameEl.getBoundingClientRect();
  ringFx(rect.left + rect.width / 2, rect.top + rect.height / 2);
  animateEl(nameEl, 'pulse', 420);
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
    setStatus('OPEN FAILED', 'error');
    alert(result.error);
    refreshStartScreen();
    return;
  }
  hideStartScreen();
  const data = result.project;

  // bulunamayan videoları kullanıcıya buldur
  for (const src of result.sources) {
    if (!src.path) {
      setStatus(`VIDEO NOT FOUND: ${src.name} - PLEASE LOCATE IT`);
      const located = await window.pixelEdit.locateVideo(src.name);
      if (!located) {
        setStatus('OPEN CANCELLED: VIDEO NOT FOUND', 'error');
        return;
      }
      src.path = located.sourcePath;
      src.url = located.sourceUrl;
    }
  }

  clearProject();
  setStatus('OPENING...');
  try {
    sources = await Promise.all(result.sources.map((src) => loadSource(src)));
  } catch (error) {
    clearProject();
    setStatus('OPEN FAILED', 'error');
    alert(error.message);
    return;
  }
  sources.forEach((src) => {
    createMediaItem(src);
    analyzeSource(src);
  });
  nextSourceId = Math.max(1, ...sources.map((src) => src.id + 1));

  const res = data.resolution || { width: sources[0].width, height: sources[0].height };
  setResolution(res.width, res.height);
  mediaClips = data.mediaClips;
  textClips = data.textClips.map((clip) => ({ ...withEffectDefaults(clip), sprite: null }));
  const ids = [...mediaClips, ...textClips].map((clip) => clip.id);
  nextId = Math.max(nextId, data.nextId || 0, ...ids.map((id) => id + 1));
  projectPath = result.filePath;

  // projedeki fontlar yüklenince yazıları yeniden çiz
  textClips.forEach((clip) => {
    document.fonts.load(`${clip.weight} 20px "${clip.font}"`).then(() => {
      clip.sprite = null;
    });
  });

  startTimeline();
  if (data.view && !data.view.fit) {
    timeline.fit = false;
    setZoom(data.view.pps);
  }
  if (data.view) {
    timeline.time = Math.min(data.view.time || 0, timeline.duration);
    // playhead görünsün diye timeline'ı ona kaydır
    document.querySelector('#trackArea').scrollLeft = Math.max(0, timeline.time * timeline.pps - 40);
  }
  syncMedia(true);
  markSaved();
  setStatus('OPENED: ' + projectPath.split('/').pop());
  playSound('open');
};

// Yeni, boş proje (kaydedilmemiş iş varsa sor)
const newProject = () => {
  if (isDirty() && !confirm('You have unsaved changes. Start a new project and lose them?')) {
    return false;
  }
  clearProject();
  setStatus('NEW PROJECT');
  return true;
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
    if (key === 'n') {
      e.preventDefault();
      newProject();
    } else if (key === 's') {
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
    // yeni proje = temiz sayfa + video import
    if (newProject()) {
      hideStartScreen();
      document.querySelector('#videoInput').click();
    }
  });
  // video seçilince başlangıç ekranı kapansın
  document.querySelector('#videoInput').addEventListener('change', hideStartScreen);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideStartScreen();
  });

  showStartScreen(); // uygulama açılınca
};

/* --- MENÜLER (FILE, proje boyutu ve diğerleri) --- */

/*
  data-menu="menuId" olan bir butona tıklayınca o id'li .dropdown açılır.
  Menü maddeleri data-action (ve istersen data-value) taşır; tıklanınca MENU_ACTIONS'taki fonksiyon çalışır.
*/
const MENU_ACTIONS = {
  recent: showStartScreen,
  new: newProject,
  open: () => openProject(),
  save: () => saveProject(false),
  saveas: () => saveProject(true),
  export: () => startExport(),
  size: (value) => changeResolution(value),
  // EDIT
  undo: () => undo(),
  redo: () => redo(),
  split: () => splitAtPlayhead(),
  delete: () => deleteSelected(),
  tool: (value) => setTool(value),
  snap: () => setSnap(!timeline.snap),
  // VIEW
  zoomIn: () => zoomBy(1.5),
  zoomOut: () => zoomBy(1 / 1.5),
  zoomFit: () => fitZoom(),
  projectSize: () => openMenu(document.querySelector('#videoInfo')),
  theme: () => showTab('theme'),
  resetLayout: () => {
    resetPanelSizes();
    resetPanelOrder();
    setStatus('PANEL LAYOUT RESET');
  },
  // HELP
  shortcuts: () => showHelp('shortcuts'),
  about: () => showHelp('about')
};

// Açılmadan hemen önce içeriği hazırlanan menüler
const MENU_OPENERS = {
  sizeMenu: () => renderSizeMenu(),
  // EDIT menüsü açılırken: yapılamayacak şeyler soluk, snap durumu yazsın
  editMenu: () => {
    const menu = document.querySelector('#editMenu');
    menu.querySelector('[data-action="undo"]').disabled = !undoStack.length;
    menu.querySelector('[data-action="redo"]').disabled = !redoStack.length;
    menu.querySelector('[data-action="delete"]').disabled = !findClip(selectedId);
    menu.querySelector('[data-action="split"]').disabled = !isReady();
    menu.querySelector('[data-action="snap"] b').textContent = `Snap: ${timeline.snap ? 'ON' : 'OFF'}`;
    menu.querySelectorAll('[data-action="tool"]').forEach((item) => {
      item.classList.toggle('current', item.dataset.value === timeline.tool);
    });
  }
};

/* --- HELP penceresi: kısayollar / hakkında --- */

const SHORTCUTS = [
  ['PLAYBACK', [['Space', 'Play / pause']]],
  ['EDIT', [
    ['Cmd + Z', 'Undo'], ['Shift + Cmd + Z', 'Redo'], ['S', 'Split at playhead'],
    ['Delete', 'Delete selected clip'], ['V', 'Select tool'], ['C', 'Cut tool'], ['N', 'Snap on / off']
  ]],
  ['TIMELINE', [
    ['=  /  -', 'Zoom in / out'], ['0', 'Fit timeline'], ['Pinch or Cmd + scroll', 'Zoom at the mouse'],
    ['Drag a video from MEDIA', 'Add it to the timeline']
  ]],
  ['PROJECT', [
    ['Cmd + N', 'New project'], ['Cmd + O', 'Open project'], ['Cmd + S', 'Save'],
    ['Shift + Cmd + S', 'Save as'], ['Cmd + E', 'Export video']
  ]],
  ['PANELS', [
    ['Drag a panel edge', 'Resize (double-click resets)'], ['Drag a panel title', 'Move (double-click resets)']
  ]],
  ['HELP', [['?', 'This list'], ['Esc', 'Close windows and menus']]]
];

const showHelp = (page) => {
  const body = document.querySelector('#helpBody');
  body.innerHTML = '';
  if (page === 'shortcuts') {
    document.querySelector('#helpTitle').textContent = 'KEYBOARD SHORTCUTS';
    SHORTCUTS.forEach(([group, rows]) => {
      const title = document.createElement('p');
      title.classList.add('section-title');
      title.textContent = group;
      body.appendChild(title);
      rows.forEach(([keys, what]) => {
        const row = document.createElement('div');
        row.classList.add('shortcut-row');
        row.innerHTML = '<kbd></kbd><span></span>';
        row.querySelector('kbd').textContent = keys;
        row.querySelector('span').textContent = what;
        body.appendChild(row);
      });
    });
  } else {
    document.querySelector('#helpTitle').textContent = 'ABOUT';
    body.innerHTML = `
      <div class="about-logo"><div class="logo-icon"></div><span>PIXEL EDIT</span></div>
      <p>Version 0.1</p>
      <p>A retro, pixel-styled video editor.<br>Pixelated text, effects, cuts and export.</p>
      <p class="hint">Built with Electron and FFmpeg.</p>
    `;
  }
  document.querySelector('#helpModal').hidden = false;
};

const hideHelp = () => {
  document.querySelector('#helpModal').hidden = true;
};

const initHelp = () => {
  document.querySelector('#helpClose').addEventListener('click', hideHelp);
  // pencerenin dışına (karartılmış alana) tıklayınca kapan
  document.querySelector('#helpModal').addEventListener('mousedown', (e) => {
    if (e.target.id === 'helpModal') hideHelp();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideHelp();
    if (e.key === '?' && !isTyping(e.target) && !isModalOpen()) showHelp('shortcuts');
  });
};

const closeMenus = () => {
  document.querySelectorAll('.dropdown').forEach((menu) => {
    menu.hidden = true;
  });
  document.querySelectorAll('[data-menu]').forEach((button) => button.classList.remove('open'));
};

const openMenu = (button) => {
  closeMenus();
  const id = button.dataset.menu;
  if (MENU_OPENERS[id]) MENU_OPENERS[id]();
  document.querySelector('#' + id).hidden = false;
  button.classList.add('open');
  playSound('click');
};

const initMenus = () => {
  document.querySelectorAll('[data-menu]').forEach((button) => {
    button.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = !document.querySelector('#' + button.dataset.menu).hidden;
      if (isOpen) closeMenus();
      else openMenu(button);
    });
    // menü çubuğunda bir menü açıkken diğerinin üstüne gelince o açılsın
    button.addEventListener('mouseenter', () => {
      const anotherOpen = document.querySelector('.menu-btn.open');
      if (button.classList.contains('menu-btn') && anotherOpen && anotherOpen !== button) openMenu(button);
    });
  });

  // menü maddeleri (sonradan eklenenler dahil) tek yerden dinlenir
  document.addEventListener('click', (e) => {
    const item = e.target.closest('.dropdown [data-action]');
    if (!item || item.disabled) return;
    closeMenus();
    MENU_ACTIONS[item.dataset.action](item.dataset.value);
  });

  // menünün dışına tıklayınca ya da Esc'ye basınca kapan
  document.addEventListener('mousedown', (e) => {
    if (!e.target.closest('.menu-wrap')) closeMenus();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenus();
  });
};

/* --- PROJE BOYUTU --- */

const SIZE_PRESETS = [
  ['1920x1080', '16:9 LANDSCAPE'],
  ['1080x1920', '9:16 VERTICAL'],
  ['1080x1080', '1:1 SQUARE'],
  ['1080x1350', '4:5 PORTRAIT'],
  ['1440x1080', '4:3 CLASSIC']
];

const renderSizeMenu = () => {
  const menu = document.querySelector('#sizeMenu');
  menu.innerHTML = '';
  if (!isReady()) {
    menu.innerHTML = '<p class="dropdown-note">Import a video first.</p>';
    return;
  }
  const first = sources.find((src) => !src.removed);
  const current = `${project.width}x${project.height}`;
  const options = [...(first ? [[`${first.width}x${first.height}`, 'MATCH FIRST VIDEO']] : []), ...SIZE_PRESETS];
  options.forEach(([value, label]) => {
    const item = document.createElement('button');
    item.classList.add('dropdown-item');
    item.classList.toggle('current', value === current);
    item.dataset.action = 'size';
    item.dataset.value = value;
    item.innerHTML = '<b></b><span></span>';
    item.querySelector('b').textContent = (value === current ? '> ' : '') + label;
    item.querySelector('span').textContent = value.replace('x', ' x ');
    menu.appendChild(item);
  });
};

// Proje boyutunu değiştir. Yazılar yeni boyuta orantılı küçülür/büyür (kısa kenara göre).
const changeResolution = (value) => {
  const [width, height] = value.split('x').map(Number);
  if (!isReady() || (width === project.width && height === project.height)) {
    return;
  }
  const factor = Math.min(width, height) / Math.min(project.width, project.height);
  record(() => {
    project.width = width;
    project.height = height;
    textClips.forEach((clip) => {
      clip.size = clamp(Math.round(clip.size * factor), 8, 600);
      clip.sprite = null;
    });
  });
  setResolution(width, height);
  spriteCache.clear();
  buildTracks();
  fillInspector();
  setStatus(`PROJECT SIZE: ${width}x${height}`);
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

// VIEW > Reset Panel Layout bunları çağırır (init fonksiyonları içinde doldurulur)
let resetPanelSizes = () => {};
let resetPanelOrder = () => {};

const initResize = () => {
  const layout = loadLayout();
  applyLayout(layout);
  resetPanelSizes = () => {
    Object.assign(layout, defaultLayout);
    applyLayout(layout);
    saveLayout(layout);
  };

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
  resetPanelOrder = () => {
    order = [...defaultPanelOrder];
    applyPanelOrder(order);
    localStorage.removeItem('pixelEditPanels');
  };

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
  initJuice();
  initTheme();
  initUiPrefsPanel();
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
  initHelp();
  initStartScreen();
};

init();