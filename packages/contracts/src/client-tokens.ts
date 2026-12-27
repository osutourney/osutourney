import { z } from 'zod';

/** An http(s) origin without path, e.g. `https://miliastry.app`. */
const originSchema = z.string().trim().url().max(200)
  .refine((value) => {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && value === url.origin;
  }, 'Must be an origin such as https://example.com');

/** Create a read-only client token (`otc_…`) for public data. Ops only. */
export const createClientTokenSchema = z.object({
  name: z.string().trim().min(1).max(128),
  /** `"all"` or a non-empty list of tournament ids. */
  tournament_ids: z.union([
    z.literal('all'),
    z.array(z.coerce.number().int().positive()).min(1).max(200),
  ]).default('all'),
  /** `null` / omitted = default CORS policy. */
  allowed_origins: z.array(originSchema).min(1).max(20).nullable().default(null),
  /** ISO date-time; `null` = never expires. */
  expires_at: z.string().datetime({ offset: true }).nullable().default(null),
});
export type CreateClientTokenDto = z.infer<typeof createClientTokenSchema>;

export const clientTokenSchema = z.object({
  id: z.string(),
  name: z.string(),
  prefix_hint: z.string(),
  tournament_ids: z.array(z.number().int()).nullable(),
  allowed_origins: z.array(z.string()).nullable(),
  created_by: z.string().nullable(),
  last_used_at: z.string().nullable(),
  expires_at: z.string().nullable(),
  revoked: z.boolean(),
  created_at: z.string(),
});
export type ClientTokenDto = z.infer<typeof clientTokenSchema>;

/** Create response: the secret is shown once. */
export const createdClientTokenSchema = z.object({
  token: z.string(),
  client_token: clientTokenSchema,
});
export type CreatedClientTokenDto = z.infer<typeof createdClientTokenSchema>;
