import { type AppSettingsDto, DEFAULT_SETTINGS, type UpdateSettingsInput } from '@clockwork/shared';
import type { Database } from '../db/database.ts';
import { parseJson } from '../lib/json.ts';

const DEFAULTS: AppSettingsDto = DEFAULT_SETTINGS;

type SettingKey = keyof AppSettingsDto;

/** Application settings stored as JSON values in the `settings` table. */
export class SettingsService {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  get(): AppSettingsDto {
    const rows = this.db.all<{ key: string; value: string }>('SELECT key, value FROM settings');
    const settings: AppSettingsDto = { ...DEFAULTS };
    for (const row of rows) {
      if (row.key in DEFAULTS) {
        (settings as unknown as Record<string, unknown>)[row.key] = parseJson(row.value, null);
      }
    }
    return settings;
  }

  update(input: UpdateSettingsInput): AppSettingsDto {
    this.db.transaction(() => {
      for (const [key, value] of Object.entries(input) as [SettingKey, unknown][]) {
        if (value === undefined || !(key in DEFAULTS)) {
          continue;
        }
        this.db.run(
          `INSERT INTO settings (key, value) VALUES (:key, :value)
           ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
          { key, value: JSON.stringify(value) },
        );
      }
    });
    return this.get();
  }
}
