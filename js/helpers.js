// Ortak yardımcılar: zaman formatı, durum çubuğu mesajı, küçük kontroller.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

/* ---------- HELPERS ---------- */

const formatTime = (seconds) => {
  const min = Math.floor(seconds / 60);
  const sec = Math.floor(seconds % 60);
  return String(min).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
};

// Durum mesajı. kind = 'error' ise kırmızı yazar, durum çubuğu titrer ve "bzzt" sesi çalar.
let statusTimer = null;
const setStatus = (text, kind) => {
  const status = document.querySelector('#status');
  status.textContent = text;
  status.classList.toggle('error', kind === 'error');
  animateEl(status, 'status-type', 260); // daktilo gibi yazılsın
  if (kind === 'error') {
    playSound('error');
    animateEl(document.querySelector('.statusbar'), 'shake', 320);
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => status.classList.remove('error'), 1800);
  }
};

// Kullanıcı bir kutuya yazı yazıyorsa klavye kısayollarını çalıştırma
const isTyping = (el) =>
  el.matches('textarea, select, input[type="text"], input[type="number"]');

// Export penceresi açıksa klavye kısayolları çalışmasın
const isModalOpen = () =>
  ['#exportModal', '#helpModal', '#subsModal', '#voiceModal'].some((id) => !document.querySelector(id).hidden);

const hexToRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
