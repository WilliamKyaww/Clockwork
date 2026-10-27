import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import type { BackupDto } from '@clockwork/shared';
import type { Database } from './database.ts';

const BACKUP_FILE = /^clockwork-\d{4}-\d{2}-\d{2}-\d{6}(-\d+)?\.db$/;

export function backupFolder(dataDir: string): string {
  return path.join(dataDir, 'backups');
}

function stamp(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function describe(folder: string, name: string): BackupDto {
  const file = path.join(folder, name);
  const stats = statSync(file);
  return { name, path: file, sizeBytes: stats.size, createdAt: stats.mtime.toISOString() };
}

/** Backups in the data folder, newest first. */
export function listBackups(dataDir: string): BackupDto[] {
  const folder = backupFolder(dataDir);
  let names: string[];
  try {
    names = readdirSync(folder).filter((name) => BACKUP_FILE.test(name));
  } catch {
    return [];
  }
  return names
    .map((name) => describe(folder, name))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.name.localeCompare(a.name));
}

/**
 * Copies the database with SQLite's online backup, so the copy is consistent
 * even while tasks run. Names carry local time; a second backup in the same
 * second gets a suffix rather than replacing the first.
 */
export async function createBackup(
  db: Database,
  dataDir: string,
  now: Date = new Date(),
): Promise<BackupDto> {
  const folder = backupFolder(dataDir);
  const base = `clockwork-${stamp(now)}`;
  const existing = new Set(listBackups(dataDir).map((backup) => backup.name));
  let name = `${base}.db`;
  for (let index = 2; existing.has(name); index += 1) {
    name = `${base}-${index}.db`;
  }
  await db.backupTo(path.join(folder, name));
  return describe(folder, name);
}
