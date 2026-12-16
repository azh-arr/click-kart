import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeDb, withTransaction } from './db.ts';

const DEFAULT_MIGRATIONS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

function sha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

export async function runMigrations(migrationsDir: string = DEFAULT_MIGRATIONS_DIR): Promise<MigrationResult> {
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => /^\d+_.*\.sql$/i.test(file))
    .sort((a, b) => a.localeCompare(b));

  const applied: string[] = [];
  const skipped: string[] = [];

  await withTransaction(async (tx) => {
    await tx.execute(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        checksum TEXT NOT NULL,
        applied_at BIGINT NOT NULL
      )
    `);

    const existingRows = await tx.query<{ version: string; checksum: string }>(
      'SELECT version, checksum FROM schema_migrations'
    );
    const appliedMap = new Map(existingRows.map((row) => [row.version, row.checksum]));

    for (const file of files) {
      const version = file.split('_')[0];
      const fullPath = path.join(migrationsDir, file);
      const sql = fs.readFileSync(fullPath, 'utf8');
      const checksum = sha256(sql);

      const previousChecksum = appliedMap.get(version);
      if (previousChecksum) {
        if (previousChecksum !== checksum) {
          throw new Error(
            `Migration checksum mismatch for ${file}. Do not edit already-applied migrations; create a new migration file instead.`
          );
        }
        skipped.push(file);
        continue;
      }

      await tx.execRaw(sql);
      await tx.execute(
        'INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES ($1, $2, $3, $4)',
        [version, file, checksum, Date.now()]
      );
      applied.push(file);
    }
  });

  return { applied, skipped };
}

// Allow running as standalone CLI: `node server/migrate.ts` or `npm run db:migrate`
const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectExecution) {
  import('dotenv/config')
    .then(() => runMigrations())
    .then((result) => {
      console.log(
        `ClickKart migrations complete. Applied: ${result.applied.length}, Skipped (already applied): ${result.skipped.length}`
      );
      if (result.applied.length > 0) {
        console.log('Applied migrations:', result.applied.join(', '));
      }
    })
    .catch((err) => {
      console.error('Migration failed:', err instanceof Error ? err.message : err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closeDb();
    });
}
