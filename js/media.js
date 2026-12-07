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
  const anyVisible = sources.some((src) => !src.removed && src.kind !== 'voice');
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
// kind: 'voice' = yapay zeka sesi (sadece ses; medya listesinde görünmez, A2 VOICE kanalında kullanılır)
const loadSource = ({ id, name, path, url, kind }) =>
  new Promise((resolve, reject) => {
    const isVoice = kind === 'voice';
    const video = document.createElement('video');
    video.muted = true; // ses ayrı elemandan çalıyor
    video.preload = 'auto';
    if (!isVoice) video.src = url;

    const audio = document.createElement('audio');
    audio.preload = 'auto';
    audio.src = url;

    const src = { id, name, path, url, video, audio, duration: 0, width: 0, height: 0, item: null, gain: null };
    if (isVoice) src.kind = 'voice';
    connectAudio(src);

    const finish = () => {
      src.duration = isVoice ? audio.duration : video.duration;
      src.width = video.videoWidth;
      src.height = video.videoHeight;
      if (!isVoice) document.querySelector('#frame').prepend(video);
      document.querySelector('#frame').appendChild(audio);
      resolve(src);
    };

    if (isVoice) {
      audio.addEventListener('loadedmetadata', finish, { once: true });
      audio.addEventListener('error', () => reject(new Error(`Cannot load "${name}"`)), { once: true });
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
