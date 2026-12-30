import { afterEach, describe, expect, it, vi } from 'vitest';
import { BlobgateStore, createBlobStore, loadStorageConfig, LocalDiskStorage } from './storage.js';

const blobgateEnv = {
  STORAGE_DRIVER: 'blobgate',
  STORAGE_PUBLIC_BASE_URL: 'https://cdn.example/',
  BLOBGATE_URL: 'http://blobgate:2563/',
  BLOBGATE_APP: 'osutourney',
  BLOBGATE_TOKEN: 'bg_test',
};

afterEach(() => vi.unstubAllGlobals());

describe('loadStorageConfig', () => {
  it('defaults to local disk', () => {
    expect(loadStorageConfig({})).toEqual({ driver: 'local', root: './storage', publicBaseUrl: '/uploads' });
  });

  it('requires the Blobgate settings when STORAGE_DRIVER=blobgate', () => {
    expect(() => loadStorageConfig({ ...blobgateEnv, BLOBGATE_TOKEN: '' })).toThrow(/BLOBGATE_TOKEN/);
  });

  it('rejects drivers that no longer exist instead of writing to disk', () => {
    expect(() => loadStorageConfig({ STORAGE_DRIVER: 's3' })).toThrow(/Unknown STORAGE_DRIVER/);
  });
});

describe('BlobgateStore', () => {
  it('uploads the raw body with the token and content type', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response('{"path":"x"}', { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const store = createBlobStore(loadStorageConfig(blobgateEnv));

    await store.put('edition/icon/new year.webp', Buffer.from('abc'), 'image/webp');

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://blobgate:2563/v1/apps/osutourney/objects/edition/icon/new%20year.webp');
    expect(init.method).toBe('PUT');
    expect(init.headers).toEqual({ authorization: 'Bearer bg_test', 'content-type': 'image/webp' });
    expect(Buffer.from(init.body as Uint8Array).toString()).toBe('abc');
    expect(store.publicUrl('edition/icon/new year.webp')).toBe('https://cdn.example/edition/icon/new%20year.webp');
  });

  it('fails when Blobgate rejects the upload, without leaking the token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"insufficient permission"}', { status: 403 })));
    const store = new BlobgateStore({ url: 'http://blobgate:2563', app: 'osutourney', token: 'bg_test' }, 'https://cdn.example');
    const error = await store.put('a.webp', Buffer.from('abc')).catch((reason: Error) => reason);
    expect(String(error)).toMatch(/403 .*insufficient permission/);
    expect(String(error)).not.toContain('bg_test');
  });
});

describe('LocalDiskStorage', () => {
  it('joins the configured public base', () => {
    const store = new LocalDiskStorage('./storage', 'https://cdn.example/uploads');
    expect(store.publicUrl('edition/icon/a.png')).toBe('https://cdn.example/uploads/edition/icon/a.png');
  });

  it('refuses paths outside its root', async () => {
    await expect(new LocalDiskStorage('./storage', '/uploads').put('../a.png', Buffer.from('a'))).rejects.toThrow(/escapes/);
  });
});
