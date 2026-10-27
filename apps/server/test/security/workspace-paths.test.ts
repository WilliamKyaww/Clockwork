import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { WorkspaceRoot } from '../../src/tools/types.ts';
import { ToolError } from '../../src/tools/types.ts';
import { parseRelativePath, resolveWorkspacePath } from '../../src/tools/workspace-paths.ts';

let base: string;
let workspace: WorkspaceRoot;
let outside: string;

beforeAll(() => {
  base = mkdtempSync(path.join(tmpdir(), 'clockwork-paths-'));
  const root = path.join(base, 'notes');
  outside = path.join(base, 'secret-place');
  mkdirSync(path.join(root, 'docs'), { recursive: true });
  mkdirSync(outside);
  writeFileSync(path.join(root, 'docs', 'plan.md'), 'plan');
  writeFileSync(path.join(outside, 'private.txt'), 'private');
  workspace = { id: 'ws_1', name: 'notes', path: root, access: 'read_write', trust: 'trusted' };
});

afterAll(() => {
  rmSync(base, { recursive: true, force: true });
});

async function rejects(
  requested: string,
  workspaces: WorkspaceRoot[] = [workspace],
): Promise<string> {
  try {
    await resolveWorkspacePath(workspaces, requested);
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error(`expected ${requested} to be rejected`);
}

describe('parseRelativePath', () => {
  it.each([
    ['../secret-place/private.txt', 'above the workspace'],
    ['docs/../../secret-place', 'above the workspace'],
    ['..\\secret-place', 'above the workspace'],
    ['/etc/passwd', 'absolute'],
    ['\\\\server\\share\\file', 'absolute'],
    ['C:\\Windows\\system32', 'absolute'],
    ['c:relative', 'absolute'],
    ['docs/plan.md:hidden-stream', 'colons'],
    ['docs/NUL', 'reserved device'],
    ['CON.txt', 'reserved device'],
    ['docs/com1.log', 'reserved device'],
    ['docs/trailing.', 'dot or space'],
    ['docs /plan.md', 'dot or space'],
    ['bad\u0000name', 'control characters'],
  ])('rejects %s', (value, message) => {
    expect(() => parseRelativePath(value)).toThrow(message);
  });

  it('accepts ordinary relative paths and normalises separators', () => {
    expect(parseRelativePath('docs\\plan.md')).toEqual(['docs', 'plan.md']);
    expect(parseRelativePath('./docs/./plan.md')).toEqual(['docs', 'plan.md']);
    expect(parseRelativePath('.')).toEqual([]);
  });
});

describe('resolveWorkspacePath', () => {
  it('resolves files inside the workspace', async () => {
    const resolved = await resolveWorkspacePath([workspace], 'docs/plan.md');
    expect(resolved.display).toBe('notes/docs/plan.md');
    expect(resolved.absolute).toBe(path.join(workspace.path, 'docs', 'plan.md'));
  });

  it('accepts the workspace name as the first segment', async () => {
    const resolved = await resolveWorkspacePath([workspace], 'notes/docs/plan.md');
    expect(resolved.relative).toBe('docs/plan.md');
  });

  it('rejects traversal and absolute paths', async () => {
    expect(await rejects('../secret-place/private.txt')).toContain('above');
    expect(await rejects(path.join(outside, 'private.txt'))).toContain('absolute');
  });

  it('blocks symbolic links and junctions that lead outside', async () => {
    const link = path.join(workspace.path, 'escape');
    try {
      // A junction needs no special privileges on Windows; elsewhere this is a directory symlink.
      symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
    } catch {
      return; // Links unavailable on this system; nothing to test.
    }
    expect(await rejects('escape/private.txt')).toContain('link');
    expect(await rejects('escape/new-file.txt')).toContain('link');
  });

  it('asks which workspace to use when there are several', async () => {
    const second: WorkspaceRoot = { ...workspace, id: 'ws_2', name: 'code', path: outside };
    expect(await rejects('docs/plan.md', [workspace, second])).toContain('several workspaces');
    const resolved = await resolveWorkspacePath([workspace, second], 'code/private.txt');
    expect(resolved.workspace.name).toBe('code');
  });

  it('explains a missing workspace', async () => {
    expect(await rejects('x', [])).toContain('no workspace');
    const missing: WorkspaceRoot = { ...workspace, path: path.join(base, 'gone') };
    expect(await rejects('x', [missing])).toContain('missing');
  });
});
