// Yazı/klip inspector'ı ve önizlemede yazıyı taşıma/boyutlandırma.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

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
  // altyazı seçiliyse: stilini hepsine uygulama butonu, karaokeyse vurgu rengi
  document.querySelector('#applySubStyle').hidden = !clip.subtitle;
  document.querySelector('#karaokeRow').hidden = !clip.karaoke;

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

// Yeni bir yazı klibi (varsayılan ayarlar + istenen değişiklikler). Altyazılar da bunu kullanır.
const newTextClip = (overrides = {}) => ({
  id: nextId++,
  type: 'text',
  text: 'hello world',
  font: 'Roboto Condensed',
  weight: '400',
  size: Math.round(project.height * 0.12),
  pixelate: 50,
  sharp: false,
  color: '#ffffff',
  outline: '#000000',
  outlineW: 0,
  ...EFFECT_DEFAULTS,
  x: 0.5,
  y: 0.8,
  start: 0,
  end: 3,
  ...overrides,
  sprite: null
});

const addText = () => {
  if (!isReady()) {
    setStatus('IMPORT A VIDEO FIRST', 'error');
    return;
  }

  const start = timeline.time;
  const clip = newTextClip({ start, end: start + 3 });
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
  if (prop === 'text' && clip.words) retimeWords(clip); // altyazı düzeltildi: kelime zamanlarını uydur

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
