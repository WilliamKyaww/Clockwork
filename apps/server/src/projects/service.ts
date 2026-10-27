import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import type {
  AddWorkspaceInput,
  CreateProjectInput,
  ProjectDto,
  UpdateProjectInput,
  WorkspaceDto,
} from '@clockwork/shared';
import type { Database } from '../db/database.ts';
import { AppError, notFound } from '../lib/errors.ts';
import { newId } from '../lib/ids.ts';
import { nowIso } from '../lib/time.ts';
import type { AuditLog } from '../observability/audit.ts';
import type { WorkspaceRoot } from '../tools/types.ts';
import { isInside } from '../tools/workspace-paths.ts';

interface ProjectRow {
  id: string;
  name: string;
  description: string;
  instructions: string;
  created_at: string;
  updated_at: string;
}

interface WorkspaceRow {
  id: string;
  project_id: string;
  name: string;
  path: string;
  access: WorkspaceDto['access'];
  trust: WorkspaceDto['trust'];
  created_at: string;
}

function toWorkspace(row: WorkspaceRow): WorkspaceDto {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    path: row.path,
    access: row.access,
    trust: row.trust,
    createdAt: row.created_at,
  };
}

function workspaceName(folder: string): string {
  const base = path
    .basename(folder)
    .replace(/[^A-Za-z0-9 _.-]/g, '')
    .replace(/^[^A-Za-z0-9]+/, '')
    .slice(0, 40);
  return base.length > 0 ? base : 'workspace';
}

export interface ProjectServiceDeps {
  db: Database;
  audit: AuditLog;
  /** Clockwork's own data folder: never attachable as a workspace. */
  dataDir: string;
}

/** Projects and the workspace folders attached to them. */
export class ProjectService {
  private readonly deps: ProjectServiceDeps;

  constructor(deps: ProjectServiceDeps) {
    this.deps = deps;
  }

  private workspacesFor(projectId: string): WorkspaceDto[] {
    return this.deps.db
      .all<WorkspaceRow>(
        'SELECT * FROM workspaces WHERE project_id = :projectId ORDER BY created_at',
        { projectId },
      )
      .map(toWorkspace);
  }

  private toDto(row: ProjectRow): ProjectDto {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      instructions: row.instructions,
      workspaces: this.workspacesFor(row.id),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private requireRow(id: string): ProjectRow {
    const row = this.deps.db.get<ProjectRow>(
      'SELECT * FROM projects WHERE id = :id AND archived_at IS NULL',
      { id },
    );
    if (!row) {
      throw notFound('That project');
    }
    return row;
  }

  exists(id: string): boolean {
    return (
      this.deps.db.get('SELECT 1 FROM projects WHERE id = :id AND archived_at IS NULL', { id }) !==
      undefined
    );
  }

  list(): ProjectDto[] {
    return this.deps.db
      .all<ProjectRow>(
        'SELECT * FROM projects WHERE archived_at IS NULL ORDER BY name COLLATE NOCASE',
      )
      .map((row) => this.toDto(row));
  }

  get(id: string): ProjectDto {
    return this.toDto(this.requireRow(id));
  }

  create(input: CreateProjectInput): ProjectDto {
    const now = nowIso();
    const id = newId('prj');
    this.deps.db.run(
      `INSERT INTO projects (id, name, description, instructions, created_at, updated_at)
       VALUES (:id, :name, :description, :instructions, :now, :now)`,
      {
        id,
        name: input.name,
        description: input.description ?? '',
        instructions: input.instructions ?? '',
        now,
      },
    );
    this.deps.audit.record(
      'user',
      'project.created',
      { type: 'project', id },
      { name: input.name },
    );
    return this.get(id);
  }

  update(id: string, input: UpdateProjectInput): ProjectDto {
    const current = this.requireRow(id);
    this.deps.db.run(
      `UPDATE projects SET name = :name, description = :description, instructions = :instructions,
         updated_at = :now WHERE id = :id`,
      {
        id,
        name: input.name ?? current.name,
        description: input.description ?? current.description,
        instructions: input.instructions ?? current.instructions,
        now: nowIso(),
      },
    );
    this.deps.audit.record(
      'user',
      'project.updated',
      { type: 'project', id },
      { fields: Object.keys(input) },
    );
    return this.get(id);
  }

  delete(id: string): void {
    this.requireRow(id);
    this.deps.db.run('DELETE FROM projects WHERE id = :id', { id });
    this.deps.audit.record('user', 'project.deleted', { type: 'project', id });
  }

  async addWorkspace(projectId: string, input: AddWorkspaceInput): Promise<WorkspaceDto> {
    this.requireRow(projectId);
    const requested = input.path.trim();
    if (!path.isAbsolute(requested)) {
      throw new AppError(
        'validation_failed',
        'Enter the full path of the folder, for example C:\\Users\\you\\Documents\\notes.',
      );
    }
    let canonical: string;
    try {
      const info = await stat(requested);
      if (!info.isDirectory()) {
        throw new AppError('validation_failed', 'That path is a file. Choose a folder.');
      }
      canonical = await realpath(requested);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError('validation_failed', 'That folder does not exist or cannot be opened.');
    }
    if (path.parse(canonical).root === canonical) {
      throw new AppError(
        'validation_failed',
        'A whole drive cannot be a workspace. Choose a specific folder.',
      );
    }
    const dataDir = path.resolve(this.deps.dataDir);
    if (isInside(canonical, dataDir) || isInside(dataDir, canonical)) {
      throw new AppError(
        'validation_failed',
        'Clockwork’s own data folder cannot be used as a workspace.',
      );
    }
    const existing = this.workspacesFor(projectId);
    if (
      existing.some(
        (workspace) => path.resolve(workspace.path).toLowerCase() === canonical.toLowerCase(),
      )
    ) {
      throw new AppError('conflict', 'That folder is already attached to this project.');
    }
    const baseName = input.name ?? workspaceName(canonical);
    let name = baseName;
    for (
      let suffix = 2;
      existing.some((workspace) => workspace.name.toLowerCase() === name.toLowerCase());
      suffix += 1
    ) {
      name = `${baseName}-${suffix}`;
    }
    const id = newId('wsp');
    this.deps.db.run(
      `INSERT INTO workspaces (id, project_id, name, path, access, trust, created_at)
       VALUES (:id, :projectId, :name, :path, :access, :trust, :now)`,
      {
        id,
        projectId,
        name,
        path: canonical,
        access: input.access ?? 'read',
        trust: input.trust ?? 'trusted',
        now: nowIso(),
      },
    );
    this.deps.audit.record(
      'user',
      'workspace.added',
      { type: 'project', id: projectId },
      { workspaceId: id, name, access: input.access ?? 'read', trust: input.trust ?? 'trusted' },
    );
    const created = this.workspacesFor(projectId).find((workspace) => workspace.id === id);
    if (!created) {
      throw new Error('Workspace insert failed');
    }
    return created;
  }

  updateWorkspace(
    projectId: string,
    workspaceId: string,
    input: { access?: WorkspaceDto['access']; trust?: WorkspaceDto['trust'] },
  ): WorkspaceDto {
    const workspace = this.workspacesFor(projectId).find((item) => item.id === workspaceId);
    if (!workspace) {
      throw notFound('That workspace');
    }
    this.deps.db.run('UPDATE workspaces SET access = :access, trust = :trust WHERE id = :id', {
      id: workspaceId,
      access: input.access ?? workspace.access,
      trust: input.trust ?? workspace.trust,
    });
    this.deps.audit.record(
      'user',
      'workspace.updated',
      { type: 'project', id: projectId },
      { workspaceId, ...input },
    );
    return {
      ...workspace,
      access: input.access ?? workspace.access,
      trust: input.trust ?? workspace.trust,
    };
  }

  removeWorkspace(projectId: string, workspaceId: string): void {
    const removed = this.deps.db.run(
      'DELETE FROM workspaces WHERE id = :id AND project_id = :projectId',
      {
        id: workspaceId,
        projectId,
      },
    ).changes;
    if (removed === 0) {
      throw notFound('That workspace');
    }
    this.deps.audit.record(
      'user',
      'workspace.removed',
      { type: 'project', id: projectId },
      { workspaceId },
    );
  }

  /** The folders a task in this project may use. Tasks outside a project get none. */
  workspaceRoots(projectId: string | null): WorkspaceRoot[] {
    if (!projectId) {
      return [];
    }
    return this.workspacesFor(projectId).map((workspace) => ({
      id: workspace.id,
      name: workspace.name,
      path: workspace.path,
      access: workspace.access,
      trust: workspace.trust,
    }));
  }
}
