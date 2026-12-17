import { describe, expect, it } from 'vitest';
import {
  catalogFromGithubRefereeReleases,
  classifyRefereeAssetFilename,
  normalizeRefereeReleasesCatalog,
  refereeAssetUploadName,
} from './referee-releases.js';

describe('classifyRefereeAssetFilename', () => {
  it('classifies windows nsis/msi', () => {
    expect(classifyRefereeAssetFilename('osutourney-referee-0.1.0-windows-x64-setup.exe')).toMatchObject({
      os: 'windows',
      format: 'nsis',
      arch: 'x64',
    });
    expect(classifyRefereeAssetFilename('osutourney-referee-0.1.0-windows-x86.msi')).toMatchObject({
      os: 'windows',
      format: 'msi',
      arch: 'x86',
    });
  });

  it('classifies linux and macos', () => {
    expect(classifyRefereeAssetFilename('osutourney-referee-0.1.0-linux-x64.deb')).toMatchObject({
      os: 'linux',
      format: 'deb',
    });
    expect(classifyRefereeAssetFilename('osutourney-referee-0.1.0-macos-universal.dmg')).toMatchObject({
      os: 'macos',
      format: 'dmg',
      arch: 'universal',
    });
  });
});

describe('normalizeRefereeReleasesCatalog', () => {
  it('keeps rich catalog shape', () => {
    const catalog = normalizeRefereeReleasesCatalog({
      latest: '0.2.0',
      versions: [
        {
          version: '0.2.0',
          assets: [
            {
              id: 'a',
              os: 'windows',
              format: 'nsis',
              label: 'Windows x64',
              url: 'https://example.com/a.exe',
            },
          ],
        },
      ],
    });
    expect(catalog.latest).toBe('0.2.0');
    expect(catalog.versions[0]?.assets[0]?.url).toContain('a.exe');
  });

  it('upgrades legacy version+url rows', () => {
    const catalog = normalizeRefereeReleasesCatalog([
      { version: '1.0.0', url: 'https://example.com/osutourney-referee-1.0.0-windows-x64-setup.exe' },
    ]);
    expect(catalog.latest).toBe('1.0.0');
    expect(catalog.versions[0]?.assets[0]?.os).toBe('windows');
  });
});

describe('catalogFromGithubRefereeReleases', () => {
  it('maps referee-v tags and skips unrelated releases', () => {
    const catalog = catalogFromGithubRefereeReleases([
      {
        tag_name: 'v1.2.3',
        assets: [{ name: 'web.tar', browser_download_url: 'https://example.com/web' }],
      },
      {
        tag_name: 'referee-v0.1.0',
        published_at: '2026-01-01T00:00:00Z',
        assets: [
          {
            name: refereeAssetUploadName({ version: '0.1.0', os: 'linux', format: 'deb' }),
            browser_download_url: 'https://example.com/app.deb',
          },
          {
            name: 'manifest.json',
            browser_download_url: 'https://example.com/manifest.json',
          },
        ],
      },
    ]);
    expect(catalog.latest).toBe('0.1.0');
    expect(catalog.versions).toHaveLength(1);
    expect(catalog.versions[0]?.assets).toHaveLength(1);
    expect(catalog.versions[0]?.assets[0]?.format).toBe('deb');
  });
});
