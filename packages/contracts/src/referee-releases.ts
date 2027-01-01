import { z } from 'zod';

export const refereeOsSchema = z.enum(['windows', 'macos', 'linux']);
export type RefereeOs = z.infer<typeof refereeOsSchema>;

export const refereeReleaseAssetSchema = z.object({
  id: z.string().min(1),
  os: refereeOsSchema,
  format: z.string().min(1),
  label: z.string().min(1),
  url: z.string().url(),
  arch: z.string().min(1).optional(),
});
export type RefereeReleaseAsset = z.infer<typeof refereeReleaseAssetSchema>;

export const refereeReleaseVersionSchema = z.object({
  version: z.string().min(1),
  publishedAt: z.string().optional(),
  notes: z.string().optional(),
  assets: z.array(refereeReleaseAssetSchema),
});
export type RefereeReleaseVersion = z.infer<typeof refereeReleaseVersionSchema>;

export const refereeReleasesCatalogSchema = z.object({
  latest: z.string().nullable(),
  versions: z.array(refereeReleaseVersionSchema),
});
export type RefereeReleasesCatalog = z.infer<typeof refereeReleasesCatalogSchema>;

/** GitHub release tag prefix for desktop installers (`referee-v0.1.0`). */
export const REFEREE_RELEASE_TAG_PREFIX = 'referee-v';

type AssetHint = {
  os: RefereeOs;
  format: string;
  label: string;
  arch?: string;
};

/**
 * Map a published installer filename onto OS / format / label.
 * Keep CI upload names aligned with these patterns.
 */
function macArch(lower: string): 'universal' | 'arm64' | 'x64' | undefined {
  if (/universal/i.test(lower)) return 'universal';
  if (/aarch64|arm64/i.test(lower)) return 'arm64';
  if (/x64|x86_64|amd64/i.test(lower)) return 'x64';
  return undefined;
}

export function classifyRefereeAssetFilename(filename: string): AssetHint | null {
  const name = filename.trim();
  const lower = name.toLowerCase();

  if (/\.dmg$/i.test(lower) || /\.app\.tar\.gz$/i.test(lower)) {
    const arch = macArch(lower);
    return {
      os: 'macos',
      format: lower.endsWith('.dmg') ? 'dmg' : 'app',
      label: arch ? `macOS (${arch})` : 'macOS',
      arch,
    };
  }

  if (/\.appimage$/i.test(lower)) {
    return { os: 'linux', format: 'AppImage', label: 'AppImage (x64)', arch: 'x64' };
  }
  if (/\.deb$/i.test(lower)) {
    return { os: 'linux', format: 'deb', label: 'Debian / Ubuntu (.deb)', arch: 'x64' };
  }
  if (/\.rpm$/i.test(lower)) {
    return { os: 'linux', format: 'rpm', label: 'Fedora / openSUSE (.rpm)', arch: 'x64' };
  }

  if (/\.msi$/i.test(lower)) {
    const arch = /x86(?!_64)|i686|win32/i.test(lower) ? 'x86' : 'x64';
    return { os: 'windows', format: 'msi', label: `Windows ${arch} (MSI)`, arch };
  }
  if (/\.exe$/i.test(lower) || /setup\.exe$/i.test(lower) || /-setup\.exe$/i.test(lower)) {
    const arch = /x86(?!_64)|i686|win32/i.test(lower) ? 'x86' : 'x64';
    return { os: 'windows', format: 'nsis', label: `Windows ${arch} (installer)`, arch };
  }

  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function normalizeAsset(raw: unknown, fallbackId: string): RefereeReleaseAsset | null {
  const row = asRecord(raw);
  if (!row) return null;
  const url = typeof row.url === 'string' ? row.url.trim() : '';
  if (!url) return null;
  const osParsed = refereeOsSchema.safeParse(row.os);
  if (!osParsed.success) return null;
  const format = typeof row.format === 'string' && row.format.trim() ? row.format.trim() : 'download';
  const label =
    typeof row.label === 'string' && row.label.trim()
      ? row.label.trim()
      : format;
  const id =
    typeof row.id === 'string' && row.id.trim() ? row.id.trim() : `${fallbackId}-${format}`;
  const arch = typeof row.arch === 'string' && row.arch.trim() ? row.arch.trim() : undefined;
  const parsed = refereeReleaseAssetSchema.safeParse({ id, os: osParsed.data, format, label, url, arch });
  return parsed.success ? parsed.data : null;
}

function normalizeVersion(raw: unknown): RefereeReleaseVersion | null {
  const row = asRecord(raw);
  if (!row) return null;
  const version = typeof row.version === 'string' ? row.version.trim().replace(/^v/, '') : '';
  if (!version) return null;

  const assetsRaw = Array.isArray(row.assets) ? row.assets : [];
  const assets = assetsRaw
    .map((asset, index) => normalizeAsset(asset, `${version}-${index}`))
    .filter((asset): asset is RefereeReleaseAsset => Boolean(asset));

  // Legacy single-url rows: `{ version, url }` → one generic Windows-ish download.
  if (assets.length === 0 && typeof row.url === 'string' && row.url.trim()) {
    const hint = classifyRefereeAssetFilename(row.url) ?? {
      os: 'windows' as const,
      format: 'download',
      label: 'Download',
    };
    const asset = normalizeAsset(
      {
        id: `${version}-${hint.format}`,
        os: hint.os,
        format: hint.format,
        label: hint.label,
        url: row.url.trim(),
        arch: hint.arch,
      },
      version,
    );
    if (asset) assets.push(asset);
  }

  return {
    version,
    publishedAt: typeof row.publishedAt === 'string' ? row.publishedAt : undefined,
    notes: typeof row.notes === 'string' ? row.notes : undefined,
    assets,
  };
}

function sortVersions(versions: RefereeReleaseVersion[]): RefereeReleaseVersion[] {
  return [...versions].sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));
}

/** Accept catalog object, version array, or legacy `{version:url}` map. */
export function normalizeRefereeReleasesCatalog(raw: unknown): RefereeReleasesCatalog {
  if (raw == null) return { latest: null, versions: [] };

  if (typeof raw === 'string' && raw.trim()) {
    try {
      return normalizeRefereeReleasesCatalog(JSON.parse(raw));
    } catch {
      return { latest: null, versions: [] };
    }
  }

  const bag = asRecord(raw);
  if (bag && Array.isArray(bag.versions)) {
    const versions = sortVersions(
      bag.versions.map(normalizeVersion).filter((v): v is RefereeReleaseVersion => Boolean(v)),
    );
    const latest =
      typeof bag.latest === 'string' && versions.some((v) => v.version === bag.latest)
        ? bag.latest
        : versions[0]?.version ?? null;
    return { latest, versions };
  }

  if (Array.isArray(raw)) {
    const versions = sortVersions(
      raw.map(normalizeVersion).filter((v): v is RefereeReleaseVersion => Boolean(v)),
    );
    return { latest: versions[0]?.version ?? null, versions };
  }

  if (bag) {
    const versions = sortVersions(
      Object.entries(bag)
        .map(([version, url]) =>
          normalizeVersion({
            version,
            url: typeof url === 'string' ? url : undefined,
            assets: Array.isArray(url) ? url : undefined,
          }),
        )
        .filter((v): v is RefereeReleaseVersion => Boolean(v)),
    );
    return { latest: versions[0]?.version ?? null, versions };
  }

  return { latest: null, versions: [] };
}

export type GithubReleaseLike = {
  tag_name?: string;
  name?: string;
  published_at?: string;
  body?: string;
  assets?: Array<{ name?: string; browser_download_url?: string }>;
};

/** Build catalog entries from GitHub Releases tagged `referee-v*`. */
export function catalogFromGithubRefereeReleases(
  releases: GithubReleaseLike[],
  tagPrefix = REFEREE_RELEASE_TAG_PREFIX,
): RefereeReleasesCatalog {
  const versions: RefereeReleaseVersion[] = [];
  for (const release of releases) {
    const tag = String(release.tag_name ?? '');
    if (!tag.startsWith(tagPrefix)) continue;
    const version = tag.slice(tagPrefix.length).replace(/^v/, '');
    if (!version) continue;
    const assets: RefereeReleaseAsset[] = [];
    for (const asset of release.assets ?? []) {
      const name = String(asset.name ?? '');
      const url = String(asset.browser_download_url ?? '');
      if (!name || !url) continue;
      if (name.toLowerCase() === 'manifest.json') continue;
      const hint = classifyRefereeAssetFilename(name);
      if (!hint) continue;
      const parsed = normalizeAsset(
        {
          id: `${version}-${hint.os}-${hint.format}-${hint.arch ?? 'any'}`,
          os: hint.os,
          format: hint.format,
          label: hint.label,
          url,
          arch: hint.arch,
        },
        version,
      );
      if (parsed) assets.push(parsed);
    }
    if (assets.length === 0) continue;
    versions.push({
      version,
      publishedAt: release.published_at,
      notes: typeof release.body === 'string' ? release.body : undefined,
      assets,
    });
  }
  const sorted = sortVersions(versions);
  return { latest: sorted[0]?.version ?? null, versions: sorted };
}

/** Stable upload basename used by the desktop release workflow. */
export function refereeAssetUploadName(input: {
  version: string;
  os: RefereeOs;
  format: string;
  arch?: string;
}): string {
  const version = input.version.replace(/^v/, '');
  const arch = input.arch ?? 'x64';
  if (input.os === 'windows' && input.format === 'nsis') {
    return `osutourney-referee-${version}-windows-${arch}-setup.exe`;
  }
  if (input.os === 'windows' && input.format === 'msi') {
    return `osutourney-referee-${version}-windows-${arch}.msi`;
  }
  if (input.os === 'linux' && input.format === 'AppImage') {
    return `osutourney-referee-${version}-linux-${arch}.AppImage`;
  }
  if (input.os === 'linux' && input.format === 'deb') {
    return `osutourney-referee-${version}-linux-${arch}.deb`;
  }
  if (input.os === 'linux' && input.format === 'rpm') {
    return `osutourney-referee-${version}-linux-${arch}.rpm`;
  }
  if (input.os === 'macos') {
    return `osutourney-referee-${version}-macos-${arch}.dmg`;
  }
  return `osutourney-referee-${version}-${input.os}-${arch}.${input.format}`;
}
