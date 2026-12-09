// Oynatıcı: timeline'ın kendi saati, video/ses elemanlarını o saate uydurma.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

/* ---------- PLAYER (timeline saati) ---------- */

// t anında o kanalda hangi klip var?
const clipAt = (type, t) =>
  mediaClips.find((clip) => clip.type === type && t >= clip.start && t < clip.end) || null;

const clipSpeed = (clip) => (clip && clip.speed > 0 ? clip.speed : 1);

// Bir video/ses elemanını timeline saatine uydur
const syncElement = (el, clip, force) => {
  if (!clip) {
    if (!el.paused) el.pause();
    return;
  }
  // HIZ: 2x klipte timeline'ın 1 saniyesi kaynağın 2 saniyesi
  const speed = clipSpeed(clip);
  const sourceTime = clip.in + (timeline.time - clip.start) * speed;
  if (el.playbackRate !== speed) el.playbackRate = speed; // ses perdesi korunur (tarayıcı varsayılanı)
  // küçük kaymaları görmezden gel, yoksa sürekli takılır
  if (force || Math.abs(el.currentTime - sourceTime) > 0.25) {
    el.currentTime = sourceTime;
  }
  if (timeline.playing && el.paused) el.play().catch(() => {});
  if (!timeline.playing && !el.paused) el.pause();
};

/* --- KADRAJ (zoom / kaydır / döndür) ve V2 OVERLAY --- */
// Görüntü klipleri: V1 'video' ve V2 'overlay'. Kadraj: tZoom (%, 100 = sığdır), tX/tY (% çerçeve), tRot (derece)
const VISUAL_TYPES = ['video', 'overlay'];
const FRAME_DEFAULTS = { tZoom: 100, tX: 0, tY: 0, tRot: 0 };
const frameProps = (clip) => ({ ...FRAME_DEFAULTS, ...clip });
// önizlemede eleman (video/img/efekt canvas'ı) çerçeveyle aynı boyutta: yüzdeler çerçeveye göre
const cssTransform = (clip) => {
  const f = frameProps(clip);
  if (f.tZoom === 100 && !f.tX && !f.tY && !f.tRot) return '';
  return `translate(${f.tX}%, ${f.tY}%) rotate(${f.tRot}deg) scale(${f.tZoom / 100})`;
};

// V2 için her kaynağın ikinci bir elemanı (aynı video V1'de ve V2'de aynı anda farklı yerden oynayabilsin). Sessiz.
const layer2Element = (src) => {
  if (!src.video2) {
    const el = document.createElement(src.kind === 'image' ? 'img' : 'video');
    if (src.kind !== 'image') {
      el.muted = true;
      el.preload = 'auto';
    }
    el.src = src.url;
    if (src.color) el.classList.add('frame-color');
    document.querySelector('#layer2').appendChild(el);
    src.video2 = el;
  }
  return src.video2;
};

const showVisual = (el, clip, force) => {
  el.style.visibility = clip ? 'visible' : 'hidden';
  if (clip) el.style.transform = cssTransform(clip);
  if (el.tagName === 'VIDEO') syncElement(el, clip, force);
};

// O an çalması gereken kaynağın videosunu göster ve oynat, diğerlerini durdur
const syncMedia = (force = false) => {
  const videoClip = clipAt('video', timeline.time);
  const audioClip = clipAt('audio', timeline.time);
  const overlayClip = clipAt('overlay', timeline.time);

  sources.forEach((src) => {
    // V2: kaynağın ikinci elemanı (sadece gerekince oluşur)
    const onLayer2 = !!overlayClip && overlayClip.sourceId === src.id;
    if (onLayer2 || src.video2) showVisual(layer2Element(src), onLayer2 ? overlayClip : null, force);

    if (src.kind === 'image') {
      // fotoğraf: sadece göster/gizle
      showVisual(src.video, videoClip && videoClip.sourceId === src.id ? videoClip : null, force);
      return;
    }
    if (AUDIO_KINDS.includes(src.kind)) {
      // yapay zeka sesi (A2) / müzik (A3): kendi kanalında, başka seslerle aynı anda çalabilir
      const voiceClip = mediaClips.find((c) => c.type === src.kind && c.sourceId === src.id &&
        timeline.time >= c.start && timeline.time < c.end) || null;
      syncElement(src.audio, voiceClip, force);
      if (voiceClip && src.gain) {
        src.gain.gain.setTargetAtTime(gainAt(voiceClip, timeline.time), getAudioCtx().currentTime, 0.015);
        applyCrush(src, voiceClip);
      }
      return;
    }
    const showVideo = !!videoClip && videoClip.sourceId === src.id;
    const playAudio = !!audioClip && audioClip.sourceId === src.id;
    // video klibi olmayan yerde ekran siyah kalsın
    showVisual(src.video, showVideo ? videoClip : null, force);
    syncElement(src.audio, playAudio ? audioClip : null, force);
    if (playAudio && src.gain) {
      // küçük bir yumuşatmayla (15ms) yeni kazanca geç: cızırtı olmasın
      src.gain.gain.setTargetAtTime(gainAt(audioClip, timeline.time), getAudioCtx().currentTime, 0.015);
      applyCrush(src, audioClip);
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

/* --- VIDEO FX önizlemesi --- */
// Görüntü klibinin efektleri/geçişi o an etkinse: kareyi küçük bir canvas'a çiz, js/video-fx.js ile işle, videonun yerinde göster.
// Her katmanın (V1, V2) kendi canvas'ı var. Hız için en fazla 960 genişlik; bilgisayar yetişemezse kendiliğinden düşer.
const videoFxProps = (clip) => ({ ...VideoFX.DEFAULTS, ...clip });
let fxPreviewScale = 1;
const FX_LAYERS = [
  { type: 'video', canvas: '#fxCanvas', element: (src) => src.video, key: '' },
  { type: 'overlay', canvas: '#fxCanvas2', element: (src) => layer2Element(src), key: '' }
];

const drawLayerFx = (layer) => {
  const canvas = document.querySelector(layer.canvas);
  const clip = isReady() ? clipAt(layer.type, timeline.time) : null;
  const src = clip && getSource(clip.sourceId);
  // geçişler zamana bağlı: o anki etkileri çöz (klibin ortasında geçiş yoksa normal video görünür)
  const fx = clip && VideoFX.resolve(videoFxProps(clip), timeline.time - clip.start, clip.end - clip.start);
  if (!clip || !src || !VideoFX.isVisual(fx)) {
    canvas.hidden = true;
    layer.key = '';
    return;
  }
  const el = layer.element(src);
  el.style.visibility = 'hidden'; // efektli hali canvas'ta (saydam yerlerden ham video görünmesin)
  canvas.style.transform = cssTransform(clip);
  // video yeni kareyi arıyorsa (seek): son işlenmiş kare ekranda kalsın, efektsiz kare parlamasın
  const isImage = el.tagName === 'IMG';
  if (isImage ? !el.complete : el.readyState < 2 || el.seeking) return;
  const pw = Math.max(160, Math.round(Math.min(project.width, 960 * fxPreviewScale)));
  const ph = Math.max(90, Math.round((pw * project.height) / project.width));
  // durmuşken aynı kareyi tekrar tekrar işleme
  const key = [clip.id, isImage ? 0 : el.currentTime, timeline.time, pw, JSON.stringify(fx)].join('|');
  if (key === layer.key && !canvas.hidden) return;
  layer.key = key;
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  // V1: export'taki gibi kenarlar siyah; V2: kenarlar saydam (alttaki video görünsün)
  ctx.clearRect(0, 0, pw, ph);
  if (layer.type === 'video') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, pw, ph);
  }
  if (src.color) {
    ctx.drawImage(el, 0, 0, pw, ph); // renkli arka plan: ekranı doldurur
  } else {
    const vw = el.videoWidth || el.naturalWidth || pw;
    const vh = el.videoHeight || el.naturalHeight || ph;
    const fit = Math.min(pw / vw, ph / vh);
    ctx.drawImage(el, (pw - vw * fit) / 2, (ph - vh * fit) / 2, vw * fit, vh * fit);
  }
  const started = performance.now();
  const image = ctx.getImageData(0, 0, pw, ph);
  VideoFX.apply(image.data, pw, ph, fx, { projectWidth: project.width, projectHeight: project.height, time: timeline.time });
  ctx.putImageData(image, 0, 0);
  const took = performance.now() - started;
  if (took > 22) fxPreviewScale = Math.max(0.5, fxPreviewScale * 0.85);
  else if (took < 9) fxPreviewScale = Math.min(1, fxPreviewScale * 1.05);
  canvas.hidden = false;
};
const drawVideoFx = () => FX_LAYERS.forEach(drawLayerFx);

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
      timeline.time = videoClip.start + (videoEl.currentTime - videoClip.in) / clipSpeed(videoClip);
    } else if (isRunning(audioEl)) {
      timeline.time = audioClip.start + (audioEl.currentTime - audioClip.in) / clipSpeed(audioClip);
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
  if (!document.querySelector('.tab-content[data-tab="subs"]').hidden) highlightCurrentSub();
  drawVideoFx();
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
    if (src.video2) src.video2.remove();
    if (src.audio) src.audio.remove();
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
    '<p class="empty">No media yet.<br>Click + IMPORT to add videos, music or photos.</p>';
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
