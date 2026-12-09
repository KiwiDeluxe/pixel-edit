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
  const isVoice = clip.type === 'voice';
  const isAudio = clip.type === 'audio' || isVoice || clip.type === 'music';
  const isImage = src && src.kind === 'image';
  const still = src && src.color ? 'COLOR' : 'PHOTO';
  const kind = clip.type === 'overlay' ? `V2 ${isImage ? still : 'OVERLAY'}` : isImage ? still : clip.type.toUpperCase();
  panel.querySelector('#mediaTitle').textContent = isVoice ? 'AI VOICE CLIP' : `${kind} · ${src ? src.name : '?'}`;
  panel.querySelector('#mediaInfo').textContent = isVoice || isImage
    ? `Length ${(clip.end - clip.start).toFixed(1)}s`
    : `Length ${(clip.end - clip.start).toFixed(1)}s  ·  from ${clip.in.toFixed(1)}s of the ${clip.type === 'music' ? 'file' : 'video'}`;
  panel.querySelector('#audioControls').hidden = !isAudio;
  panel.querySelector('#videoHint').hidden = isAudio || isImage;
  // V1 videosu: sadece görüntüyü sil (ses kalsın) ya da ikisini birden
  panel.querySelector('#videoDelete').hidden = !(clip.type === 'video' && linkedPartner(clip));
  panel.querySelector('#voiceControls').hidden = !isVoice;
  // hız: video, V2 videosu ve videonun ses klipleri (fotoğraf, müzik, yapay zeka sesi hariç)
  panel.querySelector('#speedControls').hidden = isImage || !['video', 'audio', 'overlay'].includes(clip.type);
  panel.querySelectorAll('#speedButtons button').forEach((b) => b.classList.toggle('active', Number(b.dataset.speed) === clipSpeed(clip)));
  panel.querySelector('#videoFxControls').hidden = isAudio;
  panel.querySelector('#frameControls').hidden = isAudio;
  if (!isAudio) {
    fillFrameInspector(panel, clip);
    fillVideoFxInspector(panel, clip);
    return;
  }
  if (isVoice) {
    const s = clip.voiceSettings || {};
    panel.querySelector('#voiceSaid').textContent =
      `"${clip.voiceText || ''}"` + (s.voice ? `  ·  ${voiceName(s.voice)}${s.blendVoice && s.blend ? ' + ' + voiceName(s.blendVoice) : ''}` : '');
  }
  if (!isAudio) {
    return;
  }
  const props = audioProps(clip);
  panel.querySelectorAll('#audioControls [data-mprop]').forEach((input) => {
    const key = input.dataset.mprop;
    if (input.type === 'checkbox') {
      input.checked = !!props[key];
      return;
    }
    if (key === 'fadeIn' || key === 'fadeOut') input.max = Math.min(5, clip.end - clip.start).toFixed(1);
    input.value = props[key];
  });
  panel.querySelector('[data-mlabel="volume"]').textContent = props.volume + '%';
  panel.querySelector('[data-mlabel="fadeIn"]').textContent = props.fadeIn.toFixed(1) + 's';
  panel.querySelector('[data-mlabel="fadeOut"]').textContent = props.fadeOut.toFixed(1) + 's';
  panel.querySelector('[data-mlabel="crushAmount"]').textContent = props.crush ? props.crushAmount + '%' : 'OFF';
  panel.querySelector('[data-mlabel="crushBits"]').textContent = props.crushBits + ' bit';
  panel.querySelector('[data-mlabel="crushRate"]').textContent = (props.crushRate / 1000).toFixed(1) + ' kHz';
  panel.querySelector('[data-mlabel="crushMix"]').textContent = props.crushMix + '%';
  panel.querySelector('#crushControls').classList.toggle('disabled', !props.crush);
  panel.querySelectorAll('#crushPresets button').forEach((b) => {
    const preset = CRUSH_PRESETS[b.dataset.preset];
    b.classList.toggle('active', props.crush && ['crushBits', 'crushRate', 'crushMix'].every((k) => preset[k] === props[k]));
  });
};

/* --- KLİP HIZI --- */
const SPEEDS = [0.25, 0.5, 1, 1.5, 2, 4];

// Videonun ses klibi / sesin video klibi (aynı kaynak, aynı başlangıç ve kaynak anı)
const linkedPartner = (clip) => {
  const other = clip.type === 'video' ? 'audio' : clip.type === 'audio' ? 'video' : null;
  return other ? mediaClips.find((c) => c.type === other && c.sourceId === clip.sourceId &&
    Math.abs(c.start - clip.start) < 1e-6 && Math.abs(c.in - clip.in) < 1e-6) || null : null;
};

// Hızı değiştir: klip (ve eşi) uzar/kısalır, aynı kanallarda arkasındaki klipler kayar (boşluk/çakışma olmasın)
const setClipSpeed = (clip, speed) => {
  const old = clipSpeed(clip);
  if (Math.abs(speed - old) < 1e-6) return;
  const src = getSource(clip.sourceId);
  const len = clip.end - clip.start;
  const newLen = Math.max(MIN_CLIP_LEN, Math.min((len * old) / speed, (src.duration - clip.in) / speed));
  const group = [clip, linkedPartner(clip)].filter(Boolean);
  const tracks = group.map((c) => c.type);
  const delta = newLen - len;
  const oldEnd = clip.end;
  record(() => {
    mediaClips.forEach((c) => {
      if (!group.includes(c) && tracks.includes(c.type) && c.start >= oldEnd - 1e-6) {
        c.start += delta;
        c.end += delta;
      }
    });
    group.forEach((c) => {
      c.speed = speed;
      c.end = c.start + newLen;
      if (c.fadeIn) c.fadeIn = Math.min(c.fadeIn, newLen);
      if (c.fadeOut) c.fadeOut = Math.min(c.fadeOut, newLen);
    });
  });
  buildTracks();
  fillInspector();
  syncMedia(true);
  setStatus(`SPEED ${speed}x`);
  playSound('click');
};

/* --- KADRAJ (FRAME) --- */
const fillFrameInspector = (panel, clip) => {
  const f = frameProps(clip);
  panel.querySelectorAll('#frameControls [data-mprop]').forEach((input) => {
    input.value = f[input.dataset.mprop];
  });
  panel.querySelector('[data-mlabel="tZoom"]').textContent = Math.round(f.tZoom) + '%';
  panel.querySelector('[data-mlabel="tX"]').textContent = f.tX.toFixed(1) + '%';
  panel.querySelector('[data-mlabel="tY"]').textContent = f.tY.toFixed(1) + '%';
  panel.querySelector('[data-mlabel="tRot"]').textContent = Math.round(f.tRot) + '°';
  panel.querySelector('#layerSwap').textContent = clip.type === 'overlay' ? 'MOVE TO V1 (MAIN)' : 'MOVE TO V2 (OVERLAY)';
};

// FILL: kısa kenar ekranı dolduracak kadar büyüt (siyah bant kalmasın). Döndürülmüşse yan yatmış boyutlar.
const fillZoom = (clip) => {
  const src = getSource(clip.sourceId);
  const turned = Math.abs(Math.round(frameProps(clip).tRot / 90)) % 2 === 1;
  const w = turned ? src.height : src.width;
  const h = turned ? src.width : src.height;
  const contain = Math.min(project.width / w, project.height / h);
  const cover = Math.max(project.width / w, project.height / h);
  return Math.round((cover / contain) * 100 * 10) / 10;
};

const selectedVisual = () => mediaClips.find((c) => c.id === selectedId && VISUAL_TYPES.includes(c.type)) || null;

const setFrame = (values, message) => {
  const clip = selectedVisual();
  if (!clip) return;
  record(() => Object.assign(clip, values));
  fillInspector();
  syncMedia(true);
  setStatus(message);
  playSound('click');
};

// V1 <-> V2: hedef kanalda o aralık boşsa taşı (sesi A1'de kalır, senkron bozulmaz)
const swapLayer = () => {
  const clip = selectedVisual();
  if (!clip) return;
  const target = clip.type === 'overlay' ? 'video' : 'overlay';
  const busy = mediaClips.some((c) => c.type === target && c.start < clip.end - 1e-6 && c.end > clip.start + 1e-6);
  if (busy) {
    setStatus(`${target === 'overlay' ? 'V2' : 'V1'} IS NOT EMPTY THERE`, 'error');
    return;
  }
  record(() => {
    clip.type = target;
  });
  buildTracks();
  fillInspector();
  syncMedia(true);
  setStatus(target === 'overlay' ? 'MOVED TO V2 (OVERLAY)' : 'MOVED TO V1');
  playSound('move');
};

// Video klibiyle aynı anda başlayan, aynı kaynaktan gelen ses klibi (videonun kendi sesi)
const linkedAudioClip = (clip) =>
  mediaClips.find((c) => c.type === 'audio' && c.sourceId === clip.sourceId &&
    Math.abs(c.start - clip.start) < 1e-6 && Math.abs(c.in - clip.in) < 1e-6) || null;

const fillVideoFxInspector = (panel, clip) => {
  const props = videoFxProps(clip);
  panel.querySelectorAll('#videoFxControls [data-mprop]').forEach((input) => {
    input.value = props[input.dataset.mprop];
  });
  panel.querySelector('[data-mlabel="fxPixelate"]').textContent = props.fxPixelate ? props.fxPixelate + '%' : 'OFF';
  panel.querySelector('[data-mlabel="fxDither"]').textContent = props.fxDither + '%';
  panel.querySelector('[data-mlabel="fxCrt"]').textContent = props.fxCrt ? props.fxCrt + '%' : 'OFF';
  panel.querySelector('[data-mlabel="fxVhs"]').textContent = props.fxVhs ? props.fxVhs + '%' : 'OFF';
  panel.querySelector('[data-mprop="fxDither"]').disabled = props.fxPalette === 'none';
  panel.querySelector('[data-mlabel="transInDur"]').textContent = Number(props.transInDur).toFixed(1) + 's';
  panel.querySelector('[data-mlabel="transOutDur"]').textContent = Number(props.transOutDur).toFixed(1) + 's';
  panel.querySelector('[data-mprop="transInDur"]').disabled = props.transIn === 'none';
  panel.querySelector('[data-mprop="transOutDur"]').disabled = props.transOut === 'none';
  panel.querySelectorAll('#fxPresets button').forEach((b) => {
    const { label, ...preset } = VideoFX.PRESETS[b.dataset.preset];
    b.classList.toggle('active', Object.keys(preset).every((k) => preset[k] === props[k]));
  });
  const audio = linkedAudioClip(clip);
  panel.querySelector('#linkedSound').hidden = !audio;
  if (audio) {
    const a = audioProps(audio);
    panel.querySelector('#linkedSoundPixelate').value = a.crush ? a.crushAmount : 0;
    panel.querySelector('#linkedSoundLabel').textContent = a.crush ? a.crushAmount + '%' : 'OFF';
  }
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
    let value = clip[input.dataset.prop];
    if (input.type === 'checkbox') {
      input.checked = value;
      return;
    }
    if (value == null) value = input.type === 'range' ? 0 : ''; // eski projelerde olmayan ayar (ör. boxW)
    input.value = typeof value === 'number' && input.type === 'number' ? value.toFixed(1) : value;
  });
  document.querySelectorAll('[data-label]').forEach((label) => {
    const key = label.dataset.label;
    const value = clip[key];
    if (key === 'size') label.textContent = value + 'px';
    else if (key === 'boxW') label.textContent = value > 0 ? value + '%' : 'OFF';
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
  boxW: 90, // yazı kutusu: videonun %90'ı, uzun yazı alt satıra geçer (0 = kapalı)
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
  const key = input.dataset.mprop;
  const len = clip.end - clip.start;
  let value = input.type === 'checkbox' ? input.checked : input.tagName === 'SELECT' ? input.value : parseFloat(input.value);
  if (Number.isNaN(value)) {
    return;
  }
  if (key === 'fadeIn' || key === 'fadeOut') {
    value = clamp(value, 0, len); // fade klipten uzun olamaz
  }
  if (key === 'crushAmount') {
    Object.assign(clip, crushFromAmount(value)); // tek slider: bit + örnek hızı birlikte
  } else {
    // bit ya da örnek hızı oynanınca efekt kendiliğinden açılsın
    if (key.startsWith('crush') && key !== 'crush') clip.crush = true;
    clip[key] = value;
    if (key === 'crushBits') clip.crushAmount = amountFromBits(value);
    if (key === 'crush' && value && !audioProps(clip).crushAmount) clip.crushAmount = amountFromBits(audioProps(clip).crushBits);
  }
  if (key === 'crush' && value) playSound('theme');
  fillInspector();
  buildTracks();
  syncMedia();
  updateProjectState();
};

const NUMBER_PROPS = ['size', 'boxW', 'pixelate', 'outlineW', 'start', 'end', 'inDur', 'outDur', 'loopSpeed', 'loopStrength'];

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
    const side = Object.keys(frame.sides).find((key) => {
      const [cx, cy] = frame.sides[key];
      return Math.abs(mx - cx) <= reach && Math.abs(my - cy) <= reach * 1.6;
    });
    if (side) {
      return { clip: selected, side };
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
    overlay.style.cursor = !hit ? 'default' : hit.corner ? CORNER_CURSORS[hit.corner] : hit.side ? 'ew-resize' : 'move';
  });

  overlay.addEventListener('mousedown', (e) => {
    const video = getRes();
    const [mx, my] = toVideo(e);
    const hit = hitTestOverlay(mx, my);

    if (!hit) {
      // seçili video/fotoğraf klibi o an ekrandaysa: sürükleyince kadrajı kaydır (Move X / Y)
      const visual = selectedVisual();
      if (visual && timeline.time >= visual.start && timeline.time < visual.end) {
        e.preventDefault();
        const before = takeSnapshot();
        const start = frameProps(visual);
        const onPan = (moveEvent) => {
          const [x, y] = toVideo(moveEvent);
          visual.tX = clamp(start.tX + ((x - mx) / video.videoWidth) * 100, -100, 100);
          visual.tY = clamp(start.tY + ((y - my) / video.videoHeight) * 100, -100, 100);
          syncMedia(true);
          fillInspector();
        };
        const onPanUp = () => {
          document.removeEventListener('mousemove', onPan);
          document.removeEventListener('mouseup', onPanUp);
          pushHistory(before);
        };
        document.addEventListener('mousemove', onPan);
        document.addEventListener('mouseup', onPanUp);
        return;
      }
      selectClip(null);
      return;
    }
    e.preventDefault();
    const clip = hit.clip;
    selectClip(clip.id);
    const before = takeSnapshot(); // taşıma/boyutlandırma bitince geçmişe ekle

    let onMove;
    if (hit.side) {
      // KENARDAN GENİŞLİK: merkez sabit, kutu iki yana eşit açılır/kapanır, yazı alt satıra geçer
      const cx = clip.x * video.videoWidth;
      onMove = (moveEvent) => {
        const [x] = toVideo(moveEvent);
        clip.boxW = clamp(Math.round(((2 * Math.abs(x - cx)) / video.videoWidth) * 100), 5, 100);
        clip.sprite = null;
        fillInspector();
      };
    } else if (hit.corner) {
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

  document.querySelector('#deleteVideoOnly').addEventListener('click', () => deleteSelected());
  document.querySelector('#deleteVideoSound').addEventListener('click', () => deleteSelected({ withLinked: true }));

  // kadraj düğmeleri
  document.querySelector('#frameFit').addEventListener('click', () => setFrame({ ...FRAME_DEFAULTS, tRot: frameProps(selectedVisual() || {}).tRot }, 'FIT'));
  document.querySelector('#frameFill').addEventListener('click', () => {
    const clip = selectedVisual();
    if (clip) setFrame({ tZoom: fillZoom(clip), tX: 0, tY: 0 }, 'FILL: NO BLACK BARS');
  });
  document.querySelector('#framePip').addEventListener('click', () => setFrame({ tZoom: 35, tX: 30, tY: -28 }, 'PICTURE IN PICTURE'));
  document.querySelector('#frameRotate').addEventListener('click', () => {
    const clip = selectedVisual();
    if (clip) setFrame({ tRot: ((Math.round(frameProps(clip).tRot / 90) * 90 + 90 + 180) % 360) - 180 }, 'ROTATED');
  });
  document.querySelector('#layerSwap').addEventListener('click', swapLayer);

  // hız düğmeleri
  SPEEDS.forEach((speed) => {
    const button = document.createElement('button');
    button.dataset.speed = speed;
    button.textContent = `${speed}x`;
    button.addEventListener('click', () => {
      const clip = mediaClips.find((c) => c.id === selectedId);
      if (clip) setClipSpeed(clip, speed);
    });
    document.querySelector('#speedButtons').appendChild(button);
  });

  // 8-bit hazır ayar düğmeleri
  Object.entries(CRUSH_PRESETS).forEach(([key, preset]) => {
    const button = document.createElement('button');
    button.dataset.preset = key;
    button.textContent = preset.label;
    button.addEventListener('click', () => {
      const clip = mediaClips.find((c) => c.id === selectedId);
      if (!clip) return;
      record(() => {
        Object.assign(clip, {
          crush: true, crushAmount: amountFromBits(preset.crushBits),
          crushBits: preset.crushBits, crushRate: preset.crushRate, crushMix: preset.crushMix
        });
      });
      fillInspector();
      buildTracks();
      syncMedia();
      playSound('theme');
    });
    document.querySelector('#crushPresets').appendChild(button);
  });

  // geçiş listeleri
  document.querySelectorAll('[data-transitions]').forEach((select) => {
    Object.entries(VideoFX.TRANSITIONS).forEach(([value, label]) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      select.appendChild(option);
    });
  });

  // VIDEO FX: palet listesi, hazır görünümler, sıfırla
  const paletteSelect = document.querySelector('#fxPaletteSelect');
  [['none', 'NONE'], ...Object.entries(VideoFX.PALETTES).map(([k, p]) => [k, p.label])].forEach(([value, label]) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    paletteSelect.appendChild(option);
  });
  const setVideoFx = (values, sound) => {
    const clip = mediaClips.find((c) => c.id === selectedId && c.type === 'video');
    if (!clip) return;
    record(() => Object.assign(clip, values));
    fillInspector();
    buildTracks();
    playSound(sound);
  };
  Object.entries(VideoFX.PRESETS).forEach(([key, preset]) => {
    const button = document.createElement('button');
    button.dataset.preset = key;
    button.textContent = preset.label;
    button.addEventListener('click', () => {
      const { label, ...values } = preset;
      setVideoFx(values, 'theme');
    });
    document.querySelector('#fxPresets').appendChild(button);
  });
  document.querySelector('#fxReset').addEventListener('click', () => setVideoFx({ ...VideoFX.DEFAULTS }, 'click'));

  // video seçiliyken SOUND > Pixelate sound: videonun kendi ses klibini pikselleştirir
  const soundSlider = document.querySelector('#linkedSoundPixelate');
  soundSlider.addEventListener('input', () => {
    const clip = mediaClips.find((c) => c.id === selectedId && c.type === 'video');
    const audio = clip && linkedAudioClip(clip);
    if (!audio) return;
    if (!propBefore) propBefore = takeSnapshot();
    Object.assign(audio, crushFromAmount(Number(soundSlider.value)));
    fillInspector();
    buildTracks();
    syncMedia();
    updateProjectState();
  });
  soundSlider.addEventListener('change', () => {
    if (propBefore) {
      pushHistory(propBefore);
      propBefore = null;
    }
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
