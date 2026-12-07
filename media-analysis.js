// MEDYA ANALİZİ: timeline'daki görsel ipuçları için FFmpeg ile
// - videodan küçük kareler (thumbnail),
// - sesten dalga formu (peaks: her an sesin ne kadar yüksek olduğu) çıkarır.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ffmpegPath } = require('./exporter');

const THUMB_HEIGHT = 48;  // kare yüksekliği (px)
const MAX_THUMBS = 120;   // bir video için en fazla kare
const PEAKS_PER_SEC = 100; // saniyede kaç dalga ölçümü
const SAMPLE_RATE = 8000; // dalga için sesi düşük kalitede okumak yeterli

// FFmpeg'i çalıştır, çıktısını (stdout) topla
const run = (args) =>
  new Promise((resolve) => {
    const proc = spawn(ffmpegPath, args);
    const chunks = [];
    proc.stdout.on('data', (chunk) => chunks.push(chunk));
    proc.stderr.on('data', () => {});
    proc.on('close', (code) => resolve({ code, stdout: Buffer.concat(chunks) }));
  });

// Videodan eşit aralıklarla küçük kareler: interval saniyede bir kare
const thumbnails = async (sourcePath, duration) => {
  const interval = Math.max(0.5, duration / MAX_THUMBS);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-edit-thumbs-'));
  try {
    await run([
      '-hide_banner', '-loglevel', 'error',
      '-i', sourcePath,
      '-vf', `fps=1/${interval},scale=-2:${THUMB_HEIGHT}`,
      '-q:v', '6',
      path.join(dir, 't_%05d.jpg')
    ]);
    const files = fs.readdirSync(dir).filter((file) => file.endsWith('.jpg')).sort();
    return { interval, frames: files.map((file) => fs.readFileSync(path.join(dir, file))) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

// Sesi tek kanal, 16-bit sayılar olarak oku; her 1/100 saniyedeki en yüksek değeri (0-1) bul
const peaks = async (sourcePath) => {
  const { code, stdout } = await run([
    '-hide_banner', '-loglevel', 'error',
    '-i', sourcePath,
    '-vn', '-ac', '1', '-ar', String(SAMPLE_RATE),
    '-f', 's16le', '-'
  ]);
  // videoda ses yoksa FFmpeg hata verir
  if (code !== 0 || stdout.length < 2) {
    return { hasAudio: false, perSecond: PEAKS_PER_SEC, peaks: new Float32Array(0) };
  }
  const samples = Math.floor(stdout.length / 2);
  const bucket = SAMPLE_RATE / PEAKS_PER_SEC;
  const result = new Float32Array(Math.ceil(samples / bucket));
  for (let i = 0; i < samples; i++) {
    const value = Math.abs(stdout.readInt16LE(i * 2)) / 32768;
    const b = Math.floor(i / bucket);
    if (value > result[b]) result[b] = value;
  }
  return { hasAudio: true, perSecond: PEAKS_PER_SEC, peaks: result };
};

module.exports = { thumbnails, peaks };
