const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const { exportVideo, cancelExport } = require('./exporter');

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
};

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

ipcMain.handle('export:reveal', (event, filePath) => shell.showItemInFolder(filePath));

app.whenReady().then(pencereAc);
