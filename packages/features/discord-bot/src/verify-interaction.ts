import { createPublicKey, verify } from 'node:crypto';

/** SPKI DER prefix for a raw 32-byte Ed25519 public key. */
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

/**
 * Discord Interaction signature check (Ed25519).
 * Message = `X-Signature-Timestamp` + raw body; key = app Public Key (hex).
 */
export function verifyDiscordInteractionRequest(input: {
  publicKeyHex: string;
  signatureHex: string;
  timestamp: string;
  rawBody: string | Buffer;
}): boolean {
  const publicKeyHex = input.publicKeyHex.trim();
  const signatureHex = input.signatureHex.trim();
  if (!publicKeyHex || !signatureHex || !input.timestamp) return false;

  try {
    const key = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(publicKeyHex, 'hex')]),
      format: 'der',
      type: 'spki',
    });
    const body = Buffer.isBuffer(input.rawBody)
      ? input.rawBody
      : Buffer.from(input.rawBody, 'utf8');
    const message = Buffer.concat([Buffer.from(input.timestamp, 'utf8'), body]);
    return verify(null, message, key, Buffer.from(signatureHex, 'hex'));
  } catch {
    return false;
  }
}
