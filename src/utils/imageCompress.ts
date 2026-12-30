import type { Exam } from '../types/exam';

/**
 * Compress an image data URL on a canvas to a compact JPEG/WebP data URL.
 * Always fills a white background so transparent math diagrams remain crisp.
 */
export async function compressDataUrl(
  dataUrl: string,
  maxWidth = 650,
  quality = 0.75
): Promise<string> {
  if (!dataUrl || typeof document === 'undefined' || !dataUrl.startsWith('data:image/')) {
    return dataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let w = img.naturalWidth || img.width || 400;
        let h = img.naturalHeight || img.height || 300;
        if (w > maxWidth) {
          const ratio = maxWidth / w;
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        const jpeg = canvas.toDataURL('image/jpeg', quality);
        // Prefer the smaller output (in case original was already smaller PNG/WebP)
        resolve(jpeg.length < dataUrl.length ? jpeg : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Read a File/Blob image and compress it to JPEG (default max-width 650px, quality 0.75).
 */
export async function compressBlobToDataUrl(
  blob: Blob,
  maxWidth = 650,
  quality = 0.75
): Promise<string> {
  if (typeof document === 'undefined') return '';
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        let w = img.naturalWidth || img.width || 400;
        let h = img.naturalHeight || img.height || 300;
        if (w > maxWidth) {
          const ratio = maxWidth / w;
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve('');
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve('');
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    };
    img.src = objectUrl;
  });
}

/**
 * Crop a normalized bounding box [ymin, xmin, ymax, xmax] (0..1000 scale) from a canvas.
 * Returns a compressed JPEG data URL (maxWidth 650, quality 0.75).
 */
export function cropNormalizedBoxFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  box: [number, number, number, number],
  maxWidth = 650,
  quality = 0.75,
  padNorm = 10
): string | null {
  const [rawYmin, rawXmin, rawYmax, rawXmax] = box;
  if (
    !Number.isFinite(rawYmin) ||
    !Number.isFinite(rawXmin) ||
    !Number.isFinite(rawYmax) ||
    !Number.isFinite(rawXmax)
  ) {
    return null;
  }

  const ymin = Math.max(0, Math.min(rawYmin, rawYmax) - padNorm);
  const xmin = Math.max(0, Math.min(rawXmin, rawXmax) - padNorm);
  const ymax = Math.min(1000, Math.max(rawYmin, rawYmax) + padNorm);
  const xmax = Math.min(1000, Math.max(rawXmin, rawXmax) + padNorm);

  const sx = Math.floor((xmin / 1000) * sourceCanvas.width);
  const sy = Math.floor((ymin / 1000) * sourceCanvas.height);
  const sw = Math.ceil(((xmax - xmin) / 1000) * sourceCanvas.width);
  const sh = Math.ceil(((ymax - ymin) / 1000) * sourceCanvas.height);

  if (sw < 16 || sh < 16) return null;

  const scale = sw > maxWidth ? maxWidth / sw : 1;
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));

  const out = document.createElement('canvas');
  out.width = dw;
  out.height = dh;
  const ctx = out.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, dw, dh);
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, dw, dh);

  // Skip completely blank white crops
  try {
    const sampleW = Math.min(dw, 140);
    const sampleH = Math.min(dh, 140);
    const pixels = ctx.getImageData(0, 0, sampleW, sampleH).data;
    let nonWhite = 0;
    for (let i = 0; i < pixels.length; i += 16) {
      if (pixels[i] < 245 || pixels[i + 1] < 245 || pixels[i + 2] < 245) {
        nonWhite += 1;
      }
    }
    if (nonWhite < 4) return null;
  } catch {
    // Ignore readback errors
  }

  return out.toDataURL('image/jpeg', quality);
}

/**
 * Re-compress any embedded data:image/* inside an HTML string (e.g., legacy <img src="data:...">).
 */
async function recompressInlineImages(
  html: string,
  maxWidth: number,
  quality: number
): Promise<string> {
  if (!html || !html.includes('data:image/')) return html;
  const imgDataRegex = /data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g;
  const matches = html.match(imgDataRegex);
  if (!matches || matches.length === 0) return html;

  let result = html;
  const unique = Array.from(new Set(matches));
  for (const dataUrl of unique) {
    const next = await compressDataUrl(dataUrl, maxWidth, quality);
    if (next !== dataUrl) {
      result = result.split(dataUrl).join(next);
    }
  }
  return result;
}

function byteSizeOfString(str: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).length;
  }
  return str.length;
}

async function recompressExamImages(
  exam: Exam,
  maxWidth: number,
  quality: number
): Promise<Exam> {
  const compressList = async (imgs?: string[]) => {
    if (!imgs || imgs.length === 0) return imgs;
    return Promise.all(imgs.map((url) => compressDataUrl(url, maxWidth, quality)));
  };

  const part1 = await Promise.all(
    exam.part1.map(async (q) => ({
      ...q,
      content: await recompressInlineImages(q.content, maxWidth, quality),
      images: await compressList(q.images),
      options: await Promise.all(
        q.options.map(async (o) => ({
          ...o,
          text: await recompressInlineImages(o.text, maxWidth, quality),
          images: await compressList(o.images),
        }))
      ),
    }))
  );

  const part2 = await Promise.all(
    exam.part2.map(async (q) => ({
      ...q,
      content: await recompressInlineImages(q.content, maxWidth, quality),
      images: await compressList(q.images),
      statements: await Promise.all(
        q.statements.map(async (s) => ({
          ...s,
          text: await recompressInlineImages(s.text, maxWidth, quality),
          images: await compressList(s.images),
        }))
      ),
    }))
  );

  const part3 = await Promise.all(
    exam.part3.map(async (q) => ({
      ...q,
      content: await recompressInlineImages(q.content, maxWidth, quality),
      images: await compressList(q.images),
    }))
  );

  return {
    ...exam,
    part1,
    part2,
    part3,
  };
}

/**
 * Ensure serialized exam JSON stays under Google Apps Script's safe payload ceiling (default 520KB)
 * by progressively lowering embedded image width/quality only when needed.
 */
export async function ensureExamUnderSizeLimit(
  exam: Exam,
  maxBytes = 520 * 1024
): Promise<{ exam: Exam; compressed: boolean; finalBytes: number }> {
  let current = exam;
  let finalBytes = byteSizeOfString(JSON.stringify(current));
  if (finalBytes <= maxBytes) {
    return { exam: current, compressed: false, finalBytes };
  }

  const tiers: Array<{ maxWidth: number; quality: number }> = [
    { maxWidth: 580, quality: 0.65 },
    { maxWidth: 520, quality: 0.55 },
    { maxWidth: 460, quality: 0.45 },
    { maxWidth: 400, quality: 0.38 },
  ];

  for (const tier of tiers) {
    current = await recompressExamImages(current, tier.maxWidth, tier.quality);
    finalBytes = byteSizeOfString(JSON.stringify(current));
    if (finalBytes <= maxBytes) {
      return { exam: current, compressed: true, finalBytes };
    }
  }

  return { exam: current, compressed: true, finalBytes };
}
