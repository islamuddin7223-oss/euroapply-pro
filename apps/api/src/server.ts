import pg from 'pg';
import { clamav, vault } from './files.js';
import { createApp } from './app.js';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const env = process.env;
const scan = env.CLAMSCAN_PATH ? clamav(env.CLAMSCAN_PATH, env.CLAMSCAN_DB) : undefined;
const cv = { store: vault(env.STORAGE_DIR ?? '.data/documents', env.DOCUMENT_KEY ?? ''), scan,
  allowUnscanned: env.NODE_ENV !== 'production' && env.ALLOW_UNSCANNED_UPLOADS === 'true' };
createApp(new pg.Pool({ connectionString: process.env.DATABASE_URL }), process.env.APPLICATION_WORKER_SECRET, cv)
  .listen(Number(process.env.PORT ?? 3001), '127.0.0.1');
