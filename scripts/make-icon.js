// Uygulama logosu: GLITCH'LENEN BÜYÜK SİYAH PİKSEL.
// Siyah kare; bazı yatay dilimleri sağa/sola kaymış, kaymaların arkasında beyaz ve gri tonlarda "hayalet" kopyalar,
// etrafında kırık beyaz pikseller ve ince tarama çizgileri. 64x64 piksel sanatı -> büyütülmüş PNG'ler.
// Çalıştır: npm run icon   ->  build/icon.png (1024, Mac ikonu) + assets/logo.png (128, uygulama içi logo, 16x16 sade hali)
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const N = 64;
const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];
const LIGHT = [205, 205, 205];
const MID = [140, 140, 140];
const DARK = [72, 72, 72];

const grid = Array.from({ length: N }, () => Array(N).fill(null));
const set = (x, y, c) => {
  if (x >= 0 && x < N && y >= 0 && y < N) grid[y][x] = c;
};
const rect = (x0, y0, x1, y1, c) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, c);
};

// 1) ana siyah piksel (kare)
const L = 12;
const R = 51;
const T = 12;
const B = 51;

// 2) kayan dilimler: [üst satır, alt satır, kayma]. Kayan dilim siyah kalır; boşalan yer beyaz/gri "hayalet" olur
const slices = [
  [17, 19, 6],
  [24, 25, -4],
  [31, 34, 8],
  [40, 41, -7],
  [46, 47, 3]
];
const shiftOf = (y) => {
  const s = slices.find(([a, b]) => y >= a && y <= b);
  return s ? s[2] : 0;
};

// önce hayaletler (siyahın arkasında kalacak): kaymanın ters yönünde beyaz -> gri -> koyu gri kopyalar
slices.forEach(([a, b, d]) => {
  const dir = Math.sign(d);
  // en dıştaki (koyu gri) en alta, beyaz en üste: kenardan dışarı beyaz -> gri -> koyu gri iz
  [[DARK, 4], [MID, 3], [LIGHT, 2], [WHITE, 1]].forEach(([c, k]) => {
    for (let y = a; y <= b; y++) {
      for (let x = L; x <= R; x++) set(x - dir * k * 2, y, c);
    }
  });
});

// siyah kare, dilimleri kaymış halde
for (let y = T; y <= B; y++) {
  const d = shiftOf(y);
  for (let x = L; x <= R; x++) set(x + d, y, BLACK);
}

// 3) ince beyaz tarama çizgileri (karenin içinde, kesik kesik)
[[21, 14, 30], [21, 36, 44], [37, 18, 26], [37, 33, 48], [44, 13, 21]].forEach(([y, x0, x1]) => {
  for (let x = x0; x <= x1; x++) set(x + shiftOf(y), y, (x % 3 === 0 ? LIGHT : WHITE));
});

// 4) kırık pikseller: beyaz ve gri tonlarda, karenin etrafında ve içinde
const sparks = [
  [8, 15, WHITE], [6, 16, LIGHT], [56, 18, WHITE], [58, 18, MID], [59, 32, WHITE], [61, 33, LIGHT],
  [5, 40, WHITE], [7, 40, MID], [3, 41, DARK], [55, 47, LIGHT], [57, 48, WHITE], [10, 25, MID],
  [53, 26, WHITE], [16, 55, LIGHT], [44, 8, WHITE], [45, 8, LIGHT], [20, 7, MID], [48, 56, WHITE],
  [28, 29, WHITE], [29, 29, LIGHT], [40, 15, WHITE], [22, 46, WHITE], [23, 46, MID]
];
sparks.forEach(([x, y, c]) => set(x, y, c));
// tek tük kopuk siyah parçalar (dilimden kopmuş bloklar)
rect(55, 31, 57, 32, BLACK);
rect(4, 24, 6, 24, BLACK);
rect(46, 52, 49, 53, BLACK);

// KÜÇÜK LOGO (üst bar, 32px): aynı tasarımın sade 16x16 hali — küçükte ince ayrıntılar kaybolur
const SMALL = 16;
const small = Array.from({ length: SMALL }, () => Array(SMALL).fill(null));
const sset = (x, y, c) => {
  if (x >= 0 && x < SMALL && y >= 0 && y < SMALL) small[y][x] = c;
};
const smallSlices = [[4, 5, 2], [9, 9, -2], [12, 12, 1]];
smallSlices.forEach(([a, b, d]) => {
  const dir = Math.sign(d);
  [[MID, 3], [LIGHT, 2], [WHITE, 1]].forEach(([c, k]) => {
    for (let y = a; y <= b; y++) for (let x = 2; x <= 13; x++) sset(x - dir * k, y, c);
  });
});
for (let y = 2; y <= 13; y++) {
  const s = smallSlices.find(([a, b]) => y >= a && y <= b);
  for (let x = 2; x <= 13; x++) sset(x + (s ? s[2] : 0), y, BLACK);
}
[[7, 4, 7, WHITE], [7, 9, 10, LIGHT]].forEach(([y, x0, x1, c]) => {
  for (let x = x0; x <= x1; x++) sset(x, y, c);
});
[[14, 2, WHITE], [1, 11, LIGHT], [15, 10, MID]].forEach(([x, y, c]) => sset(x, y, c));

// PNG yaz (RGBA; boş yer şeffaf)
const writePng = (file, size, pixels = grid) => {
  const N = pixels.length;
  const grid = pixels;
  const scale = size / N;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const c = grid[Math.floor(y / scale)][Math.floor(x / scale)];
      if (!c) continue;
      const i = row + 1 + x * 4;
      raw[i] = c[0];
      raw[i + 1] = c[1];
      raw[i + 2] = c[2];
      raw[i + 3] = 255;
    }
  }
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const byte of buf) c = table[(c ^ byte) & 0xff] ^ (c >>> 8);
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
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 8 bit
  ihdr[9] = 6; // RGBA
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]));
  console.log(file);
};

const root = path.join(__dirname, '..');
writePng(path.join(root, 'build', 'icon.png'), 1024);
writePng(path.join(root, 'assets', 'logo.png'), 128, small);
