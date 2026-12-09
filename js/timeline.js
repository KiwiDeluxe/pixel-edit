// Timeline: cetvel, klipler, klip içi kareler/dalga, sürükleme, kesme, snap, zoom.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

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
  if (extraClass) el.classList.add(...extraClass.split(' ')); // birden fazla sınıf olabilir
  el.classList.toggle('selected', clip.id === selectedId);
  el.style.left = clip.start * timeline.pps + 'px';
  el.style.width = (clip.end - clip.start) * timeline.pps + 'px';
  el.innerHTML = '<span class="clip-label"></span><div class="clip-handle clip-handle-left"></div><div class="clip-handle clip-handle-right"></div>';
  el.querySelector('.clip-label').textContent = label || ' ';

  // klibe tıklamak timeline'da "zıplama" yapmasın
  el.addEventListener('click', (e) => e.stopPropagation());
  el.addEventListener('mousedown', (e) => onClipMouseDown(e, clip));
  // kenara yaklaşınca ↔ imleci ve tutamaç yanar: uzatılabileceği belli olsun
  el.addEventListener('mousemove', (e) => {
    if (e.buttons || timeline.tool !== 'select') return;
    const edge = edgeAt(el, e.clientX);
    el.style.cursor = edge ? 'ew-resize' : '';
    el.classList.toggle('edge-left', edge === 'left');
    el.classList.toggle('edge-right', edge === 'right');
  });
  el.addEventListener('mouseleave', () => {
    el.classList.remove('edge-left', 'edge-right');
    el.style.cursor = '';
  });
  return el;
};

/* --- KLİP İÇİ GÖRSELLER: video karesi şeridi ve ses dalgası --- */

/* --- KANAL YÜKSEKLİKLERİ (etiketin alt kenarından sürüklenir, çift tık = varsayılan) --- */
// text/voice şeritli kanallar: değer ŞERİT başına; video/audio: kanalın kendisi
const TRACK_DEFAULTS = { text: 24, overlay: 40, video: 48, audio: 48, voice: 36, music: 36 };
const TRACK_LIMITS = { text: [16, 64], overlay: [28, 160], video: [28, 160], audio: [28, 160], voice: [22, 90], music: [22, 90] };
let trackHeights = { ...TRACK_DEFAULTS };
try {
  trackHeights = { ...TRACK_DEFAULTS, ...JSON.parse(localStorage.getItem('pixelEditTrackHeights') || '{}') };
} catch (error) {
  // bozuk ayar: varsayılanlar
}
const laneCounts = { text: 1, voice: 1, music: 1 }; // son çizimdeki şerit sayıları (sürüklerken lazım)

// Klibin içindeki görselin yüksekliği: kanal - üst/alt boşluk (6+6) - kenarlıklar (3+3)
const canvasHeightFor = (type) =>
  AUDIO_KINDS.includes(type) ? Math.max(8, trackHeights[type] - 10) : Math.max(10, trackHeights[type] - 18);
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
    const time = clip.in + ((xCss + tileCss / 2) / timeline.pps) * clipSpeed(clip); // bu karenin videodaki anı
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
    const t0 = clip.in + ((x * cssPerPx) / timeline.pps) * clipSpeed(clip);
    const t1 = clip.in + (((x + 1) * cssPerPx) / timeline.pps) * clipSpeed(clip);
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
  const height = canvasHeightFor(clip.type);
  const key = [clip.id, clip.type, height, timeline.pps.toFixed(3), clip.in, clip.end - clip.start,
    props.volume, props.fadeIn, props.fadeOut, !!src.thumbs, !!src.peaks].join('|');
  if (clipCanvasCache.has(key)) {
    return clipCanvasCache.get(key);
  }
  const canvas = document.createElement('canvas');
  canvas.classList.add('clip-canvas');
  canvas.width = Math.min(MAX_CANVAS_W, Math.ceil(cssW));
  canvas.height = height;
  if (VISUAL_TYPES.includes(clip.type)) drawThumbStrip(canvas, clip, src, cssW);
  else drawWaveform(canvas, clip, src, cssW);
  if (clipCanvasCache.size > 300) clipCanvasCache.clear();
  clipCanvasCache.set(key, canvas);
  return canvas;
};

// alçak kanalda yazılar küçülsün ki taşmasın
const isSmallTrack = (type) => (type === 'text' || AUDIO_KINDS.includes(type) ? trackHeights[type] < 22 : trackHeights[type] < 36);

const buildMediaTrack = (type) => {
  const track = document.querySelector(`#${type}Track`);
  track.innerHTML = '';
  const h = trackHeights[type] + 'px';
  track.style.height = h;
  document.querySelector(`#${type}Label`).style.height = h;
  mediaClips
    .filter((clip) => clip.type === type)
    .forEach((clip) => {
      const src = getSource(clip.sourceId) || {};
      const name = src.name || '?';
      const volume = audioProps(clip).volume;
      const noAudio = type === 'audio' && src.peaks && !src.peaks.hasAudio;
      const speed = clipSpeed(clip) !== 1 ? `  ${clipSpeed(clip)}x` : '';
      let label = VISUAL_TYPES.includes(type) ? name + speed : `AUDIO · ${name}${speed}${volume !== 100 ? `  ${volume}%` : ''}`;
      if (noAudio) label = `NO AUDIO · ${name}`;
      const el = makeClipEl(clip, label, type === 'audio' ? 'clip-audio' : type === 'overlay' ? 'clip-overlay' : null);
      if (isSmallTrack(type)) el.classList.add('clip-small');
      // efektli klipler köşede piksel işaretiyle (video FX ya da 8-bit ses)
      const marked = VISUAL_TYPES.includes(type) ? VideoFX.isActive(videoFxProps(clip)) : audioProps(clip).crush;
      el.classList.toggle('clip-crushed', !!marked);
      el.classList.toggle('no-audio', !!noAudio);

      // kareler / dalga hazırsa klibin içine çiz
      const ready = VISUAL_TYPES.includes(type) ? src.thumbs && src.thumbs.images.length : src.peaks && src.peaks.hasAudio;
      if (ready) {
        el.classList.add('has-canvas');
        el.prepend(getClipCanvas(clip, src));
      }
      track.appendChild(el);
    });
};

// Yeni bir videonun dalga formunu ve karelerini arka planda çıkar (hazır oldukça timeline güncellenir)
const analyzeSource = async (src) => {
  if (src.kind === 'image') {
    // fotoğraf: timeline şeridinde kendisi (ses dalgası yok)
    src.thumbs = { interval: 1e9, images: [await createImageBitmap(src.video)] };
    buildTracks();
    return;
  }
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
  if (src.kind !== undefined) return; // ses ya da fotoğraf: video karesi çıkarılmaz

  const thumbs = await window.pixelEdit.getThumbnails(src.path, src.duration);
  const images = await Promise.all(
    thumbs.frames.map((bytes) => createImageBitmap(new Blob([bytes], { type: 'image/jpeg' })))
  );
  src.thumbs = { interval: thumbs.interval, images };
  buildTracks();
};

// Aynı anda duran klipler üst üste binmesin diye her klibe bir "şerit" ver:
// klip, kendinden önce biten ilk şeride yerleşir, yoksa yeni şerit açılır.
const assignLanes = (clips) => {
  const laneEnds = [];
  const lanes = new Map();
  [...clips].sort((a, b) => a.start - b.start).forEach((clip) => {
    let lane = laneEnds.findIndex((end) => end <= clip.start);
    if (lane === -1) {
      lane = laneEnds.length;
    }
    laneEnds[lane] = clip.end;
    lanes.set(clip.id, lane);
  });
  return { lanes, count: Math.max(1, laneEnds.length) };
};

// Şeritli kanalın yüksekliği: şerit başına laneH px; kanal ve soldaki etiketi birlikte büyüsün
const sizeLanedTrack = (track, label, count, minH, laneH) => {
  const trackH = Math.max(minH, count * laneH) + 'px';
  track.style.height = trackH;
  label.style.height = trackH;
};

const placeInLane = (el, lane, count) => {
  const laneH = 100 / count;
  el.style.top = `calc(${lane * laneH}% + 3px)`;
  el.style.height = `calc(${laneH}% - 6px)`;
};

const buildTextTrack = () => {
  const track = document.querySelector('#textTrack');
  track.innerHTML = '';
  const { lanes, count } = assignLanes(textClips);
  laneCounts.text = count;
  sizeLanedTrack(track, document.querySelector('#textLabel'), count, trackHeights.text * 2, trackHeights.text);

  textClips.forEach((clip) => {
    const el = makeClipEl(clip, clip.text.split('\n')[0], clip.subtitle ? 'clip-text clip-sub' : 'clip-text');
    if (isSmallTrack('text')) el.classList.add('clip-small');
    placeInLane(el, lanes.get(clip.id), count);
    track.appendChild(el);
  });
  // SUBS sekmesi açıksa listeyi güncel tut
  if (!document.querySelector('.tab-content[data-tab="subs"]').hidden) refreshSubsList();
};

// A2 VOICE (yapay zeka sesleri) ve A3 MUSIC (ses dosyaları): yazılar gibi üst üste gelebilir (şeritler), içlerinde ses dalgası
const buildFreeAudioTrack = (type) => {
  const track = document.querySelector(`#${type}Track`);
  track.innerHTML = '';
  const clips = mediaClips.filter((clip) => clip.type === type);
  const { lanes, count } = assignLanes(clips);
  laneCounts[type] = count;
  sizeLanedTrack(track, document.querySelector(`#${type}Label`), count, trackHeights[type] + 4, trackHeights[type]);

  clips.forEach((clip) => {
    const src = getSource(clip.sourceId) || {};
    const { volume, crush } = audioProps(clip);
    const name = type === 'voice' ? clip.voiceText || src.name || '' : src.name || '';
    const label = `${crush ? '8-BIT ' : ''}${type === 'voice' ? 'VOICE' : 'MUSIC'} · ${name.split('\n')[0]}` +
      (volume !== 100 ? `  ${volume}%` : '');
    const el = makeClipEl(clip, label, `clip-${type}${crush ? ' clip-crushed' : ''}`);
    if (isSmallTrack(type)) el.classList.add('clip-small');
    placeInLane(el, lanes.get(clip.id), count);
    if (src.peaks && src.peaks.hasAudio) {
      el.classList.add('has-canvas');
      el.prepend(getClipCanvas(clip, src));
    }
    track.appendChild(el);
  });
};

const buildTracks = () => {
  if (!isReady()) {
    // proje yok: timeline'ı boşalt
    ['#textTrack', '#overlayTrack', '#videoTrack', '#audioTrack', '#voiceTrack', '#musicTrack', '#ruler'].forEach((sel) => {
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
  buildMediaTrack('overlay');
  buildMediaTrack('video');
  buildMediaTrack('audio');
  buildFreeAudioTrack('voice');
  buildFreeAudioTrack('music');
};

const selectClip = (id, { keepTab = false } = {}) => {
  selectedId = id;
  if (getSelected() && !keepTab) {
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
    splitWords(clip, right, t); // altyazıysa kelimeler doğru parçaya gitsin
    textClips.push(right);
  } else {
    // sağ parça, kaynağın da ileri bir noktasından başlar
    right.in = clip.in + (t - clip.start) * clipSpeed(clip);
    if (clip.type === 'audio' || AUDIO_KINDS.includes(clip.type)) {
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

/* --- KOPYALA / YAPIŞTIR / ÇOĞALT --- */
let clipboard = null; // kopyalanan klibin kopyası

// Klibin bağımsız bir kopyası (yazının önbellek resmi hariç)
const cloneClip = (clip) => {
  const { sprite, ...data } = clip;
  return JSON.parse(JSON.stringify(data));
};

// Kopyayı "start" anına koy. Video/ses kanalında yer açılır (üst üste binmesin), yazı ve sesler şerit açar.
const placeCopy = (source, start) => {
  const len = source.end - source.start;
  const copy = { ...cloneClip(source), id: nextId++, start, end: start + len };
  if (copy.type === 'text') {
    copy.sprite = null;
    textClips.push(copy);
  } else {
    if (['video', 'audio', 'overlay'].includes(copy.type)) makeRoom(copy.type, start, len);
    if (copy.type === 'voice') copy.textId = null; // kopya artık bir yazıya bağlı değil
    mediaClips.push(copy);
  }
  return copy;
};

const afterPlace = (copy, message) => {
  selectedId = copy.id;
  markLanded([copy.id]);
  buildTracks();
  fillInspector();
  syncMedia(true);
  setStatus(message);
  playSound('add');
};

const copySelected = () => {
  const clip = findClip(selectedId);
  if (!clip) {
    setStatus('SELECT A CLIP TO COPY', 'error');
    return false;
  }
  clipboard = cloneClip(clip);
  setStatus('COPIED');
  playSound('click');
  return true;
};

// Yapıştır: playhead'in olduğu yere
const pasteClip = () => {
  if (!clipboard || !isReady()) {
    setStatus('NOTHING TO PASTE', 'error');
    return null;
  }
  let copy = null;
  record(() => {
    copy = placeCopy(clipboard, timeline.time);
  });
  afterPlace(copy, 'PASTED');
  return copy;
};

// Çoğalt: kopya, klibin hemen arkasına
const duplicateSelected = () => {
  const clip = findClip(selectedId);
  if (!clip) {
    setStatus('SELECT A CLIP TO DUPLICATE', 'error');
    return null;
  }
  let copy = null;
  record(() => {
    copy = placeCopy(clip, clip.end);
  });
  afterPlace(copy, 'DUPLICATED');
  return copy;
};

/* --- RIPPLE: silinen ana klibin (V1/A1) boşluğunu arkadaki her şeyi kaydırarak kapat --- */
const MAIN_TYPES = ['video', 'audio'];
const allClips = () => [...mediaClips, ...textClips];

// [start, end) aralığını kapat: bu aralıktan SONRA başlayan her şey (her kanalda) sola kayar
const closeRange = (start, end) => {
  const len = end - start;
  if (len <= 1e-6) return;
  allClips().forEach((c) => {
    if (c.start >= end - 1e-6) {
      c.start -= len;
      c.end -= len;
    }
  });
};

// V1 + A1'in kapladığı yerler arasındaki boşluklar (baştan itibaren)
const mainGaps = () => {
  const spans = mediaClips.filter((c) => MAIN_TYPES.includes(c.type)).map((c) => [c.start, c.end]).sort((a, b) => a[0] - b[0]);
  const gaps = [];
  let cursor = 0;
  spans.forEach(([a, b]) => {
    if (a > cursor + 1e-6) gaps.push([cursor, a]);
    cursor = Math.max(cursor, b);
  });
  return gaps;
};

// EDIT > Close Gaps: V1/A1'deki bütün boşlukları kapat (sondan başa, her şey birlikte kayar: senkron bozulmaz)
const closeGaps = () => {
  const gaps = mainGaps();
  if (!gaps.length) {
    setStatus('NO GAPS TO CLOSE');
    return 0;
  }
  record(() => {
    gaps.reverse().forEach(([a, b]) => closeRange(a, b));
  });
  buildTracks();
  if (timeline.fit) fitZoom();
  syncMedia(true);
  setStatus(`CLOSED ${gaps.length} GAP(S)`);
  playSound('move');
  return gaps.length;
};

const setRipple = (on) => {
  timeline.ripple = on;
  document.querySelector('#rippleBtn').classList.toggle('active', on);
  localStorage.setItem('pixelEditRipple', on ? '1' : '0');
};

/*
  SİLME:
  - Delete / Backspace: SADECE seçili klip. Videoyu silersen sesi A1'de kalır (ya da tersi).
  - Shift + Delete (withLinked): video ile sesi birlikte.
  RIPPLE açıksa: silinen aralık V1 ve A1'de tamamen boşaldıysa arkadaki her şey sola kayar (boşluk kapanır).
*/
const deleteSelected = ({ withLinked = false } = {}) => {
  const clip = findClip(selectedId);
  if (!clip) {
    return;
  }
  const shape = clipShape(clip);
  const ripple = timeline.ripple && MAIN_TYPES.includes(clip.type);
  const partner = withLinked && MAIN_TYPES.includes(clip.type) ? linkedPartner(clip) : null;
  const keptSound = clip.type === 'video' && !partner && !!linkedPartner(clip);
  const gone = [clip, partner].filter(Boolean);
  const partnerShape = partner && clipShape(partner);
  record(() => {
    textClips = textClips.filter((c) => c !== clip);
    mediaClips = mediaClips.filter((c) => !gone.includes(c));
    selectedId = null;
    if (ripple) {
      const start = Math.min(...gone.map((c) => c.start));
      const end = Math.max(...gone.map((c) => c.end));
      // o aralıkta V1/A1'de başka klip kaldıysa kaydırma (üst üste binerdi)
      const busy = mediaClips.some((c) => MAIN_TYPES.includes(c.type) && c.start < end - 1e-6 && c.end > start + 1e-6);
      if (!busy) closeRange(start, end);
    }
  });
  if (partnerShape) shatterFx(partnerShape.rect, partnerShape.color);
  fillInspector();
  buildTracks();
  syncMedia(true);
  setStatus(clip.type === 'text' ? 'TEXT DELETED'
    : partner ? 'VIDEO + SOUND DELETED'
      : keptSound
        ? 'VIDEO DELETED - ITS SOUND STAYS ON A1 (SHIFT+DELETE REMOVES BOTH)'
        : clip.type.toUpperCase() + ' CLIP DELETED');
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

/* --- KENAR YAKALAMA: klibin iki ucunun yakını (ekranda 10px) uzatma/kısaltma bölgesi --- */
const EDGE_PX = 10;
const edgeAt = (el, clientX) => {
  const r = el.getBoundingClientRect();
  // çok dar klipte ortası taşımaya kalsın: kenar bölgesi en fazla klibin üçte biri
  const edge = Math.min(EDGE_PX, r.width / 3);
  if (clientX - r.left <= edge) return 'left';
  if (r.right - clientX <= edge) return 'right';
  return null;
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

  // kenarın EDGE_PX yakınına basmak da uzatma/kısaltma sayılır (ince tutamacı tam tutturmak zor).
  // ÖNCE ölç: seçim timeline'ı yeniden çizer, eski eleman ekrandan kalkar
  const edge = edgeAt(e.currentTarget, e.clientX);
  selectClip(clip.id);

  let mode = edge || 'move';
  if (e.target.classList.contains('clip-handle-left')) mode = 'left';
  if (e.target.classList.contains('clip-handle-right')) mode = 'right';

  const isMedia = clip.type !== 'text';
  const sourceDuration = isMedia ? getSource(clip.sourceId).duration : 0;

  // Kısaltıp uzatırken video/ses klipleri komşusunun içine giremez
  let minStart = 0;
  let maxEnd = Infinity;
  // (yapay zeka sesleri hariç: onlar yazılar gibi üst üste gelebilir)
  if (isMedia && !AUDIO_KINDS.includes(clip.type)) {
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
  // yazıyı kaydırınca onu okuyan yapay zeka sesleri de beraber kayar (senkron kalsın)
  const linked = clip.type === 'text'
    ? mediaClips.filter((c) => c.type === 'voice' && c.textId === clip.id).map((c) => ({ c, start: c.start, end: c.end }))
    : [];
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
      const shift = Math.max(clip.start - orig.start, -Math.min(...linked.map((l) => l.start), Infinity));
      linked.forEach((l) => {
        l.c.start = l.start + shift;
        l.c.end = l.end + shift;
      });
    } else if (mode === 'left') {
      let raw = orig.start + dt;
      const snap = findSnap([raw], clip);
      if (snap) {
        raw += snap.delta;
        snapAt = snap.at;
      }
      let start = clamp(raw, minStart, orig.end - MIN_CLIP_LEN);
      if (isMedia) {
        // kaynağın başından öncesi yok (hızlı klipte kaynak saniyesi = timeline saniyesi x hız)
        const speed = clipSpeed(clip);
        start = Math.max(start, orig.start - orig.in / speed);
        clip.in = orig.in + (start - orig.start) * speed;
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
        end = Math.min(end, orig.start + (sourceDuration - orig.in) / clipSpeed(clip));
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
    if (mode === 'move' && isMedia && !AUDIO_KINDS.includes(clip.type)) {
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

  // en uzak: timeline'ın 6 katı (en az 1 dakika) ekrana sığar -> kısa projede de sona boşluk bırakıp rahat çalışılır
  const minPps = area.clientWidth / Math.max(60, timeline.duration * 6);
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

const setTrackHeight = (type, value) => {
  const [min, max] = TRACK_LIMITS[type];
  trackHeights[type] = Math.round(clamp(value, min, max));
  localStorage.setItem('pixelEditTrackHeights', JSON.stringify(trackHeights));
  buildTracks();
};

// Her kanal etiketinin altına bir tutamaç: sürükleyince kanal uzar/kısalır
const initTrackResize = () => {
  document.querySelectorAll('.track-label[data-track]').forEach((label) => {
    const type = label.dataset.track;
    const handle = document.createElement('div');
    handle.classList.add('track-resizer');
    handle.title = 'Drag to resize this track (double-click resets)';
    label.appendChild(handle);
    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const startY = e.clientY;
      const start = trackHeights[type];
      // şeritli kanalda fare kadar büyüsün: toplam boy / şerit sayısı
      const lanes = laneCounts[type] || 1;
      document.body.classList.add('row-resizing');
      const onMove = (ev) => setTrackHeight(type, start + (ev.clientY - startY) / lanes);
      const onUp = () => {
        document.body.classList.remove('row-resizing');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
    handle.addEventListener('dblclick', () => {
      setTrackHeight(type, TRACK_DEFAULTS[type]);
      playSound('click');
    });
  });
};

const initTimeline = () => {
  initTrackResize();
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

  document.querySelector('#rippleBtn').addEventListener('click', () => {
    setRipple(!timeline.ripple);
    setStatus(timeline.ripple ? 'RIPPLE ON: DELETING CLOSES THE GAP' : 'RIPPLE OFF');
    playSound('click');
  });
  setRipple(localStorage.getItem('pixelEditRipple') !== '0'); // varsayılan: açık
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
    showInsertMarker(document.querySelector('#overlayTrack'), null);
  };

  trackArea.addEventListener('dragover', (e) => {
    if (!isReady() || !e.dataTransfer.types.includes(MEDIA_TYPE)) {
      return;
    }
    e.preventDefault(); // bırakmaya izin ver
    e.dataTransfer.dropEffect = 'copy';
    trackArea.classList.add('drop-hover');
    const v2 = document.querySelector('#overlayTrack');
    const r = v2.getBoundingClientRect();
    const onV2 = e.clientY >= r.top && e.clientY <= r.bottom;
    showInsertMarker(document.querySelector('#videoTrack'), onV2 ? null : { time: dropPoint(e.clientX) });
    showInsertMarker(v2, onV2 ? { time: Math.max(0, xToTime(e.clientX)) } : null);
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
    // V2 satırına bırakılan video/fotoğraf: üst katmana (sessiz görüntü), bırakılan ana
    const v2 = document.querySelector('#overlayTrack').getBoundingClientRect();
    if (src.kind !== 'music' && e.clientY >= v2.top && e.clientY <= v2.bottom) {
      insertSourceAt(src, Math.max(0, xToTime(e.clientX)), { layer: 'overlay' });
      if (timeline.fit) fitZoom();
      return;
    }
    // müzik: bırakılan ana (A3 MUSIC); video/fotoğraf: V1'de araya girer
    insertSourceAt(src, src.kind === 'music' ? Math.max(0, xToTime(e.clientX)) : dropPoint(e.clientX));
    if (timeline.fit) fitZoom();
  });

  document.addEventListener('keydown', (e) => {
    if (isTyping(e.target) || isModalOpen() || e.metaKey || e.ctrlKey) {
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected({ withLinked: e.shiftKey }); // Shift: sesiyle birlikte
    if (e.key === 'v' || e.key === 'V') setTool('select');
    if (e.key === 'c' || e.key === 'C') setTool('cut');
    if (e.key === 's' || e.key === 'S') splitAtPlayhead();
    if (e.key === 'n' || e.key === 'N') setSnap(!timeline.snap);
    if (e.key === 'r' || e.key === 'R') document.querySelector('#rippleBtn').click();
    if (e.key === '=' || e.key === '+') zoomBy(1.5);
    if (e.key === '-') zoomBy(1 / 1.5);
    if (e.key === '0') fitZoom();
    // playhead: ok = bir kare (Shift = 1 saniye), Home / End = başa / sona
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const step = e.shiftKey ? 1 : 1 / 30;
      setTime(timeline.time + (e.key === 'ArrowLeft' ? -step : step));
    }
    if (e.key === 'Home') setTime(0);
    if (e.key === 'End') setTime(timeline.duration);
  });

  // Cmd + C / V / D: klip kopyala / yapıştır / çoğalt (yazı kutusundayken normal kopyala-yapıştır)
  document.addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.shiftKey || isTyping(e.target) || isModalOpen()) {
      return;
    }
    const key = e.key.toLowerCase();
    if (key === 'c' && findClip(selectedId)) {
      e.preventDefault();
      copySelected();
    } else if (key === 'v' && clipboard) {
      e.preventDefault();
      pasteClip();
    } else if (key === 'd') {
      e.preventDefault();
      duplicateSelected();
    }
  });
};
