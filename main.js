const { app, BrowserWindow } = require('electron');

function pencereAc() {
  const pencere = new BrowserWindow({
    width: 1200,
    height: 800
  });

  pencere.loadFile('index.html');
}

app.whenReady().then(pencereAc);