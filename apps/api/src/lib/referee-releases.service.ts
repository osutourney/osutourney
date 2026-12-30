import {
  catalogFromGithubRefereeReleases,
  normalizeRefereeReleasesCatalog,
  REFEREE_RELEASE_TAG_PREFIX,
  type RefereeReleasesCatalog,
} from '@osutourney/contracts/referee-releases';
import { loadApiEnv } from '@osutourney/config';

type CacheEntry = { at: number; catalog: RefereeReleasesCatalog };

const EMPTY: RefereeReleasesCatalog = { latest: null, versions: [] };
const CACHE_TTL_MS = 5 * 60 * 1000;

let cache: CacheEntry | null = null;

function fromEnvOverride(): RefereeReleasesCatalog | null {
  const env = loadApiEnv();
  if (env.REFEREE_RELEASES.trim()) {
    const catalog = normalizeRefereeReleasesCatalog(env.REFEREE_RELEASES);
    if (catalog.versions.length > 0) return catalog;
  }
  if (env.REFEREE_LATEST_VERSION && env.REFEREE_DOWNLOAD_URL) {
    return normalizeRefereeReleasesCatalog([
      { version: env.REFEREE_LATEST_VERSION, url: env.REFEREE_DOWNLOAD_URL },
    ]);
  }
  return null;
}

async function fetchGithubCatalog(): Promise<RefereeReleasesCatalog> {
  const env = loadApiEnv();
  const repo = env.REFEREE_GITHUB_REPO.trim();
  if (!repo) return EMPTY;

  const prefix = env.REFEREE_RELEASE_TAG_PREFIX.trim() || REFEREE_RELEASE_TAG_PREFIX;
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'osutourney-api-referee-releases',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const token = env.REFEREE_GITHUB_TOKEN.trim() || env.GITHUB_TOKEN.trim();
  if (token) headers.Authorization = `Bearer ${token}`;

  const url = `https://api.github.com/repos/${repo}/releases?per_page=30`;
  const res = await fetch(url, { headers });
  if (!res.ok) return EMPTY;
  const payload = (await res.json()) as unknown;
  if (!Array.isArray(payload)) return EMPTY;
  return catalogFromGithubRefereeReleases(payload, prefix);
}

/** Public desktop referee download catalog for `/referee/releases`. */
export async function getRefereeClientReleasesCatalog(): Promise<RefereeReleasesCatalog> {
  const override = fromEnvOverride();
  if (override) return override;

  const now = Date.now();
  if (cache && now - cache.at < CACHE_TTL_MS) return cache.catalog;

  try {
    const catalog = await fetchGithubCatalog();
    cache = { at: now, catalog };
    return catalog;
  } catch {
    return cache?.catalog ?? EMPTY;
  }
}

/** Policy for the desktop updater (force-update floor + tip of catalog). */
export async function getRefereeDesktopPolicy(): Promise<{
  minSupportedVersion: string | null;
  latestVersion: string | null;
}> {
  const env = loadApiEnv();
  const min = env.REFEREE_MIN_SUPPORTED_VERSION.trim();
  const catalog = await getRefereeClientReleasesCatalog();
  return {
    minSupportedVersion: min || null,
    latestVersion: catalog.latest,
  };
}
