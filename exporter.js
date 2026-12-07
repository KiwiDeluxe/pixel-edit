// EXPORT: timeline'ı FFmpeg ile tek bir .mp4 dosyasına çevirir.
// Arayüz bize bir "iş" (job) yollar: kaynak video, klipler ve yazıların PNG resimleri.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Paketlenmiş uygulamada FFmpeg app.asar'ın dışında durur
const ffmpegPath = require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked');

let currentProcess = null;
let cancelled = false;

const num = (n) => Number(n).toFixed(3);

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

const buildFilters = (job, probes) => {
  const { width: W, height: H, duration: D } = job;
  const filters = [];
  // kaynak id -> FFmpeg girdi numarası
  const inputOf = new Map(job.sources.map((source, i) => [source.id, i]));
  const fps = probes.length ? probes[0].fps : 30;

  filters.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${num(D)}[base]`);
  let current = 'base';

  job.videoClips.forEach((clip, i) => {
    const len = clip.end - clip.start;
    filters.push(
      `[${inputOf.get(clip.sourceId)}:v]trim=start=${num(clip.in)}:end=${num(clip.in + len)},` +
        `setpts=PTS-STARTPTS+${num(clip.start)}/TB,` +
        `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1[v${i}]`
    );
    filters.push(`[${current}][v${i}]overlay=eof_action=pass[vb${i}]`);
    current = `vb${i}`;
  });

  job.layers.forEach((layer, i) => {
    const input = job.sources.length + i; // önce videolar, sonra yazı katmanları
    if (layer.type === 'still') {
      filters.push(
        `[${current}][${input}:v]overlay=0:0:enable='between(t,${num(layer.start)},${num(layer.end)})'[t${i}]`
      );
    } else {
      filters.push(`[${input}:v]setpts=PTS-STARTPTS+${num(layer.start)}/TB[ls${i}]`);
      filters.push(`[${current}][ls${i}]overlay=0:0:eof_action=pass[t${i}]`);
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
  const audioClips = job.audioClips.filter((clip) => probes[inputOf.get(clip.sourceId)].hasAudio);
  const audioLabels = ['[silence]'];

  audioClips.forEach((clip, i) => {
    const len = clip.end - clip.start;
    const delayMs = Math.round(clip.start * 1000);
    filters.push(
      `[${inputOf.get(clip.sourceId)}:a]atrim=start=${num(clip.in)}:end=${num(clip.in + len)},asetpts=PTS-STARTPTS,` +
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
    ...job.sources.flatMap((source) => ['-i', source.path]),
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

    const args = [
      '-hide_banner', '-y',
      ...job.sources.flatMap((source) => ['-i', source.path]),
      ...textInputs,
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
        onProgress(Math.min(1, seconds / job.duration));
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
};

module.exports = { exportVideo, cancelExport, renderAudioMix, ffmpegPath };
