import { describe, expect, it } from 'vitest';
import { loadStorageConfig, LocalDiskStorage } from './storage.js';

describe('loadStorageConfig', () => {
  it('defaults to local disk', () => {
    expect(loadStorageConfig({})).toEqual(expect.objectContaining({
      driver: 'local',
      publicBaseUrl: '/uploads',
    }));
  });

  it('requires S3 credentials when STORAGE_DRIVER=s3', () => {
    expect(() => loadStorageConfig({ STORAGE_DRIVER: 's3' })).toThrow(/STORAGE_S3_BUCKET/);
  });

  it('accepts S3 driver with bucket and keys', () => {
    expect(loadStorageConfig({
      STORAGE_DRIVER: 's3',
      STORAGE_S3_BUCKET: 'assets',
      STORAGE_S3_ACCESS_KEY_ID: 'ak',
      STORAGE_S3_SECRET_ACCESS_KEY: 'sk',
      STORAGE_S3_REGION: 'eu-west-1',
      STORAGE_PUBLIC_BASE_URL: 'https://cdn.example/assets',
    })).toEqual(expect.objectContaining({
      driver: 's3',
      publicBaseUrl: 'https://cdn.example/assets',
      s3: expect.objectContaining({ bucket: 'assets', region: 'eu-west-1' }),
    }));
  });
});

describe('LocalDiskStorage.publicUrl', () => {
  it('joins the configured public base', () => {
    const store = new LocalDiskStorage('./storage', 'https://cdn.example/uploads');
    expect(store.publicUrl('edition/icon/a.png')).toBe('https://cdn.example/uploads/edition/icon/a.png');
  });
});
