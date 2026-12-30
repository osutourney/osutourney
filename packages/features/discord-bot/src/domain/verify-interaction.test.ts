import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyDiscordInteractionRequest } from './verify-interaction.js';

describe('verifyDiscordInteractionRequest', () => {
  it('accepts a valid Discord-style signature', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const publicKeyHex = publicKey
      .export({ type: 'spki', format: 'der' })
      .subarray(-32)
      .toString('hex');

    const timestamp = String(Math.floor(Date.now() / 1000));
    const rawBody = '{"type":1}';
    const message = Buffer.from(timestamp + rawBody, 'utf8');
    const signatureHex = sign(null, message, privateKey).toString('hex');

    expect(
      verifyDiscordInteractionRequest({
        publicKeyHex,
        signatureHex,
        timestamp,
        rawBody,
      }),
    ).toBe(true);
  });

  it('rejects tampered body', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const publicKeyHex = publicKey
      .export({ type: 'spki', format: 'der' })
      .subarray(-32)
      .toString('hex');

    const timestamp = String(Math.floor(Date.now() / 1000));
    const signatureHex = sign(null, Buffer.from(timestamp + '{"type":1}', 'utf8'), privateKey).toString(
      'hex',
    );

    expect(
      verifyDiscordInteractionRequest({
        publicKeyHex,
        signatureHex,
        timestamp,
        rawBody: '{"type":2}',
      }),
    ).toBe(false);
  });

  it('rejects a captured request replayed later', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const publicKeyHex = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex');
    const timestamp = String(Math.floor(Date.now() / 1000) - 600);
    const signatureHex = sign(null, Buffer.from(timestamp + '{}', 'utf8'), privateKey).toString('hex');

    expect(verifyDiscordInteractionRequest({ publicKeyHex, signatureHex, timestamp, rawBody: '{}' })).toBe(false);
  });
});
