// EXPORT: timeline'ı FFmpeg ile tek bir .mp4 dosyasına çevirir.
// Arayüz bize bir "iş" (job) yollar: kaynak video, klipler ve yazıların PNG resimleri.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const VideoFX = require('./js/video-fx');

// Paketlenmiş uygulamada FFmpeg app.asar'ın dışında durur
const ffmpegPath = require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked');

let currentProcess = null;
const fxProcesses = new Set(); // VIDEO FX hazırlanırken çalışan FFmpeg'ler (iptal için)
let cancelled = false;

const num = (n) => Number(n).toFixed(3);
const exact = (n) => Number(n).toFixed(6); // kare sınırları için daha hassas

/*
  AKICI KARE HIZI: uygulama önizlemeyi ekranın hızında (~60 fps) çizer. Export kaynağın hızında (ör. 24 fps)
  kalırsa yazı animasyonları kesik kesik görünür. Çıktı, kaynak hızının en az 48 fps'e ulaşan KATI olur:
  24 -> 48, 25 -> 50, 30 -> 60, 60 -> 60. Kat olduğu için videonun kendi hareketi bozulmaz (her kare tam 2 kez).
*/
const smoothFps = (fps) => {
  if (!fps || !Number.isFinite(fps)) return 60;
  if (fps >= 48) return Math.min(fps, 60);
  return fps * Math.ceil(48 / fps);
};

// Kullanılan videoların en yüksek kare hızı ve buna göre çıktı kare hızı
const getExportFps = async (sources) => {
  let sourceFps = 0;
  for (const source of sources) {
    sourceFps = Math.max(sourceFps, (await probeSource(source.path)).fps);
  }
  return { sourceFps: sourceFps || 30, outFps: smoothFps(sourceFps || 30) };
};

// FFmpeg'i çalıştır, yazdığı her satırı onLine'a ver
const runFfmpeg = (args, onLine) =>
  new Promise((resolve) => {
    const proc = spawn(ffmpegPath, args);
    currentProcess = proc;
    let log = '';
    proc.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      log = (log + text).slice(-4000);
      if (onLine) onLine(text);
    });
    proc.on('close', (code) => {
      currentProcess = null;
      resolve({ code, log });
    });
  });

// Bir videoda ses var mı, kaç FPS?
const probeSource = async (sourcePath) => {
  const { log } = await runFfmpeg(['-hide_banner', '-i', sourcePath]);
  const fps = log.match(/(\d+(?:\.\d+)?) fps/);
  return {
    hasAudio: /Stream #.*Audio:/.test(log),
    fps: fps ? parseFloat(fps[1]) : 30
  };
};

/*
  FİLTRE ZİNCİRİ (filter_complex) nasıl kuruluyor:
  - Girdiler: önce kullanılan videolar (0, 1, 2...), sonra yazı PNG'leri.
  - Video: timeline boyunca siyah bir zemin. Her video klibi kendi kaynağından ilgili parçayı kesip (trim)
    proje boyutuna sığdırıp (scale + pad = siyah kenarlık), timeline'daki yerine kaydırıp (setpts)
    zeminin üstüne koyuyor (overlay). Boşluklar siyah kalıyor.
  - Yazılar: "katmanlar" halinde geliyor, hepsi proje boyutunda şeffaf PNG.
    still = tek resim, sadece kendi zaman aralığında (enable=between(t, start, end)) üste eklenir.
    seq   = efektli kısım, kare kare PNG dizisi; zamanında başlasın diye setpts ile kaydırılır.
  - Ses: timeline boyunca sessizlik. Her ses klibi kesilip (atrim) yerine geciktirilerek (adelay)
    sessizlikle karıştırılıyor (amix).
*/
// atempo tek seferde 0.5-2 arası güvenli: 0.25x = 0.5 x 0.5, 4x = 2 x 2
const atempoChain = (speed) => {
  if (!speed || Math.abs(speed - 1) < 1e-6) return '';
  const parts = [];
  let s = speed;
  while (s > 2) {
    parts.push(2);
    s /= 2;
  }
  while (s < 0.5) {
    parts.push(0.5);
    s /= 0.5;
  }
  parts.push(s);
  return parts.map((p) => `atempo=${p.toFixed(5)},`).join('');
};

// FFmpeg girdisi: fotoğraf döngülü tek kare (export kare hızında), diğerleri normal dosya
const inputArgs = (source, fps) =>
  source.kind === 'image' ? ['-loop', '1', '-framerate', String(fps || 30), '-i', source.path] : ['-i', source.path];

// Ses klibinin seviyesi ve fade'leri: volume=1.5 (= %150), afade=t=in (başta), afade=t=out (sonda)
const audioAdjust = (clip, len) => {
  let chain = '';
  if (clip.volume != null && clip.volume !== 100) chain += `volume=${(clip.volume / 100).toFixed(3)},`;
  if (clip.fadeIn > 0) chain += `afade=t=in:st=0:d=${num(Math.min(clip.fadeIn, len))},`;
  if (clip.fadeOut > 0) {
    const d = Math.min(clip.fadeOut, len);
    chain += `afade=t=out:st=${num(len - d)}:d=${num(d)},`;
  }
  return chain;
};

/*
  8-BIT SES EFEKTİ (bitcrusher): önizlemedeki js/crusher-worklet.js ile AYNI hesap (ikisini birlikte değiştir).
  data: iç içe kanallar (L R L R ...). bits: ses basamağı, rate: saniyede kaç örnek tutulur (Hz), mix: 0-1.
  (FFmpeg'in acrusher filtresi bazı ayarlarda hiç işlemiyor / nan üretiyordu, o yüzden kendimiz yapıyoruz.)
*/
const crushSamples = (data, channels, sampleRate, { bits, rate, mix }) => {
  const q = Math.pow(2, Math.round(bits) - 1);
  const step = Math.min(1, rate / sampleRate);
  const held = new Float32Array(channels);
  let phase = 1;
  for (let i = 0; i < data.length; i += channels) {
    phase += step;
    const take = phase >= 1;
    if (take) phase -= 1;
    for (let c = 0; c < channels; c++) {
      const x = data[i + c];
      if (take) held[c] = Math.round(x * q) / q;
      data[i + c] = x * (1 - mix) + held[c] * mix;
    }
  }
  return data;
};

// Efektli klibin sesini kaynaktan çıkar, işle, ham dosya olarak yaz (export'ta ayrı girdi olur)
const prerenderCrush = async (sourcePath, clip, outPath) => {
  const len = (clip.end - clip.start) * (clip.speed || 1); // kaynaktaki uzunluk
  const { code } = await runFfmpeg([
    '-hide_banner', '-y', '-ss', num(clip.in), '-t', num(len), '-i', sourcePath,
    '-vn', '-ac', '2', '-ar', '48000', '-f', 'f32le', outPath
  ]);
  if (code !== 0) return false;
  const bytes = fs.readFileSync(outPath);
  const data = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  crushSamples(data, 2, 48000, clip.crush);
  fs.writeFileSync(outPath, Buffer.from(data.buffer, data.byteOffset, data.byteLength));
  return true;
};

/*
  VIDEO FX: efektli video klibi önce kare kare işlenir (önizlemedeki js/video-fx.js'in AYNISI),
  kayıpsız (ffv1) ara dosyaya yazılır; export'ta klibin kaynağı bu dosya olur.
  çöz (FFmpeg, proje boyutuna sığdırılmış RGBA kareler) -> işle (JS) -> kodla (FFmpeg)
*/
const prerenderVideoFx = (source, clip, job, outPath, onFrame) =>
  new Promise((resolve) => {
    const W = job.width;
    const H = job.height;
    const fps = job.fps || 30;
    const len = clip.end - clip.start;
    const isImage = source.kind === 'image';
    const speed = isImage ? 1 : clip.speed || 1;
    // fotoğraf: döngülü tek kare; video: kaynaktan len x hız saniye, zaman damgaları hıza bölünür
    const input = isImage
      ? ['-loop', '1', '-framerate', String(fps), '-t', num(len), '-i', source.path]
      : ['-ss', num(clip.in), '-t', num(len * speed), '-i', source.path];
    const decoder = spawn(ffmpegPath, [
      '-hide_banner', ...input, '-an',
      // V1: kenarlar siyah; V2 (overlay): kenarlar saydam. Saydamlık geçişler için korunur (rgba -> ffv1 bgra)
      '-vf', `${speed !== 1 ? `setpts=(PTS-STARTPTS)/${speed},` : ''}scale=${W}:${H}${source.color ? '' : ':force_original_aspect_ratio=decrease'},format=rgba,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=${clip.layer2 ? 'black@0' : 'black'},setsar=1,fps=${fps}`,
      '-frames:v', String(Math.round(len * fps)),
      '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'
    ]);
    const encoder = spawn(ffmpegPath, [
      '-hide_banner', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(fps), '-i', '-',
      '-c:v', 'ffv1', '-pix_fmt', 'bgra', outPath
    ]);
    fxProcesses.add(decoder);
    fxProcesses.add(encoder);
    const frameSize = W * H * 4;
    let frame = Buffer.alloc(frameSize);
    let filled = 0;
    let index = 0;
    const ctx = { projectWidth: W, projectHeight: H, time: 0 };

    decoder.stdout.on('data', (chunk) => {
      let offset = 0;
      while (offset < chunk.length) {
        const take = Math.min(frameSize - filled, chunk.length - offset);
        chunk.copy(frame, filled, offset, offset + take);
        filled += take;
        offset += take;
        if (filled === frameSize) {
          // karenin timeline'daki anı (gürültü/VHS şeridi önizlemedekiyle aynı ana göre)
          ctx.time = clip.start + index / fps;
          VideoFX.apply(frame, W, H, VideoFX.resolve(clip.fx, index / fps, len), ctx); // geçişler o kareye göre
          if (!encoder.stdin.write(frame)) {
            decoder.stdout.pause();
            encoder.stdin.once('drain', () => decoder.stdout.resume());
          }
          frame = Buffer.alloc(frameSize); // yazılan kare kuyrukta, yenisine geç
          filled = 0;
          index++;
          onFrame(index / Math.max(1, len * fps));
        }
      }
    });
    decoder.on('close', () => encoder.stdin.end());
    encoder.stdin.on('error', () => {}); // iptalde boru kapanırsa sessiz geç
    encoder.on('close', (code) => {
      fxProcesses.delete(decoder);
      fxProcesses.delete(encoder);
      resolve(code === 0 && !cancelled);
    });
  });

const buildFilters = (job, probes) => {
  const { width: W, height: H, duration: D } = job;
  const filters = [];
  // kaynak id -> FFmpeg girdi numarası
  const inputOf = new Map(job.sources.map((source, i) => [source.id, i]));
  const fps = job.fps || (probes.length ? probes[0].fps : 30);

  filters.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${num(D)}[base]`);
  let current = 'base';

  // V1 sonra V2: her görüntü klibi kadrajına göre (zoom / döndür / kaydır) zeminin üstüne konur
  [...job.videoClips, ...(job.overlayClips || [])].forEach((clip, i) => {
    const len = clip.end - clip.start;
    const source = job.sources[inputOf.get(clip.sourceId)] || {};
    // VIDEO FX'li klip önceden işlendi: ayrı girdi, zaten kesilmiş ve hızı uygulanmış (baştan başlar)
    // fotoğraf: döngülü tek kare, baştan kesilir. Hız: kaynaktan len x hız saniye alınır, zaman damgaları hıza bölünür
    const pre = clip.prerendered != null;
    const input = pre ? clip.prerendered : inputOf.get(clip.sourceId);
    const speed = pre || source.kind === 'image' ? 1 : clip.speed || 1;
    const from = pre || source.kind === 'image' ? 0 : clip.in;
    const pts = speed !== 1 ? `(PTS-STARTPTS)/${speed}` : 'PTS-STARTPTS';
    // KADRAJ: önce çerçeveye sığdır (x zoom), varsa döndür (köşeler saydam), sonra ortadan tX/tY kadar kaydırıp koy
    const zoom = (clip.tZoom || 100) / 100;
    const rot = ((clip.tRot || 0) * Math.PI) / 180;
    const fitW = Math.max(2, Math.round(W * zoom));
    const fitH = Math.max(2, Math.round(H * zoom));
    const rotate = rot ? `,format=rgba,rotate=${rot.toFixed(6)}:ow='rotw(${rot.toFixed(6)})':oh='roth(${rot.toFixed(6)})':c=none` : '';
    const x = `(main_w-overlay_w)/2+${num(((clip.tX || 0) / 100) * W)}`;
    const y = `(main_h-overlay_h)/2+${num(((clip.tY || 0) / 100) * H)}`;
    filters.push(
      `[${input}:v]trim=start=${num(from)}:end=${num(from + len * speed)},` +
        `setpts=${pts}+${num(clip.start)}/TB,` +
        // renkli arka plan ekranı tamamen doldurur (oranı korunmaz)
        `scale=${fitW}:${fitH}${source.color && !pre ? '' : ':force_original_aspect_ratio=decrease'},setsar=1${rotate}[v${i}]`
    );
    filters.push(`[${current}][v${i}]overlay=x='${x}':y='${y}':eof_action=pass[vb${i}]`);
    current = `vb${i}`;
  });

  job.layers.forEach((layer, i) => {
    const input = job.sources.length + i; // önce videolar, sonra yazı katmanları
    if (layer.type === 'still') {
      // [start, end) aralığı, kare ızgarasına hizalı: bitişik parçalar arasında boşluk ya da çakışma kalmaz
      filters.push(
        `[${current}][${input}:v]overlay=0:0:enable='gte(t,${exact(layer.start - 0.0005)})*lt(t,${exact(layer.end - 0.0005)})'[t${i}]`
      );
    } else {
      // Son kare düşmesin: dizinin son karesini bir kare uzat (tpad), ama tam bitiş anında kapat (enable).
      // (yoksa FFmpeg son kareyi okuyunca "dizi bitti" deyip o kareyi göstermeden geçiyor -> yazı bir kare kaybolur)
      filters.push(`[${input}:v]setpts=PTS-STARTPTS+${exact(layer.start)}/TB,tpad=stop_mode=clone:stop=1[ls${i}]`);
      filters.push(`[${current}][ls${i}]overlay=0:0:eof_action=pass:enable='lt(t,${exact(layer.end - 0.0005)})'[t${i}]`);
    }
    current = `t${i}`;
  });

  // H.264 çift sayı genişlik/yükseklik ister
  filters.push(`[${current}]scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p[vout]`);

  return [...filters, ...buildAudioFilters(job, probes)].join(';');
};

// SES KARIŞIMI: timeline boyunca sessizlik + her ses klibi yerine (export ve altyazı aynı karışımı kullanır)
const buildAudioFilters = (job, probes) => {
  const inputOf = new Map(job.sources.map((source, i) => [source.id, i]));
  const filters = [`anullsrc=r=48000:cl=stereo,atrim=duration=${num(job.duration)}[silence]`];
  // sesi olmayan videoların ses klipleri atlanır
  const audioClips = job.audioClips.filter((clip) => clip.prerendered != null || probes[inputOf.get(clip.sourceId)].hasAudio);
  const audioLabels = ['[silence]'];

  audioClips.forEach((clip, i) => {
    const len = clip.end - clip.start;
    const delayMs = Math.round(clip.start * 1000);
    // 8-bit efektli klipler önceden işlenip ayrı girdi oldu (zaten kesilmiş: baştan başlar)
    // hız: kaynaktan len x hız saniye alınır, atempo ile (perde korunarak) timeline süresine sıkıştırılır
    const speed = clip.speed || 1;
    const source = clip.prerendered != null
      ? `[${clip.prerendered}:a]atrim=end=${num(len * speed)},asetpts=PTS-STARTPTS,`
      : `[${inputOf.get(clip.sourceId)}:a]atrim=start=${num(clip.in)}:end=${num(clip.in + len * speed)},asetpts=PTS-STARTPTS,`;
    filters.push(
      source + atempoChain(speed) +
        audioAdjust(clip, len) +
        `aresample=48000,aformat=channel_layouts=stereo,adelay=${delayMs}:all=1[a${i}]`
    );
    audioLabels.push(`[a${i}]`);
  });
  filters.push(`${audioLabels.join('')}amix=inputs=${audioLabels.length}:duration=first:normalize=0[aout]`);
  return filters;
};

/*
  ALTYAZI İÇİN SES: timeline'da duyulan sesin aynısını (kesimler, ses seviyeleri, fade'ler dahil)
  Whisper'ın istediği biçimde (16 kHz, tek kanal, 32-bit float) bir dosyaya yaz.
  Dönüş: { ok, hasAudio } — timeline'da hiç sesli klip yoksa hasAudio: false
*/
const renderAudioMix = async (job, outPath) => {
  const probes = [];
  for (const source of job.sources) {
    probes.push(await probeSource(source.path));
  }
  const inputOf = new Map(job.sources.map((source, i) => [source.id, i]));
  const hasAudio = job.audioClips.some((clip) => probes[inputOf.get(clip.sourceId)].hasAudio);
  if (!hasAudio) {
    return { ok: false, hasAudio: false };
  }
  const { code, log } = await runFfmpeg([
    '-hide_banner', '-y',
    ...job.sources.flatMap((source) => inputArgs(source, 30)),
    '-filter_complex', buildAudioFilters(job, probes).join(';'),
    '-map', '[aout]', '-t', num(job.duration),
    '-ac', '1', '-ar', '16000', '-f', 'f32le', outPath
  ]);
  if (code !== 0) {
    return { ok: false, hasAudio: true, error: log.trim().split('\n').slice(-4).join('\n') };
  }
  return { ok: true, hasAudio: true };
};

const exportVideo = async (job, onProgress) => {
  cancelled = false;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-edit-'));

  try {
    const probes = [];
    for (const source of job.sources) {
      probes.push(await probeSource(source.path));
    }
    if (cancelled) {
      return { ok: false, cancelled: true }; // videolar incelenirken iptal edildi
    }

    // yazı katmanlarını geçici klasöre yaz
    const textInputs = [];
    job.layers.forEach((layer, i) => {
      if (layer.type === 'still') {
        const pngPath = path.join(tempDir, `layer_${i}.png`);
        fs.writeFileSync(pngPath, Buffer.from(layer.png));
        textInputs.push('-i', pngPath);
      } else {
        const dir = path.join(tempDir, `layer_${i}`);
        fs.mkdirSync(dir);
        layer.frames.forEach((frame, n) => {
          fs.writeFileSync(path.join(dir, `frame_${String(n).padStart(5, '0')}.png`), Buffer.from(frame));
        });
        textInputs.push('-framerate', String(layer.fps), '-i', path.join(dir, 'frame_%05d.png'));
      }
    });

    // 8-bit efektli ses klipleri: önce işlenir, yazı katmanlarından sonra girdi olarak eklenir
    const crushInputs = [];
    let crushCount = 0;
    const inputOf = new Map(job.sources.map((source, i) => [source.id, i]));
    for (const clip of job.audioClips) {
      const index = inputOf.get(clip.sourceId);
      if (!clip.crush || !probes[index].hasAudio) continue;
      const rawPath = path.join(tempDir, `crush_${crushCount}.f32`);
      if (!(await prerenderCrush(job.sources[index].path, clip, rawPath))) continue;
      clip.prerendered = job.sources.length + job.layers.length + crushCount++;
      crushInputs.push('-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', rawPath);
      if (cancelled) return { ok: false, cancelled: true };
    }

    // VIDEO FX'li video klipleri: kare kare işlenip ayrı girdi olur (ilerlemenin ilk %40'ı)
    (job.overlayClips || []).forEach((clip) => {
      clip.layer2 = true;
    });
    const fxClips = [...job.videoClips, ...(job.overlayClips || [])].filter((clip) => clip.fx);
    const fxInputs = [];
    const fxShare = fxClips.length ? 0.4 : 0;
    for (let k = 0; k < fxClips.length; k++) {
      const clip = fxClips[k];
      const fxPath = path.join(tempDir, `fx_${k}.mkv`);
      const ok = await prerenderVideoFx(job.sources[inputOf.get(clip.sourceId)], clip, job, fxPath, (p) => {
        onProgress((fxShare * (k + Math.min(1, p))) / fxClips.length);
      });
      if (cancelled) return { ok: false, cancelled: true };
      if (!ok) return { ok: false, error: 'Could not apply the video effects.' };
      clip.prerendered = job.sources.length + job.layers.length + crushCount + k;
      fxInputs.push('-i', fxPath);
    }

    const args = [
      '-hide_banner', '-y',
      ...job.sources.flatMap((source) => inputArgs(source, job.fps)),
      ...textInputs,
      ...crushInputs,
      ...fxInputs,
      '-filter_complex', buildFilters(job, probes),
      '-map', '[vout]', '-map', '[aout]',
      '-t', num(job.duration),
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
      '-c:a', 'aac', '-b:a', '192k',
      '-movflags', '+faststart',
      job.outPath
    ];

    // FFmpeg "time=00:00:03.45" yazdıkça ilerlemeyi hesapla
    const { code, log } = await runFfmpeg(args, (text) => {
      const match = text.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (match) {
        const seconds = +match[1] * 3600 + +match[2] * 60 + +match[3];
        onProgress(fxShare + (1 - fxShare) * Math.min(1, seconds / job.duration));
      }
    });

    if (cancelled) {
      fs.rmSync(job.outPath, { force: true });
      return { ok: false, cancelled: true };
    }
    if (code !== 0) {
      return { ok: false, error: log.trim().split('\n').slice(-6).join('\n') };
    }
    onProgress(1);
    return { ok: true, outPath: job.outPath };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
};

const cancelExport = () => {
  cancelled = true; // FFmpeg henüz başlamadıysa da başlamasın
  if (currentProcess) {
    currentProcess.kill('SIGKILL');
  }
  fxProcesses.forEach((proc) => proc.kill('SIGKILL'));
};

module.exports = { exportVideo, cancelExport, renderAudioMix, getExportFps, smoothFps, crushSamples, ffmpegPath };
