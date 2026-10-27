import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Database } from './database.ts';

const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations/', import.meta.url));
const MIGRATION_FILE = /^(\d{4})_[a-z0-9_]+\.sql$/;
/**
 * A migration that rebuilds a table other tables refer to must run with
 * foreign keys off, or dropping the old table would cascade. It says so on
 * its first line.
 */
const FOREIGN_KEYS_OFF = '-- clockwork: foreign_keys=off';

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export function loadMigrations(directory: string = MIGRATIONS_DIR): Migration[] {
  return readdirSync(directory)
    .filter((file) => MIGRATION_FILE.test(file))
    .sort()
    .map((file) => ({
      version: Number(file.slice(0, 4)),
      name: file,
      sql: readFileSync(path.join(directory, file), 'utf8'),
    }));
}

/**
 * Applies pending migrations in order, each in its own transaction.
 * Returns the names of the migrations that were applied.
 */
export function migrate(db: Database, migrations: Migration[] = loadMigrations()): string[] {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
  ) STRICT`);

  const applied = new Set(
    db.all<{ version: number }>('SELECT version FROM schema_migrations').map((row) => row.version),
  );

  const appliedNow: string[] = [];
  for (const migration of migrations) {
    if (applied.has(migration.version)) {
      continue;
    }
    const keysOff = migration.sql.trimStart().startsWith(FOREIGN_KEYS_OFF);
    // The pragma has no effect inside a transaction, so it is set around it.
    if (keysOff) {
      db.exec('PRAGMA foreign_keys = OFF');
    }
    try {
      db.transaction(() => {
        db.exec(migration.sql);
        if (keysOff) {
          const broken = db.all('PRAGMA foreign_key_check');
          if (broken.length > 0) {
            throw new Error(
              `Migration ${migration.name} would leave ${broken.length} broken references.`,
            );
          }
        }
        db.run(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (:version, :name, :at)',
          {
            version: migration.version,
            name: migration.name,
            at: new Date().toISOString(),
          },
        );
      });
    } finally {
      if (keysOff) {
        db.exec('PRAGMA foreign_keys = ON');
      }
    }
    appliedNow.push(migration.name);
  }
  return appliedNow;
}
