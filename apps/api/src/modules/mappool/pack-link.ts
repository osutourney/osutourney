/** A short-lived signature, so staff can download the pack of a pool that is not public yet. */
import { createHmac, timingSafeEqual } from 'node:crypto';

const VALID_FOR_MS = 10 * 60_000;

export function signPackLink(mappoolId: number, secret: string, now = Date.now()) {
  const expires = now + VALID_FOR_MS;
  return `${expires}.${signature(mappoolId, expires, secret)}`;
}

export function packLinkValid(mappoolId: number, token: string, secret: string, now = Date.now()) {
  const [expires, mac] = token.split('.');
  const until = Number(expires);
  if (!mac || !Number.isInteger(until) || until < now) return false;
  const given = Buffer.from(mac);
  const expected = Buffer.from(signature(mappoolId, until, secret));
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const signature = (mappoolId: number, expires: number, secret: string) =>
  createHmac('sha256', secret).update(`mappack:${mappoolId}:${expires}`).digest('base64url');
