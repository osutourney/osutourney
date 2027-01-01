export function assertTrustedOrigin(
  headers: { origin?: string; referer?: string },
  allowedOrigins: string[],
): void {
  const source = headers.origin || headers.referer;
  const origin = source ? normalizeOrigin(source) : undefined;
  if (!origin) {
    throw new Error('Origin or Referer required for cookie-authenticated mutations');
  }
  const allowed = new Set(allowedOrigins.map(normalizeOrigin).filter(Boolean));
  if (!allowed.has(origin)) {
    throw new Error(`Origin not allowed: ${origin}`);
  }
}

function normalizeOrigin(value: string): string | undefined {
  const trimmed = value.trim().replace(/\/+$/, '');
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.origin && parsed.origin !== 'null') return parsed.origin;
    // Custom URI schemes such as `tauri://localhost` report `origin === "null"`.
    if (parsed.protocol && parsed.host) return `${parsed.protocol}//${parsed.host}`;
    return undefined;
  } catch {
    return undefined;
  }
}
