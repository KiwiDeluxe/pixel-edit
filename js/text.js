// Yazı çizimi: pikselize yazının sprite'ı ve kutusu.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

/* ---------- TEXT ---------- */

// Yazı klipleri: x/y yazının merkezi (0-1 arası, videoya oranla).
// size ve outlineW video pikseli / "büyük piksel" cinsinden.

/*
  PİKSELİZE YAZININ SIRRI ("kalitesini düşürme"):
  1) Yazıyı düşük çözünürlükte, yani KÜÇÜK bir canvas'a çiz.
     Tarayıcı kenarları yumuşatır (anti-aliasing) -> kenarlarda açık tonlu pikseller oluşur.
  2) Bu küçük resmi yumuşatma KAPALI şekilde büyüterek çiz -> her piksel kocaman bir kare olur.
  Sonuç: kenarları yarı saydam karelerden oluşan, "düşük kaliteli" bir yazı.
  "Hard edges" açıksa yarı saydam pikseller ya tam dolu ya tam boş yapılır (eski keskin stil).
  Çizilen küçük resmi (sprite) önbellekte tutuyoruz, sadece yazı değişince yeniden üretiyoruz.
*/

// PIXELATE 100'deyken yazı en fazla bu kadar piksel yüksekliğe iner
const MIN_FONT_PX = 6;

// Pixelate (0-100) -> bir "büyük piksel"in kaç video pikseli olduğu.
// Üstel (exponential) eşleme: bar'ın her yerinde değişim eşit hissettirsin diye.
// Yazı boyutuna göre hesaplandığı için büyük ve küçük yazı aynı oranda bozuluyor.
const getPixelSize = (clip) => {
  const lowResFont = clip.size * Math.pow(MIN_FONT_PX / clip.size, clip.pixelate / 100);
  return Math.max(1, Math.round(clip.size / lowResFont));
};

/*
  SATIR KAYDIRMA (wrap): yazı kutusu genişliği (clip.boxW, videonun %'si; 0 = kapalı) aşılırsa kelime kelime alt satıra geçer.
  Her paragraf (senin Enter'la ayırdığın satırlar) parçalara bölünür; parçalar yan yana konunca yine paragrafın kendisi olur
  -> harf sırası değişmez (daktilo, karaoke, gökkuşağı gibi harf başına efektler bozulmaz).
  Dönüş: [{ text, end }]  end = paragrafın son parçası mı (sonrasında \n var)
*/
const wrapLines = (ctx, text, maxW) => {
  const out = [];
  text.split('\n').forEach((paragraph) => {
    if (!(maxW > 0) || ctx.measureText(paragraph.trimEnd()).width <= maxW) {
      out.push({ text: paragraph, end: true });
      return;
    }
    let line = '';
    paragraph.split(/(\s+)/).forEach((token) => {
      if (!token) return;
      const next = line + token;
      if (!line.trim() || ctx.measureText(next.trimEnd()).width <= maxW) {
        line = next;
        return;
      }
      if (/^\s+$/.test(token)) {
        line = next; // boşluk satırın sonunda kalır (çizilmez ama harf sayımı tutar)
        return;
      }
      out.push({ text: line, end: false });
      line = token;
    });
    // tek başına kutuya sığmayan çok uzun kelime: harf harf böl
    const pieces = [];
    let rest = line;
    while (rest && ctx.measureText(rest.trimEnd()).width > maxW && Array.from(rest).length > 1) {
      const chars = Array.from(rest);
      let n = 1;
      while (n < chars.length && ctx.measureText(chars.slice(0, n + 1).join('')).width <= maxW) n++;
      pieces.push(chars.slice(0, n).join(''));
      rest = chars.slice(n).join('');
    }
    pieces.forEach((piece) => out.push({ text: piece, end: false }));
    out.push({ text: rest, end: true });
  });
  return out;
};

const renderTextSprite = (clip) => {
  const pixel = getPixelSize(clip);
  const fontPx = clip.size / pixel;
  const font = `${clip.weight} ${fontPx}px "${clip.font}"`;
  const lineH = Math.ceil(fontPx * 1.2);
  const pad = clip.outlineW + 2;
  // efektler: chars = harf harf ne çizilecek (null = gizli), wave = dalga fazı,
  // colors = harf başına renk (rainbow), cursor = daktilo imleci
  const charMode = !!clip.chars || clip.wave != null || !!clip.colors || !!clip.cursor;
  const waveAmp = clip.wave != null ? Math.ceil(fontPx * 0.25 * (clip.waveAmp != null ? clip.waveAmp : 1)) : 0;
  const cursorExtra = clip.cursor ? Math.ceil(fontPx * 0.7) : 0; // imlece yer (iki yana eşit, yazı kaymasın)

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  // kutu genişliği (video pikseli) -> bu küçük canvas'ın pikseline
  const maxW = clip.boxW > 0 ? Math.max(fontPx, (clip.boxW / 100) * getRes().videoWidth / pixel - pad * 2) : 0;
  const parts = wrapLines(ctx, clip.text, maxW);
  const lines = parts.map((part) => part.text);
  const textW = Math.max(...lines.map((line) => ctx.measureText(line.trimEnd()).width));

  canvas.width = Math.max(1, Math.ceil(textW) + pad * 2 + cursorExtra * 2);
  canvas.height = Math.max(1, lineH * lines.length + pad * 2 + waveAmp * 2);

  // canvas boyutu değişince ayarlar sıfırlanır, o yüzden tekrar veriyoruz
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'miter';

  const drawPiece = (piece, x, y, color) => {
    if (clip.outlineW > 0) {
      ctx.lineWidth = clip.outlineW * 2;
      ctx.strokeStyle = clip.outline;
      ctx.strokeText(piece, x, y);
    }
    ctx.fillStyle = color || clip.color;
    ctx.fillText(piece, x, y);
  };

  let k = 0; // bütün metindeki harf sırası (chars / colors dizileriyle aynı)
  let cursorX = null; // imlecin yeri: en son görünen harfin hemen sağı
  let cursorY = null;
  lines.forEach((line, i) => {
    const y = pad + waveAmp + lineH * i + lineH / 2;
    if (!charMode) {
      drawPiece(line.trimEnd(), canvas.width / 2, y);
      return;
    }
    // HARF HARF: her harfi, tam metindeki yerine çiz (yazı kaymasın diye genişlik hep tam metne göre)
    ctx.textAlign = 'left';
    const letters = Array.from(line);
    const x0 = (canvas.width - ctx.measureText(line.trimEnd()).width) / 2;
    if (cursorX === null) {
      cursorX = x0;
      cursorY = y;
    }
    letters.forEach((letter, j) => {
      const index = k;
      k++;
      const shown = clip.chars ? clip.chars[index] : letter;
      if (shown == null) return;
      const x = x0 + ctx.measureText(letters.slice(0, j).join('')).width;
      cursorX = x + ctx.measureText(letter).width;
      cursorY = y;
      if (shown === ' ') return;
      const dy = clip.wave != null ? Math.sin(clip.wave - index * 0.7) * waveAmp : 0;
      drawPiece(shown, x, y + dy, clip.colors ? clip.colors[index] : null);
    });
    if (parts[i].end) k++; // paragraf sonu (\n); kaydırılan satırlarda yok
  });

  // DAKTİLO İMLECİ: son harfin yanında dolu bir blok
  if (clip.cursor && cursorX !== null) {
    const cw = Math.max(1, Math.round(fontPx * 0.5));
    const ch = Math.max(1, Math.round(fontPx * 0.85));
    ctx.fillStyle = clip.color;
    ctx.fillRect(Math.round(cursorX + fontPx * 0.08), Math.round(cursorY - ch / 2), cw, ch);
  }

  canvas.pixel = pixel;
  if (!clip.sharp) {
    return canvas;
  }

  // Keskinleştirme: her pikseli ya tam görünür ya tam saydam yap
  const fill = hexToRgb(clip.color);
  const outline = hexToRgb(clip.outline);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = image.data;

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) {
      d[i + 3] = 0;
      continue;
    }
    if (clip.colors) {
      d[i + 3] = 255; // harf başına renk varsa rengi koru, sadece kenarı keskinleştir
      continue;
    }
    const distFill = Math.abs(d[i] - fill[0]) + Math.abs(d[i + 1] - fill[1]) + Math.abs(d[i + 2] - fill[2]);
    const distOut = Math.abs(d[i] - outline[0]) + Math.abs(d[i + 1] - outline[1]) + Math.abs(d[i + 2] - outline[2]);
    const color = clip.outlineW > 0 && distOut < distFill ? outline : fill;
    d[i] = color[0];
    d[i + 1] = color[1];
    d[i + 2] = color[2];
    d[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
};

const getSprite = (clip) => {
  if (!clip.sprite) {
    clip.sprite = renderTextSprite(clip);
  }
  return clip.sprite;
};

// Yazının video üzerindeki kutusu (video pikseli cinsinden)
const getTextBox = (clip, video) => {
  const sprite = getSprite(clip);
  const w = sprite.width * sprite.pixel;
  const h = sprite.height * sprite.pixel;
  return {
    x: Math.round(clip.x * video.videoWidth - w / 2),
    y: Math.round(clip.y * video.videoHeight - h / 2),
    w,
    h
  };
};
