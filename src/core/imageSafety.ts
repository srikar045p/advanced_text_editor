/**
 * Checks and cleans an image file before it goes into the content (1.5.0).
 *
 * 1. Only PNG, JPEG, GIF and WebP, recognised by the file's first bytes (its name and the
 *    type the browser reports are not trusted). SVG is refused: it can carry scripts.
 * 2. File size and pixel count are checked from the header before decoding, so a small file
 *    that decodes into a huge bitmap ("decompression bomb") can't freeze the page.
 * 3. The image is decoded and drawn onto a canvas, then saved again. Only pixels survive:
 *    metadata (EXIF GPS location, camera serial numbers), comments and anything appended to
 *    the file (e.g. a script hidden after the image data) are dropped. Wide images are scaled
 *    down. GIFs keep their first frame only.
 *
 * This protects the page that shows the content. Servers must still check uploads
 * themselves: anyone can send a request without this editor.
 */

export type ImageType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';

export interface ImageLimits {
  /** Largest file accepted, in bytes (default 10 MB). */
  maxFileSize: number;
  /** Largest number of pixels (width × height) accepted (default 40 million). */
  maxPixels: number;
  /** Wider images are scaled down to this width in px (default 2000). */
  maxWidth: number;
}

export const DEFAULT_IMAGE_LIMITS: ImageLimits = { maxFileSize: 10 * 1024 * 1024, maxPixels: 40_000_000, maxWidth: 2000 };
export const DEFAULT_MAX_EMBEDDED_IMAGE_SIZE = 1024 * 1024;

const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/**
 * Limits with every value checked: each must be a finite number above 0 (NaN, Infinity,
 * 0, negatives and non-numbers fall back to the default), so a configuration mistake can't
 * switch a check off. Pixel counts are whole numbers.
 */
export function normalizeImageLimits(limits?: Partial<ImageLimits> | null): ImageLimits {
  const l = limits ?? {};
  return {
    maxFileSize: positive(l.maxFileSize) ? l.maxFileSize : DEFAULT_IMAGE_LIMITS.maxFileSize,
    maxPixels: positive(l.maxPixels) && l.maxPixels >= 1 ? Math.floor(l.maxPixels) : DEFAULT_IMAGE_LIMITS.maxPixels,
    maxWidth: positive(l.maxWidth) && l.maxWidth >= 1 ? Math.floor(l.maxWidth) : DEFAULT_IMAGE_LIMITS.maxWidth,
  };
}

/** maxEmbeddedImageSize: a finite number ≥ 0 (0 turns embedding off); anything else → 1 MB. */
export function normalizeEmbeddedImageSize(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : DEFAULT_MAX_EMBEDDED_IMAGE_SIZE;
}

export type ImageErrorCode = 'type' | 'file-size' | 'dimensions' | 'decode' | 'embed-size' | 'upload' | 'url';

export class ImageError extends Error {
  constructor(readonly code: ImageErrorCode, message: string) {
    super(message);
    this.name = 'ImageError';
  }
}

export interface CheckedImage {
  /** The re-encoded image. */
  file: File;
  width: number;
  height: number;
}

/** The real type from the first bytes, or null. */
export function sniffImageType(b: Uint8Array): ImageType | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((x, k) => b[i + k] === x);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x47, 0x49, 0x46, 0x38) && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) return 'image/gif';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return null;
}

/** Width and height from the file header (no decoding), or null if they can't be read. */
export function readImageSize(b: Uint8Array, type: ImageType): { width: number; height: number } | null {
  const u16be = (i: number) => (b[i] << 8) | b[i + 1];
  const u16le = (i: number) => b[i] | (b[i + 1] << 8);
  const u24le = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
  const u32be = (i: number) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
  if (type === 'image/png') return b.length >= 24 ? { width: u32be(16), height: u32be(20) } : null;
  if (type === 'image/gif') return b.length >= 10 ? { width: u16le(6), height: u16le(8) } : null;
  if (type === 'image/webp') {
    const chunk = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (chunk === 'VP8X' && b.length >= 30) return { width: u24le(24) + 1, height: u24le(27) + 1 };
    if (chunk === 'VP8 ' && b.length >= 30) return { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
    if (chunk === 'VP8L' && b.length >= 25) {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    return null;
  }
  // JPEG: walk the segments to the first frame header (SOF0–SOF15, except DHT/JPG/DAC).
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) { i++; continue; }
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { width: u16be(i + 7), height: u16be(i + 5) };
    }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { i += 2; continue; }
    i += 2 + u16be(i + 2);
  }
  return null;
}

const readBytes = (blob: Blob, n: number): Promise<Uint8Array> =>
  blob.slice(0, n).arrayBuffer().then((buf) => new Uint8Array(buf));

/** Header bytes needed to find a JPEG's size (EXIF thumbnails can push the frame header far in). */
const HEADER_BYTES = 256 * 1024;

/** Runs the checks above and returns the cleaned, re-encoded image. Throws ImageError. */
export async function checkImage(file: Blob, limitsIn: Partial<ImageLimits> = DEFAULT_IMAGE_LIMITS): Promise<CheckedImage> {
  const limits = normalizeImageLimits(limitsIn);
  if (file.size > limits.maxFileSize) {
    throw new ImageError('file-size', `The image is larger than ${formatBytes(limits.maxFileSize)}.`);
  }
  const head = await readBytes(file, HEADER_BYTES);
  const type = sniffImageType(head);
  if (!type) throw new ImageError('type', 'Only PNG, JPEG, GIF and WebP images can be added.');
  const size = readImageSize(head, type);
  if (!size || !size.width || !size.height) throw new ImageError('decode', 'The image could not be read.');
  if (size.width * size.height > limits.maxPixels) {
    throw new ImageError('dimensions', `The image is too large (${size.width} × ${size.height} pixels).`);
  }

  // Decode only the checked bytes, under the sniffed type.
  const source = new Blob([await file.arrayBuffer()], { type });
  let bitmap: ImageBitmap | HTMLImageElement;
  try {
    bitmap = typeof createImageBitmap === 'function' ? await createImageBitmap(source) : await loadImage(source);
  } catch {
    throw new ImageError('decode', 'The image could not be read.');
  }
  const scale = Math.min(1, limits.maxWidth / bitmap.width);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImageError('decode', 'The image could not be read.');
  ctx.drawImage(bitmap, 0, 0, width, height);
  if ('close' in bitmap) bitmap.close();

  // Photos stay JPEG (small); everything else becomes PNG (keeps transparency). WebP stays
  // WebP where the browser can write it.
  const outType = type === 'image/jpeg' ? 'image/jpeg' : type === 'image/webp' ? 'image/webp' : 'image/png';
  let blob = await toBlob(canvas, outType);
  if (blob && blob.type !== outType) blob = await toBlob(canvas, 'image/png'); // no WebP encoder
  if (!blob) throw new ImageError('decode', 'The image could not be read.');
  const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type.slice(6);
  const name = ((file as File).name || 'image').replace(/\.[^.]*$/, '').replace(/[^\w.-]+/g, '_').slice(0, 80) || 'image';
  return { file: new File([blob], `${name}.${ext}`, { type: blob.type }), width, height };
}

function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, 0.9));
}

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
    img.src = url;
  });
}

export function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** A data: URL as a Blob (for images pasted as data: URLs), or null if it isn't one. */
export function dataUrlToBlob(url: string): Blob | null {
  const m = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=\s]*)$/.exec(url);
  if (!m) return null;
  try {
    const bin = atob(m[2].replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: m[1] });
  } catch { return null; }
}

export function formatBytes(n: number): string {
  return n >= 1024 * 1024 ? `${+(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`;
}
