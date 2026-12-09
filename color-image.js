// RENKLİ ARKA PLAN: düz renkli küçük bir PNG (16x16). Uygulama klasöründe (userData/colors) tutulur;
// klipte ekranı tamamen doldurur (oranı korunmaz). Proje açılırken yoksa yeniden üretilir.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 16;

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

const pngOf = ([r, g, b]) => {
  const raw = Buffer.alloc((SIZE * 3 + 1) * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * (SIZE * 3 + 1) + 1 + x * 3;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8; // 8 bit
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]);
};

// "#ff8800" -> userData/colors/ff8800.png (yoksa yazar)
const colorImage = (dir, hex) => {
  const clean = String(hex).replace('#', '').toLowerCase();
  if (!/^[0-9a-f]{6}$/.test(clean)) throw new Error(`Invalid color: ${hex}`);
  const file = path.join(dir, `${clean}.png`);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, pngOf([0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16))));
  }
  return file;
};

module.exports = { colorImage };
