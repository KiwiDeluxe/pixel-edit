// Başlangıç: bütün init fonksiyonlarını sırayla çağırır. EN SON yüklenmeli.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

/* ---------- START ---------- */

const init = () => {
  initJuice();
  initTheme();
  initUiPrefsPanel();
  initResize();
  initPanels();
  initMedia();
  initPlayer();
  initTimeline();
  initText();
  initExport();
  initHistory();
  initProject();
  initMenus();
  initHelp();
  initSubtitles();
  initVoice();
  initStartScreen();
};

init();
