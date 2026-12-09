// Proje kaydet / aç (.pxe), kaydedilmemiş değişiklik takibi.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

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
    // yapay zeka sesleri: sadece timeline'da kullanılanlar (kind: 'voice')
    sources: sources
      .filter((src) => !src.removed && (src.kind !== 'voice' || mediaClips.some((c) => c.sourceId === src.id)))
      .map(({ id, name, path, kind, color }) => ({ id, name, path, ...(kind ? { kind } : {}), ...(color ? { color } : {}) })),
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
  clearAutosave(); // kaydedildi: yedeğe gerek yok
  setStatus('SAVED: ' + projectPath.split('/').pop());
  playSound('save');
  const nameEl = document.querySelector('#projectName');
  const rect = nameEl.getBoundingClientRect();
  ringFx(rect.left + rect.width / 2, rect.top + rect.height / 2);
  animateEl(nameEl, 'pulse', 420);
  return true;
};

/* --- OTOMATİK KAYIT: kaydedilmemiş değişiklik varsa 30 sn'de bir uygulamanın kendi klasörüne yedek --- */
const AUTOSAVE_MS = 30000;
let lastAutosaveKey = '';

const autosaveNow = async () => {
  if (!window.pixelEdit || !isReady() || !isDirty()) return false;
  const key = takeSnapshot().key + project.width + 'x' + project.height;
  if (key === lastAutosaveKey) return false; // son yedekten beri değişiklik yok
  if (sources.some((src) => !src.removed && !src.path)) return false;
  await window.pixelEdit.writeAutosave(buildProjectData(), { projectPath });
  lastAutosaveKey = key;
  return true;
};

const clearAutosave = () => {
  lastAutosaveKey = '';
  if (window.pixelEdit) window.pixelEdit.clearAutosave();
};

// filePath verilirse (son projeler listesinden) direkt onu aç, yoksa dosya seçme penceresi.
// recover: true -> çökmeden kalan otomatik kaydı aç (kaydedilmemiş olarak)
const openProject = async (filePath, { recover = false } = {}) => {
  if (isDirty() && !confirm('You have unsaved changes. Open another project and lose them?')) {
    return;
  }
  const result = recover ? await window.pixelEdit.openAutosave() : await window.pixelEdit.openProject(filePath);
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

  // silinmiş yapay zeka sesleri: klipleriyle birlikte atlanır (sorulmaz, yeniden üretilebilir)
  const lostVoices = result.sources.filter((src) => src.kind === 'voice' && !src.path);
  if (lostVoices.length) {
    const lost = new Set(lostVoices.map((src) => src.id));
    result.sources = result.sources.filter((src) => !lost.has(src.id));
    data.mediaClips = data.mediaClips.filter((clip) => !lost.has(clip.sourceId));
  }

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
    if (src.kind !== 'voice') createMediaItem(src); // yapay zeka sesleri medya listesinde görünmez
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
  if (recover) {
    // kurtarılan iş: asıl proje dosyası (varsa) ama "kaydedilmemiş" olarak, kaydedince yedek silinir
    projectPath = result.recoveredPath || '';
    savedKey = '';
    updateProjectState();
    setStatus('RECOVERED UNSAVED WORK - SAVE IT WITH CMD+S');
    playSound('open');
    return;
  }
  clearAutosave(); // başka proje açıldı: eski yedek artık gereksiz
  setStatus('OPENED: ' + projectPath.split('/').pop());
  playSound('open');
};

// Yeni, boş proje (kaydedilmemiş iş varsa sor)
const newProject = () => {
  if (isDirty() && !confirm('You have unsaved changes. Start a new project and lose them?')) {
    return false;
  }
  clearProject();
  clearAutosave();
  setStatus('NEW PROJECT');
  return true;
};

const initProject = () => {
  if (!window.pixelEdit) {
    return;
  }
  setInterval(autosaveNow, AUTOSAVE_MS);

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
