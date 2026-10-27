import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Database } from './database.ts';
import { loadMigrations, migrate } from './migrate.ts';

const openDbs: Database[] = [];
function memoryDb(): Database {
  const db = new Database(':memory:');
  openDbs.push(db);
  return db;
}

afterEach(() => {
  for (const db of openDbs.splice(0)) {
    db.close();
  }
});

describe('Database', () => {
  it('runs parameterised queries with named parameters', () => {
    const db = memoryDb();
    db.exec('CREATE TABLE t (id TEXT PRIMARY KEY, n INTEGER) STRICT');
    expect(db.run('INSERT INTO t (id, n) VALUES (:id, :n)', { id: 'a', n: 1 }).changes).toBe(1);
    expect(db.get<{ n: number }>('SELECT n FROM t WHERE id = :id', { id: 'a' })?.n).toBe(1);
    expect(db.all('SELECT * FROM t')).toHaveLength(1);
  });

  it('rolls back a failed transaction', () => {
    const db = memoryDb();
    db.exec('CREATE TABLE t (id TEXT PRIMARY KEY) STRICT');
    expect(() =>
      db.transaction(() => {
        db.run('INSERT INTO t (id) VALUES (:id)', { id: 'a' });
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(db.all('SELECT * FROM t')).toHaveLength(0);
  });

  it('supports nested transactions through savepoints', () => {
    const db = memoryDb();
    db.exec('CREATE TABLE t (id TEXT PRIMARY KEY) STRICT');
    db.transaction(() => {
      db.run('INSERT INTO t (id) VALUES (:id)', { id: 'outer' });
      expect(() =>
        db.transaction(() => {
          db.run('INSERT INTO t (id) VALUES (:id)', { id: 'inner' });
          throw new Error('inner failure');
        }),
      ).toThrow('inner failure');
    });
    expect(db.all<{ id: string }>('SELECT id FROM t').map((row) => row.id)).toEqual(['outer']);
  });

  it('enforces foreign keys', () => {
    const db = memoryDb();
    migrate(db);
    expect(() =>
      db.run(
        `INSERT INTO messages (id, conversation_id, seq, role, content, status, created_at, updated_at)
         VALUES ('m1', 'missing', 1, 'user', 'hi', 'complete', 'now', 'now')`,
      ),
    ).toThrow(/FOREIGN KEY/);
  });
});

describe('migrate', () => {
  it('applies every migration once', () => {
    const db = memoryDb();
    const first = migrate(db);
    expect(first.length).toBe(loadMigrations().length);
    expect(migrate(db)).toEqual([]);
    const tables = db
      .all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'")
      .map((row) => row.name);
    expect(tables).toEqual(
      expect.arrayContaining(['providers', 'conversations', 'messages', 'usage_records']),
    );
  });

  it('creates a backup that can be reopened', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'clockwork-db-'));
    try {
      const db = new Database(path.join(dir, 'source.db'));
      migrate(db);
      db.run("INSERT INTO settings (key, value) VALUES ('k', '\"v\"')");
      await db.backupTo(path.join(dir, 'backups', 'copy.db'));
      db.close();
      const copy = new Database(path.join(dir, 'backups', 'copy.db'));
      expect(copy.get<{ value: string }>("SELECT value FROM settings WHERE key = 'k'")?.value).toBe(
        '"v"',
      );
      copy.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
