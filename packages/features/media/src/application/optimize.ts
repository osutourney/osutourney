import sharp from 'sharp';

export type AssetKind = 'icon' | 'cover' | 'banner' | 'favicon' | 'background';

/** Max edge length after resize (saves storage + CDN bandwidth). */
const MAX_EDGE: Record<AssetKind, number> = {
  favicon: 64,
  icon: 512,
  cover: 1920,
  banner: 2560,
  background: 2560,
};

const WEBP_QUALITY = 80;

export type OptimizedAsset = {
  buffer: Buffer;
  extension: '.webp' | '.ico' | '.gif';
  contentType: string;
};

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
  if (normalizedExt === '.ico') {
    return { buffer: input, extension: '.ico', contentType: 'image/x-icon' };
  }
  if (normalizedExt === '.gif') {
    // Keep GIF as-is (may be animated); sharp would flatten frames.
    return { buffer: input, extension: '.gif', contentType: 'image/gif' };
  }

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
    return {
      buffer: input,
      extension: normalizedExt === '.png' || normalizedExt === '.jpg' || normalizedExt === '.webp'
        ? (normalizedExt as '.webp')
        : '.webp',
      contentType: contentTypeForExt(normalizedExt),
    };
  }
}

function contentTypeForExt(ext: string): string {
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.ico') return 'image/x-icon';
  return 'application/octet-stream';
}
