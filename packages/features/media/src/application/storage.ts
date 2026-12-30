import { createReadStream } from 'node:fs';
import { access, mkdir, writeFile, rm } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';

export type BlobStore = {
  put(relativePath: string, body: Buffer, contentType?: string): Promise<void>;
  publicUrl(relativePath: string): string;
  /** A file that is already gone is not an error. */
  delete(relativePath: string): Promise<void>;
  /** The bytes of a stored file, as they arrive. */
  read(relativePath: string): Promise<AsyncIterable<Uint8Array>>;
};

export type BlobgateConfig = {
  /** REST API origin, e.g. `http://blobgate:2563`. */
  url: string;
  /** Identifier of the app in the Blobgate panel. */
  app: string;
  /** Token of an application user with **write** on that app. */
  token: string;
};

export type StorageConfig = {
  driver: 'local' | 'blobgate';
  root: string;
  publicBaseUrl: string;
  blobgate?: BlobgateConfig;
};

const UPLOAD_TIMEOUT_MS = 60_000;

export type StorageEnv = Partial<Record<
  'STORAGE_DRIVER' | 'STORAGE_PUBLIC_BASE_URL' | 'STORAGE_ROOT' | 'BLOBGATE_URL' | 'BLOBGATE_APP' | 'BLOBGATE_TOKEN',
  string
>>;

export function loadStorageConfig(env: StorageEnv): StorageConfig {
  const driver = (env.STORAGE_DRIVER || 'local').toLowerCase();
  const publicBaseUrl = (env.STORAGE_PUBLIC_BASE_URL ?? '/uploads').replace(/\/$/, '');
  const root = env.STORAGE_ROOT ?? './storage';
  if (driver === 'local') return { driver, root, publicBaseUrl };
  if (driver !== 'blobgate') throw new Error(`Unknown STORAGE_DRIVER: ${driver} (use local or blobgate)`);

  const url = (env.BLOBGATE_URL ?? '').replace(/\/$/, '');
  const app = env.BLOBGATE_APP ?? '';
  const token = env.BLOBGATE_TOKEN ?? '';
  if (!url || !app || !token) {
    throw new Error('STORAGE_DRIVER=blobgate requires BLOBGATE_URL, BLOBGATE_APP, BLOBGATE_TOKEN');
  }
  return { driver, root, publicBaseUrl, blobgate: { url, app, token } };
}

export function createBlobStore(config: StorageConfig): BlobStore {
  if (config.driver === 'blobgate') {
    if (!config.blobgate) throw new Error('blobgate storage config is incomplete');
    return new BlobgateStore(config.blobgate, config.publicBaseUrl);
  }
  return new LocalDiskStorage(config.root, config.publicBaseUrl);
}

/** Development only: production uploads go to Blobgate. */
export class LocalDiskStorage implements BlobStore {
  constructor(
    private readonly root: string,
    private readonly publicBase: string,
  ) {}

  async put(relativePath: string, body: Buffer): Promise<void> {
    const target = this.safePath(relativePath);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, body);
  }

  publicUrl(relativePath: string): string {
    return joinUrl(this.publicBase, relativePath);
  }

  async read(relativePath: string): Promise<AsyncIterable<Uint8Array>> {
    const target = this.safePath(relativePath);
    await access(target);
    return createReadStream(target);
  }

  async delete(relativePath: string): Promise<void> {
    await rm(this.safePath(relativePath), { force: true });
  }

  private safePath(path: string): string {
    if (isAbsolute(path)) throw new Error('Storage path must be relative');
    const target = resolve(this.root, path);
    const fromRoot = relative(resolve(this.root), target);
    if (fromRoot.startsWith('..') || isAbsolute(fromRoot)) throw new Error('Storage path escapes STORAGE_ROOT');
    return target;
  }
}

/** Blobgate REST API (https://github.com/lehenna/blobgate). Its reads need a token: the `cdn` service makes them public. */
export class BlobgateStore implements BlobStore {
  constructor(
    private readonly config: BlobgateConfig,
    private readonly publicBase: string,
  ) {}

  async put(relativePath: string, body: Buffer, contentType = 'application/octet-stream'): Promise<void> {
    const { url, app, token } = this.config;
    const response = await fetch(`${url}/v1/apps/${encodeURIComponent(app)}/objects/${encodePath(relativePath)}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${token}`, 'content-type': contentType },
      body: new Uint8Array(body),
      // A mappack weighs hundreds of MB: allow for 1 MB/s on top of the base.
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS + Math.ceil(body.length / 1000)),
    });
    const answer = await response.text();
    if (!response.ok) throw new Error(`Blobgate PUT ${relativePath} failed: ${response.status} ${answer}`);
  }

  publicUrl(relativePath: string): string {
    return joinUrl(this.publicBase, encodePath(relativePath));
  }

  /** Through the public address: the write token cannot read, and the CDN caches the file. */
  async read(relativePath: string): Promise<AsyncIterable<Uint8Array>> {
    const response = await fetch(this.publicUrl(relativePath));
    if (!response.ok || !response.body) throw new Error(`Reading ${relativePath} failed: ${response.status}`);
    return response.body as unknown as AsyncIterable<Uint8Array>;
  }

  /** The token needs the delete permission of the app, besides write. */
  async delete(relativePath: string): Promise<void> {
    const { url, app, token } = this.config;
    const response = await fetch(`${url}/v1/apps/${encodeURIComponent(app)}/objects/${encodePath(relativePath)}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    });
    if (!response.ok && response.status !== 404) {
      throw new Error(`Blobgate DELETE ${relativePath} failed: ${response.status} ${await response.text()}`);
    }
  }
}

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

const joinUrl = (base: string, path: string) => `${base}/${path.replace(/^\//, '')}`;
