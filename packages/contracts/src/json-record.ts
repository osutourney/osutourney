import { z } from 'zod';

/** A free-form JSON object. Internal to the contracts: not re-exported by the index. */
export const jsonRecordSchema = z.record(z.unknown());
