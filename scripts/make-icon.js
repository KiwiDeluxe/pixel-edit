// Uygulama ikonu: pikselli logo (pembe kare + camgöbeği gölge, koyu zemin). 32x32 piksel sanatı -> 1024x1024 PNG.
// Çalıştır: node scripts/make-icon.js   (build/icon.png üretir; electron-builder Mac ikonuna çevirir)
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const N = 32;          // piksel ızgarası
const SIZE = 1024;     // çıktı
const BG = [26, 22, 37];
const PANEL = [42, 33, 64];
const PINK = [255, 95, 162];
const CYAN = [62, 230, 230];
const BLACK = [0, 0, 0];

// ızgarayı boya
const grid = Array.from({ length: N }, () => Array(N).fill(null));
const rect = (x0, y0, x1, y1, color) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) grid[y][x] = color;
};
// yuvarlatılmış (pikselli) köşeli zemin
rect(2, 1, 29, 30, BG);
rect(1, 2, 30, 29, BG);
rect(3, 3, 28, 28, PANEL);
// logo: siyah çerçeveli gölge (camgöbeği) ve kare (pembe)
rect(11, 11, 24, 24, BLACK);
rect(12, 12, 23, 23, CYAN);
rect(7, 7, 20, 20, BLACK);
rect(8, 8, 19, 19, PINK);
// kare üstünde küçük parlama
rect(9, 9, 11, 9, [255, 190, 220]);
rect(9, 10, 9, 11, [255, 190, 220]);

// PNG yaz (RGBA, filtresiz satırlar)
const scale = SIZE / N;
const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0;
  for (let x = 0; x < SIZE; x++) {
    const c = grid[Math.floor(y / scale)][Math.floor(x / scale)];
    const i = y * (SIZE * 4 + 1) + 1 + x * 4;
    if (c) {
      raw[i] = c[0];
      raw[i + 1] = c[1];
      raw[i + 2] = c[2];
      raw[i + 3] = 255;
    }
  }
}
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, sum]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8;  // bit
ihdr[9] = 6;  // RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw)),
  chunk('IEND', Buffer.alloc(0))
]);
const out = path.join(__dirname, '..', 'build', 'icon.png');
fs.writeFileSync(out, png);
console.log('icon:', out);
