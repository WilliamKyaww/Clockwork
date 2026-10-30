/**
 * What the window may do. Model output is rendered in it, so a link can come
 * from anywhere. These rules are pure so the boundary can be tested without
 * starting Electron.
 */

export type NavigationAction = 'stay' | 'open-in-browser' | 'refuse';

/**
 * Decides where a navigation or new window goes. Only web addresses leave the
 * app: anything else (`file:`, `ms-msdt:`, a custom scheme) could start a
 * program on the host, which the interface must never be able to do.
 */
export function classifyNavigation(target: string, appOrigin: string): NavigationAction {
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return 'refuse';
  }
  if (url.origin === appOrigin) {
    return 'stay';
  }
  return url.protocol === 'http:' || url.protocol === 'https:' ? 'open-in-browser' : 'refuse';
}

/**
 * The interface shows desktop notifications and copies replies to the
 * clipboard. It has no use for anything else Chromium can ask for: camera,
 * microphone, location, reading the clipboard and so on.
 */
const ALLOWED_PERMISSIONS = new Set(['notifications', 'clipboard-sanitized-write']);

export function isPermissionAllowed(
  permission: string,
  requestingOrigin: string,
  appOrigin: string,
): boolean {
  let origin: string;
  try {
    origin = new URL(requestingOrigin).origin;
  } catch {
    return false;
  }
  return origin === appOrigin && ALLOWED_PERMISSIONS.has(permission);
}
