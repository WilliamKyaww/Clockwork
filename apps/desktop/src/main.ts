import path from 'node:path';
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  Menu,
  type MenuItemConstructorOptions,
  session,
  shell,
  type WebContents,
} from 'electron';
import { classifyNavigation, isPermissionAllowed } from './policy.ts';
import { probePort, waitForClockwork } from './probe.ts';
import { ServerProcess } from './server.ts';

/** Must match `appId` in electron-builder.yml, or Windows will not show notifications. */
const APP_USER_MODEL_ID = 'com.clockwork.desktop';
const SERVER_START_TIMEOUT_MS = 30_000;

let mainWindow: BrowserWindow | null = null;
let server: ServerProcess | null = null;
let quitting = false;

function logPath(): string {
  return path.join(app.getPath('userData'), 'logs', 'server.log');
}

function failToStart(message: string): void {
  dialog.showErrorBox('Clockwork could not start', message);
  quitting = true;
  app.exit(1);
}

/** Applied to every web contents, so nothing in the app can get around it. */
function applyWindowPolicy(contents: WebContents, appOrigin: string): void {
  const follow = (target: string): void => {
    if (classifyNavigation(target, appOrigin) === 'open-in-browser') {
      void shell.openExternal(target);
    }
  };

  // The interface opens outside links in a new tab, which here means the browser.
  contents.setWindowOpenHandler(({ url }) => {
    if (classifyNavigation(url, appOrigin) === 'stay') {
      void contents.loadURL(url);
    } else {
      follow(url);
    }
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event) => {
    if (classifyNavigation(event.url, appOrigin) !== 'stay') {
      event.preventDefault();
      follow(event.url);
    }
  });
  contents.on('will-redirect', (event) => {
    if (classifyNavigation(event.url, appOrigin) !== 'stay') {
      event.preventDefault();
    }
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());

  // Electron has no right-click menu of its own, and chat needs one to paste.
  contents.on('context-menu', (_event, params) => {
    const items: MenuItemConstructorOptions[] = [];
    if (params.isEditable) {
      items.push(
        { role: 'cut', enabled: params.editFlags.canCut },
        { role: 'copy', enabled: params.editFlags.canCopy },
        { role: 'paste', enabled: params.editFlags.canPaste },
        { role: 'selectAll', enabled: params.editFlags.canSelectAll },
      );
    } else if (params.selectionText.length > 0) {
      items.push({ role: 'copy' });
    }
    if (params.linkURL.length > 0) {
      items.push({ label: 'Copy link address', click: () => clipboard.writeText(params.linkURL) });
    }
    if (items.length > 0) {
      Menu.buildFromTemplate(items).popup();
    }
  });
}

function applyPermissionPolicy(appOrigin: string): void {
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback, details) => {
    callback(isPermissionAllowed(permission, details.requestingUrl, appOrigin));
  });
  session.defaultSession.setPermissionCheckHandler((_contents, permission, requestingOrigin) =>
    isPermissionAllowed(permission, requestingOrigin, appOrigin),
  );
}

function openWindow(appOrigin: string): void {
  const window = new BrowserWindow({
    title: 'Clockwork',
    width: 1360,
    height: 900,
    minWidth: 400,
    minHeight: 500,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
    },
  });
  window.once('ready-to-show', () => window.show());
  window.once('closed', () => {
    mainWindow = null;
  });
  mainWindow = window;
  window.loadURL(appOrigin).catch((error: unknown) => {
    failToStart(`The interface did not load: ${(error as Error).message}`);
  });
}

function handleUnexpectedExit(window: BrowserWindow): void {
  if (quitting) {
    return;
  }
  const choice = dialog.showMessageBoxSync(window, {
    type: 'error',
    title: 'Clockwork',
    message: 'Clockwork’s server stopped unexpectedly.',
    detail: `Tasks that were interrupted resume when it starts again. Details are in ${logPath()}.`,
    buttons: ['Restart', 'Quit'],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (choice === 0) {
    app.relaunch();
  }
  quitting = true;
  app.exit(choice === 0 ? 0 : 1);
}

async function start(): Promise<void> {
  await app.whenReady();
  app.setAppUserModelId(APP_USER_MODEL_ID);
  // Hidden until Alt is pressed; it is here for its shortcuts (zoom, reload, paste).
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([{ role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]),
  );

  const port = process.env.CLOCKWORK_PORT ?? '4545';
  const appOrigin = `http://127.0.0.1:${port}`;
  applyPermissionPolicy(appOrigin);
  app.on('web-contents-created', (_event, contents) => applyWindowPolicy(contents, appOrigin));

  const state = await probePort(appOrigin);
  if (state === 'other') {
    failToStart(
      `Another program is using port ${port}. Close it, or set CLOCKWORK_PORT to a different port.`,
    );
    return;
  }
  if (state === 'free') {
    const started = new ServerProcess({
      appPath: app.getAppPath(),
      logPath: logPath(),
      port,
      onExit: () => {
        if (mainWindow) {
          handleUnexpectedExit(mainWindow);
        }
      },
    });
    server = started;
    const ready = await waitForClockwork(appOrigin, {
      timeoutMs: SERVER_START_TIMEOUT_MS,
      intervalMs: 100,
      isAbandoned: () => started.hasExited,
    });
    if (!ready) {
      failToStart(`Its server did not start. Details are in ${logPath()}.`);
      return;
    }
  }
  openWindow(appOrigin);
}

// One window per computer: a second launch brings the first one forward.
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });
  // Closing the window quits: tasks pause, and resume at the next start.
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', (event) => {
    quitting = true;
    if (server && !server.hasExited) {
      event.preventDefault();
      const running = server;
      server = null;
      void running.stop().finally(() => app.quit());
    }
  });
  start().catch((error: unknown) => failToStart((error as Error).message));
} else {
  app.quit();
}
