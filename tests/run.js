// TEST ÇALIŞTIRICI: `npm test`
// Uygulamayı gerçekten açar, test videolarını üretir, tests/specs/*.test.js dosyalarını sırayla çalıştırır.
// Her test arayüzde gerçek kodu çağırır ve sonuçları kontrol eder (expect). Sonunda ✅ / ❌ özeti yazar.
//
// Sadece bazı testleri çalıştırmak için:  npm test -- media export
const { app, BrowserWindow, dialog } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ffmpegPath = require('ffmpeg-static');
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-edit-tests-'));
const FIXTURES = path.join(__dirname, '.fixtures');

// Testlerin gerçek kullanıcı ayarlarına (son projeler vb.) dokunmaması için ayrı klasör
app.setPath('userData', path.join(WORK, 'userdata'));
// Altyazı modelleri testler arasında saklansın (ilk çalıştırmada uygulamanın kendi indirme sistemiyle iner)
process.env.PIXEL_EDIT_MODELS_DIR = path.join(__dirname, '.models');
// yapay zeka motorları testlerde 5 sn boşta kalınca kapansın: belleği tutup sonraki video testlerini yavaşlatmasın
process.env.PIXEL_EDIT_WORKER_IDLE_MS = '5000';

/* ---------- sahte pencereler (testte gerçek dosya penceresine tıklanamaz) ---------- */

const dialogs = { saveQueue: [], openQueue: [], messageBoxAnswer: 0 };
dialog.showSaveDialog = async () => ({ canceled: false, filePath: dialogs.saveQueue.shift() });
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dialogs.openQueue.shift()] });
dialog.showMessageBoxSync = () => dialogs.messageBoxAnswer; // 0 = "kaydetmeden çık"

/* ---------- test videoları ---------- */

const ff = (args) => {
  // ham kare verisi büyük olabilir: varsayılan 1 MB çıktı sınırını büyüt
  const result = spawnSync(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { maxBuffer: 1024 * 1024 * 512 });
  if (result.status !== 0) throw new Error('ffmpeg failed: ' + result.stderr.toString());
  return result.stdout;
};

// Altyazı testleri için bilinen metinler (macOS'un "say" komutuyla seslendirilir)
const SPEECH = {
  en: { voice: 'Samantha', text: 'Hello everyone, today I am going to show you my new video editing app. It can create subtitles automatically with artificial intelligence. Cutting videos and adding pixel text on top is really easy.' },
  tr: { voice: 'Yelda', text: 'Merhaba arkadaşlar, bugün size yeni video düzenleme uygulamamı göstereceğim. Bu uygulama yapay zeka ile otomatik altyazı oluşturabiliyor. Videoyu kesip üzerine pikselli yazılar eklemek gerçekten çok kolay.' }
};

// Konuşmalı test videosu: 2 sn sessizlik + konuşma + 3 sn sessizlik ("say" yoksa null)
const makeSpeech = (lang) => {
  const file = path.join(FIXTURES, `speech_${lang}.mp4`);
  if (fs.existsSync(file)) return file;
  const aiff = path.join(FIXTURES, `speech_${lang}.aiff`);
  const said = spawnSync('say', ['-v', SPEECH[lang].voice, '-o', aiff, SPEECH[lang].text.replace(/\. /g, '. [[slnc 600]] ')]);
  if (said.status !== 0) return null;
  ff(['-f', 'lavfi', '-i', 'color=c=0x334466:size=640x360:rate=30', '-i', aiff, '-af', 'adelay=2000:all=1,apad=pad_dur=3', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file]);
  fs.rmSync(aiff, { force: true });
  return file;
};

const makeFixtures = () => {
  fs.mkdirSync(FIXTURES, { recursive: true });
  const make = (name, args) => {
    const file = path.join(FIXTURES, name);
    if (!fs.existsSync(file)) ff([...args, file]);
    return file;
  };
  return {
    // konuşma (macOS'ta), metinleri SPEECH'te
    SPEECH_EN: makeSpeech('en'),
    SPEECH_TR: makeSpeech('tr'),
    // 24 fps (telefon/WhatsApp videoları gibi): kare hızı ve titreme testleri için
    E24: make('e_24fps_6s.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24', '-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=48000', '-t', '6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac']),
    // TELEFON VİDEOSU gibi: dikey çekilmiş ama yan kaydedilmiş (90° döndürme bilgisi), 24 fps, zaman ölçeği 600
    PHONE: (() => {
      const file = path.join(FIXTURES, 'f_phone_rotated_24fps.mp4');
      if (fs.existsSync(file)) return file;
      const raw = path.join(FIXTURES, 'f_phone_raw.mp4');
      ff(['-f', 'lavfi', '-i', 'testsrc2=size=1024x576:rate=24', '-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=44100', '-t', '6', '-c:v', 'libx264', '-profile:v', 'baseline', '-pix_fmt', 'yuv420p', '-video_track_timescale', '600', '-c:a', 'aac', raw]);
      ff(['-display_rotation', '90', '-i', raw, '-c', 'copy', file]);
      fs.rmSync(raw, { force: true });
      return file;
    })(),
    // sesi var ama konuşma yok (hafif uğultu): yapay zeka cümle uydurmamalı
    HUM: make('d_hum_6s.mp4', ['-f', 'lavfi', '-i', 'color=c=0x553322:size=640x360:rate=30', '-f', 'lavfi', '-i', 'anoisesrc=color=brown:amplitude=0.02:sample_rate=48000', '-t', '6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac']),
    // 16:9, 20 sn, 440 Hz ses, köşede zaman sayacı
    A: make('a_testsrc_720p_20s.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', '20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac']),
    // 4:3, 8 sn, 880 Hz ses
    B: make('b_bars_4x3_8s.mp4', ['-f', 'lavfi', '-i', 'smptebars=size=640x480:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=44100', '-t', '8', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac']),
    // müzik dosyası: 6 sn, 660 Hz (A3 MUSIC)
    MUSIC: make('m_music_6s.wav', ['-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=44100', '-t', '6']),
    // fotoğraf: 800x600, düz turuncu
    PHOTO: make('p_photo_orange.png', ['-f', 'lavfi', '-i', 'color=c=0xff8800:size=800x600', '-frames:v', '1']),
    // 16:9, 4 sn, düz yeşil, SESSİZ
    C: make('c_green_noaudio_4s.mp4', ['-f', 'lavfi', '-i', 'color=c=0x22aa44:size=1280x720:rate=30', '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p'])
  };
};

/* ---------- çıktı videosunu ölçme yardımcıları ---------- */

// t anındaki karede (x, y) pikselinin rengi [r, g, b]
const frameColor = (file, t, x, y) => {
  // yuv420p'de renk 2x2 bloklarda saklanır: 1x1 kesilemez, 2x2 kesip ilk pikseli al
  const out = ff(['-ss', String(t), '-i', file, '-frames:v', '1', '-vf', `crop=2:2:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  return [...out.slice(0, 3)];
};

// Bir bölgede, verilen koşula uyan piksel sayısı (ör. "magenta olanlar")
const countPixels = (file, t, x, y, w, h, test) => {
  const out = ff(['-ss', String(t), '-i', file, '-frames:v', '1', '-vf', `crop=${w}:${h}:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  let count = 0;
  for (let i = 0; i + 2 < out.length; i += 3) {
    if (test(out[i], out[i + 1], out[i + 2])) count++;
  }
  return count;
};

// [start, start+dur] aralığındaki HER karede, bölgede koşula uyan piksel sayısı (titreme/kaybolma testi için)
const framePixelCounts = (file, start, dur, x, y, w, h, test) => {
  const out = ff(['-ss', String(start), '-t', String(dur), '-i', file, '-vf', `crop=${w}:${h}:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const frameBytes = w * h * 3;
  const counts = [];
  for (let f = 0; f + frameBytes <= out.length; f += frameBytes) {
    let count = 0;
    for (let i = f; i < f + frameBytes; i += 3) {
      if (test(out[i], out[i + 1], out[i + 2])) count++;
    }
    counts.push(count);
  }
  return counts;
};

// [start, start+dur] aralığının ortalama ses seviyesi (dB)
const audioLevel = (file, start, dur) => {
  const result = spawnSync(ffmpegPath, ['-hide_banner', '-ss', String(start), '-t', String(dur), '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-']);
  const match = result.stderr.toString().match(/mean_volume: (-?[\d.]+) dB/);
  return match ? parseFloat(match[1]) : null;
};

// start'tan itibaren yarım saniyedeki baskın frekans (sıfır geçişlerinden, Hz)
const audioFreq = (file, start) => {
  const raw = ff(['-ss', String(start), '-t', '0.5', '-i', file, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-']);
  let crossings = 0;
  for (let i = 2; i < raw.length; i += 2) {
    if ((raw.readInt16LE(i - 2) < 0) !== (raw.readInt16LE(i) < 0)) crossings++;
  }
  return Math.round(crossings / 2 / (raw.length / 2 / 8000));
};

// Videonun süresi ve akışları
const probe = (file) => {
  const result = spawnSync(ffmpegPath, ['-hide_banner', '-i', file]);
  const log = result.stderr.toString();
  const d = log.match(/Duration: (\d+):(\d+):([\d.]+)/);
  const size = log.match(/Video: .*?(\d{2,5})x(\d{2,5})/);
  const fps = log.match(/(\d+(?:\.\d+)?) fps/);
  return {
    duration: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0,
    fps: fps ? parseFloat(fps[1]) : 0,
    width: size ? +size[1] : 0,
    height: size ? +size[2] : 0,
    hasAudio: /Audio:/.test(log)
  };
};

/* ---------- test ortamı ---------- */

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const results = [];
let current = '';

const expect = (label, ok, detail = '') => {
  results.push({ spec: current, label, ok: !!ok, detail });
  const mark = ok ? '  ✅' : '  ❌';
  console.log(`${mark} ${label}${detail !== '' ? `  (${detail})` : ''}`);
};

const makeEnv = (win, fixtures) => {
  const wc = win.webContents;
  const consoleErrors = [];
  wc.on('console-message', (event) => {
    if (event.level === 'error') consoleErrors.push(event.message);
  });

  const js = (code) => wc.executeJavaScript(code);

  const env = {
    js,
    wait,
    expect,
    fixtures,
    dialogs,
    work: WORK,
    frameColor,
    countPixels,
    framePixelCounts,
    audioLevel,
    audioFreq,
    probe,
    speechText: SPEECH,
    consoleErrors,
    // temiz bir sayfa: uygulamayı baştan yükle, alert/confirm'ü sahtele, başlangıç ekranını kapat
    reload: async () => {
      dialogs.messageBoxAnswer = 0;
      // Önceki testin kaydedilmemiş değişiklikleri "kapatırken uyar" penceresini tetiklemesin
      // (testte gerçek tıklama olmadığı için tarayıcı o pencereyi engelleyip konsola uyarı yazıyor)
      await js("typeof markSaved === 'function' && markSaved(); true").catch(() => {});
      await win.loadFile(path.join(ROOT, 'index.html'));
      await wait(600);
      await js(`window.__alerts = []; window.__confirmAnswer = true;
        window.alert = (m) => window.__alerts.push(m);
        window.confirm = (m) => { window.__alerts.push(m); return window.__confirmAnswer; };
        hideStartScreen(); true`);
    },
    // test videosunu içe aktar (dosya seçme penceresi yerine doğrudan)
    importFixture: (key) =>
      js(`importSource({ name: ${JSON.stringify(path.basename(fixtures[key]))}, path: ${JSON.stringify(fixtures[key])}, url: ${JSON.stringify('file://' + fixtures[key])} }).then((s) => s && s.id)`),
    // gerçek klavye olayı
    key: async (keyCode, modifiers = []) => {
      wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
      wc.sendInputEvent({ type: 'char', keyCode, modifiers });
      wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
      await wait(150);
    },
    // gerçek fare sürüklemesi (ekran koordinatları)
    drag: async (x, y, dx, dy) => {
      wc.sendInputEvent({ type: 'mouseMove', x, y });
      wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
      for (let i = 1; i <= 8; i++) {
        wc.sendInputEvent({ type: 'mouseMove', x: Math.round(x + (dx * i) / 8), y: Math.round(y + (dy * i) / 8), button: 'left' });
        await wait(25);
      }
      wc.sendInputEvent({ type: 'mouseUp', x: Math.round(x + dx), y: Math.round(y + dy), button: 'left', clickCount: 1 });
      await wait(150);
    },
    // bir video timeline'a eklenene ve analizi (kare + dalga) bitene kadar bekle
    waitFor: async (code, timeout = 8000) => {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        if (await js(code)) return true;
        await wait(100);
      }
      return false;
    }
  };
  return env;
};

/* ---------- çalıştır ---------- */

require(path.join(ROOT, 'main.js'));

app.whenReady().then(async () => {
  let exitCode = 0;
  try {
    console.log('Preparing test videos...');
    const fixtures = makeFixtures();
    await wait(800);
    const win = BrowserWindow.getAllWindows()[0];
    // pencere arka planda kalsa bile animasyon/oynatma yavaşlamasın (testler kararlı olsun)
    win.webContents.setBackgroundThrottling(false);
    const env = makeEnv(win, fixtures);

    const only = process.argv.slice(2).filter((arg) => !arg.startsWith('-') && !arg.endsWith('run.js') && arg !== '.');
    const specs = fs.readdirSync(path.join(__dirname, 'specs'))
      .filter((file) => file.endsWith('.test.js'))
      .filter((file) => !only.length || only.some((name) => file.includes(name)))
      .sort();

    const timings = [];
    const suiteStart = Date.now();
    for (const file of specs) {
      const spec = require(path.join(__dirname, 'specs', file));
      current = spec.name || file;
      console.log(`\n▶ ${current}`);
      const specStart = Date.now();
      const errorsBefore = env.consoleErrors.length;
      try {
        await env.reload();
        await Promise.race([
          spec.run(env),
          wait(spec.timeout || 120000).then(() => {
            throw new Error(`timeout (${(spec.timeout || 120000) / 1000}s)`);
          })
        ]);
      } catch (error) {
        expect('spec finished without crashing', false, error.message);
      }
      const newErrors = env.consoleErrors.slice(errorsBefore);
      expect('no errors in the app console', newErrors.length === 0, newErrors.slice(0, 2).join(' | '));
      timings.push([current, (Date.now() - specStart) / 1000]);
    }

    const failed = results.filter((r) => !r.ok);
    console.log(`\n${'='.repeat(50)}`);
    console.log(`${results.length - failed.length} passed, ${failed.length} failed`);
    // her spec'in süresi (yavaş olanları görmek için)
    console.log(`⏱  ${timings.map(([name, sec]) => `${name} ${Math.round(sec)}s`).join(' · ')}  ·  total ${Math.round((Date.now() - suiteStart) / 1000)}s`);
    failed.forEach((r) => console.log(`  ❌ [${r.spec}] ${r.label}  ${r.detail}`));
    exitCode = failed.length ? 1 : 0;
  } catch (error) {
    console.error('Test runner crashed:', error);
    exitCode = 2;
  }
  fs.rmSync(WORK, { recursive: true, force: true });
  app.exit(exitCode);
});
