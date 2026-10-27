import {
  type AppSettingsDto,
  DENSITIES,
  type Density,
  THEMES,
  type Theme,
} from '@clockwork/shared';
import { useEffect } from 'react';

const CACHE_KEY = 'clockwork.preferences';

interface CachedPreferences {
  theme: Theme;
  density: Density;
}

/** Applies theme and density to the document root. */
export function applyPreferences({ theme, density }: CachedPreferences): void {
  const root = document.documentElement;
  if (theme === 'system') {
    root.removeAttribute('data-theme');
  } else {
    root.dataset.theme = theme;
  }
  root.dataset.density = density;
}

/** Reads the last-used preferences so the first paint already matches. */
export function readCachedPreferences(): CachedPreferences {
  const fallback: CachedPreferences = { theme: 'system', density: 'balanced' };
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) {
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<CachedPreferences>;
    return {
      theme: THEMES.includes(parsed.theme as Theme) ? (parsed.theme as Theme) : fallback.theme,
      density: DENSITIES.includes(parsed.density as Density)
        ? (parsed.density as Density)
        : fallback.density,
    };
  } catch {
    return fallback;
  }
}

function cachePreferences(preferences: CachedPreferences): void {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(preferences));
  } catch {
    // Storage can be unavailable (private windows); preferences still apply for this session.
  }
}

/** Keeps the document in step with the server-side settings. */
export function usePreferenceSync(settings: AppSettingsDto | undefined): void {
  const theme = settings?.theme;
  const density = settings?.density;
  useEffect(() => {
    if (!theme || !density) {
      return;
    }
    applyPreferences({ theme, density });
    cachePreferences({ theme, density });
  }, [theme, density]);
}
