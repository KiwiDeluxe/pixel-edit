// Geri al / ileri al (Undo / Redo): her düzenlemeden önce timeline'ın "fotoğrafı".
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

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
  refreshSubsList();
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
