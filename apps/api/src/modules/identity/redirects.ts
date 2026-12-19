import { DESKTOP_CORS_ORIGINS } from '@osutourney/config';

/** Tauri loopback listener: `http://127.0.0.1:<ephemeral>/auth/callback`. */
const DESKTOP_LOOPBACK_RE = /^http:\/\/127\.0\.0\.1:\d{2,5}\/auth\/callback$/;

/** Loopback callback or referee Vite / Tauri webview origins → one-shot desktopCode. */
export function isDesktopAuthRedirect(redirect: string): boolean {
  if (DESKTOP_LOOPBACK_RE.test(redirect)) return true;
  try {
    const origin = new URL(redirect).origin;
    return (DESKTOP_CORS_ORIGINS as readonly string[]).includes(origin);
  } catch {
    return false;
  }
}

/** Only the frontend origin (or an http loopback for desktop dev) is a valid post-login target. */
export function resolveFrontendRedirect(value: unknown): string {
  const frontend = process.env.FRONTEND_URL || 'http://localhost:5173';
  if (typeof value !== 'string' || !value) return frontend;
  try {
    const target = new URL(value, frontend);
    if (target.origin === new URL(frontend).origin) return target.toString();
    const isLoopback = target.protocol === 'http:'
      && (target.hostname === 'localhost' || target.hostname === '127.0.0.1');
    return isLoopback ? target.toString() : frontend;
  } catch {
    return frontend;
  }
}
