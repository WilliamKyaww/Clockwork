import type { ToolInfoDto } from '@clockwork/shared';
import { z } from 'zod';
import type { ToolDefinitionForModel } from '../providers/types.ts';
import { listFilesTool, readFileTool, writeFileTool } from './definitions/files.ts';
import { proposeMemoryTool, searchMemoryTool } from './definitions/memory.ts';
import { fetchUrlTool, webSearchTool } from './definitions/web.ts';
import type { ToolDefinition } from './types.ts';

/** Every built-in tool. New tools are added here and pick up permissions automatically. */
export const BUILT_IN_TOOLS: readonly ToolDefinition<never>[] = [
  listFilesTool as ToolDefinition<never>,
  readFileTool as ToolDefinition<never>,
  writeFileTool as ToolDefinition<never>,
  fetchUrlTool as ToolDefinition<never>,
  webSearchTool as ToolDefinition<never>,
  searchMemoryTool as ToolDefinition<never>,
  proposeMemoryTool as ToolDefinition<never>,
];

export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition<never>>();

  constructor(tools: readonly ToolDefinition<never>[] = BUILT_IN_TOOLS) {
    for (const tool of tools) {
      if (!/^[a-z][a-z0-9_]{0,63}$/.test(tool.name)) {
        throw new Error(`Invalid tool name: ${tool.name}`);
      }
      this.tools.set(tool.name, tool);
    }
  }

  get(name: string): ToolDefinition<never> | undefined {
    return this.tools.get(name);
  }

  names(): string[] {
    return [...this.tools.keys()];
  }

  catalogue(): ToolInfoDto[] {
    return [...this.tools.values()].map((tool) => ({
      name: tool.name,
      title: tool.title,
      description: tool.description,
      categories: [...tool.categories],
      sideEffects: tool.sideEffects,
    }));
  }

  /** JSON Schema definitions for the tools this agent may be offered. */
  forModel(names: readonly string[]): ToolDefinitionForModel[] {
    return names
      .map((name) => this.tools.get(name))
      .filter((tool): tool is ToolDefinition<never> => tool !== undefined)
      .map((tool) => {
        const schema = z.toJSONSchema(tool.inputSchema as z.ZodType, { io: 'input' }) as Record<
          string,
          unknown
        >;
        delete schema.$schema;
        return { name: tool.name, description: tool.description, parameters: schema };
      });
  }
}
