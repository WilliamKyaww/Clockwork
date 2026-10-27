import type { AgentDto, TaskPhase, TaskSource } from '@clockwork/shared';
import type { AgentService } from '../agents/service.ts';
import type { ApprovalService } from '../approvals/service.ts';
import { AppError } from '../lib/errors.ts';
import { newId } from '../lib/ids.ts';
import type { MemoryService } from '../memory/service.ts';
import type { AuditLog } from '../observability/audit.ts';
import type { Logger } from '../observability/logger.ts';
import { evaluate } from '../permissions/engine.ts';
import type { ProjectService } from '../projects/service.ts';
import { ProviderError } from '../providers/errors.ts';
import { streamWithRetry } from '../providers/retry.ts';
import type { ProviderService, ResolvedProvider } from '../providers/service.ts';
import { estimateTokens } from '../providers/token-estimate.ts';
import type { ChatMessage, ProviderState, ToolCall, UsageReport } from '../providers/types.ts';
import type { SettingsService } from '../settings/service.ts';
import type { TaskRecord, ToolCallRecord } from '../tasks/repository.ts';
import type { TaskService } from '../tasks/service.ts';
import { isTerminal } from '../tasks/state-machine.ts';
import type { GuardedFetch } from '../tools/net-guard.ts';
import type { ToolRegistry } from '../tools/registry.ts';
import {
  type PreparedCall,
  type ToolContext,
  ToolError,
  type ToolOutcome,
  type WebSearch,
} from '../tools/types.ts';
import type { UsageService } from '../usage/service.ts';
import { fitHistory, taskSystemPrompt, wrapUntrusted } from './prompt.ts';

const MAX_TOOL_RESULT_CHARS = 32_000;
const FILE_TOOLS = new Set(['list_files', 'read_file', 'write_file']);

/** The abort reason the worker uses when Clockwork shuts down: the task resumes on the next start. */
export const SHUTDOWN_REASON = 'clockwork-shutdown';

/** `interrupted`: stopped by a shutdown and left to resume on the next start. */
export type RunOutcome = 'completed' | 'failed' | 'waiting_approval' | 'cancelled' | 'interrupted';

type DispatchResult = 'done' | 'waiting' | 'stopped';

export interface RuntimeDeps {
  tasks: TaskService;
  agents: AgentService;
  projects: ProjectService;
  providers: ProviderService;
  settings: SettingsService;
  usage: UsageService;
  approvals: ApprovalService;
  tools: ToolRegistry;
  audit: AuditLog;
  fetch: GuardedFetch;
  memory: MemoryService;
  /** The owner's search service for this moment, or null when web search is off. */
  search?: () => WebSearch | null;
  logger: Logger;
  modelIdleTimeoutMs?: number;
  toolTimeoutMs?: number;
}

function phaseFor(category: string): TaskPhase {
  if (category === 'workspace.read' || category === 'memory.read') {
    return 'reading';
  }
  if (category.startsWith('network.')) {
    return 'fetching';
  }
  if (category.startsWith('workspace.')) {
    return 'writing';
  }
  return null;
}

function truncate(text: string, max: number): string {
  return text.length > max
    ? `${text.slice(0, max)}\n[Result truncated: ${text.length - max} more characters.]`
    : text;
}

function isShutdown(signal: AbortSignal): boolean {
  return signal.aborted && signal.reason === SHUTDOWN_REASON;
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new ToolError(
            `The action took longer than ${Math.round(ms / 1000)} seconds and was stopped.`,
          ),
        ),
      ms,
    );
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Runs an agent task: model calls and permission-checked tool calls, one
 * persisted step at a time, so the task can resume after a restart or an
 * approval. See docs/PRD/agent-runtime.md.
 */
export class AgentRuntime {
  private readonly deps: RuntimeDeps;

  constructor(deps: RuntimeDeps) {
    this.deps = deps;
  }

  private get repo() {
    return this.deps.tasks.repo;
  }

  async run(taskId: string, signal: AbortSignal): Promise<RunOutcome> {
    const started = performance.now();
    try {
      return await this.loop(taskId, signal, started);
    } catch (error) {
      this.deps.logger.error({ err: error, taskId }, 'task run failed unexpectedly');
      const task = this.repo.get(taskId);
      if (task?.status === 'running') {
        return this.fail(
          task,
          'internal_error',
          'Something went wrong inside Clockwork while running this task. The details are in the server log.',
        );
      }
      return 'failed';
    } finally {
      this.repo.addActiveTime(taskId, performance.now() - started);
      this.repo.setPhase(taskId, null);
      this.deps.tasks.publish(taskId);
    }
  }

  private async loop(taskId: string, signal: AbortSignal, started: number): Promise<RunOutcome> {
    while (true) {
      const task = this.repo.get(taskId);
      if (!task || isTerminal(task.status)) {
        return task?.status === 'completed'
          ? 'completed'
          : task?.status === 'cancelled'
            ? 'cancelled'
            : 'failed';
      }
      if (task.cancelRequested || signal.aborted) {
        return this.stopped(task, signal);
      }
      const agent = task.agentId ? this.deps.agents.find(task.agentId) : undefined;
      if (!agent) {
        return this.fail(task, 'agent_missing', 'The agent for this task was deleted.');
      }
      if (
        task.activeMs + (performance.now() - started) >=
        task.limits.maxWallTimeMinutes * 60_000
      ) {
        return this.fail(
          task,
          'budget_exceeded',
          `The task reached its time limit of ${task.limits.maxWallTimeMinutes} minutes.`,
        );
      }

      const pending = this.repo.unresolvedToolCalls(taskId);
      if (pending.length > 0) {
        for (const call of pending) {
          const fresh = this.repo.get(taskId) ?? task;
          if (fresh.cancelRequested || signal.aborted) {
            return this.stopped(fresh, signal);
          }
          const result = await this.dispatch(fresh, agent, call, signal);
          if (result === 'stopped') {
            return this.stopped(this.repo.get(taskId) ?? fresh, signal);
          }
          if (result === 'waiting') {
            this.deps.tasks.transition(taskId, 'waiting_approval');
            this.repo.releaseLease(taskId);
            this.deps.tasks.event(taskId, 'status', 'Waiting for your approval', {
              status: 'waiting_approval',
            });
            return 'waiting_approval';
          }
        }
        continue;
      }

      if (task.modelCalls >= task.limits.maxModelCalls) {
        return this.fail(
          task,
          'budget_exceeded',
          `The task reached its limit of ${task.limits.maxModelCalls} model calls.`,
        );
      }
      if (task.totalTokens >= task.limits.maxTotalTokens) {
        return this.fail(
          task,
          'budget_exceeded',
          `The task reached its limit of ${task.limits.maxTotalTokens.toLocaleString('en-GB')} tokens.`,
        );
      }
      // The agent's own daily limit spans all its tasks, so it uses the agent's current setting.
      const daily = agent.limits.maxTokensPerDay;
      if (daily !== null) {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        if (this.deps.usage.agentTokensSince(agent.id, today) >= daily) {
          return this.fail(
            task,
            'daily_budget_exceeded',
            `${agent.name} has used its daily limit of ${daily.toLocaleString('en-GB')} tokens. It can work again tomorrow, or you can raise the limit.`,
          );
        }
      }
      const outcome = await this.modelStep(task, agent, signal);
      if (outcome !== 'continue') {
        return outcome;
      }
    }
  }

  // ── Model step ─────────────────────────────────────────────────────────

  private resolveModel(
    task: TaskRecord,
    agent: AgentDto,
  ): { resolved: ResolvedProvider; modelId: string } {
    const settings = this.deps.settings.get();
    const providerId = task.providerId ?? agent.providerId ?? settings.defaultProviderId;
    if (!providerId) {
      throw new AppError(
        'provider_not_configured',
        'Choose a model for this agent, or set a default model in Settings → Providers.',
      );
    }
    const resolved = this.deps.providers.resolve(providerId);
    const modelId =
      task.modelId ??
      (task.providerId ? null : agent.modelId) ??
      (providerId === settings.defaultProviderId ? settings.defaultModelId : null) ??
      resolved.record.defaultModel;
    if (!modelId) {
      throw new AppError(
        'provider_not_configured',
        'Choose a model for this agent in its settings.',
      );
    }
    return { resolved, modelId };
  }

  /** The tools worth offering: enabled for the agent and usable in this task. */
  private offeredTools(agent: AgentDto, task: TaskRecord): string[] {
    const workspaces = this.deps.projects.workspaceRoots(task.projectId);
    const writable = workspaces.some((workspace) => workspace.access === 'read_write');
    return agent.tools.filter((name) => {
      if (FILE_TOOLS.has(name) && workspaces.length === 0) {
        return false;
      }
      if (name === 'write_file' && !writable) {
        return false;
      }
      if ((name === 'fetch_url' || name === 'web_search') && agent.network.mode === 'off') {
        return false;
      }
      if (name === 'web_search' && !this.deps.search?.()) {
        return false;
      }
      return this.deps.tools.get(name) !== undefined;
    });
  }

  private async modelStep(
    task: TaskRecord,
    agent: AgentDto,
    signal: AbortSignal,
  ): Promise<RunOutcome | 'continue'> {
    let resolved: ResolvedProvider;
    let modelId: string;
    try {
      ({ resolved, modelId } = this.resolveModel(task, agent));
    } catch (error) {
      return this.fail(
        task,
        'provider_not_configured',
        error instanceof Error ? error.message : 'No model is configured.',
      );
    }
    const project =
      task.projectId && this.deps.projects.exists(task.projectId)
        ? this.deps.projects.get(task.projectId)
        : null;
    const workspaces = this.deps.projects.workspaceRoots(task.projectId);
    const model = this.deps.providers.getModel(resolved.record.id, modelId);
    const toolNames =
      model?.capabilities.tools === 'unsupported' ? [] : this.offeredTools(agent, task);
    const memories = this.deps.memory.relevantForTask(
      { projectId: task.projectId, agentId: agent.id },
      task.objective,
    );
    if (memories.length > 0 && task.modelCalls === 0) {
      this.deps.tasks.event(
        task.id,
        'note',
        memories.length === 1
          ? 'Using one of your memories'
          : `Using ${memories.length} of your memories`,
        { memoryIds: memories.map((memory) => memory.id) },
      );
    }
    const system = taskSystemPrompt({ agent, project, workspaces, toolNames, memories });
    const messages: ChatMessage[] = [
      { role: 'system', content: system },
      ...fitHistory(this.repo.messages(task.id), model?.contextWindow ?? null, system),
    ];

    this.repo.setPhase(task.id, 'thinking');
    this.deps.tasks.publish(task.id);

    const requestId = newId('req');
    const started = performance.now();
    let text = '';
    const calls: ToolCall[] = [];
    let usage: UsageReport | null = null;
    let routedVia: string | null = null;
    let providerState: ProviderState | null = null;
    const record = (outcome: 'success' | 'error' | 'cancelled', report: UsageReport | null) =>
      this.deps.usage.record({
        providerId: resolved.record.id,
        providerName: resolved.record.name,
        modelRequested: modelId,
        modelServed: routedVia,
        taskId: task.id,
        agentId: agent.id,
        usage: report,
        latencyMs: Math.round(performance.now() - started),
        outcome,
        requestId,
      });

    try {
      const stream = streamWithRetry(
        () =>
          resolved.adapter.streamChat(resolved.context, {
            model: modelId,
            messages,
            ...(toolNames.length > 0
              ? { tools: this.deps.tools.forModel(toolNames), toolChoice: 'auto' as const }
              : {}),
            signal,
            requestId,
            sessionId: task.id,
            idleTimeoutMs: this.deps.modelIdleTimeoutMs ?? 120_000,
          }),
        {
          signal,
          onRetry: (error) => {
            this.deps.tasks.event(
              task.id,
              'note',
              `The model request failed (${error.message}). Trying once more.`,
            );
          },
        },
      );
      for await (const event of stream) {
        if (event.type === 'response') {
          routedVia = event.meta.routedVia ?? routedVia;
        } else if (event.type === 'text') {
          text += event.text;
        } else if (event.type === 'tool_call') {
          calls.push(event.call);
        } else if (event.type === 'usage') {
          usage = event.usage;
        } else if (event.type === 'provider_state') {
          providerState = event.state;
        }
      }
    } catch (error) {
      if (signal.aborted || (error instanceof ProviderError && error.code === 'cancelled')) {
        record('cancelled', usage);
        return this.stopped(this.repo.get(task.id) ?? task, signal);
      }
      record('error', usage);
      const message = error instanceof ProviderError ? error.message : 'The model request failed.';
      if (!(error instanceof ProviderError)) {
        this.deps.logger.error({ err: error, taskId: task.id }, 'model request failed');
      }
      this.deps.tasks.event(
        task.id,
        'error',
        message,
        error instanceof ProviderError ? { code: error.code } : null,
      );
      return this.fail(
        task,
        error instanceof ProviderError ? `provider_${error.code}` : 'provider_error',
        message,
      );
    }

    const inputTokens = messages.reduce(
      (sum, message) => sum + estimateTokens(message.content ?? ''),
      0,
    );
    const outputTokens = estimateTokens(text + (calls.length > 0 ? JSON.stringify(calls) : ''));
    const finalUsage: UsageReport = usage ?? {
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
      source: 'local_estimate',
    };
    record('success', finalUsage);
    this.repo.addUsage(task.id, finalUsage.totalTokens ?? 0);

    const seq = this.repo.appendMessage(task.id, {
      role: 'assistant',
      content: text.length > 0 ? text : null,
      ...(calls.length > 0 ? { toolCalls: calls } : {}),
      ...(providerState ? { providerState } : {}),
    });
    calls.forEach((call, position) => {
      this.repo.insertToolCall({
        id: newId('tc'),
        taskId: task.id,
        callId: call.id,
        messageSeq: seq,
        position,
        toolName: call.name,
        argumentsJson: call.argumentsJson,
      });
    });
    const asked =
      calls.length === 0
        ? ''
        : calls.length === 1
          ? ' and asked for one action'
          : ` and asked for ${calls.length} actions`;
    this.deps.tasks.event(task.id, 'model_call', `${modelId} replied${asked}`, {
      model: modelId,
      provider: resolved.record.name,
      routedVia,
      usage: finalUsage,
      latencyMs: Math.round(performance.now() - started),
    });
    if (text.trim().length > 0 && calls.length > 0) {
      this.deps.tasks.event(task.id, 'assistant_message', text.trim().slice(0, 600));
    }

    if (calls.length === 0) {
      if (text.trim().length === 0) {
        return this.fail(task, 'empty_reply', 'The model returned an empty reply.');
      }
      return this.complete(task, text.trim());
    }
    this.repo.setPhase(task.id, null);
    return 'continue';
  }

  // ── Tool dispatch ──────────────────────────────────────────────────────

  private settle(
    task: TaskRecord,
    call: ToolCallRecord,
    status: 'denied' | 'failed' | 'interrupted',
    message: string,
    summary: string,
  ): void {
    const payload =
      status === 'denied'
        ? { denied: true, reason: message }
        : status === 'interrupted'
          ? { interrupted: true, message }
          : { error: message };
    const content = JSON.stringify(payload);
    this.repo.updateToolCall(call.id, {
      status,
      result: content,
      ...(status === 'failed' ? { error: message } : {}),
      finished: true,
    });
    this.repo.appendMessage(task.id, { role: 'tool', toolCallId: call.callId, content });
    this.deps.tasks.event(task.id, 'tool_result', summary, { toolCallId: call.id, status });
  }

  private async dispatch(
    task: TaskRecord,
    agent: AgentDto,
    call: ToolCallRecord,
    signal: AbortSignal,
  ): Promise<DispatchResult> {
    if (call.status === 'denied') {
      this.settle(
        task,
        call,
        'denied',
        call.decisionReason ?? 'The owner denied this action.',
        `Not done: ${call.toolName} was denied`,
      );
      return 'done';
    }
    if (call.status === 'interrupted') {
      this.settle(
        task,
        call,
        'interrupted',
        'This action was interrupted when Clockwork stopped, so its outcome is unknown. Check the current state before trying again.',
        `Interrupted: ${call.toolName} may or may not have finished`,
      );
      return 'done';
    }

    const tool = this.deps.tools.get(call.toolName);
    if (!tool) {
      this.settle(
        task,
        call,
        'failed',
        `There is no tool called “${call.toolName}”.`,
        `Failed: unknown tool ${call.toolName}`,
      );
      return 'done';
    }
    let args: unknown;
    try {
      args = JSON.parse(call.argumentsJson);
    } catch {
      this.settle(
        task,
        call,
        'failed',
        'The tool arguments were not valid JSON.',
        `Failed: invalid arguments for ${call.toolName}`,
      );
      return 'done';
    }
    const parsed = tool.inputSchema.safeParse(args);
    if (!parsed.success) {
      const problem = parsed.error.issues
        .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
        .join('; ');
      this.settle(
        task,
        call,
        'failed',
        `The tool arguments were not valid: ${problem}`,
        `Failed: invalid arguments for ${call.toolName}`,
      );
      return 'done';
    }
    const input = parsed.data as Record<string, unknown>;
    const purpose = typeof input.purpose === 'string' ? input.purpose.slice(0, 500) : null;
    const project =
      task.projectId && this.deps.projects.exists(task.projectId)
        ? this.deps.projects.get(task.projectId)
        : null;
    const ctx: ToolContext = {
      workspaces: this.deps.projects.workspaceRoots(task.projectId),
      network: agent.network,
      memory: this.deps.memory.forTask({
        taskId: task.id,
        agentId: agent.id,
        agentName: agent.name,
        projectId: project?.id ?? null,
        projectName: project?.name ?? null,
        untrusted: () => this.repo.get(task.id)?.taint.untrustedInput ?? true,
      }),
      search: this.deps.search?.() ?? null,
      signal,
      fetch: this.deps.fetch,
      logger: this.deps.logger,
    };

    let prepared: PreparedCall;
    try {
      prepared = await tool.prepare(parsed.data, ctx);
    } catch (error) {
      if (!(error instanceof ToolError)) {
        this.deps.logger.error({ err: error, tool: call.toolName }, 'tool preparation failed');
      }
      const message =
        error instanceof ToolError ? error.message : 'The tool could not prepare this action.';
      this.settle(task, call, 'failed', message, `Failed: ${message}`);
      return 'done';
    }

    if (call.status === 'approved' && call.category && call.category !== prepared.category) {
      this.settle(
        task,
        call,
        'denied',
        'The situation changed after the owner approved this action (for example, the file now exists), so it was not carried out. Ask again if it is still needed.',
        `Not done: ${prepared.title} changed after approval`,
      );
      return 'done';
    }

    const decision = evaluate({
      agent: this.deps.agents.policyOf(agent),
      toolName: call.toolName,
      category: prepared.category,
      resources: prepared.resources,
      taint: task.taint,
      runMode: task.runMode,
      grants: this.repo.grants(task.id),
      approvedThisCall: call.status === 'approved',
    });
    const resourceLabels = prepared.resources.map((resource) =>
      resource.kind === 'path'
        ? resource.path
        : resource.kind === 'url'
          ? resource.url
          : resource.scope,
    );
    this.repo.updateToolCall(call.id, {
      category: prepared.category,
      resources: resourceLabels,
      purpose,
      decision: decision.decision,
      decisionReason: decision.reason,
    });
    const verdict =
      decision.decision === 'allow'
        ? 'Allowed'
        : decision.decision === 'ask'
          ? 'Needs approval'
          : 'Blocked';
    this.deps.tasks.event(task.id, 'permission', `${verdict}: ${prepared.title}`, {
      toolCallId: call.id,
      title: prepared.title,
      decision: decision.decision,
      code: decision.code,
      reason: decision.reason,
      category: prepared.category,
      risk: decision.risk,
      source: decision.source,
    });
    this.deps.audit.record(
      `agent:${agent.id}`,
      'permission.decision',
      { type: 'task', id: task.id },
      {
        tool: call.toolName,
        category: prepared.category,
        decision: decision.decision,
        code: decision.code,
        resources: resourceLabels,
      },
    );

    if (decision.decision === 'deny') {
      this.settle(task, call, 'denied', decision.reason, `Blocked: ${prepared.title}`);
      return 'done';
    }
    if (decision.decision === 'ask') {
      this.repo.updateToolCall(call.id, { status: 'awaiting_approval' });
      const approval = this.deps.approvals.request({
        taskId: task.id,
        agentId: agent.id,
        toolCallId: call.id,
        toolName: call.toolName,
        argumentsJson: call.argumentsJson,
        purpose,
        prepared,
        decision,
      });
      this.deps.tasks.event(
        task.id,
        'approval_requested',
        `Asked you to approve: ${prepared.title}`,
        {
          approvalId: approval.id,
          toolCallId: call.id,
        },
      );
      return 'waiting';
    }

    this.repo.updateToolCall(call.id, { status: 'running' });
    this.repo.setPhase(task.id, phaseFor(prepared.category));
    this.deps.tasks.event(task.id, 'tool_call', prepared.title, {
      toolCallId: call.id,
      tool: call.toolName,
      category: prepared.category,
    });
    this.deps.tasks.publish(task.id);

    let outcome: ToolOutcome;
    try {
      outcome = await withTimeout(prepared.execute(), this.deps.toolTimeoutMs ?? 60_000);
    } catch (error) {
      this.repo.setPhase(task.id, null);
      if (signal.aborted) {
        // Leave the outcome unknown: a resumed task tells the model it was interrupted.
        this.repo.updateToolCall(call.id, { status: 'interrupted', finished: true });
        return 'stopped';
      }
      if (!(error instanceof ToolError)) {
        this.deps.logger.error({ err: error, tool: call.toolName }, 'tool execution failed');
      }
      const message =
        error instanceof ToolError ? error.message : 'The action failed unexpectedly.';
      this.settle(task, call, 'failed', message, `Failed: ${prepared.title}. ${message}`);
      return 'done';
    }

    const source = outcome.source?.url ?? resourceLabels[0] ?? call.toolName;
    const content = truncate(
      outcome.untrusted ? wrapUntrusted(outcome.content, source) : outcome.content,
      MAX_TOOL_RESULT_CHARS,
    );
    this.repo.updateToolCall(call.id, {
      status: 'succeeded',
      result: content,
      meta: {
        ...(outcome.source ? { source: outcome.source } : {}),
        ...(outcome.file ? { file: outcome.file } : {}),
      },
      finished: true,
    });
    if (outcome.untrusted || outcome.privateData) {
      this.repo.markTaint(task.id, {
        untrusted: outcome.untrusted === true,
        private: outcome.privateData === true,
      });
    }
    this.repo.appendMessage(task.id, { role: 'tool', toolCallId: call.callId, content });
    this.deps.tasks.event(task.id, 'tool_result', `Done: ${prepared.title}`, {
      toolCallId: call.id,
      status: 'succeeded',
      chars: outcome.content.length,
      untrusted: outcome.untrusted === true,
    });
    this.repo.setPhase(task.id, null);
    return 'done';
  }

  // ── Endings ────────────────────────────────────────────────────────────

  private complete(task: TaskRecord, summary: string): RunOutcome {
    const sources = new Map<string, TaskSource>();
    const files = new Set<string>();
    for (const call of this.repo.toolCalls(task.id)) {
      if (call.status !== 'succeeded') {
        continue;
      }
      const source = call.meta?.source as TaskSource | undefined;
      if (source?.url) {
        sources.set(source.url, source);
      }
      if (typeof call.meta?.file === 'string') {
        files.add(call.meta.file);
      }
    }
    this.deps.tasks.transition(task.id, 'completed', {
      result: { summary, sources: [...sources.values()], files: [...files] },
    });
    this.repo.releaseLease(task.id);
    this.deps.tasks.event(task.id, 'status', 'Completed', { status: 'completed' });
    this.deps.audit.record('system', 'task.completed', { type: 'task', id: task.id });
    return 'completed';
  }

  private fail(task: TaskRecord, code: string, message: string): RunOutcome {
    const calls = this.repo.toolCalls(task.id);
    const done = calls.filter((call) => call.status === 'succeeded').length;
    const unfinished =
      calls.length === 0
        ? 'The task stopped before the agent took any action.'
        : `The task stopped before finishing. ${done} of ${calls.length} requested actions were carried out.`;
    const current = this.repo.get(task.id);
    if (current && (current.status === 'running' || current.status === 'waiting_approval')) {
      this.deps.tasks.transition(task.id, 'failed', { error: { code, message, unfinished } });
      this.deps.tasks.event(task.id, 'status', `Failed: ${message}`, { status: 'failed', code });
      this.deps.audit.record('system', 'task.failed', { type: 'task', id: task.id }, { code });
    }
    this.repo.releaseLease(task.id);
    return 'failed';
  }

  /** A user cancel ends the task; a shutdown leaves it `running` for recovery on the next start. */
  private stopped(task: TaskRecord, signal: AbortSignal): RunOutcome {
    if (isShutdown(signal) && !task.cancelRequested) {
      return 'interrupted';
    }
    const current = this.repo.get(task.id);
    if (current && !isTerminal(current.status)) {
      this.deps.tasks.transition(task.id, 'cancelled', {
        error: {
          code: 'cancelled',
          message: 'You stopped the task.',
          unfinished: 'The task was stopped before it finished.',
        },
      });
      this.deps.approvals.cancelPendingForTask(task.id);
      this.deps.tasks.event(task.id, 'status', 'Cancelled', { status: 'cancelled' });
    }
    this.repo.releaseLease(task.id);
    return 'cancelled';
  }
}
