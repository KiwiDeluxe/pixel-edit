// Video kaynakları: yükleme, medya listesi, timeline'a ekleme, silme.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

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
  item.querySelector('.media-meta').textContent =
    src.kind === 'music' ? `${formatDuration(src.duration)}  ·  AUDIO`
      : src.color ? `COLOR  ·  ${src.color.toUpperCase()}`
        : src.kind === 'image' ? `PHOTO  ·  ${src.width}x${src.height}`
        : `${formatDuration(src.duration)}  ·  ${src.width}x${src.height}`;
  if (src.kind) item.classList.add(`media-${src.kind}`);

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
  const anyVisible = sources.some((src) => !src.removed && src.kind !== 'voice');
  let empty = mediaList.querySelector('.empty');
  if (!anyVisible && !empty) {
    empty = document.createElement('p');
    empty.classList.add('empty');
    empty.innerHTML = 'No media yet.<br>Click + IMPORT to add videos, music or photos.';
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

// Videodan küçük bir kare yakalayıp medya listesinde göster (müzik: nota simgesi, fotoğraf: kendisi)
const makeThumbnail = (src) => {
  const thumb = src.item.querySelector('.media-thumb');
  if (src.kind === 'music') {
    thumb.textContent = '♪';
    return;
  }
  if (src.color) {
    thumb.style.background = src.color;
    return;
  }
  if (src.kind === 'image') {
    thumb.style.backgroundImage = `url("${src.url}")`;
    return;
  }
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
/*
  Kaynak türleri (src.kind):
  - (yok)   video: kendi <video> + <audio>'su, V1 + A1 kanalına video ve ses klibi
  - 'music' ses dosyası (mp3, wav...): sadece <audio>, A3 MUSIC kanalında (üst üste gelebilir)
  - 'image' fotoğraf (png, jpg...): <img>, V1 kanalında "video" klibi gibi (varsayılan 5 sn, istediğin kadar uzar)
  - 'voice' yapay zeka sesi: sadece <audio>, A2 VOICE kanalında, medya listesinde görünmez
*/
const AUDIO_KINDS = ['voice', 'music']; // kendi kanalında, şeritli, aynı anda çalabilen sesler
const IMAGE_SECONDS = 5;                 // fotoğraf ilk eklenince kaç saniye
const IMAGE_SOURCE_SECONDS = 36000;      // fotoğrafın "kaynak süresi": pratikte sınırsız uzatılabilir

// Dosya adından tür: ses / fotoğraf / video
const kindOfFile = (name, mime = '') => {
  if (/^audio\//.test(mime) || /\.(mp3|wav|m4a|aac|ogg|oga|flac|opus|aiff?)$/i.test(name)) return 'music';
  if (/^image\//.test(mime) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(name)) return 'image';
  return undefined;
};

const loadSource = ({ id, name, path, url, kind, color }) =>
  new Promise((resolve, reject) => {
    const fail = () => reject(new Error(`Cannot load "${name}"`));

    if (kind === 'image') {
      const img = document.createElement('img');
      img.classList.add('frame-image');
      if (color) img.classList.add('frame-color'); // renkli arka plan: ekranı doldurur
      img.draggable = false;
      const src = { id, name, path, url, kind, video: img, audio: null, duration: IMAGE_SOURCE_SECONDS, width: 0, height: 0, item: null, gain: null };
      if (color) src.color = color;
      img.addEventListener('load', () => {
        // renk: boyutu = proje boyutu (kadraj hesapları ekranı dolduran bir resim gibi yapsın)
        src.width = color ? project.width || 1920 : img.naturalWidth;
        src.height = color ? project.height || 1080 : img.naturalHeight;
        img.style.visibility = 'hidden';
        document.querySelector('#frame').prepend(img);
        resolve(src);
      }, { once: true });
      img.addEventListener('error', fail, { once: true });
      img.src = url;
      return;
    }

    const audioOnly = AUDIO_KINDS.includes(kind);
    const video = document.createElement('video');
    video.muted = true; // ses ayrı elemandan çalıyor
    video.preload = 'auto';
    if (!audioOnly) video.src = url;

    const audio = document.createElement('audio');
    audio.preload = 'auto';
    audio.src = url;

    const src = { id, name, path, url, video, audio, duration: 0, width: 0, height: 0, item: null, gain: null };
    if (kind) src.kind = kind;
    connectAudio(src);

    const finish = () => {
      src.duration = audioOnly ? audio.duration : video.duration;
      src.width = video.videoWidth;
      src.height = video.videoHeight;
      if (!audioOnly) document.querySelector('#frame').prepend(video);
      document.querySelector('#frame').appendChild(audio);
      resolve(src);
    };

    if (audioOnly) {
      audio.addEventListener('loadedmetadata', finish, { once: true });
      audio.addEventListener('error', fail, { once: true });
      return;
    }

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

    video.addEventListener('error', fail, { once: true });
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

// Kaynağın tamamını timeline'da "point" anına yerleştir.
// video: video + ses klibi (V1 + A1); fotoğraf: sadece V1'e 5 sn; müzik: A3 MUSIC kanalına (yer açmaya gerek yok)
const insertSourceAt = (src, point, { layer } = {}) => {
  const isImage = src.kind === 'image';
  const len = isImage ? IMAGE_SECONDS : src.duration;
  const added = [];
  record(() => {
    if (layer === 'overlay') {
      // V2 OVERLAY: sadece görüntü (sesi yok), V2'de yer açılır
      makeRoom('overlay', point, len);
      const clip = { id: nextId++, type: 'overlay', sourceId: src.id, start: point, end: point + len, in: isImage ? IMAGE_SOURCE_SECONDS / 2 : 0 };
      added.push(clip.id);
      mediaClips.push(clip);
      return;
    }
    if (src.kind === 'music') {
      const clip = { id: nextId++, type: 'music', sourceId: src.id, start: point, end: point + len, in: 0, ...AUDIO_DEFAULTS };
      added.push(clip.id);
      mediaClips.push(clip);
      return;
    }
    (isImage ? ['video'] : ['video', 'audio']).forEach((type) => {
      makeRoom(type, point, len);
      // fotoğrafın "in"i ortada: kenarından iki yöne de uzatılabilsin (export'ta fotoğraf için kullanılmaz)
      const clip = { id: nextId++, type, sourceId: src.id, start: point, end: point + len, in: isImage ? IMAGE_SOURCE_SECONDS / 2 : 0 };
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

// Timeline'ın sonuna ekle (müzik: müzik kanalının sonuna, video/fotoğraf: görüntü kanallarının sonuna)
const appendSource = (src) => {
  const types = src.kind === 'music' ? ['music'] : ['video', 'audio'];
  const ends = mediaClips.filter((c) => types.includes(c.type)).map((c) => c.end);
  insertSourceAt(src, ends.length ? Math.max(...ends) : 0);
};

// Bir dosyayı kaynak yap, listeye koy, timeline'ın sonuna ekle
const importSource = async ({ name, path, url, kind = kindOfFile(name) }) => {
  setStatus(`LOADING: ${name}`);
  try {
    const src = await loadSource({ id: nextSourceId++, name, path, url, kind });
    sources.push(src);
    if (!isReady()) {
      // ilk video projenin boyutunu belirler; ilk eklenen fotoğrafsa onun oranı, müzikse 1080p
      if (kind === 'music') setResolution(1920, 1080);
      else setResolution(src.width - (src.width % 2), src.height - (src.height % 2));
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

/* --- RENKLİ ARKA PLAN (+ COLOR) --- */
const COLOR_SWATCHES = [
  ['#000000', 'Black'], ['#ffffff', 'White'], ['#808080', 'Gray'], ['#1a1625', 'Night'],
  ['#ff5fa2', 'Pink'], ['#3ee6e6', 'Cyan'], ['#ffd24a', 'Yellow'], ['#9bbc0f', 'Game Boy']
];
const COLOR_NAMES = Object.fromEntries(COLOR_SWATCHES.map(([hex, name]) => [hex, name]));

// Düz renk klibi ekle: fotoğraf gibi V1'in sonuna 5 sn (uzatılabilir, üstüne yazı/efekt konabilir)
const addColor = async (hex) => {
  const color = hex.toLowerCase();
  const { path, url } = await window.pixelEdit.makeColorImage(color);
  if (!isReady()) {
    setResolution(1920, 1080); // ilk eklenen renk: 1080p proje
    startTimeline();
  }
  const name = `${COLOR_NAMES[color] || 'Color'} ${color.toUpperCase()}`;
  const src = await loadSource({ id: nextSourceId++, name, path, url, kind: 'image', color });
  sources.push(src);
  createMediaItem(src);
  appendSource(src);
  analyzeSource(src);
  return src;
};

const initColorPicker = () => {
  const pop = document.querySelector('#colorPop');
  const swatches = document.querySelector('#colorSwatches');
  const close = () => {
    pop.hidden = true;
  };
  COLOR_SWATCHES.forEach(([hex, name]) => {
    const button = document.createElement('button');
    button.style.background = hex;
    button.title = name;
    button.dataset.color = hex;
    button.addEventListener('click', () => {
      close();
      addColor(hex);
    });
    swatches.appendChild(button);
  });
  document.querySelector('#colorAdd').addEventListener('click', (e) => {
    e.preventDefault();
    close();
    addColor(document.querySelector('#colorPick').value);
  });
  document.querySelector('#colorBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    pop.hidden = !pop.hidden;
    if (!pop.hidden) animateEl(pop, 'pop-in', 200);
  });
  // dışarı tıklayınca / Esc ile kapansın
  document.addEventListener('mousedown', (e) => {
    if (!pop.hidden && !pop.contains(e.target) && e.target.id !== 'colorBtn') close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });
};

// Bilgisayardan seçilen dosya
const importFile = (file) =>
  importSource({
    name: file.name,
    path: window.pixelEdit ? window.pixelEdit.getFilePath(file) : '',
    url: URL.createObjectURL(file),
    kind: kindOfFile(file.name, file.type)
  });

const initMedia = () => {
  initColorPicker();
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
