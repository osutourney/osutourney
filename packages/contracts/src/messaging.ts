import { z } from 'zod';

/** Redis pub/sub channel between the writers and `apps/ws`. */
export const REALTIME_CHANNEL = 'ot:realtime';

/**
 * Version of a job, command or realtime message, in its `v` field; absent means 1. A change that
 * old consumers cannot read takes the next number, so they reject it instead of guessing.
 */
export const messageVersionSchema = z.literal(1).optional();
