import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ConfigError, defaultDataDir, loadConfig } from './config.ts';

describe('loadConfig', () => {
  it('applies safe defaults', () => {
    const config = loadConfig({ CLOCKWORK_DATA_DIR: 'tmp-data' });
    expect(config.host).toBe('127.0.0.1');
    expect(config.port).toBe(4545);
    expect(config.secretStore).toBe('keyring');
    expect(config.mockProviderEnabled).toBe(false);
    expect(config.databasePath).toBe(path.join(path.resolve('tmp-data'), 'clockwork.db'));
    expect(config.allowedHosts).toEqual(['127.0.0.1:4545', 'localhost:4545', '[::1]:4545']);
    expect(config.allowedOrigins).toContain('http://127.0.0.1:4545');
  });

  it('refuses to listen on non-loopback interfaces', () => {
    expect(() => loadConfig({ CLOCKWORK_HOST: '0.0.0.0' })).toThrow(ConfigError);
    expect(() => loadConfig({ CLOCKWORK_HOST: '192.168.1.10' })).toThrow(/loopback/);
  });

  it('accepts loopback dev origins and adds their hosts', () => {
    const config = loadConfig({
      CLOCKWORK_DEV_ORIGINS: 'http://127.0.0.1:5545, http://localhost:5545',
    });
    expect(config.allowedOrigins).toContain('http://127.0.0.1:5545');
    expect(config.allowedHosts).toContain('localhost:5545');
  });

  it('rejects non-loopback dev origins', () => {
    expect(() => loadConfig({ CLOCKWORK_DEV_ORIGINS: 'https://example.com' })).toThrow(ConfigError);
  });

  it('rejects invalid values with a readable message', () => {
    expect(() => loadConfig({ CLOCKWORK_PORT: 'eighty' })).toThrow(/CLOCKWORK_PORT/);
    expect(() => loadConfig({ CLOCKWORK_SECRET_STORE: 'plaintext' })).toThrow(ConfigError);
  });

  it('parses the mock provider flag', () => {
    expect(loadConfig({ CLOCKWORK_ENABLE_MOCK_PROVIDER: '1' }).mockProviderEnabled).toBe(true);
    expect(loadConfig({ CLOCKWORK_ENABLE_MOCK_PROVIDER: 'false' }).mockProviderEnabled).toBe(false);
  });
});

describe('defaultDataDir', () => {
  it('follows platform conventions', () => {
    expect(defaultDataDir('win32', { LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local' })).toBe(
      path.join('C:\\Users\\a\\AppData\\Local', 'Clockwork'),
    );
    expect(defaultDataDir('linux', { XDG_DATA_HOME: '/home/a/.local/share' })).toBe(
      path.join('/home/a/.local/share', 'clockwork'),
    );
  });
});
