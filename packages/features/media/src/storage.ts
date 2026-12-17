import { createHash, createHmac } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';

export type BlobStore = {
  put(relativePath: string, body: Buffer, contentType?: string): Promise<void>;
  get(relativePath: string): Promise<Buffer>;
  delete(relativePath: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
  publicUrl(relativePath: string): string;
};

export type StorageDriver = 'local' | 's3' | 'r2' | 'minio';
export type StorageConfig = {
  driver: StorageDriver;
  root: string;
  publicBaseUrl: string;
  s3?: {
    bucket: string;
    region: string;
    endpoint?: string;
    accessKeyId: string;
    secretAccessKey: string;
    forcePathStyle?: boolean;
    publicBaseUrl?: string;
  };
};

export function loadStorageConfig(env: NodeJS.ProcessEnv = process.env): StorageConfig {
  const raw = (env.STORAGE_DRIVER ?? 'local').toLowerCase();
  const driver: StorageDriver = raw === 's3' || raw === 'r2' || raw === 'minio' ? raw : 'local';
  const publicBaseUrl = (env.STORAGE_PUBLIC_BASE_URL ?? '/uploads').replace(/\/$/, '');
  const root = env.STORAGE_ROOT ?? './storage';
  if (driver === 'local') return { driver, root, publicBaseUrl };

  const bucket = env.STORAGE_S3_BUCKET ?? '';
  const accessKeyId = env.STORAGE_S3_ACCESS_KEY_ID ?? env.AWS_ACCESS_KEY_ID ?? '';
  const secretAccessKey = env.STORAGE_S3_SECRET_ACCESS_KEY ?? env.AWS_SECRET_ACCESS_KEY ?? '';
  if (!bucket || !accessKeyId || !secretAccessKey) {
    throw new Error(`STORAGE_DRIVER=${driver} requires STORAGE_S3_BUCKET, STORAGE_S3_ACCESS_KEY_ID, STORAGE_S3_SECRET_ACCESS_KEY`);
  }
  const forcePathStyle = env.STORAGE_S3_FORCE_PATH_STYLE === 'true'
    || env.STORAGE_S3_FORCE_PATH_STYLE === '1'
    || driver === 'minio'
    || Boolean(env.STORAGE_S3_ENDPOINT);
  return {
    driver,
    root,
    publicBaseUrl,
    s3: {
      bucket,
      region: env.STORAGE_S3_REGION ?? env.AWS_REGION ?? (driver === 'r2' ? 'auto' : 'us-east-1'),
      endpoint: env.STORAGE_S3_ENDPOINT || undefined,
      accessKeyId,
      secretAccessKey,
      forcePathStyle,
      publicBaseUrl: env.STORAGE_S3_PUBLIC_BASE_URL || undefined,
    },
  };
}

export function createBlobStore(config: StorageConfig = loadStorageConfig()): BlobStore {
  if (config.driver !== 'local') {
    if (!config.s3) throw new Error(`${config.driver} storage config is incomplete`);
    return new S3BlobStore(config.s3, config.publicBaseUrl);
  }
  return new LocalDiskStorage(config.root, config.publicBaseUrl);
}

export class LocalDiskStorage implements BlobStore {
  constructor(
    private readonly root = resolve(process.env.STORAGE_ROOT ?? './storage'),
    private readonly publicBase = (process.env.STORAGE_PUBLIC_BASE_URL ?? '/uploads').replace(/\/$/, ''),
  ) {}

  async put(relativePath: string, body: Buffer, _contentType?: string): Promise<void> {
    const target = this.safePath(relativePath);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, body);
  }

  async get(relativePath: string): Promise<Buffer> {
    return readFile(this.safePath(relativePath));
  }

  async delete(relativePath: string): Promise<void> {
    await rm(this.safePath(relativePath), { force: true });
  }

  async list(prefix: string): Promise<string[]> {
    const dir = this.safePath(prefix.replace(/\/$/, '') || '.');
    try {
      const entries = await readdir(dir, { withFileTypes: true });
      return entries.filter((entry) => entry.isFile()).map((entry) => `${prefix.replace(/\/$/, '')}/${entry.name}`.replace(/^\.\//, ''));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  }

  publicUrl(relativePath: string): string {
    return `${this.publicBase}/${relativePath.replace(/^\//, '')}`;
  }

  private safePath(path: string): string {
    if (isAbsolute(path)) throw new Error('Storage path must be relative');
    const target = resolve(this.root, path);
    const fromRoot = relative(this.root, target);
    if (fromRoot.startsWith('..') || isAbsolute(fromRoot)) throw new Error('Storage path escapes STORAGE_ROOT');
    return target;
  }
}

export class S3BlobStore implements BlobStore {
  constructor(
    private readonly s3: NonNullable<StorageConfig['s3']>,
    private readonly fallbackPublicBase: string,
  ) {}

  async put(relativePath: string, body: Buffer, contentType = 'application/octet-stream'): Promise<void> {
    await this.request('PUT', relativePath, body, { 'content-type': contentType });
  }

  async get(relativePath: string): Promise<Buffer> {
    const response = await this.request('GET', relativePath);
    return Buffer.from(await response.arrayBuffer());
  }

  async delete(relativePath: string): Promise<void> {
    await this.request('DELETE', relativePath);
  }

  async list(prefix: string): Promise<string[]> {
    const normalized = prefix.replace(/^\//, '').replace(/\/?$/, '/');
    const query = new URLSearchParams({
      'list-type': '2',
      prefix: normalized === '/' ? '' : normalized,
    });
    const response = await this.request('GET', '', undefined, undefined, query);
    const xml = await response.text();
    const keys: string[] = [];
    const re = /<Key>([^<]+)<\/Key>/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(xml))) {
      if (match[1]) keys.push(match[1]);
    }
    return keys;
  }

  publicUrl(relativePath: string): string {
    const key = relativePath.replace(/^\//, '');
    if (this.s3.publicBaseUrl) return `${this.s3.publicBaseUrl.replace(/\/$/, '')}/${key}`;
    return `${this.fallbackPublicBase}/${key}`;
  }

  private async request(
    method: string,
    key: string,
    body?: Buffer,
    headers: Record<string, string> = {},
    query?: URLSearchParams,
  ): Promise<Response> {
    const cleanKey = key.replace(/^\//, '');
    const host = this.host();
    const path = this.s3.forcePathStyle || this.s3.endpoint
      ? `/${this.s3.bucket}${cleanKey ? `/${cleanKey}` : ''}`
      : `${cleanKey ? `/${cleanKey}` : '/'}`;
    const url = new URL(`${this.endpointOrigin()}${path}`);
    if (query) {
      for (const [name, value] of query.entries()) url.searchParams.set(name, value);
    }

    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = sha256Hex(body ?? Buffer.alloc(0));
    const signedHeaders = ['host', 'x-amz-content-sha256', 'x-amz-date'];
    const canonicalHeaders = [
      `host:${host}`,
      `x-amz-content-sha256:${payloadHash}`,
      `x-amz-date:${amzDate}`,
    ];
    for (const [name, value] of Object.entries(headers)) {
      const lower = name.toLowerCase();
      if (!signedHeaders.includes(lower)) signedHeaders.push(lower);
      canonicalHeaders.push(`${lower}:${value.trim()}`);
    }
    signedHeaders.sort();
    canonicalHeaders.sort();
    const canonicalQuery = [...url.searchParams.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
      .join('&');
    const canonicalRequest = [
      method,
      url.pathname,
      canonicalQuery,
      `${canonicalHeaders.join('\n')}\n`,
      signedHeaders.join(';'),
      payloadHash,
    ].join('\n');
    const credentialScope = `${dateStamp}/${this.s3.region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join('\n');
    const signature = hmacHex(hmac(
      hmac(hmac(hmac(`AWS4${this.s3.secretAccessKey}`, dateStamp), this.s3.region), 's3'),
      'aws4_request',
    ), stringToSign);
    const authorization = `AWS4-HMAC-SHA256 Credential=${this.s3.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders.join(';')}, Signature=${signature}`;

    const response = await fetch(url, {
      method,
      headers: {
        host,
        'x-amz-content-sha256': payloadHash,
        'x-amz-date': amzDate,
        authorization,
        ...headers,
      },
      body: body && (method === 'PUT' || method === 'POST') ? new Uint8Array(body) : undefined,
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`S3 ${method} ${cleanKey || '/'} failed: ${response.status} ${text}`);
    }
    return response;
  }

  private endpointOrigin(): string {
    if (this.s3.endpoint) return this.s3.endpoint.replace(/\/$/, '');
    return `https://s3.${this.s3.region}.amazonaws.com`;
  }

  private host(): string {
    if (this.s3.endpoint) return new URL(this.s3.endpoint).host;
    if (this.s3.forcePathStyle) return `s3.${this.s3.region}.amazonaws.com`;
    return `${this.s3.bucket}.s3.${this.s3.region}.amazonaws.com`;
  }
}

function sha256Hex(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

function hmac(key: string | Buffer, value: string): Buffer {
  return createHmac('sha256', key).update(value).digest();
}

function hmacHex(key: Buffer, value: string): string {
  return createHmac('sha256', key).update(value).digest('hex');
}
