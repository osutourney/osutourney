import type { AssetKind, OptimizedAsset } from '../stores.js';

const TYPES: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
};

/** Formats stored as they arrive: an ico is already small, and re-encoding would flatten an animated gif. */
export const keptAsUploaded = (extension: string) => extension === '.ico' || extension === '.gif';

/** The upload untouched: what is stored when there is nothing to re-encode, or no one to do it. */
export function originalAsset(_kind: AssetKind, buffer: Buffer, extension: string): OptimizedAsset {
  const normalized = extension === '.jpeg' ? '.jpg' : extension;
  return {
    buffer,
    extension: (normalized in TYPES ? normalized : '.webp') as OptimizedAsset['extension'],
    contentType: TYPES[normalized] ?? 'application/octet-stream',
  };
}
