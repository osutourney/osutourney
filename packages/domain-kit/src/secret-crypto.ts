import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const PREFIX = 'enc:v1:';

let settings: { key: string; production: boolean } | undefined;

/** Each process that stores or reads secrets calls this once at boot. */
export function configureSecrets(input: { key: string; production: boolean }): void {
  settings = input;
}

/** Unconfigured is an error: it must never end in a secret stored as plain text. */
function configured() {
  if (!settings) throw new Error('Secrets are not configured: call configureSecrets at boot');
  return settings;
}

function encryptionKey(): Buffer | null {
  const raw = configured().key;
  if (!raw) return null;
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEY must decode to 32 bytes');
  return key;
}

/** Encrypt a secret for at-rest storage. No-op when key unset (non-prod). */
export function encryptSecret(plain: string | undefined | null): string | undefined {
  if (plain == null || plain === '') return plain ?? undefined;
  if (plain.startsWith(PREFIX)) return plain;
  const key = encryptionKey();
  if (!key) {
    if (configured().production) {
      throw new Error('TOKEN_ENCRYPTION_KEY is required to store secrets in production');
    }
    return plain;
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSecret(value: string | undefined | null): string | undefined {
  if (value == null || value === '') return value ?? undefined;
  if (!value.startsWith(PREFIX)) return value;
  const key = encryptionKey();
  if (!key) throw new Error('TOKEN_ENCRYPTION_KEY is required to decrypt secrets');
  const body = value.slice(PREFIX.length);
  const [ivB64, tagB64, dataB64] = body.split(':');
  if (!ivB64 || !tagB64 || !dataB64) throw new Error('Invalid encrypted secret format');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
