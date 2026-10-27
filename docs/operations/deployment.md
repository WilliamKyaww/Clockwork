# Running Clockwork

Clockwork is a local application: one process on your own computer, serving its interface and API on `127.0.0.1`. There is no supported way to host it for others yet; it has no login (remote access is Phase 07).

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

1. Stop Clockwork.
2. Delete the data folder.
3. Remove the `Clockwork` entries from your credential store (Windows Credential Manager, macOS Keychain or your Linux keyring).
4. Delete the repository folder.

Workspace folders you attached to projects are yours and are never deleted by Clockwork.
