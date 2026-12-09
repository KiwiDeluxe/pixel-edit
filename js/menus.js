// Menüler (FILE/EDIT/VIEW/HELP), yardım penceresi, proje boyutu menüsü.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

/* --- MENÜLER (FILE, proje boyutu ve diğerleri) --- */

/*
  data-menu="menuId" olan bir butona tıklayınca o id'li .dropdown açılır.
  Menü maddeleri data-action (ve istersen data-value) taşır; tıklanınca MENU_ACTIONS'taki fonksiyon çalışır.
*/
const MENU_ACTIONS = {
  recent: () => showStartScreen(),
  new: () => newProject(),
  open: () => openProject(),
  save: () => saveProject(false),
  saveas: () => saveProject(true),
  export: () => startExport(),
  size: (value) => changeResolution(value),
  // EDIT
  undo: () => undo(),
  redo: () => redo(),
  split: () => splitAtPlayhead(),
  subs: () => openSubsDialog(),
  voice: () => openVoiceDialog(),
  copy: () => copySelected(),
  paste: () => pasteClip(),
  duplicate: () => duplicateSelected(),
  delete: () => deleteSelected(),
  deleteLinked: () => deleteSelected({ withLinked: true }),
  closeGaps: () => closeGaps(),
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
    menu.querySelector('[data-action="deleteLinked"]').disabled = !mediaClips.some((c) => c.id === selectedId && MAIN_TYPES.includes(c.type));
    menu.querySelector('[data-action="copy"]').disabled = !findClip(selectedId);
    menu.querySelector('[data-action="duplicate"]').disabled = !findClip(selectedId);
    menu.querySelector('[data-action="paste"]').disabled = !clipboard || !isReady();
    menu.querySelector('[data-action="split"]').disabled = !isReady();
    menu.querySelector('[data-action="snap"] b').textContent = `Snap: ${timeline.snap ? 'ON' : 'OFF'}`;
    menu.querySelectorAll('[data-action="tool"]').forEach((item) => {
      item.classList.toggle('current', item.dataset.value === timeline.tool);
    });
  }
};

/* --- HELP penceresi: kısayollar / hakkında --- */

const SHORTCUTS = [
  ['PLAYBACK', [['Space', 'Play / pause'], ['Left / Right', 'One frame back / forward'], ['Shift + Left / Right', 'One second back / forward'], ['Home / End', 'Go to start / end']]],
  ['EDIT', [
    ['Cmd + Z', 'Undo'], ['Shift + Cmd + Z', 'Redo'], ['S', 'Split at playhead'],
    ['Cmd + C / Cmd + V', 'Copy clip / paste at playhead'], ['Cmd + D', 'Duplicate clip'],
    ['Delete', 'Delete selected clip (deleting a video keeps its sound)'], ['Shift + Delete', 'Delete a video together with its sound'], ['V', 'Select tool'], ['C', 'Cut tool'], ['N', 'Snap on / off'], ['R', 'Ripple on / off (delete closes the gap)']
  ]],
  ['TIMELINE', [
    ['=  /  -', 'Zoom in / out'], ['0', 'Fit timeline'], ['Pinch or Cmd + scroll', 'Zoom at the mouse'],
    ['Drag a video from MEDIA', 'Add it to the timeline'], ['Drag the bottom of a track name', 'Track height (double-click resets)']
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
      <div class="about-logo"><img class="logo-icon" src="assets/logo.png" alt=""><span>PIXEL EDIT</span></div>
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
