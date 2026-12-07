// Temalar: 15 hazır tema, tema kartları, özel renkler ve FEEDBACK ayarları paneli.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

// Hazır temalar: [görünen ad, arka plan, panel, vurgu, ikinci vurgu, yazı]
const THEME_LIST = [
  ['neon', 'NEON', '#1a1625', '#2a2140', '#ff5fa2', '#3ee6e6', '#ffffff'],
  ['synthwave', 'SYNTHWAVE', '#120b2e', '#241a52', '#ff6ad5', '#ffd319', '#f5e9ff'],
  ['vapor', 'VAPOR', '#2b1b3d', '#43305e', '#ff9de2', '#8ef6e4', '#fff4fb'],
  ['retroblue', 'RETRO BLUE', '#1e1e78', '#3434a8', '#a5a5ff', '#ffe37a', '#e8e8ff'],
  ['gameboy', 'GAMEBOY', '#0f380f', '#306230', '#8bac0f', '#9bbc0f', '#e0f8d0'],
  ['terminal', 'TERMINAL', '#020d05', '#06200d', '#33ff66', '#a8ff3e', '#b8ffcc'],
  ['amber', 'AMBER CRT', '#140c02', '#2a1a05', '#ffb000', '#ffd57a', '#ffcf6b'],
  ['sunset', 'SUNSET', '#2d1428', '#45203d', '#ff7b54', '#ffd56b', '#ffeede'],
  ['lava', 'LAVA', '#1a0a08', '#2e1410', '#ff4d2e', '#ffb627', '#ffe9dc'],
  ['ocean', 'OCEAN', '#0b1b2b', '#13304a', '#4fc3f7', '#ffd166', '#e6f4ff'],
  ['ice', 'ICE', '#0e1a24', '#1a2e3d', '#9be7ff', '#ff8fab', '#eaf8ff'],
  ['forest', 'FOREST', '#10190f', '#1f2e1c', '#9ccc65', '#ffca28', '#edf5e1'],
  ['midnight', 'MIDNIGHT', '#14141f', '#23233a', '#b48cff', '#5df29a', '#f4f4ee'],
  ['mono', 'MONO', '#111111', '#222222', '#ffffff', '#ffcc00', '#eeeeee'],
  ['paper', 'PAPER', '#e6dccb', '#f6efe2', '#e4572e', '#1f8a70', '#2b2118']
];

const themePresets = {};
THEME_LIST.forEach(([key, , bg, panel, accent, accent2, text]) => {
  themePresets[key] = { '--bg': bg, '--panel': panel, '--accent': accent, '--accent2': accent2, '--text': text };
});

/* ---------- THEME ---------- */

const loadTheme = () => {
  const saved = localStorage.getItem('pixelEditTheme');
  if (saved) {
    return JSON.parse(saved);
  }
  return { ...themePresets.neon };
};

const saveTheme = (theme) => {
  localStorage.setItem('pixelEditTheme', JSON.stringify(theme));
};

const applyTheme = (theme) => {
  const colorInputs = document.querySelectorAll('.color-input[data-var]');

  colorInputs.forEach((input) => {
    const color = theme[input.dataset.var];
    document.documentElement.style.setProperty(input.dataset.var, color);
    input.value = color;
  });
};

const initTheme = () => {
  let theme = loadTheme();
  applyTheme(theme);

  const colorInputs = document.querySelectorAll('.color-input[data-var]');
  colorInputs.forEach((input) => {
    input.addEventListener('input', () => {
      theme[input.dataset.var] = input.value;
      document.documentElement.style.setProperty(input.dataset.var, input.value);
      saveTheme(theme);
    });
  });

  // Hazır tema kartları: her kartta temanın renk paleti
  const grid = document.querySelector('#presetGrid');
  const markActive = () => {
    grid.querySelectorAll('.preset-card').forEach((card) => {
      const preset = themePresets[card.dataset.preset];
      const same = Object.keys(preset).every((v) => preset[v].toLowerCase() === String(theme[v]).toLowerCase());
      card.classList.toggle('active', same);
    });
  };
  THEME_LIST.forEach(([key, name, bg, panel, accent, accent2, text]) => {
    const card = document.createElement('button');
    card.classList.add('preset-card');
    card.dataset.preset = key;
    card.title = name;
    card.style.background = bg;
    card.innerHTML = `
      <span class="preset-swatches">
        <i style="background:${panel}"></i><i style="background:${accent}"></i><i style="background:${accent2}"></i>
      </span>
      <span class="preset-name" style="color:${text}">${name}</span>
    `;
    card.addEventListener('click', () => {
      playSound('theme');
      // ekran piksellerle kapanır, tam kapalıyken yeni tema uygulanır, sonra açılır
      pixelWipe(() => {
        theme = { ...themePresets[key] };
        applyTheme(theme);
        saveTheme(theme);
        markActive();
      });
      setStatus('THEME: ' + name);
    });
    grid.appendChild(card);
  });
  markActive();

  colorInputs.forEach((input) => input.addEventListener('input', markActive));

  document.querySelector('#resetTheme').addEventListener('click', () => {
    localStorage.removeItem('pixelEditTheme');
    playSound('theme');
    pixelWipe(() => {
      theme = { ...themePresets.neon };
      applyTheme(theme);
      markActive();
    });
    setStatus('THEME RESET');
  });
};

// THEME sekmesindeki FEEDBACK ayarları (juice.js'teki uiPrefs)
const initUiPrefsPanel = () => {
  const sounds = document.querySelector('#prefSounds');
  const volume = document.querySelector('#prefVolume');
  const volumeLabel = document.querySelector('#prefVolumeLabel');
  const animations = document.querySelector('#prefAnimations');
  const cursor = document.querySelector('#prefCursor');
  const crt = document.querySelector('#prefCrt');

  const fill = () => {
    sounds.checked = uiPrefs.sounds;
    volume.value = uiPrefs.volume;
    volume.disabled = !uiPrefs.sounds;
    volumeLabel.textContent = uiPrefs.volume + '%';
    animations.checked = uiPrefs.animations;
    cursor.checked = uiPrefs.pixelCursor;
    crt.checked = uiPrefs.crt;
  };
  const changed = () => {
    saveUiPrefs();
    applyUiPrefs();
    fill();
  };

  sounds.addEventListener('change', () => {
    uiPrefs.sounds = sounds.checked;
    changed();
    playSound('add'); // açınca nasıl duyulduğunu hemen duy
  });
  volume.addEventListener('input', () => {
    uiPrefs.volume = Number(volume.value);
    changed();
  });
  volume.addEventListener('change', () => playSound('add')); // bırakınca örnek ses
  animations.addEventListener('change', () => {
    uiPrefs.animations = animations.checked;
    changed();
  });
  cursor.addEventListener('change', () => {
    uiPrefs.pixelCursor = cursor.checked;
    changed();
  });
  crt.addEventListener('change', () => {
    uiPrefs.crt = crt.checked;
    changed();
  });
  fill();
};
