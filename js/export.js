// Export: timeline'ı FFmpeg işine çevirme, yazı katmanları, ilerleme penceresi.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

/* ---------- EXPORT ---------- */


const canvasToPng = async (canvas) => {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
};

/*
  Yazı katmanlarını export için hazırla (önizlemedeki drawTextClip ile birebir aynı çizim).
  Hareketsiz kısım = tek PNG ("still"), efektli kısım = kare kare PNG dizisi ("seq").
  Örn. fade in + fade out olan yazı: [giriş kareleri] [tek resim] [çıkış kareleri].
  Sürekli (loop) efekt varsa yazının tamamı kare kare.
*/
const renderTextLayers = async (fps, onProgress) => {
  const canvas = document.createElement('canvas');
  canvas.width = project.width;
  canvas.height = project.height;
  const ctx = canvas.getContext('2d');
  const drawAt = (clip, t) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawTextClip(ctx, clip, t);
  };

  const plan = [];
  textClips.forEach((clip) => {
    const { inDur, outDur } = getTransitionDurations(clip);
    if (clip.loopEffect && clip.loopEffect !== 'none') {
      plan.push({ clip, anim: true, start: clip.start, end: clip.end });
      return;
    }
    if (clip.karaoke && clip.words && clip.words.length) {
      if (inDur > 0 || outDur > 0) {
        plan.push({ clip, anim: true, start: clip.start, end: clip.end }); // efektliyse kare kare
        return;
      }
      // her kelime başladığında görünüm değişir: aralar tek resim
      const cuts = [clip.start, ...clip.words.map((w) => clip.start + w.s).filter((t) => t > clip.start && t < clip.end), clip.end];
      cuts.slice(0, -1).forEach((start, i) => {
        if (cuts[i + 1] - start > 0.001) plan.push({ clip, anim: false, start, end: cuts[i + 1] });
      });
      return;
    }
    if (inDur > 0) plan.push({ clip, anim: true, start: clip.start, end: clip.start + inDur });
    if (clip.end - outDur - (clip.start + inDur) > 0.001) {
      plan.push({ clip, anim: false, start: clip.start + inDur, end: clip.end - outDur });
    }
    if (outDur > 0) plan.push({ clip, anim: true, start: clip.end - outDur, end: clip.end });
  });

  /*
    KARE IZGARASI: her parçanın başı ve sonu çıktının kare zamanlarına (1/fps'in katları) yuvarlanır.
    Bitişik parçalar aynı sınırı paylaştığı için aralarında boşluk kalmaz (yoksa yazı bazı karelerde kaybolup titrer).
  */
  const toFrame = (t) => Math.round(t * fps);
  plan.forEach((seg) => {
    seg.startF = toFrame(seg.start);
    seg.endF = toFrame(seg.end);
  });
  const segments = plan.filter((seg) => seg.endF > seg.startF);
  const total = segments.reduce((sum, seg) => sum + (seg.anim ? seg.endF - seg.startF : 1), 0);
  let done = 0;
  const layers = [];

  for (const seg of segments) {
    if (exportCancelRequested) return null; // hazırlanırken CANCEL'a basıldı
    const start = seg.startF / fps;
    const end = seg.endF / fps;
    if (!seg.anim) {
      drawAt(seg.clip, (start + end) / 2);
      layers.push({ type: 'still', start, end, png: await canvasToPng(canvas) });
      done++;
      continue;
    }
    const frames = [];
    for (let f = seg.startF; f < seg.endF; f++) {
      if (exportCancelRequested) return null;
      // karenin ORTASINDAKİ an: ilk kare efektin tam başlangıcına (ör. pop'ta boyut 0 = görünmez) denk gelmesin
      const t = clamp((f + 0.5) / fps, seg.clip.start, seg.clip.end - 1e-4);
      drawAt(seg.clip, t);
      frames.push(await canvasToPng(canvas));
      done++;
      if (done % 5 === 0) onProgress(done / total);
    }
    layers.push({ type: 'seq', start, end, fps, frames });
  }
  return layers;
};

const showExportState = ({ title, progress, detail, done }) => {
  document.querySelector('#exportModal').hidden = false;
  if (title !== undefined) document.querySelector('#exportTitle').textContent = title;
  if (progress !== undefined) document.querySelector('#exportBar').style.width = progress * 100 + '%';
  if (detail !== undefined) document.querySelector('#exportDetail').textContent = detail;
  document.querySelector('#exportCancel').hidden = !!done;
  document.querySelector('#exportClose').hidden = !done;
};

let lastExportPath = '';
let exportRunning = false; // geç gelen ilerleme mesajları "DONE!" yazısını ezmesin
// CANCEL'a basıldı mı? Yazı katmanları hazırlanırken (FFmpeg daha başlamadan) de iptal edilebilsin diye
let exportCancelRequested = false;

const showExportCancelled = () => {
  showExportState({ title: 'CANCELLED', progress: 0, detail: '', done: true });
  setStatus('EXPORT CANCELLED');
  return { ok: false, cancelled: true };
};

// Klibin FFmpeg'e giden bilgileri (ses ayarları + 8-bit efekt dahil)
const pickClip = (clip) => {
  const { volume, fadeIn, fadeOut, crush, crushBits, crushRate, crushMix } = audioProps(clip);
  return {
    sourceId: clip.sourceId, start: clip.start, end: clip.end, in: clip.in, speed: clipSpeed(clip), volume, fadeIn, fadeOut,
    crush: crush ? { bits: crushBits, rate: crushRate, mix: crushMix / 100 } : null,
    // VIDEO FX (sadece video kliplerinde): exporter aynı js/video-fx.js koduyla işler
    fx: VISUAL_TYPES.includes(clip.type) && VideoFX.isActive(videoFxProps(clip)) ? VideoFX.pick(clip) : null,
    // kadraj (zoom / kaydır / döndür)
    ...(VISUAL_TYPES.includes(clip.type) ? (({ tZoom, tX, tY, tRot }) => ({ tZoom, tX, tY, tRot }))(frameProps(clip)) : {})
  };
};

// Asıl export: timeline'ı bir "iş" paketine çevirip ana sürece (FFmpeg'e) yolla
const runExport = async (outPath) => {
  const video = getRes();
  pause();
  exportCancelRequested = false;
  document.querySelector('#exportReveal').hidden = true;
  showExportState({ title: 'PREPARING...', progress: 0, detail: outPath, done: false });

  // fontlar yüklü olsun ki yazılar doğru çizilsin
  await document.fonts.ready;
  const byTime = (a, b) => a.start - b.start;
  // sadece timeline'da kullanılan videolar FFmpeg'e girdi olarak verilir
  const used = new Set(mediaClips.map((c) => c.sourceId));
  // kind: fotoğraflar FFmpeg'e döngülü tek kare olarak girer
  const jobSources = sources.filter((src) => used.has(src.id)).map(({ id, path, kind, color }) => ({ id, path, kind, color }));
  // çıktı kare hızı: VİDEOLARIN hızının en az 48 fps'e ulaşan katı (yazı animasyonları önizlemedeki gibi akıcı olsun)
  const videoSources = sources.filter((src) => used.has(src.id) && !src.kind).map(({ id, path }) => ({ id, path }));
  const { outFps } = await window.pixelEdit.getExportFps(videoSources);
  const job = {
    sources: jobSources,
    fps: outFps,
    outPath,
    width: project.width,
    height: project.height,
    duration: timeline.duration,
    videoClips: mediaClips.filter((c) => c.type === 'video').sort(byTime).map(pickClip),
    overlayClips: mediaClips.filter((c) => c.type === 'overlay').sort(byTime).map(pickClip), // V2: V1'in üstünde
    // A1 (videoların sesi) + A2 (yapay zeka sesleri) + A3 (müzik) birlikte karışır
    audioClips: mediaClips.filter((c) => ['audio', 'voice', 'music'].includes(c.type)).sort(byTime).map(pickClip),
    layers: await renderTextLayers(outFps, (progress) => {
      showExportState({ title: `PREPARING TEXT... ${Math.round(progress * 100)}%`, progress });
    })
  };

  if (exportCancelRequested || !job.layers) {
    return showExportCancelled();
  }

  showExportState({ title: 'RENDERING...' });
  setStatus('EXPORTING...');
  playSound('start');
  exportRunning = true;
  const result = await window.pixelEdit.exportVideo(job);
  exportRunning = false;

  if (result.ok) {
    lastExportPath = result.outPath;
    document.querySelector('#exportReveal').hidden = false;
    showExportState({ title: 'DONE!', progress: 1, detail: result.outPath, done: true });
    setStatus('EXPORTED: ' + result.outPath.split('/').pop());
    playSound('done');
    confettiFx();
  } else if (result.cancelled) {
    showExportCancelled();
  } else {
    showExportState({ title: 'EXPORT FAILED', detail: result.error, done: true });
    setStatus('EXPORT FAILED', 'error');
  }
  return result;
};

const startExport = async () => {
  if (!timeline.duration) {
    setStatus('IMPORT A VIDEO FIRST', 'error');
    return;
  }
  if (sources.some((src) => !src.removed && !src.path)) {
    setStatus('CANNOT FIND A SOURCE FILE ON DISK', 'error');
    return;
  }
  const baseName = projectPath ? getProjectName() : (sources.find((src) => !src.removed) || sources[0]).name.replace(/\.[^.]+$/, '');
  const outPath = await window.pixelEdit.chooseExportPath(baseName + '_pixel.mp4');
  if (outPath) {
    runExport(outPath);
  }
};

const initExport = () => {
  if (!window.pixelEdit) {
    return; // köprü yoksa (tarayıcıda açılmışsa) export yok
  }
  document.querySelector('#exportBtn').addEventListener('click', startExport);
  document.querySelector('#exportCancel').addEventListener('click', () => {
    exportCancelRequested = true; // hazırlık aşamasındaysa orada dur
    window.pixelEdit.cancelExport(); // FFmpeg çalışıyorsa onu durdur
  });
  document.querySelector('#exportClose').addEventListener('click', () => {
    document.querySelector('#exportModal').hidden = true;
  });
  document.querySelector('#exportReveal').addEventListener('click', () => {
    window.pixelEdit.revealFile(lastExportPath);
  });

  window.pixelEdit.onExportProgress((progress) => {
    if (!exportRunning) return;
    showExportState({ progress, title: `RENDERING... ${Math.round(progress * 100)}%` });
  });
};
