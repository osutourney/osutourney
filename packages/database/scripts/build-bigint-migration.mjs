import fs from 'node:fs';

const drop = `-- Breaking cutover: wipe domain tables (keep drizzle_migrations) and recreate with bigint identity PKs.
DO $$ DECLARE r record;
BEGIN
  FOR r IN (
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> 'drizzle_migrations'
  ) LOOP
    EXECUTE 'DROP TABLE IF EXISTS public.' || quote_ident(r.tablename) || ' CASCADE';
  END LOOP;
  FOR r IN (
    SELECT sequencename FROM pg_sequences WHERE schemaname = 'public'
  ) LOOP
    EXECUTE 'DROP SEQUENCE IF EXISTS public.' || quote_ident(r.sequencename) || ' CASCADE';
  END LOOP;
END $$;
--> statement-breakpoint
CREATE SEQUENCE IF NOT EXISTS franchise_id_seq;
--> statement-breakpoint
`;

let body = fs.readFileSync('drizzle/0010_bigint_ids_body.sql', 'utf8').replace(/^\uFEFF/, '');
const finalStmts = body
  .split(/;\s*\n/)
  .map((s) => s.trim())
  .filter(Boolean)
  .map((s) => (s.endsWith(';') ? s : `${s};`));

const out = `${drop}${finalStmts.join('\n--> statement-breakpoint\n')}\n`;
fs.writeFileSync('drizzle/0010_bigint_ids.sql', out);
console.log('statements', finalStmts.length, 'bytes', out.length);
