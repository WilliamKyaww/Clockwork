export type NotificationState = 'granted' | 'denied' | 'default' | 'unsupported';

export function notificationPermission(): NotificationState {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

/** Asks the browser for permission; true when notifications may be shown. */
export async function requestNotifications(): Promise<boolean> {
  if (typeof Notification === 'undefined') {
    return false;
  }
  if (Notification.permission === 'granted') {
    return true;
  }
  if (Notification.permission === 'denied') {
    return false;
  }
  return (await Notification.requestPermission()) === 'granted';
}

/**
 * Shows a desktop notification when another window has the focus. Clicking it
 * brings Clockwork forward and opens `path`. This asks about focus, not page
 * visibility: a minimised desktop window, or a browser window behind another
 * one, still counts as visible.
 */
export function notify(
  title: string,
  body: string,
  path: string,
  navigate: (path: string) => void,
): void {
  if (notificationPermission() !== 'granted' || document.hasFocus()) {
    return;
  }
  const notification = new Notification(title, { body, tag: path });
  notification.onclick = () => {
    window.focus();
    navigate(path);
    notification.close();
  };
}

/**
 * Whether a task just ended in a way worth telling the owner about. Tasks not
 * seen before (`before` undefined) are ignored, so loading a page never
 * replays old endings.
 */
export function taskEnding(
  before: string | undefined,
  after: string,
): 'completed' | 'failed' | null {
  if (before === undefined || before === after) {
    return null;
  }
  return after === 'completed' || after === 'failed' ? after : null;
}
