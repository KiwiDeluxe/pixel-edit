const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { exportVideo, cancelExport, getExportFps } = require('./exporter');
const mediaAnalysis = require('./media-analysis');
const subtitles = require('./subtitles');
const voice = require('./voice');
const { colorImage } = require('./color-image');
const colorsDir = () => path.join(app.getPath('userData'), 'colors');

const pencereAc = () => {
  const pencere = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      // arayüz ile bilgisayar arasındaki köprü
      preload: path.join(__dirname, 'preload.js')
    }
  });

  pencere.loadFile('index.html');

  // Kaydedilmemiş değişiklik varken pencere kapanmaya çalışırsa sor
  pencere.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(pencere, {
      type: 'warning',
      buttons: ['Quit Without Saving', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      message: 'You have unsaved changes.',
      detail: 'If you quit now, your changes will be lost.'
    });
    if (choice === 0) {
      event.preventDefault(); // "yine de kapat"
    }
  });
};

/* ---------- PROJECT (kaydet / aç) ---------- */

const PROJECT_FILTER = [{ name: 'Pixel Edit Project', extensions: ['pxe'] }];

/* --- Son projeler: kullanıcının uygulama klasöründe küçük bir JSON dosyasında tutuluyor --- */

const RECENT_LIMIT = 12;
const recentFile = () => path.join(app.getPath('userData'), 'recent-projects.json');

const readRecent = () => {
  try {
    return JSON.parse(fs.readFileSync(recentFile(), 'utf8'));
  } catch (error) {
    return []; // dosya yoksa ya da bozuksa boş liste
  }
};

const writeRecent = (list) => {
  fs.writeFileSync(recentFile(), JSON.stringify(list.slice(0, RECENT_LIMIT), null, 2));
};

// Projeyi listenin en üstüne koy (zaten varsa eski kaydını sil)
const addRecent = (filePath, project) => {
  const list = readRecent().filter((item) => item.path !== filePath);
  list.unshift({
    path: filePath,
    name: path.basename(filePath, '.pxe'),
    video: (project.sources || []).map((source) => source.name).join(', '),
    openedAt: new Date().toISOString()
  });
  writeRecent(list);
};

ipcMain.handle('recent:list', () =>
  readRecent().map((item) => ({ ...item, exists: fs.existsSync(item.path) }))
);

ipcMain.handle('recent:remove', (event, filePath) => {
  writeRecent(readRecent().filter((item) => item.path !== filePath));
});

// Projeyi kaydet. filePath yoksa (ilk kayıt / Save As) "farklı kaydet" penceresi açılır.
ipcMain.handle('project:save', async (event, { filePath, defaultName, project }) => {
  let target = filePath;
  if (!target) {
    const window = BrowserWindow.fromWebContents(event.sender);
    const result = await dialog.showSaveDialog(window, {
      title: 'Save Project',
      defaultPath: path.join(app.getPath('documents'), defaultName),
      filters: PROJECT_FILTER
    });
    if (result.canceled) {
      return { canceled: true };
    }
    target = result.filePath;
  }

  // video yollarını proje dosyasına göre de kaydet: klasörü birlikte taşırsan yine bulunur
  (project.sources || []).forEach((source) => {
    if (source.path) {
      source.relativePath = path.relative(path.dirname(target), source.path);
    }
  });
  fs.writeFileSync(target, JSON.stringify(project, null, 2));
  addRecent(target, project);
  return { ok: true, filePath: target };
});

// Proje dosyasını oku, videoların yerini bul (açarken ve otomatik kayıttan kurtarırken ortak)
const readProject = (filePath, baseDir = path.dirname(filePath)) => {
  if (!fs.existsSync(filePath)) {
    return { error: 'This project file was moved or deleted.' };
  }

  let project;
  try {
    project = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    return { error: 'This file is not a valid Pixel Edit project.' };
  }
  if (project.app !== 'pixel-edit') {
    return { error: 'This file is not a valid Pixel Edit project.' };
  }

  // Eski (version 1) projeler tek video tutuyordu: yeni biçime çevir
  if (!project.sources) {
    project.sources = project.source ? [{ ...project.source, id: 1 }] : [];
    (project.mediaClips || []).forEach((clip) => {
      clip.sourceId = 1;
    });
  }

  // her video için: önce kayıtlı tam yol, yoksa proje dosyasına göre göreli yol
  const sources = project.sources.map((source) => {
    const candidates = [
      source.path,
      source.relativePath && path.resolve(baseDir, source.relativePath)
    ];
    // renkli arka plan: resmi her zaman yeniden üretilebilir (başka bilgisayarda da açılır)
    const found = source.color
      ? colorImage(colorsDir(), source.color)
      : candidates.find((candidate) => candidate && fs.existsSync(candidate)) || null;
    return { id: source.id, name: source.name, kind: source.kind, color: source.color, path: found, url: found ? pathToFileURL(found).href : null };
  });

  return { filePath, project, sources };
};

// Proje dosyasını oku ve videosunu bul. filePath verilmezse (Open Project...) dosya seçme penceresi açılır.
ipcMain.handle('project:open', async (event, givenPath) => {
  let filePath = givenPath;
  if (!filePath) {
    const window = BrowserWindow.fromWebContents(event.sender);
    const result = await dialog.showOpenDialog(window, {
      title: 'Open Project',
      properties: ['openFile'],
      filters: PROJECT_FILTER
    });
    if (result.canceled) {
      return { canceled: true };
    }
    filePath = result.filePaths[0];
  }
  const read = readProject(filePath);
  if (read.error) return read;
  addRecent(filePath, read.project);
  return read;
});

/* ---------- OTOMATİK KAYIT ---------- */
// Kaydedilmemiş iş, uygulamanın kendi klasörüne (userData/autosave) yazılır; kullanıcının .pxe dosyasına dokunulmaz.
// Uygulama çökerse açılış ekranı "kurtar" seçeneği gösterir.
const autosaveFile = () => path.join(app.getPath('userData'), 'autosave', 'latest.pxe');

ipcMain.handle('autosave:write', (event, project, meta) => {
  fs.mkdirSync(path.dirname(autosaveFile()), { recursive: true });
  const data = { ...project, autosave: { projectPath: meta.projectPath || '', savedAt: new Date().toISOString() } };
  // önce geçici dosyaya, sonra adını değiştir: yazarken çökse bile eski kayıt bozulmasın
  fs.writeFileSync(autosaveFile() + '.tmp', JSON.stringify(data));
  fs.renameSync(autosaveFile() + '.tmp', autosaveFile());
  return true;
});

ipcMain.handle('autosave:info', () => {
  try {
    const data = JSON.parse(fs.readFileSync(autosaveFile(), 'utf8'));
    return {
      ...data.autosave,
      name: data.autosave.projectPath ? path.basename(data.autosave.projectPath, '.pxe') : 'untitled_project',
      video: (data.sources || []).map((source) => source.name).join(', ')
    };
  } catch (error) {
    return null;
  }
});

ipcMain.handle('autosave:open', () => {
  const info = (() => {
    try {
      return JSON.parse(fs.readFileSync(autosaveFile(), 'utf8')).autosave || {};
    } catch (error) {
      return {};
    }
  })();
  const read = readProject(autosaveFile(), info.projectPath ? path.dirname(info.projectPath) : undefined);
  return read.error ? read : { ...read, recoveredPath: info.projectPath || '' };
});

ipcMain.handle('autosave:clear', () => {
  fs.rmSync(autosaveFile(), { force: true });
  return true;
});

// Video bulunamazsa kullanıcıya yerini sor
ipcMain.handle('project:locate-video', async (event, name) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  const result = await dialog.showOpenDialog(window, {
    title: `Locate "${name}"`,
    properties: ['openFile'],
    filters: [{
      name: 'Media',
      extensions: ['mp4', 'mov', 'webm', 'mkv', 'm4v', 'avi', 'mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp']
    }]
  });
  if (result.canceled) {
    return null;
  }
  const found = result.filePaths[0];
  return { sourcePath: found, sourceUrl: pathToFileURL(found).href };
});

/* ---------- MEDYA ANALİZİ (timeline kareleri ve dalga formu) ---------- */

ipcMain.handle('media:thumbnails', (event, sourcePath, duration) => mediaAnalysis.thumbnails(sourcePath, duration));
ipcMain.handle('media:peaks', (event, sourcePath) => mediaAnalysis.peaks(sourcePath));
// RENKLİ ARKA PLAN: düz renk resmi (userData/colors)
ipcMain.handle('media:color', (event, hex) => {
  const file = colorImage(colorsDir(), hex);
  return { path: file, url: pathToFileURL(file).href };
});

/* ---------- OTOMATİK ALTYAZI ---------- */

ipcMain.handle('subs:models', () => subtitles.modelStatus());
ipcMain.handle('subs:transcribe', (event, job, options) =>
  subtitles.transcribe(job, options, (progress) => {
    if (!event.sender.isDestroyed()) event.sender.send('subs:progress', progress);
  })
);
ipcMain.handle('subs:cancel', () => subtitles.cancel());

/* ---------- YAPAY ZEKA SESİ (TTS) ---------- */

ipcMain.handle('voice:model', () => voice.modelStatus());
ipcMain.handle('voice:speak', async (event, options) => {
  const result = await voice.speak(options, (progress) => {
    if (!event.sender.isDestroyed()) event.sender.send('voice:progress', progress);
  });
  return result.ok ? { ...result, url: pathToFileURL(result.path).href } : result;
});
ipcMain.handle('voice:cancel', () => voice.cancel());

/* ---------- EXPORT (arayüzden gelen istekler) ---------- */

ipcMain.handle('export:choose-path', async (event, defaultName) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  const result = await dialog.showSaveDialog(window, {
    title: 'Export Video',
    defaultPath: path.join(app.getPath('videos'), defaultName),
    filters: [{ name: 'MP4 Video', extensions: ['mp4'] }]
  });
  return result.canceled ? null : result.filePath;
});

ipcMain.handle('export:run', (event, job) =>
  exportVideo(job, (progress) => {
    if (!event.sender.isDestroyed()) {
      event.sender.send('export:progress', progress);
    }
  })
);

ipcMain.handle('export:cancel', () => cancelExport());
ipcMain.handle('export:fps', (event, sources) => getExportFps(sources));

ipcMain.handle('export:reveal', (event, filePath) => shell.showItemInFolder(filePath));

/*
  PAKET TESTİ (PIXEL_EDIT_SMOKE=1): paketlenmiş uygulamada FFmpeg ve yapay zeka motorları açılıyor mu?
  Sonucu "SMOKE {...}" satırı olarak yazar ve kapanır. (.dmg yapınca npm run dist:check bunu çalıştırır)
*/
const smokeTest = async () => {
  const { spawn } = require('child_process');
  const { ffmpegPath } = require('./exporter');
  const result = { packaged: app.isPackaged };
  result.ffmpeg = await new Promise((resolve) => {
    const proc = spawn(ffmpegPath, ['-hide_banner', '-version']);
    proc.on('close', (code) => resolve(code === 0));
    proc.on('error', () => resolve(false));
  });
  result.voice = await voice.ping();
  result.subtitles = await subtitles.ping();
  process.stdout.write(`SMOKE ${JSON.stringify(result)}\n`);
  app.exit(result.ffmpeg && result.voice.ok && result.subtitles.ok ? 0 : 1);
};

app.whenReady().then(() => (process.env.PIXEL_EDIT_SMOKE === '1' ? smokeTest() : pencereAc()));
