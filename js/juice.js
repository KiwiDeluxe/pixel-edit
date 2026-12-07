/*
  JUICE: editörün "hissi" — aksiyonlara küçük pikselli animasyonlar ve 8-bit sesler.
  (Oyun geliştiricileri bu küçük geri bildirimlere "juice" der.)

  - SES: hazır ses dosyası yok. Sesler Web Audio ile kodla üretiliyor:
    kare/üçgen dalga notaları ve gürültü patlamaları. Eski oyun konsollarının ses çipleri de böyle çalışırdı.
  - ANİMASYON: bütün pencerenin üstünde, tıklamaları engellemeyen şeffaf bir canvas (#fxLayer).
    Efektler bu canvas'a piksel kareleri olarak çizilir (parçacık sistemi).
  - AYARLAR: ses açık/kapalı + seviye, animasyon, pikselli imleç, CRT çizgileri (localStorage).
*/

/* ---------- AYARLAR ---------- */

const UI_PREFS_DEFAULTS = { sounds: true, volume: 60, animations: true, pixelCursor: true, crt: false };

const loadUiPrefs = () => {
  try {
    return { ...UI_PREFS_DEFAULTS, ...JSON.parse(localStorage.getItem('pixelEditUiPrefs') || '{}') };
  } catch (error) {
    return { ...UI_PREFS_DEFAULTS };
  }
};

const uiPrefs = loadUiPrefs();

const saveUiPrefs = () => {
  localStorage.setItem('pixelEditUiPrefs', JSON.stringify(uiPrefs));
};

/* ---------- SES MOTORU ---------- */

let sfxCtx = null;
let sfxOut = null;

const getSfx = () => {
  if (!sfxCtx) {
    sfxCtx = new AudioContext();
    sfxOut = sfxCtx.createGain();
    sfxOut.connect(sfxCtx.destination);
  }
  sfxOut.gain.value = (uiPrefs.volume / 100) * 0.35; // UI sesleri videonun sesini bastırmasın
  if (sfxCtx.state === 'suspended') sfxCtx.resume();
  return sfxCtx;
};

// Bir nota: f'den "to"ya kayabilir, "dur" saniye sürer, sesi hızla söner
const tone = ({ f = 440, to = null, dur = 0.08, type = 'square', vol = 0.5, delay = 0 }) => {
  const ctx = getSfx();
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain);
  gain.connect(sfxOut);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
};

// Gürültü patlaması: "örnek tut" (sample & hold) ile kaba, 8-bit hissi veren bir hışırtı
const noise = ({ dur = 0.08, vol = 0.4, delay = 0, hp = 1000, crush = 6 }) => {
  const ctx = getSfx();
  const t0 = ctx.currentTime + delay;
  const length = Math.ceil(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let held = 0;
  for (let i = 0; i < length; i++) {
    if (i % crush === 0) held = Math.random() * 2 - 1;
    data[i] = held;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = hp;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(sfxOut);
  src.start(t0);
};

// Her aksiyonun sesi (hepsi yarım saniyenin altında)
const SOUNDS = {
  cut: () => {
    noise({ dur: 0.09, hp: 3500, vol: 0.35 });
    tone({ f: 2200, to: 260, dur: 0.12, vol: 0.22 });
  },
  add: () => {
    tone({ f: 523, dur: 0.06, vol: 0.35 });
    tone({ f: 784, dur: 0.1, delay: 0.06, vol: 0.35 });
  },
  remove: () => {
    tone({ f: 420, to: 80, dur: 0.18, vol: 0.3 });
    noise({ dur: 0.14, hp: 300, vol: 0.25, delay: 0.03, crush: 12 });
  },
  text: () => {
    [880, 1175, 1568].forEach((f, i) => tone({ f, dur: 0.08, type: 'triangle', delay: i * 0.05, vol: 0.45 }));
  },
  move: () => {
    tone({ f: 170, to: 110, dur: 0.08, vol: 0.3 });
    noise({ dur: 0.05, hp: 200, vol: 0.18, crush: 10 });
  },
  snap: () => tone({ f: 2600, dur: 0.025, vol: 0.14 }),
  undo: () => tone({ f: 760, to: 330, dur: 0.1, type: 'triangle', vol: 0.45 }),
  redo: () => tone({ f: 330, to: 760, dur: 0.1, type: 'triangle', vol: 0.45 }),
  save: () => {
    tone({ f: 988, dur: 0.06, vol: 0.35 });
    tone({ f: 1319, dur: 0.12, delay: 0.07, vol: 0.35 });
  },
  error: () => {
    tone({ f: 150, dur: 0.08, vol: 0.32 });
    tone({ f: 105, dur: 0.12, delay: 0.09, vol: 0.32 });
  },
  start: () => tone({ f: 180, to: 960, dur: 0.22, vol: 0.2 }),
  done: () => {
    [523, 659, 784, 1047].forEach((f, i) => tone({ f, dur: 0.09, delay: i * 0.07, vol: 0.3 }));
    tone({ f: 1319, dur: 0.18, delay: 0.28, type: 'triangle', vol: 0.4 });
  },
  click: () => tone({ f: 1300, dur: 0.022, vol: 0.12 }),
  theme: () => {
    [392, 523, 659, 784].forEach((f, i) => tone({ f, dur: 0.05, delay: i * 0.035, type: 'triangle', vol: 0.35 }));
  },
  open: () => {
    [262, 392, 523].forEach((f, i) => tone({ f, dur: 0.07, delay: i * 0.06, vol: 0.28 }));
  }
};

const playSound = (name) => {
  if (!uiPrefs.sounds || !SOUNDS[name]) return;
  try {
    SOUNDS[name]();
  } catch (error) {
    // ses çalınamazsa (ör. ses kartı yok) editör yine çalışsın
  }
};

/* ---------- PİKSEL EFEKT KATMANI ---------- */

const FX_PX = 4; // efektlerdeki bir "piksel"in ekrandaki boyutu
let fxCanvas = null;
let fxCtx = null;
let fxItems = []; // ekrandaki efektler (parçacıklar, slash, wipe...)
let fxRunning = false;

const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const themeColors = () => [cssVar('--accent'), cssVar('--accent2'), cssVar('--text')];
const snapPx = (v) => Math.round(v / FX_PX) * FX_PX; // ızgaraya oturt: hep keskin kareler

const resizeFx = () => {
  fxCanvas.width = window.innerWidth;
  fxCanvas.height = window.innerHeight;
};

const fxLoop = (now) => {
  fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
  fxItems = fxItems.filter((item) => item.draw(now) !== false);
  if (fxItems.length) {
    requestAnimationFrame(fxLoop);
  } else {
    fxRunning = false;
    fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
  }
};

// Yeni bir efekt ekle. item.draw(now) false dönünce efekt biter.
const addFx = (item) => {
  if (!uiPrefs.animations || !fxCtx) return;
  fxItems.push(item);
  if (!fxRunning) {
    fxRunning = true;
    requestAnimationFrame(fxLoop);
  }
};

// Parçacıklar: kare pikseller, hız + yerçekimi, ömrü bitince söner (kademeli, retro)
const spawnParticles = (list) => {
  const born = performance.now();
  let last = born;
  addFx({
    draw: (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let alive = false;
      list.forEach((p) => {
        const age = (now - born) / 1000 - (p.delay || 0);
        if (age < 0 || age > p.life) return;
        alive = true;
        p.vy += (p.g || 0) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const left = 1 - age / p.life;
        fxCtx.globalAlpha = Math.ceil(left * 3) / 3; // 3 kademede sön
        fxCtx.fillStyle = p.color;
        const size = p.shrink ? Math.max(FX_PX, snapPx(p.size * left)) : p.size;
        if (p.star) {
          // artı şeklinde pırıltı
          const s = FX_PX;
          fxCtx.fillRect(snapPx(p.x) - s, snapPx(p.y), s * 3, s);
          fxCtx.fillRect(snapPx(p.x), snapPx(p.y) - s, s, s * 3);
        } else {
          fxCtx.fillRect(snapPx(p.x), snapPx(p.y), size, size);
        }
      });
      fxCtx.globalAlpha = 1;
      return alive || list.some((p) => (now - born) / 1000 < (p.delay || 0));
    }
  });
};

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (array) => array[Math.floor(Math.random() * array.length)];

// Patlama: (x, y) noktasından her yöne kareler
const burstFx = (x, y, { count = 14, speed = 220, colors = themeColors(), g = 500, life = 0.4, size = FX_PX } = {}) => {
  spawnParticles(Array.from({ length: count }, () => {
    const angle = rand(0, Math.PI * 2);
    const v = rand(speed * 0.4, speed);
    return { x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - speed * 0.3, g, life: rand(life * 0.6, life), size, color: pick(colors) };
  }));
};

// KESME: kesim noktasında çapraz bir piksel "slash" + kıvılcımlar
const slashFx = (x, top, bottom) => {
  const born = performance.now();
  const dur = 260;
  const color = cssVar('--text');
  const glow = cssVar('--accent2');
  const x1 = x + 22;
  const y1 = top - 14;
  const x2 = x - 22;
  const y2 = bottom + 14;
  const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / FX_PX);
  addFx({
    draw: (now) => {
      const t = (now - born) / dur;
      if (t > 1) return false;
      const reveal = Math.min(1, t * 3); // ilk üçte birde çizilir, sonra söner
      fxCtx.globalAlpha = t < 0.5 ? 1 : Math.ceil((1 - t) * 2 * 3) / 3;
      for (let i = 0; i <= steps * reveal; i++) {
        const px = snapPx(x1 + ((x2 - x1) * i) / steps);
        const py = snapPx(y1 + ((y2 - y1) * i) / steps);
        fxCtx.fillStyle = glow;
        fxCtx.fillRect(px - FX_PX * 2, py, FX_PX * 5, FX_PX); // parlama
        fxCtx.fillStyle = color;
        fxCtx.fillRect(px - FX_PX, py, FX_PX * 2, FX_PX); // kalın çekirdek
      }
      fxCtx.globalAlpha = 1;
      return true;
    }
  });
  burstFx(x, (top + bottom) / 2, { count: 22, speed: 300, life: 0.38 });
};

// SİLME: bir kutuyu (klibi) küçük karelere bölüp aşağı dök
const shatterFx = (rect, color) => {
  const cell = FX_PX * 2;
  const cols = Math.max(1, Math.min(40, Math.floor(rect.width / cell)));
  const rows = Math.max(1, Math.floor(rect.height / cell));
  const stepX = rect.width / cols;
  const pieces = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      pieces.push({
        x: rect.left + c * stepX, y: rect.top + r * cell,
        vx: rand(-90, 90), vy: rand(-160, -20), g: 900,
        life: rand(0.35, 0.55), size: cell, shrink: true,
        color: Math.random() < 0.15 ? '#000000' : color, delay: (c / cols) * 0.08
      });
    }
  }
  spawnParticles(pieces);
};

// EKLEME: klibin altında iki yana savrulan toz
const dustFx = (x, y, width) => {
  const color = cssVar('--text');
  spawnParticles(Array.from({ length: 12 }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    return {
      x: side > 0 ? x + width : x, y,
      vx: side * rand(40, 140), vy: rand(-90, -20), g: 300,
      life: rand(0.25, 0.4), size: FX_PX, color
    };
  }));
};

// YAZI: kutunun içinde rastgele yerlerde yanıp sönen yıldızlar
const sparkleFx = (rect) => {
  spawnParticles(Array.from({ length: 10 }, (_, i) => ({
    x: rand(rect.left, rect.right), y: rand(rect.top, rect.bottom),
    vx: 0, vy: rand(-30, -10), life: rand(0.3, 0.45), size: FX_PX, star: true,
    color: pick(themeColors()), delay: i * 0.025
  })));
};

// KAYDETME: bir noktadan dışa doğru büyüyen kare halka
const ringFx = (x, y) => {
  const born = performance.now();
  const color = cssVar('--accent2');
  addFx({
    draw: (now) => {
      const t = (now - born) / 320;
      if (t > 1) return false;
      const r = snapPx(8 + t * 40);
      fxCtx.globalAlpha = Math.ceil((1 - t) * 3) / 3;
      fxCtx.strokeStyle = color;
      fxCtx.lineWidth = FX_PX;
      fxCtx.strokeRect(snapPx(x) - r, snapPx(y) - r / 2, r * 2, r);
      fxCtx.globalAlpha = 1;
      return true;
    }
  });
};

// EXPORT BİTTİ: ekranın altından yukarı fışkıran konfeti
const confettiFx = () => {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const colors = [...themeColors(), '#ffd319', '#ff5f5f'];
  spawnParticles(Array.from({ length: 70 }, (_, i) => {
    const fromLeft = i % 2 === 0;
    return {
      x: fromLeft ? rand(0, W * 0.2) : rand(W * 0.8, W), y: H,
      vx: fromLeft ? rand(80, 420) : rand(-420, -80), vy: rand(-900, -500), g: 900,
      life: rand(0.9, 1.4), size: pick([FX_PX, FX_PX * 2]), color: pick(colors), delay: rand(0, 0.15)
    };
  }));
};

// TEMA DEĞİŞİMİ: ekranı çapraz bir piksel dalgası kaplar, tam kaplıyken yeni tema uygulanır, sonra açılır
const pixelWipe = (onMiddle) => {
  if (!uiPrefs.animations || !fxCtx) {
    onMiddle();
    return;
  }
  const born = performance.now();
  const cell = 32;
  const cols = Math.ceil(window.innerWidth / cell);
  const rows = Math.ceil(window.innerHeight / cell);
  const maxD = cols + rows;
  const half = 220; // ms: kapanma ve açılma süresi
  let switched = false;
  const doSwitch = () => {
    if (!switched) {
      switched = true;
      onMiddle();
    }
  };
  // Pencere arka plandayken tarayıcı animasyon karelerini yavaşlatabilir:
  // tema her durumda zamanında uygulansın, animasyon sadece süs olsun
  setTimeout(doSwitch, half + 30);
  const color = cssVar('--accent');
  addFx({
    draw: (now) => {
      const t = now - born;
      if (t >= half) doSwitch();
      if (t > half * 2) return false;
      fxCtx.fillStyle = switched ? cssVar('--accent') : color;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const d = (c + r) / maxD; // köşeden köşeye sıra
          const show = t < half ? t / half > d : (t - half) / half < d;
          if (show) fxCtx.fillRect(c * cell, r * cell, cell, cell);
        }
      }
      return true;
    }
  });
};

/* ---------- DOM ANİMASYONLARI ---------- */

// Bir elemana kısa bir CSS animasyon sınıfı ekle (bitince kaldır)
const animateEl = (el, className, duration = 400) => {
  if (!el || !uiPrefs.animations) return;
  el.classList.remove(className);
  void el.offsetWidth; // tarayıcıya "baştan başla" dedirtmek için
  el.classList.add(className);
  setTimeout(() => el.classList.remove(className), duration);
};

/* ---------- AYARLARI UYGULA ---------- */

const applyUiPrefs = () => {
  document.body.classList.toggle('pixel-cursor', uiPrefs.pixelCursor);
  document.body.classList.toggle('crt', uiPrefs.crt);
  document.body.classList.toggle('no-anim', !uiPrefs.animations);
};

const initJuice = () => {
  fxCanvas = document.querySelector('#fxLayer');
  fxCtx = fxCanvas.getContext('2d');
  resizeFx();
  window.addEventListener('resize', resizeFx);
  applyUiPrefs();
};
