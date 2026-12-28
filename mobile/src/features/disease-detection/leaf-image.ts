import type { LeafUpload, LeafUploadSource } from '../../api/disease-detection.ts';

export const maxLeafBytes = 10 * 1024 * 1024;
export const maxLeafDimension = 8000;
export const maxLeafPixels = 24_000_000;
export const leafHeaderBytes = 24;

export type LeafImage = LeafUpload & { uri: string; width: number; height: number; byteLength: number };
export type LeafImageError = 'scanInvalidImage' | 'scanImageTooLarge' | 'scanDimensionsTooLarge' | 'apiUnsupportedFormat';

type ImageMetadata = LeafUploadSource & { uri: string; fileName?: string | null; width: number; height: number };

export function validateLeafSize(byteLength: number, width: number, height: number): LeafImageError | null {
  if (!Number.isSafeInteger(byteLength) || byteLength < leafHeaderBytes
    || !Number.isSafeInteger(width) || width <= 0 || !Number.isSafeInteger(height) || height <= 0) {
    return 'scanInvalidImage';
  }
  if (byteLength > maxLeafBytes) return 'scanImageTooLarge';
  if (Math.max(width, height) > maxLeafDimension || width * height > maxLeafPixels) return 'scanDimensionsTooLarge';
  return null;
}

function identifyFormat(header: Uint8Array): LeafUpload['type'] | null {
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) return 'image/jpeg';
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => header[index] === byte)) {
    return 'image/png';
  }
  const riff = String.fromCharCode(...header.subarray(0, 4));
  const format = String.fromCharCode(...header.subarray(8, 12));
  const chunk = String.fromCharCode(...header.subarray(12, 16));
  if (riff === 'RIFF' && format === 'WEBP') {
    if (chunk === 'VP8 ' || chunk === 'VP8L') return 'image/webp';
    if (chunk === 'VP8X' && !(header[20] & 0x02)) return 'image/webp';
  }
  return null;
}

const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;

export function prepareLeafUpload(metadata: ImageMetadata, byteLength: number, header: Uint8Array):
  { image: LeafImage } | { error: LeafImageError } {
  const { uri, width, height, fileName, ...source } = metadata;
  const error = validateLeafSize(byteLength, width, height);
  if (error) return { error };
  if (!uri || header.length < leafHeaderBytes) return { error: 'scanInvalidImage' };

  const type = identifyFormat(header);
  if (!type) return { error: 'apiUnsupportedFormat' };

  const sourceName = fileName?.split(/[\\/]/).at(-1)?.trim() ?? '';
  const extension = sourceName.match(/\.([a-z\d]+)$/i)?.[1];
  const matchingExtension = extension && (extension.toLowerCase() === extensions[type]
    || (type === 'image/jpeg' && extension.toLowerCase() === 'jpeg'));
  const stem = sourceName.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{M}\p{N} ._-]/gu, '_')
    .replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 100) || 'leaf';

  return { image: { uri, name: `${stem}.${matchingExtension ? extension : extensions[type]}`,
    type, width, height, byteLength, ...source } };
}
