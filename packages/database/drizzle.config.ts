import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url:
      process.env.DATABASE_WRITE_URL ??
      'postgres://osutourney:osutourney@localhost:5432/osutourney',
  },
});
