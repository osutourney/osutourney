// Tables are imported from the module that writes them: `@osutourney/database/<owner>`.
export { createDb, createDbPair, type Database, type DbPair } from './client.js';
export { isUniqueViolation } from './processed-events.js';
export * from './json-patch.js';
