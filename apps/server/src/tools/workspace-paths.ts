import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { ToolError, type WorkspaceRoot } from './types.ts';

const WINDOWS_DEVICE_NAME = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(\..*)?$/i;
// biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export interface ResolvedPath {
  workspace: WorkspaceRoot;
  /** Path inside the workspace with forward slashes; '' for the workspace root. */
  relative: string;
  absolute: string;
  /** `<workspace>/<relative>`, the form permissions and the UI use. */
  display: string;
}

function samePath(a: string, b: string, caseInsensitive: boolean): boolean {
  return caseInsensitive ? a.toLowerCase() === b.toLowerCase() : a === b;
}

/** True if `child` is `parent` or inside it (both absolute, normalised). */
export function isInside(
  parent: string,
  child: string,
  caseInsensitive = process.platform === 'win32',
): boolean {
  const relative = path.relative(
    caseInsensitive ? parent.toLowerCase() : parent,
    caseInsensitive ? child.toLowerCase() : child,
  );
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/**
 * Validates a model-supplied relative path and returns its segments. Rejects
 * anything that could escape or alias the workspace: absolute and UNC paths,
 * drive letters, `..`, NUL and control characters, alternate data streams,
 * Windows device names, and trailing dots or spaces.
 */
export function parseRelativePath(requested: string): string[] {
  const value = requested.trim();
  if (CONTROL_CHARACTERS.test(value)) {
    throw new ToolError('The path contains control characters.');
  }
  if (/^([A-Za-z]:|[\\/])/.test(value)) {
    throw new ToolError('Use a path relative to the workspace folder, not an absolute path.');
  }
  const segments = value
    .replace(/\\/g, '/')
    .split('/')
    .filter((segment) => segment.length > 0 && segment !== '.');
  for (const segment of segments) {
    if (segment === '..') {
      throw new ToolError('Paths may not go above the workspace folder.');
    }
    if (segment.includes(':')) {
      throw new ToolError(`“${segment}” is not allowed in a path (colons are reserved).`);
    }
    if (WINDOWS_DEVICE_NAME.test(segment)) {
      throw new ToolError(`“${segment}” is a reserved device name and cannot be used.`);
    }
    if (/[. ]$/.test(segment)) {
      throw new ToolError(
        `“${segment}” ends with a dot or space, which Windows would silently drop.`,
      );
    }
    if (segment.length > 255) {
      throw new ToolError('A path segment is too long.');
    }
  }
  return segments;
}

function chooseWorkspace(
  workspaces: readonly WorkspaceRoot[],
  segments: string[],
  name: string | undefined,
): { workspace: WorkspaceRoot; segments: string[] } {
  if (workspaces.length === 0) {
    throw new ToolError('This task has no workspace folder. Attach one to the project first.');
  }
  const names = workspaces.map((workspace) => workspace.name).join(', ');
  if (name) {
    const match = workspaces.find(
      (workspace) => workspace.name.toLowerCase() === name.trim().toLowerCase(),
    );
    if (!match) {
      throw new ToolError(`There is no workspace called “${name}”. Available: ${names}.`);
    }
    return { workspace: match, segments };
  }
  const [first, ...rest] = segments;
  const byPrefix = first
    ? workspaces.find((workspace) => workspace.name.toLowerCase() === first.toLowerCase())
    : undefined;
  if (workspaces.length === 1) {
    const only = workspaces[0] as WorkspaceRoot;
    // Accept "<workspace>/path" as well as a bare relative path.
    return byPrefix === only ? { workspace: only, segments: rest } : { workspace: only, segments };
  }
  if (byPrefix) {
    return { workspace: byPrefix, segments: rest };
  }
  throw new ToolError(
    `This project has several workspaces; name one in the “workspace” field: ${names}.`,
  );
}

async function nearestExisting(absolute: string): Promise<string> {
  let current = absolute;
  while (true) {
    try {
      await stat(current);
      return current;
    } catch {
      const parent = path.dirname(current);
      if (parent === current) {
        return current;
      }
      current = parent;
    }
  }
}

/**
 * Resolves a path inside one of the task's workspaces and proves it stays
 * there, including after following symbolic links and junctions.
 */
export async function resolveWorkspacePath(
  workspaces: readonly WorkspaceRoot[],
  requested: string,
  workspaceName?: string,
  caseInsensitive = process.platform === 'win32',
): Promise<ResolvedPath> {
  const parsed = parseRelativePath(requested);
  const { workspace, segments } = chooseWorkspace(workspaces, parsed, workspaceName);
  const root = path.resolve(workspace.path);
  const absolute = path.resolve(root, ...segments);
  if (!isInside(root, absolute, caseInsensitive)) {
    throw new ToolError('That path is outside the workspace folder.');
  }

  // Follow symlinks/junctions on the part of the path that exists and make
  // sure the real location is still inside the real workspace root.
  let realRoot: string;
  try {
    realRoot = await realpath(root);
  } catch {
    throw new ToolError(
      `The workspace folder “${workspace.name}” is missing. Check the project’s workspace settings.`,
    );
  }
  const existing = await nearestExisting(absolute);
  const realExisting = await realpath(existing).catch(() => existing);
  if (
    !isInside(realRoot, realExisting, caseInsensitive) &&
    !samePath(realRoot, realExisting, caseInsensitive)
  ) {
    throw new ToolError(
      'That path leads outside the workspace folder through a link, so it is blocked.',
    );
  }

  const relative = segments.join('/');
  return {
    workspace,
    relative,
    absolute,
    display: relative ? `${workspace.name}/${relative}` : workspace.name,
  };
}
