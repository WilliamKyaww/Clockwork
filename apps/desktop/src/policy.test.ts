import { describe, expect, it } from 'vitest';
import { classifyNavigation, isPermissionAllowed } from './policy.ts';

const APP = 'http://127.0.0.1:4545';

describe('classifyNavigation', () => {
  it('keeps the interface in the window', () => {
    expect(classifyNavigation(`${APP}/chat/conv_1`, APP)).toBe('stay');
    expect(classifyNavigation(`${APP}/`, APP)).toBe('stay');
  });

  it('sends web addresses to the browser', () => {
    expect(classifyNavigation('https://example.com/a?b=c', APP)).toBe('open-in-browser');
    expect(classifyNavigation('http://example.com', APP)).toBe('open-in-browser');
  });

  it('treats another port or host on this computer as outside the app', () => {
    expect(classifyNavigation('http://127.0.0.1:3001/', APP)).toBe('open-in-browser');
    expect(classifyNavigation('http://localhost:4545/', APP)).toBe('open-in-browser');
  });

  it('does not take the app origin as a prefix', () => {
    expect(classifyNavigation('http://127.0.0.1:45450/', APP)).toBe('open-in-browser');
    expect(classifyNavigation('http://127.0.0.1.example.com:4545/', APP)).toBe('open-in-browser');
  });

  it.each([
    'file:///C:/Windows/System32/calc.exe',
    'ms-msdt:/id PCWDiagnostic',
    'search-ms:query=x',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'mailto:someone@example.com',
    'vscode://file/C:/x',
    'http://127.0.0.1:4545.example.com/',
    'not a url',
    '',
  ])('refuses %s', (target) => {
    expect(classifyNavigation(target, APP)).toBe('refuse');
  });
});

describe('isPermissionAllowed', () => {
  it('allows notifications and writing to the clipboard for the app', () => {
    expect(isPermissionAllowed('notifications', APP, APP)).toBe(true);
    expect(isPermissionAllowed('clipboard-sanitized-write', `${APP}/chat`, APP)).toBe(true);
  });

  it.each(['media', 'geolocation', 'clipboard-read', 'openExternal', 'fileSystem', 'hid'])(
    'refuses %s',
    (permission) => {
      expect(isPermissionAllowed(permission, APP, APP)).toBe(false);
    },
  );

  it('refuses every other origin', () => {
    expect(isPermissionAllowed('notifications', 'https://example.com', APP)).toBe(false);
    expect(isPermissionAllowed('notifications', 'http://127.0.0.1:3001', APP)).toBe(false);
    expect(isPermissionAllowed('notifications', '', APP)).toBe(false);
  });
});
