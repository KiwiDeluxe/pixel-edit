// Uygulamanın ortak durumu: timeline saati, klip listeleri, video kaynakları, proje boyutu.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

/* ---------- STATE ---------- */

// Timeline'ın KENDİ saati var. Video ve ses elemanları bu saate göre ayarlanıyor.
// Böylece kesilmiş/boşluklu bir timeline'ı da oynatabiliyoruz.
const timeline = {
  duration: 0,      // timeline uzunluğu (= yüklenen videonun süresi)
  time: 0,          // playhead'in olduğu an (saniye)
  playing: false,
  lastTick: 0,
  tool: 'select',   // 'select' ya da 'cut'
  pps: 50,          // ZOOM: saniye başına kaç piksel (pixels per second)
  snap: true,       // mıknatıs: sürüklenen klip kenarlara/playhead'e yapışsın
  ripple: true,     // silince boşluk kapansın (V1/A1)
  fit: true         // true ise timeline pencereye sığacak şekilde otomatik ayarlanır
};

// Video ve ses klipleri: start/end timeline'daki yeri, "in" kaynağın (videonun) kaçıncı saniyesinden başladığı.
// Örn. {start: 2, end: 5, in: 10} -> timeline'ın 2-5. saniyesinde videonun 10-13. saniyesi oynar.
let mediaClips = [];
// Yazı klipleri (aşağıda TEXT bölümünde)
let textClips = [];
let selectedId = null;
let nextId = 1;

const MIN_CLIP_LEN = 0.2;

// Proje çözünürlüğü (ilk eklenen videonun boyutu) ve video kaynakları
const project = { width: 0, height: 0 };
let sources = [];
let nextSourceId = 1;
const getSource = (id) => sources.find((src) => src.id === id) || null;
const isReady = () => project.width > 0;

// Yazı ve export hesapları için "video boyutu" = proje çözünürlüğü
const getRes = () => ({ videoWidth: project.width, videoHeight: project.height });

const findClip = (id) =>
  textClips.find((clip) => clip.id === id) || mediaClips.find((clip) => clip.id === id) || null;

// Seçili klip yazıysa onu döndürür (inspector için)
const getSelected = () => textClips.find((clip) => clip.id === selectedId) || null;
