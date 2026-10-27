import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { backup, DatabaseSync, type StatementSync } from 'node:sqlite';

export type SqlValue = null | number | bigint | string | Uint8Array;
export type SqlParams = Record<string, SqlValue> | SqlValue[];
export type Row = Record<string, SqlValue>;

export interface RunResult {
  changes: number;
}

/**
 * A thin wrapper around `node:sqlite`. All SQL in Clockwork goes through this
 * class so the driver can be swapped (for example to `better-sqlite3`) by
 * changing one file. Named parameters use the `:name` form.
 */
export class Database {
  readonly path: string;
  private readonly db: DatabaseSync;
  private readonly statements = new Map<string, StatementSync>();
  private transactionDepth = 0;

  constructor(filePath: string) {
    this.path = filePath;
    if (filePath !== ':memory:') {
      mkdirSync(path.dirname(filePath), { recursive: true });
    }
    this.db = new DatabaseSync(filePath);
    this.db.exec('PRAGMA foreign_keys = ON');
    this.db.exec('PRAGMA busy_timeout = 5000');
    if (filePath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL');
      this.db.exec('PRAGMA synchronous = NORMAL');
    }
  }

  private prepare(sql: string): StatementSync {
    let statement = this.statements.get(sql);
    if (!statement) {
      statement = this.db.prepare(sql);
      this.statements.set(sql, statement);
    }
    return statement;
  }

  exec(sql: string): void {
    this.db.exec(sql);
  }

  run(sql: string, params: SqlParams = {}): RunResult {
    const statement = this.prepare(sql);
    const result = Array.isArray(params) ? statement.run(...params) : statement.run(params);
    return { changes: Number(result.changes) };
  }

  get<T = Row>(sql: string, params: SqlParams = {}): T | undefined {
    const statement = this.prepare(sql);
    const row = Array.isArray(params) ? statement.get(...params) : statement.get(params);
    return row as T | undefined;
  }

  all<T = Row>(sql: string, params: SqlParams = {}): T[] {
    const statement = this.prepare(sql);
    const rows = Array.isArray(params) ? statement.all(...params) : statement.all(params);
    return rows as T[];
  }

  /**
   * Runs `fn` atomically. Nested calls use savepoints, so services can compose
   * operations without knowing whether a transaction is already open.
   */
  transaction<T>(fn: () => T): T {
    const savepoint = `sp_${this.transactionDepth}`;
    const outermost = this.transactionDepth === 0;
    this.db.exec(outermost ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${savepoint}`);
    this.transactionDepth += 1;
    try {
      const result = fn();
      this.transactionDepth -= 1;
      this.db.exec(outermost ? 'COMMIT' : `RELEASE ${savepoint}`);
      return result;
    } catch (error) {
      this.transactionDepth -= 1;
      this.db.exec(outermost ? 'ROLLBACK' : `ROLLBACK TO ${savepoint}; RELEASE ${savepoint}`);
      throw error;
    }
  }

  /** Writes a consistent copy of the database using SQLite's online backup API. */
  async backupTo(destination: string): Promise<void> {
    mkdirSync(path.dirname(destination), { recursive: true });
    await backup(this.db, destination);
  }

  close(): void {
    this.statements.clear();
    if (this.db.isOpen) {
      this.db.close();
    }
  }
}
