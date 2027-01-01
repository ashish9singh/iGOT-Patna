/**
 * Extracts red / crimson error text (such as "Invalid user details.") from an
 * uploaded screenshot using offscreen canvas color-masking + Tesseract OCR.
 *
 * Designed specifically to isolate muted or bright red error messages while
 * rejecting orange logos (e.g., Karmayogi Bharat orange emblem), blue text,
 * and neutral dark/grey form labels.
 */

const OCR_TIMEOUT_MS = 15000;
const MIN_RED_PIXELS = 45;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image for red-text scan.'));
    img.src = src;
  });
}

/**
 * Identifies red / muted-crimson pixels while excluding orange/yellow/blue/grey.
 * Example:
 *  - Muted crimson error text (#a34d4d -> R:163, G:77, B:77): R-G=86, R-B=86, |G-B|=0  => MATCH
 *  - Bright red error text (#dc2626 -> R:220, G:38, B:38):    R-G=182, R-B=182, |G-B|=0 => MATCH
 *  - Orange logo (#f58220 -> R:245, G:130, B:32):             G-B=98                    => REJECT
 */
function isRedErrorPixel(r: number, g: number, b: number): boolean {
  if (r < 95) return false;
  const maxGB = Math.max(g, b);
  const redDominance = r - maxGB;
  if (redDominance < 26) return false;

  // Exclude orange/amber/yellow (where green is substantially higher than blue)
  if (g - b > 34) return false;
  // Exclude magenta/pink-purple (where blue is substantially higher than green)
  if (b - g > 38) return false;

  // Reject very bright washed-out whites with tiny red tint
  const brightness = (r + g + b) / 3;
  if (brightness > 225 && redDominance < 45) return false;

  return true;
}

function createRedTextMaskedCanvas(img: HTMLImageElement): HTMLCanvasElement | null {
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;
  if (srcWidth < 16 || srcHeight < 16) return null;

  // Scale very large screenshots down for speed, and small screenshots up for OCR sharpness
  const targetMaxDim = 1400;
  let scale = 1;
  if (Math.max(srcWidth, srcHeight) > targetMaxDim) {
    scale = targetMaxDim / Math.max(srcWidth, srcHeight);
  } else if (srcWidth < 700) {
    scale = Math.min(2, 900 / srcWidth);
  }

  const w = Math.max(1, Math.round(srcWidth * scale));
  const h = Math.max(1, Math.round(srcHeight * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = w;
  workCanvas.height = h;
  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // First pass: mark red pixels & track row densities to isolate actual text rows
  const mask = new Uint8Array(w * h);
  const rowCounts = new Uint32Array(h);
  let totalRed = 0;

  for (let y = 0; y < h; y += 1) {
    const rowOffset = y * w;
    for (let x = 0; x < w; x += 1) {
      const idx = (rowOffset + x) * 4;
      const a = data[idx + 3];
      if (a > 100 && isRedErrorPixel(data[idx], data[idx + 1], data[idx + 2])) {
        mask[rowOffset + x] = 1;
        rowCounts[y] += 1;
        totalRed += 1;
      }
    }
  }

  if (totalRed < MIN_RED_PIXELS) {
    return null;
  }

  // Compute bounding box of red pixels
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < h; y += 1) {
    if (rowCounts[y] === 0) continue;
    const rowOffset = y * w;
    for (let x = 0; x < w; x += 1) {
      if (mask[rowOffset + x] === 1) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) return null;

  const pad = 20;
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropW = Math.min(w - cropX, maxX - minX + pad * 2);
  const cropH = Math.min(h - cropY, maxY - minY + pad * 2);

  // Upscale short crops so Tesseract gets comfortable glyph height
  const upscale = cropH < 90 ? 2 : 1;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = cropW * upscale;
  outCanvas.height = cropH * upscale;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return null;

  const binaryCanvas = document.createElement('canvas');
  binaryCanvas.width = cropW;
  binaryCanvas.height = cropH;
  const binCtx = binaryCanvas.getContext('2d');
  if (!binCtx) return null;

  const binData = binCtx.createImageData(cropW, cropH);
  for (let y = 0; y < cropH; y += 1) {
    const srcY = cropY + y;
    for (let x = 0; x < cropW; x += 1) {
      const srcX = cropX + x;
      const isRed = mask[srcY * w + srcX] === 1;
      const outIdx = (y * cropW + x) * 4;
      const val = isRed ? 0 : 255;
      binData.data[outIdx] = val;
      binData.data[outIdx + 1] = val;
      binData.data[outIdx + 2] = val;
      binData.data[outIdx + 3] = 255;
    }
  }
  binCtx.putImageData(binData, 0, 0);

  outCtx.fillStyle = '#ffffff';
  outCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);
  outCtx.imageSmoothingEnabled = false;
  outCtx.drawImage(binaryCanvas, 0, 0, outCanvas.width, outCanvas.height);

  return outCanvas;
}

function cleanExtractedText(raw: string): string {
  const cleaned = raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^a-zA-Z0-9\s.,:'"()\-_/&@!?+]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Discard tiny noise strings (e.g. single symbol or 1–2 chars)
  const alphaCount = (cleaned.match(/[a-zA-Z]/g) ?? []).length;
  if (alphaCount < 3) return '';
  return cleaned.slice(0, 200);
}

/**
 * Extracts visible red error text from an image URL (blob: or data:).
 * Fails silently and returns '' if no red text is detected or OCR times out.
 */
export async function extractRedTextFromImage(imageSrc: string): Promise<string> {
  if (!imageSrc) return '';
  let worker: Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>> | null = null;
  let timerId: number | undefined;

  try {
    const img = await loadImage(imageSrc);
    const maskedCanvas = createRedTextMaskedCanvas(img);
    if (!maskedCanvas) return '';

    const runOcr = async () => {
      const { createWorker } = await import('tesseract.js');
      worker = await createWorker('eng');
      const { data } = await worker.recognize(maskedCanvas);
      return cleanExtractedText(data?.text ?? '');
    };

    const timeoutPromise = new Promise<string>((resolve) => {
      timerId = window.setTimeout(() => resolve(''), OCR_TIMEOUT_MS);
    });

    return await Promise.race([runOcr(), timeoutPromise]);
  } catch {
    return '';
  } finally {
    if (timerId !== undefined) window.clearTimeout(timerId);
    if (worker) {
      try {
        await (worker as { terminate: () => Promise<unknown> }).terminate();
      } catch {
        // ignore cleanup
      }
    }
  }
}
