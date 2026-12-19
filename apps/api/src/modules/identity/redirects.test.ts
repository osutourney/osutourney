import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isDesktopAuthRedirect, resolveFrontendRedirect } from './redirects.js';

describe('resolveFrontendRedirect', () => {
  const previous = process.env.FRONTEND_URL;
  beforeEach(() => {
    process.env.FRONTEND_URL = 'https://app.example.com';
  });
  afterEach(() => {
    if (previous === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = previous;
  });

  it('falls back to the frontend for empty or non-string values', () => {
    expect(resolveFrontendRedirect(undefined)).toBe('https://app.example.com');
    expect(resolveFrontendRedirect('')).toBe('https://app.example.com');
  });

  it('keeps same-origin paths', () => {
    expect(resolveFrontendRedirect('/es/dashboard')).toBe('https://app.example.com/es/dashboard');
  });

  it('allows http loopback for desktop dev', () => {
    expect(resolveFrontendRedirect('http://127.0.0.1:4000/auth/callback')).toBe('http://127.0.0.1:4000/auth/callback');
  });

  it('rejects foreign origins and non-http loopback schemes', () => {
    expect(resolveFrontendRedirect('https://evil.example.org/x')).toBe('https://app.example.com');
    expect(resolveFrontendRedirect('javascript://localhost/%0Aalert(1)')).toBe('https://app.example.com');
  });
});

describe('isDesktopAuthRedirect', () => {
  it('accepts the Tauri loopback callback only', () => {
    expect(isDesktopAuthRedirect('http://127.0.0.1:51234/auth/callback')).toBe(true);
    expect(isDesktopAuthRedirect('http://127.0.0.1:51234/other')).toBe(false);
    expect(isDesktopAuthRedirect('not a url')).toBe(false);
  });
});
