import { randomUUID } from 'node:crypto';

export type ResolvedWorkerId = {
  workerId: string;
  source: 'env' | 'hostname' | 'random';
};

/** Unexpanded Swarm/Compose templates must not become a shared sticky id. */
export function isUnexpandedTemplate(value: string): boolean {
  return value.includes('{{') || value.includes('}}');
}

/**
 * Prefer BANCHO_WORKER_ID (if not a template), then HOSTNAME (Swarm/K8s), else random (dev only).
 * Swarm should set `hostname: bancho-worker-{{.Task.Slot}}` and leave BANCHO_WORKER_ID unset.
 */
export function resolveBanchoWorkerId(
  env: { BANCHO_WORKER_ID?: string; HOSTNAME?: string; COMPUTERNAME?: string },
): ResolvedWorkerId {
  const fromEnv = env.BANCHO_WORKER_ID?.trim();
  if (fromEnv && !isUnexpandedTemplate(fromEnv)) {
    return { workerId: fromEnv, source: 'env' };
  }
  const host = env.HOSTNAME?.trim() || env.COMPUTERNAME?.trim();
  if (host && !isUnexpandedTemplate(host)) {
    return { workerId: host.startsWith('host-') ? host : `host-${host}`, source: 'hostname' };
  }
  return { workerId: `bancho-${randomUUID().slice(0, 8)}`, source: 'random' };
}
