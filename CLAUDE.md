# Pixel Edit — Proje Notları

## Kullanıcı hakkında
- Adı Yaman, Yazılım Mühendisliği 3. sınıf öğrencisi.
- Benimle Türkçe, samimi, sokak ağzıyla konuş. Bana "twin" diye hitap et.
- Yeni kavramları çok basit, adım adım anlat. Aynı anda çok şey atma.
- CSS kavramlarını anlatırken CSS kodunu da göster.
- Kodu sen yaz ve dosyalara sen uygula, ama ne yaptığını kısaca açıkla ki ben de öğreneyim.

## Proje
Pixel Edit: Electron ile yapılan, yapay zeka destekli, pikselize/retro temalı masaüstü edit uygulaması (macOS).
Uygulamanın arayüzündeki tüm yazılar İNGİLİZCE olacak.

### Uzun vadeli hedefler (sırayla)
1. Videoya pikselize yazı ekleme
2. Yazıya efektler ekleme
3. Videodaki konuşmadan yapay zekayla otomatik altyazı (Whisper)
4. Yazdığım metni insancıl bir yapay zeka sesiyle okutma (TTS)
5. Sese pikselize / 8-bit (bitcrusher) efekt
6. İleride fotoğraf ve ses editi de eklenecek

### Fikir listesi (eklenecek güzel şeyler)
- Yazı animasyonları: daktilo (harf harf yazılma), yanıp sönme, titreme, gökkuşağı renk, kayarak giriş, zıplama.
- RPG tarzı diyalog kutusu: pikselli çerçeveli kutu + daktilo efektiyle yazı (altyazılar için de stil olabilir).
- Videonun kendisini pikselize etme filtresi (yazıdaki teknikle) + renk paletini azaltma (ör. 4 renkli GAMEBOY paleti), dithering.
- CRT / scanline efekti, hafif renk kayması (chromatic aberration), VHS bozulması.
- Pikselli sticker/ikon kütüphanesi (kalp, yıldız, ok, coin) videoya eklenebilsin.
- 8-bit ses efekti kütüphanesi (coin, jump, power-up gibi kısa chiptune sesler).
- GIF olarak export (retro işlere çok uyar).
- Proje kaydet/aç (.pxe JSON dosyası), Undo/Redo (Cmd+Z / Cmd+Shift+Z).
- Klipleri playhead'e / birbirine yapıştırma (snap), timeline zoom.
Video/ses işleme için FFmpeg kullanılması planlanıyor.

## Şu ana kadar yapılanlar
- Electron kuruldu (`npm start` ile açılıyor). Dosya yapısı aşağıda ("Dosya yapısı").
- Arayüz: CSS Grid ile klasik edit programı düzeni:
  üst bar (logo, FILE/EDIT/VIEW/HELP menüsü, EXPORT), solda MEDIA paneli (+ IMPORT, video listesi),
  ortada PREVIEW (kendi oynatma butonları, timecode), sağda THEME paneli, altta TIMELINE
  (cetvel, T1 TEXT / V1 VIDEO / A1 AUDIO kanalları, kayan playhead, tıklayınca atlama), en altta durum çubuğu.
- Pikselize tema: fontlar "Press Start 2P" (başlık/buton) ve "VT323" (normal yazı), kalın siyah kenarlık, bulanık olmayan sert gölgeler.
- Renkler CSS değişkenlerinde (--bg, --panel, --accent, --accent2, --text). THEME panelinde NEON/GAMEBOY/MONO hazır temaları + özel renk seçiciler var, localStorage'a kaydediliyor.
- Space tuşuyla oynat/durdur.
- Panel boyutlandırma: MEDIA sağ kenarı, THEME sol kenarı, TIMELINE üst kenarı sürüklenebilir (`.resizer` tutamaçları, `initResize`).
  Boyutlar --left-w / --right-w / --bottom-h'de, localStorage `pixelEditLayout`'a kaydediliyor, çift tıklayınca varsayılana dönüyor. PREVIEW için min. alan korunuyor.
  Tutamaçlar panellere değil grid slotlarına (left/right/timeline) bağlı.
- Panel yer değiştirme (`initPanels`): MEDIA / PREVIEW / THEME başlığından tutup başka panelin üstüne bırakınca slotları takas ediliyor.
  Grid alanları "left center right" slotları; sıra localStorage `pixelEditPanels`'a kaydediliyor, başlığa çift tıklayınca varsayılana dönüyor. TIMELINE sabit.
- Sağ panel artık INSPECTOR: TEXT ve THEME sekmeleri.
- Pikselize yazı (`initText`): + ADD TEXT / timeline'daki + TEXT ile yazı ekleniyor (video yüklü olmalı).
  Stil hedefi: sans-serif (pixel font DEĞİL), "görüntü kalitesi düşürülmüş" yazı; kenarlarda yumuşak/yarı saydam kare pikseller.
  Fontlar: Roboto Condensed (varsayılan), Oswald, Helvetica, Inter, Arial; weight Light/Regular/Bold.
  PIXELATE slider'ı 0–100: 0 = temiz, arttıkça daha pikselli. Üstel eşleme, yazı boyutuna oranlı (`getPixelSize`, `MIN_FONT_PX`).
  "Hard edges" kutusu: yarı saydam pikselleri 0/255'e sabitleyen eski keskin stil (varsayılan kapalı).
  Teknik: yazı küçük canvas'a anti-aliasing'li çizilir, imageSmoothing kapalı büyütülür (`#overlay`, iç çözünürlük = video çözünürlüğü). Sprite önbellekli (`clip.sprite`).
  Önizlemede sürükleyerek taşıma; T1 TEXT kanalında kaydırma/kısaltma; çakışan klipler şeritlere (lane) ayrılır, kanal yüksekliği büyür; Delete/Backspace ile silme.
  Önizlemede seçili yazının 4 köşesinde tutamaç var: köşeden çekince merkez sabit kalarak boyut değişiyor (`hitTestOverlay`, `getFrame`).
- EXPORT (FFmpeg, `ffmpeg-static` npm paketi): EXPORT butonu -> kaydet penceresi -> .mp4 (H.264 + AAC).
  Dosyalar: `preload.js` (köprü, window.pixelEdit), `main.js` (IPC: export:choose-path/run/cancel/reveal), `exporter.js` (filter_complex kurar, FFmpeg'i çalıştırır, ilerlemeyi "time=" satırlarından okur).
  Kullanılan her kaynak ayrı FFmpeg girdisi; video klipleri siyah zemine trim+setpts+scale/pad+overlay; sesi olmayan kaynakların ses klipleri atlanır; yazılar renderer'da videoyla aynı boyutta şeffaf PNG'ye çizilip enable=between(t,...) ile ekleniyor (önizlemeyle birebir); ses klipleri atrim+adelay+amix.
  İlerleme penceresi (CANCEL / SHOW IN FINDER / CLOSE). Kaynak dosyaların diskteki yolu `webUtils.getPathForFile` ile alınıp `src.path`'te tutuluyor.
- Undo/Redo: snapshot tabanlı (`takeSnapshot`, `pushHistory`, `record`, `undo`, `redo`; en fazla 100 adım).
  Her düzenlemeden önce klip dizilerinin JSON fotoğrafı undoStack'e; yeni düzenleme redoStack'i temizler; yeni video yüklenince geçmiş sıfırlanır.
  Sürüklemeler (timeline klibi, önizlemede taşıma/boyutlandırma) bırakınca tek adım; inspector'da input'lar ilk 'input'ta fotoğraf, 'change'de tek adım.
  Cmd+Z / Cmd+Shift+Z (Cmd+Y) ve timeline'daki UNDO/REDO butonları; yazı kutusundayken Cmd+Z kutunun kendi geri alması.
- Proje kaydet/aç (.pxe = JSON version 2: resolution, sources [{id, name, path, relativePath}], mediaClips, textClips (sprite hariç), nextId, view {pps, fit, time}).
  Version 1 (tek `source`) dosyalar main.js'te otomatik çevrilir (sourceId 1). Bulunamayan her video için "videoyu bul" penceresi.
  Cmd+S kaydet (ilk seferde "farklı kaydet"), Shift+Cmd+S farklı kaydet, Cmd+O aç, Cmd+E export. FILE menüsü (dropdown) aynı işleri yapıyor.
  main.js: project:save / project:open / project:locate-video. Video taşınmışsa önce tam yol, sonra projeye göre göreli yol denenir, o da yoksa kullanıcıya "videoyu bul" penceresi açılır.
  `openProject` önce tüm kaynakları yükler (`loadSource`, Promise.all), sonra klipleri ve görünümü uygular. Başlıkta proje adı + kaydedilmemişse " *" (`isDirty` = snapshot != savedKey).
  Kaydedilmemiş değişiklik varken: pencere kapanırsa main.js uyarı penceresi (will-prevent-unload), başka proje/video açarken confirm.
- Başlangıç ekranı (`initStartScreen`): uygulama açılınca + NEW PROJECT (video import), OPEN PROJECT..., RECENT PROJECTS listesi (ad, video, "x hours ago", yol).
  Liste main.js'te userData/recent-projects.json (en fazla 12); her kaydet/açta en üste çıkar. Silinmiş dosya "MISSING" olarak soluk görünür, X ile listeden kaldırılır.
  FILE > Recent Projects... ekranı tekrar açar; Esc / X kapatır. `openProject(filePath)` yol verilirse pencere açmadan direkt açar.
- Yazı efektleri (inspector > EFFECTS; klip alanları inEffect/inDur, outEffect/outDur, loopEffect; eski klipler `withEffectDefaults`):
  IN: depixelate, fade, dissolve (piksel piksel), typewriter, slide (4 yön), pop, glitch, scramble. OUT: pixelate, fade, dissolve, untype, slide (4 yön), shrink, glitch.
  LOOP: shake, blink, float, wave, rainbow, pulse (pixel pulse), glitch. Kullanıcı hepsini deneyip beğenmediklerini çıkartacak.
  `computeTextState(clip, t)` yazının t anındaki durumunu hesaplar (alpha, pixelate, dx/dy, scale, reveal, scramble, wave, color, glitch); önce loop, sonra in, sonra out.
  `drawTextClip(ctx, clip, t)` hem önizlemede hem export'ta aynı çizimi yapar. Rastgelelikler `hash()` ile deterministik (önizleme = export).
  Harf harf çizim (`buildChars`, sprite'ta `chars`/`wave`), efektli sprite önbelleği (`spriteCache`), glitch = kırmızı/camgöbeği kayma + dilim kaydırma.
  In+out süresi klipten uzunsa orantılı kısalır (`getTransitionDurations`). "PLAY THIS TEXT" yazıyı baştan oynatıp sonunda durur (`timeline.stopAt`).
  EFFECT SETTINGS (klip alanları): fxEase (smooth/linear/bounce/stepped -> `EASINGS`), loopSpeed (0.25-4x), loopStrength (0-200%),
  pixelSnap (kayma yazının piksel ızgarasına yuvarlanır, retro adımlı), typeCursor (daktilo/untype'ta █ imleç).
  Kalite: pop/shrink'te sprite esnetilmez, o boyutta yeniden çizilir (kare pikseller); slide yazının kutusuna göre tam ekran dışından gelir/çıkar;
  rainbow harf başına renk (sprite'ta `colors`); glitch v2 = RGB split + dikey sarsıntı + dilim kayması + renkli veri blokları; dissolve = `dissolveSprite`.
  EXPORT AKICILIĞI (kullanıcı 24 fps telefon videosunda altyazı titremesi bildirdi, düzeltildi):
  - Çıktı kare hızı = kaynağın en az 48'e ulaşan katı (`smoothFps`: 24->48, 25->50, 30->60), main'de `getExportFps` (IPC export:fps); yazı katmanları bu fps'te çizilir.
  - Yazı parçalarının başı/sonu çıktının kare ızgarasına yuvarlanır (bitişik parçalar arasında boşluk yok); still = enable gte/lt (yarı açık aralık).
  - PNG dizilerinin son karesi FFmpeg'de düşüyordu (özellikle döndürme bilgili telefon videolarında): tpad=stop_mode=clone:stop=1 + enable='lt(t,end)'.
  - Animasyon kareleri karenin ORTASINDAKİ andan çizilir (ilk kare efektin "boş" başlangıcına denk gelmesin).
  - Altyazı satırları/kelimeleri arasında milisaniyelik boşluk bırakılmaz (`buildSubtitleLines`, `buildWordLines`).
  - Testi: 07-export "WORD POP subtitles never vanish" (PHONE fixture: 1024x576 + 90° döndürme + 24 fps; eski kodda 12 kare kaybolur).
  Export: `renderTextLayers` -> hareketsiz kısım tek PNG (still), efektli kısım 30fps PNG dizisi (seq, FFmpeg'e -framerate ile girer, setpts ile kaydırılır).
- Snap (mıknatıs): klip kaydırma/kısaltma ve medya bırakma 0'a, playhead'e, diğer kliplerin başı/sonuna yapışır (`findSnap`, ekranda 10px = `SNAP_PX`).
  Yapışınca `#snapLine` görünür. SNAP butonu / N tuşu, tercih localStorage `pixelEditSnap` (varsayılan açık).
- Proje boyutu: önizlemedeki boyut etiketi (`#videoInfo`) / VIEW > Project Size: MATCH FIRST VIDEO, 16:9, 9:16, 1:1, 4:5, 4:3 (`changeResolution`).
  Yazı boyutları kısa kenara göre orantılanır. Undo snapshot'ı artık `res` ve `removed` (silinen videolar) da içeriyor.
- Ses: ses kliplerinde volume (0-200%), fadeIn, fadeOut (`AUDIO_DEFAULTS`, `audioProps`, `gainAt`). Önizlemede her kaynağın <audio>'su Web Audio GainNode'dan geçer
  (`connectAudio`; syncMedia her karede kazancı ayarlar). Export'ta volume + afade (`audioAdjust`, exporter.js). Bölünce fadeIn soldaki, fadeOut sağdaki parçada kalır.
  Inspector'daki sekme artık CLIP: video/ses klibi seçilince `#mediaProps` (ses klibinde VOLUME / FADE IN / FADE OUT).
- Timeline görselleri: `media-analysis.js` FFmpeg ile kareler (JPEG, en fazla 120) ve ses dalgası (saniyede 100 ölçüm) çıkarır (IPC media:thumbnails / media:peaks).
  `analyzeSource` import/açılışta arka planda çalışır; kliplerde canvas (`getClipCanvas`, önbellek `clipCanvasCache`): video = kare şeridi, ses = dalga + beyaz ses seviyesi/fade çizgisi.
  Sesi olmayan videonun ses klibi "NO AUDIO" (soluk, çizgili).
- Medya listesinden video silme (X): timeline'da kullanılıyorsa confirm ile klipleriyle birlikte; geri alınabilir (`removeSource`, `setSourceRemoved`; kaynak gizlenir, yok edilmez).
- Menüler: genel sistem (`data-menu` buton + `.dropdown`, `MENU_ACTIONS`, `MENU_OPENERS`, menü çubuğunda hover ile geçiş).
  EDIT (undo/redo/split/delete/araçlar/snap), VIEW (zoom, Project Size, Theme, Reset Panel Layout), HELP (Keyboard Shortcuts = `?` tuşu, About; `#helpModal`).
- JUICE (`js/juice.js`, ilk yüklenen dosya): aksiyonlara kısa pikselli animasyon + 8-bit ses (hepsi < 0.5 sn). Kullanıcı bunu uygulamanın ayırt edici özelliği olarak istedi.
  Sesler Web Audio ile kodla üretilir (`SOUNDS`, `tone`, `noise`, `playSound(name)`): cut, add, remove, text, move, snap, undo, redo, save, error, start, done, click, theme, open.
  Animasyonlar tam ekran `#fxLayer` canvas'ında parçacıklar (`addFx`, `spawnParticles`): slashFx (kesme), dustFx (ekleme/taşıma), shatterFx (silme), sparkleFx (yazı),
  ringFx (kaydet), confettiFx (export bitti), pixelWipe (tema değişimi; tema setTimeout ile garanti uygulanır). DOM animasyonları `animateEl(el, sınıf)`:
  clip-land (yeni klip düşüp oturur; `markLanded`, negatif animation-delay ile yeniden çizimde devam eder), status-type, shake (hata), pulse, pop-in, timeline-flash, snap-pop;
  menüler/pencereler steps() ile açılır. `setStatus(text, 'error')` = kırmızı + titreme + hata sesi.
  Ayarlar THEME sekmesinde FEEDBACK: UI sounds + volume, UI animations, pixel cursor (SVG piksel ok imleci), CRT scanlines (`uiPrefs`, localStorage `pixelEditUiPrefs`).
- Temalar: 15 hazır tema (`THEME_LIST`: neon, synthwave, vapor, retroblue, gameboy, terminal, amber, sunset, lava, ocean, ice, forest, midnight, mono, paper=açık tema),
  THEME sekmesinde palet kartları (`#presetGrid`). Sabit beyaz tonlar yerine color-mix(var(--text)) kullan ki açık temada da okunsun.
- OTOMATİK ALTYAZI (Whisper, tamamen bilgisayarda çalışır, internete ses gönderilmez): EDIT > Auto Subtitles, timeline'da AUTO SUBS, inspector SUBS sekmesi.
  Kullanıcı isteği: Türkçe + İngilizce (+ otomatik dil), "benim bilgisayarıma özel olmasın, uygulamanın özelliği olsun" -> modeller ilk kullanımda uygulama tarafından
  kullanıcının userData/models klasörüne indirilir (ilerleme çubuğuyla); Intel/Apple Silicon Mac, Windows, Linux.
  Kalite: BEST = onnx-community/whisper-large-v3-turbo_timestamped q4 (~760 MB, TR/EN en doğru; i7-7700HQ'da ~gerçek zamanlı), FAST = whisper-base_timestamped q8 (~80 MB, EN iyi, TR ~%15-20 hata).
  small modeli TR'de base'den iyi değildi, elendi. turbo q8 sessizlikte "Thank you." uydurdu; q4 temiz.
  Dosyalar: `transcriber.js` (utilityProcess: model yükleme/indirme, enerji tabanlı konuşma algılama, bölgeleri 25 sn paketleme, kelime zamanları,
  uydurma filtresi: sesi düşük yerdeki kelimeler + bilinen cümleler), `subtitles.js` (ana süreç: timeline ses karışımı -> 16kHz f32, motoru yönetir, iptal = süreci öldür),
  `exporter.js` `renderAudioMix` / `buildAudioFilters` (export ile ortak ses karışımı), `js/subtitles.js` (arayüz: pencere, satırlara bölme `buildSubtitleLines`,
  stiller CLASSIC / WORD POP / KARAOKE (`SUB_STYLES`), SUBS listesi, "apply style to all", `karaokeColors`, `retimeWords`, `splitWords`).
  Altyazılar normal yazı klipleri: `subtitle: true`, `words: [{t, s, e}]` (klibin başına göre), karaoke: `karaoke`, `karaokeColor`. Export'ta karaoke kelime başına tek resim.
  ÖNEMLİ: onnxruntime-node package.json `overrides` ile 1.23.2'ye sabit (1.24+ Intel Mac'i desteklemiyor). adm-zip güvenlik için 0.6.1'e override.
  Paketleme: aşağıda PAKETLEME (onnxruntime-node asar dışında; motor scriptleri asar içinde çalışıyor, smoke test doğruluyor).
- YAPAY ZEKA SESİ (TTS) + 8-BIT SES (bitcrusher):
  Model: Supertone/supertonic-3 (ONNX, OpenRAIL, ~400 MB, revision sabit), TR+EN tek modelde, 10 ses (F1-F5, M1-M5).
  İlk kullanımda uygulama userData/models/supertonic-3'e indirir (`voice.js` downloadModel, .part -> rename, iptal edilebilir).
  Kullanıcı referansı (Instagram reel sesi: enerjik genç kadın, ~281 Hz, ~197 kelime/dk) -> HYPE hazır ayarı = F2 + %40 F4, +5 yarım ton.
  Gerçek bir kişinin sesi izinsiz kopyalanmaz; sadece tarz yaklaşıklanır.
  Ölçüm (i7-7700HQ): ~2x gerçek zamandan hızlı; Whisper geri dinlemede TR/EN ~%0 hata. Ses karıştırma (blend) = stil vektörlerinin karışımı.
  Dosyalar: `speaker.js` (utilityProcess, KENDİ yazdığımız Supertonic çıkarımı: duration_predictor -> text_encoder -> vector_estimator (steps) -> vocoder;
  NFKD + harf indeksleri, dil tahmini, ~300 harf parçalama, seed'li rastgelelik, fitTo = süre modeliyle önce ölç, gerekirse hızlan (en fazla 1.6x),
  sessizlik kırpma, normalize), `voice.js` (ana süreç: indirme, motor, ham f32 -> WAV; perde rubberband=pitch:formant=preserved),
  `js/voice.js` (AI VOICE penceresi: okunacak satırlar (düzenlenebilir), hazır ayarlar HYPE/NARRATOR/CHIPMUNK/8-BIT BOT, 10 ses, blend, speed, pitch,
  dil AUTO/TR/EN, kalite BEST=10/FAST=5 adım, fit, one take, 8-bit; PREVIEW; EDIT VOICE ile klibi yerinde yenile; inspector READ ALOUD = seçili kelimeleri okut).
  Üretilen WAV'lar userData/voices'ta; her biri `kind: 'voice'` kaynağı (medya listesinde görünmez), klipler mediaClips'te `type: 'voice'`
  (voiceText, textId, voiceSettings) ve A2 VOICE kanalında, yazılar gibi şeritli (`assignLanes`). Yazı kaydırılınca bağlı sesi de kayar.
  Proje kaydında sadece kullanılan ses kaynakları; açarken dosyası silinmiş ses klipleri sessizce atlanır.
  İNGİLİZCE İÇİN KOKORO (kullanıcı: "neşeli kız sesi, daha insancıl/gerçekçi" istedi): onnx-community/Kokoro-82M-v1.0-ONNX (Apache-2.0, model.onnx fp32
  ~330 MB, revision sabit, 13 ses), userData/models/kokoro-82m. Fonetik: `phonemizer` npm (espeak-ng wasm). speaker.js `synthesizeKokoro`
  (yazı düzeltme + fonetik kokoro-js'ten uyarlandı; ses rengi = voice .bin'den cümle uzunluğuna göre satır). Hızlı (~gerçek zamanlı), Whisper ile %0 hata.
  Kokoro sesi (af_/bf_/am_/bm_) seçiliyken Türkçe satırlar otomatik Supertonic'le okunur (`trVoice`, varsayılan HYPE). `voice-text.js` = ortak dil tespiti.
  Varsayılan hazır ayar CHEERFUL = af_heart + %50 af_bella. Fit: Kokoro'da süre hızla düzgün değişmiyor (1.3x->1.4x duraklama atlanıyor), ikiye bölerek sığan en yavaş hız aranır.
  SMILE (0-100, kullanıcı "gülümseyerek konuşan kadın sesi" istedi): voice.js `smileFilters` = rubberband pitch 1+0.09*s formant=shifted
  (gülümseyince formantlar+perde yükselir) + highshelf 2800 Hz +4*s dB + alimiter. CHEERFUL %60, HYPE %40. Küçük Whisper tiz Türkçeyi zor anlıyor (büyük model %0).
  Elenenler: Chatterbox multilingual (Türkçesi kötü, neşesiz, ~10x yavaş, 1.5 GB) — kullanıcı dinleyip reddetti.
  8-BIT: ses kliplerinde crush/crushBits/crushRate (Hz)/crushMix (`CRUSH_DEFAULTS`, `CRUSH_PRESETS`); önizlemede AudioWorklet (`js/crusher-worklet.js`,
  zincir audio -> crusher -> gain), export'ta `exporter.js` `crushSamples` (AYNI hesap; klip önce f32'ye çıkarılıp işlenir, ayrı girdi olur).
  FFmpeg acrusher KULLANILMAZ (bazı ayarlarda hiç işlemiyor / nan veriyordu). Test: OfflineAudioContext ile worklet = crushSamples birebir.
  Timeline gövdesi artık dikey kaydırılabilir (çok şerit olunca), varsayılan --bottom-h 300.
- Git: private GitHub repo (KiwiDeluxe/pixel-edit), SSH ile push.
- Timeline düzenleme: oynatıcı artık timeline'ın kendi saatiyle çalışıyor (`timeline` objesi, `tick`, `syncMedia`).
  Video ve ses ayrı klipler (`mediaClips`: {type, sourceId, start, end, in}).
- Birden fazla video: her import bir "kaynak" (`sources`: {id, name, path, url, duration, width, height, video, audio, item}).
  Her kaynağın kendi muted `<video>`'su (`#frame` içinde üst üste) ve `<audio>`'su var; `syncMedia` o an çalan kaynağınkini gösterir/oynatır, diğerlerini durdurur.
  Proje çözünürlüğü (`project.width/height`) = ilk videonun boyutu; `#frame` bu oranda önizlemeye sığar, farklı oranlı videolar object-fit: contain ile siyah kenarlıklı (export'ta scale+pad).
  Import (çoklu seçim olur) -> kaynak + medya listesi satırı (küçük önizleme, süre, boyut, + = sona ekle) + timeline'ın sonuna eklenir (`importSource`, `appendSource`).
  Medya satırı timeline'a sürüklenebilir: klip üstüne bırakılırsa önüne/arkasına, boşluğa bırakılırsa oraya (`insertSourceAt`, `makeRoom`).
  FILE > New Project / Cmd+N (`newProject`, `clearProject`).
  Klipler (yazı/video/ses) gövdesinden kaydırılır, kenarından kısaltılır/uzatılır (kısaltırken komşunun içine giremez, kaynağın dışına uzayamaz).
  Video/ses klibi diğer kliplerin üstünden serbestçe sürüklenir; bırakınca MOUSE'un altındaki klibin önüne/arkasına "araya yerleşir" (rearrange: eski yer kapanır, yeni yerde açılır; A B C -> C'yi öne = C A B). Sürüklerken cyan çizgi girecek yeri gösterir (`findInsertTarget`, `applyRearrange`). Boş alana bırakılırsa olduğu yerde kalır.
  Kenar yakalama: klibin iki ucunun 10 ekran pikseli yakını da uzat/kısalt (`edgeAt`, `EDGE_PX`; seçim timeline'ı yeniden çizdiği için
  kenar seçimden ÖNCE ölçülür), yaklaşınca ↔ imleci ve beyaz tutamaç (.edge-left/.edge-right).
  CUT aracı (C) ile klibe tıklayınca o noktadan bölünür; S = playhead'den böl (seçili klip ya da altındaki tümü); V = SELECT; Delete/Backspace = seçili klibi sil.
  Video klibi olmayan yerde önizleme siyah. Boş timeline alanına bas-sürükle = scrub. Infinity süreli webm'ler otomatik düzeltiliyor.
  Timeline uzunluğu = en sondaki klibin bittiği an (`updateDuration`, `buildTracks` içinde her seferinde).
- Timeline zoom: konumlar piksel cinsinden (`timeline.pps` = saniye başına piksel), `#trackArea` yatay kaydırılır, içindeki `#trackContent` genişler.
  `-` / `+` / FIT butonları, klavyede - / = / 0, trackpad pinch ya da Cmd+tekerlek (mouse'un altındaki an sabit kalır, `setZoom`). En yakın 400px/sn.
  Cetvel zoom'a göre adım seçer (`RULER_STEPS`, 1 sn altı adımda 00:03.5 formatı). Oynarken playhead ekrandan çıkarsa timeline takip eder. Panel boyu değişince FIT modundaysa yeniden sığar (ResizeObserver).
  Zoom-out sınırı: timeline'ın 6 katı (en az 60 sn) ekrana sığar.
- Kanal yükseklikleri: etiketin alt kenarı (`.track-resizer`) sürüklenir, çift tık = varsayılan (`trackHeights`, `TRACK_DEFAULTS`, `setTrackHeight`,
  localStorage `pixelEditTrackHeights`). text/voice değeri şerit başına; klip görselleri yüksekliğe göre çizilir (`canvasHeightFor`); alçak kanalda `.clip-small`.
- YAZI KUTUSU (satır kaydırma): `clip.boxW` = kutu genişliği, videonun %'si (yeni yazılarda 90, 0/yok = kapalı, eski projeler değişmez).
  text.js `wrapLines`: paragraf kelime kelime bölünür, parçalar birleşince paragrafın aynısı -> harf sırası (chars/colors) bozulmaz; çok uzun kelime harf harf.
  Önizlemede seçili yazının sağ/sol kenar ortasında tutamaç (`frame.sides`): sürükle = genişlik (merkez sabit), köşeler hâlâ boyut.
  pop/shrink'te kutu da st.scale ile ölçeklenir (satırlar aynı yerden kırılır). Inspector: STYLE > Box width.
- VIDEO FX (video klibi seçilince inspector'da): fxPixelate (0-100, üstel blok), fxPalette (gameboy/pico8/nes/cga/vapor/sepia/mono),
  fxDither (4x4 Bayer), fxCrt (RGB kayması + her 3 proje satırında koyu çizgi + köşe karartması), fxVhs (satır takılmaları, kırmızı taşma,
  karıncalanma 24/sn, aşağı kayan şerit, solgunluk). Hazırlar: GAMEBOY/ARCADE/VHS/NES. TEK KOD `js/video-fx.js` (VideoFX): renderer'da klasik script,
  Node'da require. Önizleme: player.js `drawVideoFx` -> #fxCanvas (en fazla 960 genişlik, yavaşsa kendiliğinden düşer; seek sırasında son kare kalır).
  Export: exporter.js `prerenderVideoFx` = FFmpeg RGBA kareler -> VideoFX.apply (zaman = clip.start + k/fps) -> ffv1 ara dosya -> klibin girdisi.
  Boyutlar proje pikseli cinsinden, rastgelelik hash ile: önizleme = export.
- PIXELATE SOUND: ses kliplerinde tek slider `crushAmount` (0-100 -> `crushFromAmount`: 16->3 bit, 22k->2k Hz). Video seçiliyken SOUND bölümü
  aynı slider'la videonun kendi ses klibini (`linkedAudioClip`: aynı kaynak, aynı start/in) değiştirir.
- MÜZİK + FOTOĞRAF: import ses ve resim de alır (`kindOfFile`). src.kind: yok = video, 'music' (A3 MUSIC kanalı, şeritli, `AUDIO_KINDS`
  = voice + music: kendi <audio>'su, aynı anda çalabilir), 'image' (<img class="frame-image">, V1'de type 'video' klip, varsayılan 5 sn,
  kaynak süresi 36000 = pratikte sınırsız, in ortada; export'ta `-loop 1 -framerate fps` girdi, trim 0'dan; VIDEO FX çalışır).
  İlk eklenen fotoğrafsa proje boyutu onun, müzikse 1920x1080. Medya listesinde müzik ♪, fotoğraf PHOTO.
- KLİP HIZI: `clip.speed` (0.25-4x, inspector SPEED düğmeleri, `setClipSpeed`): video + eşi ses klibi (`linkedPartner`) birlikte,
  aynı kanallarda arkadakiler kayar. Kaynak anı = in + (t - start) x hız (`clipSpeed`); önizleme playbackRate; export video
  setpts=(PTS-STARTPTS)/hız, ses `atempoChain` (perde korunur); bölme/kısaltma/kareler/dalga hız hesaplı.
- GEÇİŞLER (video klibinde, VIDEO FX altında): transIn/transOut = fade/pixel/dissolve/wipe, transInDur/transOutDur. `VideoFX.resolve`
  o anki etkiyi hesaplar (fxFade, fxMask, pixel = blok büyür); önizleme ve export (prerender) aynı kod. Klibin ortasında canvas gizli.
- PAKETLEME: `npm run dist` -> dist/Pixel Edit-1.0.0.dmg (electron-builder, x64, imzasız: ilk açılışta sağ tık > Open).
  Sonra scripts/dmg-icon.js .dmg dosyasının Finder simgesini logo yapar (normalde standart disk simgesi; bu simge sadece bu Mac'te kalır).
  asarUnpack: ffmpeg-static, onnxruntime-node, sharp, @img. Hariç: onnxruntime-web, onnxruntime-node linux/win32, tests, voice-samples.
  `npm run dist:check` = paketlenmiş uygulamada PIXEL_EDIT_SMOKE=1 (main.js `smokeTest`: ffmpeg + ses motoru + altyazı motoru ping).
  LOGO (kullanıcı isteği): glitch'lenen büyük SİYAH piksel, glitch izleri beyaz + gri tonları. `npm run icon` (scripts/make-icon.js):
  64x64 -> build/icon.png (Mac ikonu), sade 16x16 -> assets/logo.png (üst bar + About, 4 sn'de bir kısa glitch animasyonu). electron devDependencies'te.
- RENKLİ ARKA PLAN (+ COLOR, MEDIA başlığı): 8 hazır renk + renk seçici (`addColor`, `COLOR_SWATCHES`). Kaynak = kind 'image' + `color`;
  resmi color-image.js (16x16 PNG, userData/colors, IPC media:color). Ekranı tamamen doldurur (önizleme object-fit fill / canvas tam,
  export scale oranı korumadan). Proje açılırken resim her zaman yeniden üretilir (main.js readProject).
- SİLME (kullanıcı isteği): Delete = SADECE seçili klip (videoyu silince sesi A1'de kalır); Shift+Delete / inspector "DELETE VIDEO + SOUND" /
  EDIT > Delete Video + Sound = eşiyle (`linkedPartner`) birlikte (`deleteSelected({ withLinked })`).
- RIPPLE (varsayılan açık, R / RIPPLE düğmesi, localStorage `pixelEditRipple`): silinen aralık V1 ve A1'de tamamen boşaldıysa
  arkasındaki HER ŞEY (yazı, ses, müzik dahil) sola kayar (`closeRange`). EDIT > Close Gaps (`closeGaps`, `mainGaps`).
- OTOMATİK KAYIT: kaydedilmemiş değişiklik varsa 30 sn'de bir userData/autosave/latest.pxe (`autosaveNow`; IPC autosave:write/info/open/clear,
  main.js `readProject` ortak okuma). Kaydedince / yeni proje / başka proje açınca silinir. Açılış ekranında "UNSAVED WORK FOUND · RECOVER"
  (`openProject(null, { recover: true })`: kurtarılan iş kaydedilmemiş durumda, asıl yolu korunur).
- KADRAJ (FRAME, görüntü kliplerinde): tZoom (%, 100 = sığdır), tX/tY (% çerçeve), tRot (derece) (`FRAME_DEFAULTS`, `frameProps`, `cssTransform`).
  FIT / FILL (`fillZoom`: siyah bant kalmayana kadar) / PIP / 90°. Önizlemede seçili klip sürüklenince kaydırılır, kesikli kadraj çerçevesi çizilir.
  Önizleme: elemana CSS transform (yüzdeler çerçeveye göre). Export: scale (W x zoom, sığdır) -> rotate (saydam köşe) -> overlay ortadan tX/tY.
- V2 OVERLAY (type 'overlay', `VISUAL_TYPES` = video + overlay): V1'in üstünde, sessiz görüntü (sesi A1'de kalır). Medyayı V2 satırına bırak
  ya da inspector MOVE TO V2 (`swapLayer`, hedef boşsa). Önizleme: kaynağın ikinci elemanı `layer2Element` (#layer2) + #fxCanvas2.
  Export: V1 sonra V2 aynı fonksiyonla. VIDEO FX geçişleri artık SAYDAMLIK ile (V2'de alttaki video görünür; prerender ffv1 bgra, V2 kenarları saydam).
- YAPAY ZEKA MOTORLARI BOŞTA KAPANIR: subtitles.js / voice.js `withJob`: iş bitince 2 dk boşta kalan motor süreci öldürülür (modeller 1-2 GB
  bellek tutuyordu, tam testte sonraki video testlerini sıkıştırıyordu). Testlerde PIXEL_EDIT_WORKER_IDLE_MS=5000.
- Kopyala/yapıştır/çoğalt: Cmd+C / Cmd+V (playhead'e) / Cmd+D (klibin arkasına), EDIT menüsünde de (`clipboard`, `placeCopy`; video/ses `makeRoom` ile yer açar).
  Ok tuşları = 1 kare (1/30 sn), Shift = 1 sn, Home/End = baş/son.

## Dosya yapısı
- Ana süreç (Node): `main.js` (pencere + IPC), `preload.js` (köprü, window.pixelEdit), `exporter.js` (FFmpeg export), `media-analysis.js` (kareler + ses dalgası),
  `subtitles.js` + `transcriber.js` (altyazı), `voice.js` + `speaker.js` + `voice-text.js` (yapay zeka sesi). Paketleme: `build/` (ikon), `scripts/`.
- Arayüz: `index.html`, `style.css`, `js/` klasörü. js/ dosyaları klasik script, hepsi AYNI global alanı paylaşır; sırası index.html'de:
  juice → helpers → video-fx → theme → state → history → media → audio → player → timeline → text → effects → text-ui → export → project → start-screen → menus → layout → app.
  `js/app.js` en sonda (init'i çağırır). Yüklenirken hemen çalışan kod başka dosyadaki bir şeye ihtiyaç duyuyorsa o dosya önce yüklenmeli
  (fonksiyonların içindeki çağrılar sorun değil). Yeni kodu konusuna uygun dosyaya koy; yeni dosya eklersen index.html'e doğru sıraya ekle.

## Testler (ÖNEMLİ)
- `npm test` uygulamayı gerçekten açıp tests/specs/*.test.js'i çalıştırır (~6 dk, en sonda spec başına süreler ⏱), sonunda ✅/❌ özeti. Belirli testler: `npm test -- media export`.
- HIZ (kullanıcı bekletilmekten şikayetçi): geliştirirken sadece ilgili spec'leri koş; commit öncesi TEK tam test (testler çalışırken kod
  dosyalarını düzenleme: her spec uygulamayı diskten yeniden yükler). Kaçan test olursa sadece onu tekrar koş, tam testi baştan koşma.
  .dmg'yi sadece kullanıcı isterse yeniden üret (~5 dk). Paralel iki kol denendi: 4 çekirdekte kazanç yok (her spec 2x yavaşladı), kaldırıldı.
- Her değişiklikten SONRA ve commit'ten ÖNCE `npm test` çalıştır; hepsi geçmeden commit atma. Yeni özellik = yeni/güncellenmiş test.
- tests/run.js: test videolarını FFmpeg ile üretir (tests/.fixtures, git'e girmez), sahte kaydet/aç pencereleri (dialogs.saveQueue/openQueue),
  ayrı userData (gerçek ayarlara dokunmaz), setBackgroundThrottling(false). Yardımcılar: js, importFixture, key, drag, waitFor,
  frameColor / countPixels / audioLevel / audioFreq / probe (export edilen videoyu ölçmek için).
- Specs: 01-basics, 02-media, 03-edit, 04-text, 05-audio, 06-project, 07-export, 08-juice, 09-subtitles, 10-voice (ses modeli de tests/.models'e iner), 11-videofx, 12-more-media (müzik, fotoğraf, hız, geçişler), 13-layout (ripple, otomatik kayıt, kadraj, V2), 14-color.
- Altyazı testleri macOS `say` ile TR/EN konuşma videosu üretir, doğruluğu kelime hata oranıyla ölçer; FAST modeli kullanır.
  Modeller tests/.models'te saklanır (git'e girmez; ilk çalıştırmada uygulamanın kendi indirme sistemiyle iner).
  BEST modeli de test etmek için: `PIXEL_EDIT_FULL_TESTS=1 npm test -- subtitles` (ilk sefer ~760 MB indirir).

## Sıradaki işler
1. Kullanıcının efekt / animasyon / ses geri bildirimi (beğenmediklerini çıkar / ayarla).
2. Kullanıcının AI VOICE / 8-bit geri bildirimi.
3. GIF export, sticker/8-bit ses kütüphanesi, RPG diyalog kutusu, Apple Silicon (arm64) paketi.

## Git
- Commit ve push'u Claude yapar (iş bitip `npm test` geçince). Commit mesajları Türkçe, kısa.
- Commit mesajlarına "Co-Authored-By: Claude ..." satırı EKLENMEZ (kullanıcı GitHub'da ortak yazar olarak görünmesini istemiyor). PR açılırsa "Generated with Claude Code" satırı da eklenmez.

## Kod stili
- JS: arrow function'lar, `document.querySelector`, `forEach`, işleri `initTheme`, `initMedia` gibi ayrı init fonksiyonlarına bölüp en sonda tek `init()` çağırmak.
- Arayüz profesyonel ve pikselize olmalı.