import { z } from 'zod';

export interface WorkspaceDto {
  id: string;
  projectId: string;
  name: string;
  /** Absolute, canonical folder path on this computer. */
  path: string;
  access: 'read' | 'read_write';
  /** Untrusted workspaces (third-party code, downloads) taint tasks that read them. */
  trust: 'trusted' | 'untrusted';
  createdAt: string;
}

export interface ProjectDto {
  id: string;
  name: string;
  description: string;
  instructions: string;
  workspaces: WorkspaceDto[];
  createdAt: string;
  updatedAt: string;
}

export const createProjectInput = z.object({
  name: z.string().trim().min(1, 'Give the project a name').max(80),
  description: z.string().trim().max(500).default(''),
  instructions: z.string().trim().max(20_000).default(''),
});
export type CreateProjectInput = z.input<typeof createProjectInput>;

export const updateProjectInput = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(500).optional(),
  instructions: z.string().trim().max(20_000).optional(),
});
export type UpdateProjectInput = z.input<typeof updateProjectInput>;

export const addWorkspaceInput = z.object({
  name: z
    .string()
    .trim()
    .regex(
      /^[A-Za-z0-9][A-Za-z0-9 _.-]{0,39}$/,
      'Use letters, digits, spaces, dots, dashes or underscores',
    )
    .optional(),
  path: z.string().trim().min(1, 'Enter a folder path').max(1000),
  access: z.enum(['read', 'read_write']).default('read'),
  trust: z.enum(['trusted', 'untrusted']).default('trusted'),
});
export type AddWorkspaceInput = z.input<typeof addWorkspaceInput>;
