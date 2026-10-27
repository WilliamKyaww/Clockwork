import { z } from 'zod';

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/**
 * How much detail the interface shows.
 * - `sparse`: calm; models, usage and tool details stay out of the way.
 * - `balanced`: the default mix.
 * - `dense`: everything visible, tighter spacing.
 */
export const DENSITIES = ['sparse', 'balanced', 'dense'] as const;
export type Density = (typeof DENSITIES)[number];

/** What opens first: a conversation with activity alongside, or the activity overview. */
export const START_VIEWS = ['chat', 'overview'] as const;
export type StartView = (typeof START_VIEWS)[number];

export interface AppSettingsDto {
  defaultProviderId: string | null;
  defaultModelId: string | null;
  theme: Theme;
  density: Density;
  startView: StartView;
  /** Desktop notifications when an agent needs approval or a task ends (while Clockwork is open in a browser tab). */
  notifications: boolean;
}

export const DEFAULT_SETTINGS: AppSettingsDto = {
  defaultProviderId: null,
  defaultModelId: null,
  theme: 'system',
  density: 'balanced',
  startView: 'chat',
  notifications: false,
};

export const updateSettingsInput = z.object({
  defaultProviderId: z.string().min(1).max(100).nullable().optional(),
  defaultModelId: z.string().min(1).max(200).nullable().optional(),
  theme: z.enum(THEMES).optional(),
  density: z.enum(DENSITIES).optional(),
  startView: z.enum(START_VIEWS).optional(),
  notifications: z.boolean().optional(),
});
export type UpdateSettingsInput = z.infer<typeof updateSettingsInput>;

export interface SystemStatusDto {
  version: string;
  dataDir: string;
  databasePath: string;
  secretStore: {
    kind: 'keyring' | 'memory';
    available: boolean;
    message: string | null;
  };
  mockProviderEnabled: boolean;
  /** Where agent work runs. Only `local` exists today. */
  executionLocation: 'local';
  startedAt: string;
}

/** A copy of the database, made while Clockwork runs. It holds no API keys. */
export interface BackupDto {
  /** File name, such as `clockwork-2026-10-27-181530.db`. */
  name: string;
  /** Full path on this computer. */
  path: string;
  sizeBytes: number;
  createdAt: string;
}
