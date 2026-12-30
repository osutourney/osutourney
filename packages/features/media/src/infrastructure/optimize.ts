import sharp from 'sharp';
import { keptAsUploaded, originalAsset } from '../domain/original.js';
import type { AssetKind, OptimizedAsset } from '../stores.js';

/** Max edge length after resize (saves storage + CDN bandwidth). */
const MAX_EDGE: Record<AssetKind, number> = {
  favicon: 64,
  icon: 512,
  cover: 1920,
  banner: 2560,
  background: 2560,
};

const WEBP_QUALITY = 80;

/**
 * Re-encode uploads to WebP (except animated gif / ico) and downscale by kind.
 * Falls back to original buffer if sharp cannot process the input.
 */
export async function optimizeImageAsset(
  kind: AssetKind,
  input: Buffer,
  extension: string,
): Promise<OptimizedAsset> {
  const normalizedExt = extension === '.jpeg' ? '.jpg' : extension;
  if (keptAsUploaded(normalizedExt)) return originalAsset(kind, input, normalizedExt);

  try {
    const maxEdge = MAX_EDGE[kind];
    const pipeline = sharp(input, { failOn: 'none' })
      .rotate()
      .resize({
        width: maxEdge,
        height: maxEdge,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: WEBP_QUALITY, effort: 4 });

    const buffer = await pipeline.toBuffer();
    return { buffer, extension: '.webp', contentType: 'image/webp' };
  } catch (error) {
    console.warn(JSON.stringify({
      service: 'media',
      level: 'warn',
      message: 'image optimize failed; using original buffer',
      kind,
      error: error instanceof Error ? error.message : String(error),
    }));
    return originalAsset(kind, input, normalizedExt);
  }
}
