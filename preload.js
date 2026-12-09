// KÖPRÜ: Arayüz (script.js) güvenlik gereği dosya sistemine ve programlara dokunamaz.
// Burada sadece izin verdiğimiz birkaç fonksiyonu window.pixelEdit olarak arayüze açıyoruz.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('pixelEdit', {
  // import edilen dosyanın diskteki yolu (FFmpeg'in okuyabilmesi için)
  getFilePath: (file) => webUtils.getPathForFile(file),

  // "Farklı kaydet" penceresi
  chooseExportPath: (defaultName) => ipcRenderer.invoke('export:choose-path', defaultName),

  // export'u başlat, bitince sonucu döndürür
  exportVideo: (job) => ipcRenderer.invoke('export:run', job),
  cancelExport: () => ipcRenderer.invoke('export:cancel'),
  getExportFps: (sources) => ipcRenderer.invoke('export:fps', sources),

  // export ilerledikçe (0-1 arası) haber ver
  onExportProgress: (callback) => {
    ipcRenderer.on('export:progress', (event, value) => callback(value));
  },

  // dosyayı Finder'da göster
  revealFile: (filePath) => ipcRenderer.invoke('export:reveal', filePath),

  // timeline'daki küçük kareler ve ses dalgası
  getThumbnails: (sourcePath, duration) => ipcRenderer.invoke('media:thumbnails', sourcePath, duration),
  getPeaks: (sourcePath) => ipcRenderer.invoke('media:peaks', sourcePath),
  makeColorImage: (hex) => ipcRenderer.invoke('media:color', hex),

  // otomatik altyazı (Whisper)
  getSubtitleModels: () => ipcRenderer.invoke('subs:models'),
  transcribe: (job, options) => ipcRenderer.invoke('subs:transcribe', job, options),
  cancelTranscribe: () => ipcRenderer.invoke('subs:cancel'),
  onTranscribeProgress: (callback) => {
    ipcRenderer.on('subs:progress', (event, progress) => callback(progress));
  },

  // yapay zeka sesi (TTS)
  getVoiceModel: () => ipcRenderer.invoke('voice:model'),
  speak: (options) => ipcRenderer.invoke('voice:speak', options),
  cancelSpeak: () => ipcRenderer.invoke('voice:cancel'),
  onSpeakProgress: (callback) => {
    ipcRenderer.on('voice:progress', (event, progress) => callback(progress));
  },

  // otomatik kayıt (çökme kurtarma)
  writeAutosave: (project, meta) => ipcRenderer.invoke('autosave:write', project, meta),
  getAutosave: () => ipcRenderer.invoke('autosave:info'),
  openAutosave: () => ipcRenderer.invoke('autosave:open'),
  clearAutosave: () => ipcRenderer.invoke('autosave:clear'),

  // proje kaydet / aç
  saveProject: (options) => ipcRenderer.invoke('project:save', options),
  openProject: (filePath) => ipcRenderer.invoke('project:open', filePath),
  getRecentProjects: () => ipcRenderer.invoke('recent:list'),
  removeRecentProject: (filePath) => ipcRenderer.invoke('recent:remove', filePath),
  locateVideo: (name) => ipcRenderer.invoke('project:locate-video', name)
});
