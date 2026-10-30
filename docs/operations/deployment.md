# Running Clockwork

Clockwork is a local application: one process on your own computer, serving its interface and API on `127.0.0.1`. There is no supported way to host it for others yet; it has no login (remote access is Phase 07).

## The desktop app (Windows)

```sh
pnpm install
pnpm desktop:installer
```

This builds `apps/desktop/dist/installer/Clockwork-Setup-0.1.0.exe`. Run it on 64-bit Windows 10 or later; the computer does not need Node. It installs for your user only, into `%LOCALAPPDATA%\Programs\clockwork`, with no administrator prompt, adds Desktop and Start menu shortcuts, and starts Clockwork.

The installer is not signed, so Windows SmartScreen warns about it: choose **More info**, then **Run anyway**. There are no automatic updates. To update, build and run a newer installer; your data and keys stay as they are.

Closing the window stops Clockwork. Running tasks pause and resume at the next start, and schedules only run while it is open.

Server logs go to `%APPDATA%\Clockwork\logs\server.log`; the previous run's log is `server.log.old`.

## One click in the browser (Windows)

Double-click `Clockwork.bat` in the repository. It runs `pnpm install` and `pnpm build`, starts the server, and opens <http://127.0.0.1:4545> in your browser once it answers. If Clockwork is already running, it only opens the browser. Close its window to stop Clockwork.

## One Clockwork at a time

The web app and the desktop app use the same data folder and keys, so only one server may run on them. The port is what enforces this. The desktop app and `Clockwork.bat` both look at port 4545 first: if Clockwork is already there they use it, and if another program is there the desktop app says so and stops.

If the desktop app is using a server you started another way, closing the window leaves that server running.

## Run it

```sh
pnpm install
pnpm build      # builds the interface into apps/web/dist
pnpm start      # serves it at http://127.0.0.1:4545
```

The server finds the built interface by itself. Stop it with Ctrl+C: running tasks are paused and resume when it starts again ([agent runtime](../PRD/agent-runtime.md) §6).

### Keep it running

Tasks only make progress while the server runs, and pause when the computer sleeps. To keep it running in the background, use your system's own service manager with the command `pnpm start` in the repository folder, for example a Task Scheduler task at log-on on Windows, a `launchd` agent on macOS, or a `systemd --user` service on Linux. No service definitions are shipped yet. Run it as your own user, never as an administrator or root: agents can only reach what that user can.

## Upgrade

1. Stop Clockwork.
2. Back up the database (below).
3. Update the code and run `pnpm install` and `pnpm build`.
4. Start Clockwork. Database migrations run automatically, each in its own transaction, before anything else.

## Back up and restore

Make a backup from **Settings → Data and privacy → Make a backup**. Clockwork copies the database with SQLite's online backup while it runs, into the `backups` folder inside the data folder ([configuration](configuration.md#where-data-lives)), named by date and time, and keeps every copy until you delete it. To restore, stop Clockwork, replace `clockwork.db` with the backup file renamed to that name, and start it again. API keys are not in the database; after restoring onto another computer, enter them again.

## Uninstall

The desktop app's uninstaller, under **Settings → Apps → Installed apps**, removes the program and its shortcuts. It leaves your data and keys, so that a later install finds them. To remove those too, or if you ran Clockwork from the repository:

1. Stop Clockwork.
2. Delete the data folder.
3. Remove the `Clockwork` entries from your credential store (Windows Credential Manager, macOS Keychain or your Linux keyring).
4. Delete `%APPDATA%\Clockwork`, which holds the desktop window's settings and logs, if it is there.
5. Delete the repository folder, if you have one.

Workspace folders you attached to projects are yours and are never deleted by Clockwork.
