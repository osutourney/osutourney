import { describe, expect, it } from 'vitest';
import { resolveClientIp } from './client-ip.js';

describe('resolveClientIp', () => {
  it('reads the visitor behind Cloudflare', () => {
    expect(resolveClientIp({ forwardedFor: '172.70.1.2', cfConnectingIp: '203.0.113.7' })).toBe('203.0.113.7');
    expect(resolveClientIp({ forwardedFor: '2606:4700::1', cfConnectingIp: '2001:db8::7' })).toBe('2001:db8::7');
  });

  it('ignores CF-Connecting-IP from anyone else', () => {
    expect(resolveClientIp({ forwardedFor: '198.51.100.9', cfConnectingIp: '203.0.113.7' })).toBe('198.51.100.9');
  });

  it('trusts only the hop the proxy wrote', () => {
    expect(resolveClientIp({ forwardedFor: '1.2.3.4, 198.51.100.9' })).toBe('198.51.100.9');
  });

  it('falls back to the socket and rejects garbage', () => {
    expect(resolveClientIp({ peer: '::ffff:127.0.0.1' })).toBe('127.0.0.1');
    expect(resolveClientIp({ forwardedFor: 'unknown', peer: '10.0.0.4' })).toBe('10.0.0.4');
    expect(resolveClientIp({ forwardedFor: 'x' })).toBeNull();
  });
});
