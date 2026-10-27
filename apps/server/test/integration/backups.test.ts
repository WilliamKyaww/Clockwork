import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BackupDto } from '@clockwork/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBackup } from '../../src/db/backups.ts';
import { Database } from '../../src/db/database.ts';
import { createHarness, type TestHarness } from '../helpers/context.ts';

let h: TestHarness;
let dataDir: string;

beforeEach(async () => {
  dataDir = mkdtempSync(path.join(os.tmpdir(), 'clockwork-backups-'));
  h = await createHarness({ dataDir, databasePath: path.join(dataDir, 'clockwork.db') });
});

afterEach(async () => {
  await h.close();
  rmSync(dataDir, { recursive: true, force: true });
});

describe('backups', () => {
  it('copies the running database into the data folder, and lists the copies', async () => {
    const created = await h.app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: h.headers,
      payload: { name: 'Worth keeping' },
    });
    expect(created.statusCode).toBe(201);

    const made = await h.app.inject({
      method: 'POST',
      url: '/api/system/backups',
      headers: h.headers,
      payload: {},
    });
    expect(made.statusCode).toBe(201);
    const backup = made.json() as BackupDto;
    expect(backup.name).toMatch(/^clockwork-\d{4}-\d{2}-\d{2}-\d{6}\.db$/);
    expect(backup.path).toBe(path.join(dataDir, 'backups', backup.name));
    expect(existsSync(backup.path)).toBe(true);

    const copy = new Database(backup.path);
    expect(copy.get<{ name: string }>('SELECT name FROM projects')?.name).toBe('Worth keeping');
    copy.close();

    const listed = await h.app.inject({
      method: 'GET',
      url: '/api/system/backups',
      headers: h.headers,
    });
    expect((listed.json() as BackupDto[]).map((item) => item.name)).toEqual([backup.name]);
  });

  it('never replaces a backup made in the same second', async () => {
    const now = new Date(2026, 9, 27, 18, 15, 30);
    const first = await createBackup(h.ctx.db, dataDir, now);
    const second = await createBackup(h.ctx.db, dataDir, now);
    expect(first.name).toBe('clockwork-2026-10-27-181530.db');
    expect(second.name).toBe('clockwork-2026-10-27-181530-2.db');
  });
});
