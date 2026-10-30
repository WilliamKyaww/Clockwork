/**
 * Assembles the desktop app in dist/app: the main process and the server as
 * plain JavaScript, the built interface and the migrations. Node strips types
 * only outside node_modules and outside an archive, so what runs from source
 * in development has to be bundled here. Run through `pnpm bundle`, which
 * builds the interface first.
 */
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rolldown } from 'rolldown';

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(desktopRoot, '../..');
const serverRoot = path.join(repoRoot, 'apps/server');
const output = path.join(desktopRoot, 'dist/app');

/** The keyring is a native addon: it is copied as it is, next to the server. */
const KEYRING = '@napi-rs/keyring';
const KEYRING_FOLDER = 'native/keyring';

// Bundled CommonJS packages (Fastify, pino) still expect these names.
const NODE_GLOBALS = [
  "import { createRequire as __createRequire } from 'node:module';",
  "import { dirname as __pathDirname } from 'node:path';",
  "import { fileURLToPath as __fileURLToPath } from 'node:url';",
  'const require = __createRequire(import.meta.url);',
  'const __filename = __fileURLToPath(import.meta.url);',
  'const __dirname = __pathDirname(__filename);',
].join('\n');

async function bundle(entry: string, file: string, external: (string | RegExp)[]): Promise<void> {
  const build = await rolldown({
    input: entry,
    platform: 'node',
    external,
    logLevel: 'warn',
  });
  await build.write({
    file: path.join(output, file),
    format: 'esm',
    codeSplitting: false,
    banner: NODE_GLOBALS,
    paths: { [KEYRING]: `./${KEYRING_FOLDER}/index.js` },
  });
  await build.close();
}

/** Copies the keyring's loader and this platform's addon, which it looks for beside itself. */
function copyKeyring(): void {
  const requireFromServer = createRequire(path.join(serverRoot, 'package.json'));
  const loader = requireFromServer.resolve(KEYRING);
  const requireFromKeyring = createRequire(loader);
  const manifest = JSON.parse(
    readFileSync(path.join(path.dirname(loader), 'package.json'), 'utf8'),
  );

  const target = path.join(output, 'server', KEYRING_FOLDER);
  mkdirSync(target, { recursive: true });
  copyFileSync(loader, path.join(target, 'index.js'));
  // Its own manifest keeps the folder CommonJS, inside an app that is not.
  writeFileSync(
    path.join(target, 'package.json'),
    `${JSON.stringify({ name: manifest.name, version: manifest.version, main: 'index.js' })}\n`,
  );

  // Only the current platform's optional dependency is installed.
  const addons = Object.keys(manifest.optionalDependencies ?? {}).flatMap((name) => {
    try {
      return [requireFromKeyring.resolve(name)];
    } catch {
      return [];
    }
  });
  const addon = addons[0];
  if (addon === undefined || !addon.endsWith('.node')) {
    throw new Error(`No native addon for ${KEYRING} was found for this platform.`);
  }
  copyFileSync(addon, path.join(target, path.basename(addon)));
}

const rootManifest = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));

rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });

await bundle(path.join(desktopRoot, 'src/main.ts'), 'main.mjs', ['electron']);
await bundle(path.join(serverRoot, 'src/main.ts'), 'server/main.mjs', [KEYRING]);
copyKeyring();
cpSync(path.join(serverRoot, 'src/db/migrations'), path.join(output, 'server/migrations'), {
  recursive: true,
});
cpSync(path.join(repoRoot, 'apps/web/dist'), path.join(output, 'web'), { recursive: true });

// The app has no dependencies of its own: everything it needs is in the bundles.
writeFileSync(
  path.join(output, 'package.json'),
  `${JSON.stringify(
    {
      name: 'clockwork',
      productName: 'Clockwork',
      version: rootManifest.version,
      description: rootManifest.description,
      author: 'Clockwork',
      license: rootManifest.license,
      private: true,
      type: 'module',
      main: 'main.mjs',
    },
    null,
    2,
  )}\n`,
);

console.log(`[desktop] Bundled the app into ${path.relative(repoRoot, output)}`);
