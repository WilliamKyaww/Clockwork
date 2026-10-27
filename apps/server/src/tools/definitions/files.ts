import { randomBytes } from 'node:crypto';
import { mkdir, open, readdir, realpath, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { createTwoFilesPatch } from 'diff';
import { z } from 'zod';
import { type PreparedCall, type ToolContext, type ToolDefinition, ToolError } from '../types.ts';
import { isInside, resolveWorkspacePath } from '../workspace-paths.ts';

const MAX_READ_BYTES = 256 * 1024;
const MAX_WRITE_BYTES = 1024 * 1024;
const MAX_LIST_ENTRIES = 300;
const PREVIEW_LINES = 200;
const SKIP_IN_RECURSION = new Set([
  '.git',
  'node_modules',
  '.venv',
  '__pycache__',
  'dist',
  'build',
]);

const purpose = z
  .string()
  .trim()
  .max(300)
  .optional()
  .describe('One sentence on why you need this. Shown to the user.');
const workspaceField = z
  .string()
  .trim()
  .max(40)
  .optional()
  .describe('Which workspace folder to use, when the project has more than one.');

function looksBinary(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, 8000);
  return sample.includes(0);
}

function truncateLines(text: string, maxLines: number): { content: string; truncated: boolean } {
  const lines = text.split('\n');
  return lines.length > maxLines
    ? { content: lines.slice(0, maxLines).join('\n'), truncated: true }
    : { content: text, truncated: false };
}

async function readText(
  absolute: string,
  maxBytes: number,
): Promise<{ text: string; truncated: boolean; size: number }> {
  const handle = await open(absolute, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile()) {
      throw new ToolError('That path is a folder, not a file. Use list_files instead.');
    }
    const length = Math.min(info.size, maxBytes);
    const buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, 0);
    if (looksBinary(buffer)) {
      throw new ToolError('That file looks binary, so it cannot be read as text.');
    }
    return { text: buffer.toString('utf8'), truncated: info.size > maxBytes, size: info.size };
  } finally {
    await handle.close();
  }
}

async function exists(absolute: string): Promise<boolean> {
  try {
    await stat(absolute);
    return true;
  } catch {
    return false;
  }
}

// ── list_files ────────────────────────────────────────────────────────────

const listInput = z.object({
  path: z
    .string()
    .max(1000)
    .default('.')
    .describe('Folder inside the workspace, relative to its root. Use "." for the root.'),
  workspace: workspaceField,
  recursive: z.boolean().default(false).describe('Include sub-folders (up to 4 levels deep).'),
  purpose,
});

export const listFilesTool: ToolDefinition<z.infer<typeof listInput>> = {
  name: 'list_files',
  title: 'List files',
  description:
    'List the files and folders in a workspace folder. Paths are relative to the workspace root. Use this before reading or writing to see what exists.',
  inputSchema: listInput,
  categories: ['workspace.read'],
  sideEffects: 'None. Only reads folder names.',
  async prepare(input, ctx: ToolContext): Promise<PreparedCall> {
    const resolved = await resolveWorkspacePath(ctx.workspaces, input.path, input.workspace);
    return {
      category: 'workspace.read',
      resources: [{ kind: 'path', path: resolved.display }],
      title: `List ${resolved.display}`,
      summary: input.recursive
        ? `List everything under ${resolved.display}`
        : `List the contents of ${resolved.display}`,
      preview: null,
      sideEffects: this.sideEffects,
      async execute() {
        const info = await stat(resolved.absolute).catch(() => null);
        if (!info?.isDirectory()) {
          throw new ToolError(`“${resolved.display}” is not a folder.`);
        }
        const lines: string[] = [];
        let hiddenCount = 0;
        const walk = async (dir: string, prefix: string, depth: number): Promise<void> => {
          const entries = await readdir(dir, { withFileTypes: true });
          entries.sort(
            (a, b) =>
              Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name),
          );
          for (const entry of entries) {
            if (lines.length >= MAX_LIST_ENTRIES) {
              hiddenCount += 1;
              continue;
            }
            const name = `${prefix}${entry.name}`;
            if (entry.isDirectory()) {
              lines.push(`${name}/`);
              if (input.recursive && depth < 4 && !SKIP_IN_RECURSION.has(entry.name)) {
                await walk(path.join(dir, entry.name), `${name}/`, depth + 1);
              }
            } else if (entry.isFile()) {
              const size = await stat(path.join(dir, entry.name))
                .then((file) => file.size)
                .catch(() => null);
              lines.push(size === null ? name : `${name} (${size.toLocaleString('en-GB')} bytes)`);
            } else if (entry.isSymbolicLink()) {
              lines.push(`${name} (link — not followed)`);
            }
          }
        };
        await walk(resolved.absolute, '', 1);
        const header = `Contents of ${resolved.display}:`;
        const body = lines.length > 0 ? lines.join('\n') : '(empty folder)';
        const more = hiddenCount > 0 ? `\n… and ${hiddenCount} more entries not shown.` : '';
        return {
          content: `${header}\n${body}${more}`,
          privateData: true,
          untrusted: resolved.workspace.trust === 'untrusted',
        };
      },
    };
  },
};

// ── read_file ─────────────────────────────────────────────────────────────

const readInput = z.object({
  path: z.string().min(1).max(1000).describe('File path relative to the workspace root.'),
  workspace: workspaceField,
  purpose,
});

export const readFileTool: ToolDefinition<z.infer<typeof readInput>> = {
  name: 'read_file',
  title: 'Read file',
  description:
    'Read a text file from a workspace folder. Large files are truncated. Binary files cannot be read.',
  inputSchema: readInput,
  categories: ['workspace.read'],
  sideEffects: 'None. Only reads the file.',
  async prepare(input, ctx) {
    const resolved = await resolveWorkspacePath(ctx.workspaces, input.path, input.workspace);
    return {
      category: 'workspace.read',
      resources: [{ kind: 'path', path: resolved.display }],
      title: `Read ${resolved.display}`,
      summary: `Read the file ${resolved.display}`,
      preview: null,
      sideEffects: this.sideEffects,
      async execute() {
        if (!(await exists(resolved.absolute))) {
          throw new ToolError(`“${resolved.display}” does not exist.`);
        }
        const { text, truncated, size } = await readText(resolved.absolute, MAX_READ_BYTES);
        const note = truncated
          ? `\n\n[Only the first ${MAX_READ_BYTES.toLocaleString('en-GB')} of ${size.toLocaleString('en-GB')} bytes are shown.]`
          : '';
        return {
          content: `File: ${resolved.display}\n\n${text}${note}`,
          privateData: true,
          untrusted: resolved.workspace.trust === 'untrusted',
        };
      },
    };
  },
};

// ── write_file ────────────────────────────────────────────────────────────

const writeInput = z.object({
  path: z
    .string()
    .min(1)
    .max(1000)
    .describe('File path relative to the workspace root. Parent folders are created.'),
  content: z.string().max(MAX_WRITE_BYTES).describe('The complete new content of the file.'),
  workspace: workspaceField,
  purpose,
});

export const writeFileTool: ToolDefinition<z.infer<typeof writeInput>> = {
  name: 'write_file',
  title: 'Write file',
  description:
    'Create a new text file, or replace the whole content of an existing one, in a workspace folder. Always send the complete file content.',
  inputSchema: writeInput,
  categories: ['workspace.create', 'workspace.modify'],
  sideEffects: 'Creates or overwrites a file on this computer.',
  async prepare(input, ctx) {
    const resolved = await resolveWorkspacePath(ctx.workspaces, input.path, input.workspace);
    if (resolved.relative === '') {
      throw new ToolError('Give a file name, not the workspace folder itself.');
    }
    if (resolved.workspace.access !== 'read_write') {
      throw new ToolError(`The workspace “${resolved.workspace.name}” is read-only for agents.`);
    }
    const existed = await exists(resolved.absolute);
    let preview: PreparedCall['preview'];
    if (existed) {
      const current = await readText(resolved.absolute, MAX_WRITE_BYTES).catch(() => null);
      if (current?.text === input.content) {
        preview = {
          kind: 'text',
          content: 'The new content is identical to the current file.',
          truncated: false,
        };
      } else {
        const patch = createTwoFilesPatch(
          resolved.display,
          resolved.display,
          current?.text ?? '',
          input.content,
          'current',
          'proposed',
        );
        const limited = truncateLines(patch, PREVIEW_LINES);
        preview = { kind: 'diff', content: limited.content, truncated: limited.truncated };
      }
    } else {
      const limited = truncateLines(input.content, PREVIEW_LINES);
      preview = { kind: 'text', content: limited.content, truncated: limited.truncated };
    }
    const bytes = Buffer.byteLength(input.content, 'utf8');
    return {
      category: existed ? 'workspace.modify' : 'workspace.create',
      resources: [{ kind: 'path', path: resolved.display }],
      title: existed ? `Change ${resolved.display}` : `Create ${resolved.display}`,
      summary: `${existed ? 'Replace the content of' : 'Create'} ${resolved.display} (${bytes.toLocaleString('en-GB')} bytes)`,
      preview,
      sideEffects: existed
        ? 'Overwrites the existing file. The previous content is not kept by Clockwork.'
        : 'Creates a new file on this computer.',
      async execute() {
        const directory = path.dirname(resolved.absolute);
        await mkdir(directory, { recursive: true });
        // Re-check the real location right before writing, in case a link appeared.
        const realDirectory = await realpath(directory);
        const realRoot = await realpath(resolved.workspace.path);
        if (!isInside(realRoot, realDirectory)) {
          throw new ToolError(
            'The destination folder now leads outside the workspace, so the write was blocked.',
          );
        }
        const temporary = path.join(directory, `.clockwork-${randomBytes(6).toString('hex')}.tmp`);
        try {
          const handle = await open(temporary, 'wx');
          try {
            await handle.writeFile(input.content, 'utf8');
            await handle.sync();
          } finally {
            await handle.close();
          }
          await rename(temporary, resolved.absolute);
        } catch (error) {
          await rm(temporary, { force: true }).catch(() => undefined);
          throw error;
        }
        return {
          content: `${existed ? 'Updated' : 'Created'} ${resolved.display} (${bytes.toLocaleString('en-GB')} bytes).`,
          file: resolved.display,
        };
      },
    };
  },
};
