import type {
  AddWorkspaceInput,
  AgentDetailDto,
  AgentDto,
  ApprovalChoice,
  ApprovalDto,
  AppSettingsDto,
  BackupDto,
  ConnectionCheckDto,
  ConversationDetailDto,
  ConversationDto,
  CreateAgentInput,
  CreateAgentRuleInput,
  CreateMemoryInput,
  CreateProjectInput,
  CreateProviderInput,
  CreateScheduleInput,
  CreateTaskInput,
  MemoryDto,
  MemoryScope,
  MemoryStatus,
  MessageDto,
  ModelDto,
  ProjectDto,
  ProviderDto,
  ProviderKind,
  ScheduleDto,
  SearchCheckDto,
  SearchSettingsDto,
  SendMessageResultDto,
  SystemStatusDto,
  TaskDetailDto,
  TaskDto,
  ToolInfoDto,
  UpdateAgentInput,
  UpdateMemoryInput,
  UpdateProjectInput,
  UpdateProviderInput,
  UpdateScheduleInput,
  UpdateSearchInput,
  UpdateSettingsInput,
  UsageSummaryDto,
  WorkerStatusDto,
  WorkspaceDto,
} from '@clockwork/shared';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client.ts';

export const keys = {
  settings: ['settings'] as const,
  system: ['system'] as const,
  providers: ['providers'] as const,
  providerKinds: ['provider-kinds'] as const,
  models: ['models'] as const,
  providerModels: (id: string) => ['providers', id, 'models'] as const,
  conversations: ['conversations'] as const,
  conversation: (id: string) => ['conversation', id] as const,
  usage: (days: number) => ['usage', days] as const,
  tools: ['tools'] as const,
  agents: ['agents'] as const,
  agent: (id: string) => ['agent', id] as const,
  projects: ['projects'] as const,
  tasks: ['tasks'] as const,
  task: (id: string) => ['task', id] as const,
  approvals: (status: 'pending' | 'all') => ['approvals', status] as const,
  worker: ['worker'] as const,
  memories: (filter: MemoryFilter) => ['memories', filter] as const,
  schedules: ['schedules'] as const,
  search: ['search'] as const,
  backups: ['backups'] as const,
};

export interface MemoryFilter {
  status?: MemoryStatus | 'all';
  scope?: MemoryScope;
  scopeId?: string;
  q?: string;
}

export function useSettings() {
  return useQuery({
    queryKey: keys.settings,
    queryFn: () => api.get<AppSettingsDto>('/api/settings'),
  });
}

export function useUpdateSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateSettingsInput) => api.patch<AppSettingsDto>('/api/settings', input),
    onMutate: async (input) => {
      await client.cancelQueries({ queryKey: keys.settings });
      const previous = client.getQueryData<AppSettingsDto>(keys.settings);
      if (previous) {
        client.setQueryData<AppSettingsDto>(keys.settings, {
          ...previous,
          ...stripUndefined(input),
        });
      }
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) {
        client.setQueryData(keys.settings, context.previous);
      }
    },
    onSuccess: (settings) => client.setQueryData(keys.settings, settings),
  });
}

function stripUndefined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as Partial<T>;
}

export function useSystemStatus() {
  return useQuery({
    queryKey: keys.system,
    queryFn: () => api.get<SystemStatusDto>('/api/system/status'),
  });
}

export function useProviders() {
  return useQuery({
    queryKey: keys.providers,
    queryFn: () => api.get<ProviderDto[]>('/api/providers'),
  });
}

export function useProviderKinds() {
  return useQuery({
    queryKey: keys.providerKinds,
    queryFn: () =>
      api.get<{ kind: ProviderKind; name: string; baseUrl: string }[]>('/api/providers/kinds'),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function useModels() {
  return useQuery({ queryKey: keys.models, queryFn: () => api.get<ModelDto[]>('/api/models') });
}

export function useProviderModels(providerId: string | null) {
  return useQuery({
    queryKey: keys.providerModels(providerId ?? 'none'),
    queryFn: () => api.get<ModelDto[]>(`/api/providers/${providerId}/models`),
    enabled: providerId !== null,
  });
}

function invalidateProviders(client: QueryClient) {
  void client.invalidateQueries({ queryKey: keys.providers });
  void client.invalidateQueries({ queryKey: keys.models });
  void client.invalidateQueries({ queryKey: keys.settings });
}

export function useCreateProvider() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateProviderInput) => api.post<ProviderDto>('/api/providers', input),
    onSuccess: () => invalidateProviders(client),
  });
}

export function useUpdateProvider() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateProviderInput }) =>
      api.patch<ProviderDto>(`/api/providers/${id}`, input),
    onSuccess: () => invalidateProviders(client),
  });
}

export function useDeleteProvider() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/api/providers/${id}`),
    onSuccess: () => invalidateProviders(client),
  });
}

export function useTestProvider() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<ConnectionCheckDto>(`/api/providers/${id}/test`),
    onSettled: () => void client.invalidateQueries({ queryKey: keys.providers }),
  });
}

export function useRefreshModels() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<ModelDto[]>(`/api/providers/${id}/models/refresh`),
    onSettled: (_data, _error, id) => {
      void client.invalidateQueries({ queryKey: keys.providers });
      void client.invalidateQueries({ queryKey: keys.models });
      void client.invalidateQueries({ queryKey: keys.providerModels(id) });
    },
  });
}

export function useConversations() {
  return useQuery({
    queryKey: keys.conversations,
    queryFn: () => api.get<ConversationDto[]>('/api/conversations'),
  });
}

export function useConversation(id: string | undefined) {
  return useQuery({
    queryKey: keys.conversation(id ?? 'none'),
    queryFn: () => api.get<ConversationDetailDto>(`/api/conversations/${id}`),
    enabled: id !== undefined,
  });
}

export function useCreateConversation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { providerId?: string; modelId?: string; projectId?: string | null }) =>
      api.post<ConversationDto>('/api/conversations', input),
    onSuccess: (conversation) => {
      client.setQueryData<ConversationDetailDto>(keys.conversation(conversation.id), {
        ...conversation,
        messages: [],
      });
      void client.invalidateQueries({ queryKey: keys.conversations });
    },
  });
}

export function useUpdateConversation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...input
    }: {
      id: string;
      title?: string;
      providerId?: string;
      modelId?: string;
      projectId?: string | null;
    }) => api.patch<ConversationDto>(`/api/conversations/${id}`, input),
    onSuccess: (conversation) => {
      client.setQueryData<ConversationDetailDto>(keys.conversation(conversation.id), (current) =>
        current ? { ...current, ...conversation } : current,
      );
      void client.invalidateQueries({ queryKey: keys.conversations });
    },
  });
}

export function useDeleteConversation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/api/conversations/${id}`),
    onSuccess: (_data, id) => {
      client.removeQueries({ queryKey: keys.conversation(id) });
      client.setQueryData<ConversationDto[]>(keys.conversations, (list) =>
        list?.filter((item) => item.id !== id),
      );
    },
  });
}

export function useSendMessage() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      conversationId,
      content,
      providerId,
      modelId,
    }: {
      conversationId: string;
      content: string;
      providerId?: string;
      modelId?: string;
    }) =>
      api.post<SendMessageResultDto>(`/api/conversations/${conversationId}/messages`, {
        content,
        ...(providerId ? { providerId } : {}),
        ...(modelId ? { modelId } : {}),
      }),
    onSuccess: (result) => {
      client.setQueryData<ConversationDetailDto>(
        keys.conversation(result.conversation.id),
        (current) => {
          const base: ConversationDetailDto = current ?? { ...result.conversation, messages: [] };
          const known = new Set(base.messages.map((message) => message.id));
          const additions = [result.userMessage, result.assistantMessage].filter(
            (message) => !known.has(message.id),
          );
          return { ...base, ...result.conversation, messages: [...base.messages, ...additions] };
        },
      );
      void client.invalidateQueries({ queryKey: keys.conversations });
    },
  });
}

export function useCancelMessage() {
  return useMutation({
    mutationFn: (messageId: string) =>
      api.post<{ cancelled: boolean }>(`/api/messages/${messageId}/cancel`),
  });
}

export function useRegenerate() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      conversationId,
      modelId,
      providerId,
    }: {
      conversationId: string;
      providerId?: string;
      modelId?: string;
    }) =>
      api.post<MessageDto>(`/api/conversations/${conversationId}/regenerate`, {
        ...(providerId ? { providerId } : {}),
        ...(modelId ? { modelId } : {}),
      }),
    onSuccess: (message) => {
      client.setQueryData<ConversationDetailDto>(
        keys.conversation(message.conversationId),
        (current) => {
          if (!current) {
            return current;
          }
          const withoutLastReply =
            current.messages.at(-1)?.role === 'assistant'
              ? current.messages.slice(0, -1)
              : current.messages;
          return { ...current, messages: [...withoutLastReply, message] };
        },
      );
    },
  });
}

export function useUsageSummary(days: number) {
  return useQuery({
    queryKey: keys.usage(days),
    queryFn: () => api.get<UsageSummaryDto>(`/api/usage/summary?days=${days}`),
  });
}

// ── Agents ───────────────────────────────────────────────────────────────

export function useTools() {
  return useQuery({
    queryKey: keys.tools,
    queryFn: () => api.get<ToolInfoDto[]>('/api/tools'),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function useAgents() {
  return useQuery({ queryKey: keys.agents, queryFn: () => api.get<AgentDto[]>('/api/agents') });
}

export function useAgent(id: string | undefined) {
  return useQuery({
    queryKey: keys.agent(id ?? 'none'),
    queryFn: () => api.get<AgentDetailDto>(`/api/agents/${id}`),
    enabled: id !== undefined,
  });
}

function storeAgent(client: QueryClient, agent: AgentDetailDto): void {
  client.setQueryData(keys.agent(agent.id), agent);
  void client.invalidateQueries({ queryKey: keys.agents });
}

export function useCreateAgent() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateAgentInput) => api.post<AgentDetailDto>('/api/agents', input),
    onSuccess: (agent) => storeAgent(client, agent),
  });
}

export function useUpdateAgent() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateAgentInput }) =>
      api.patch<AgentDetailDto>(`/api/agents/${id}`, input),
    onSuccess: (agent) => storeAgent(client, agent),
  });
}

export function useDuplicateAgent() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<AgentDetailDto>(`/api/agents/${id}/duplicate`),
    onSuccess: (agent) => storeAgent(client, agent),
  });
}

export function useDeleteAgent() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/api/agents/${id}`),
    onSuccess: (_data, id) => {
      client.removeQueries({ queryKey: keys.agent(id) });
      void client.invalidateQueries({ queryKey: keys.agents });
      // The agent's schedules are deleted with it.
      invalidateSchedules(client);
    },
  });
}

export function useAddAgentRule() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ agentId, input }: { agentId: string; input: CreateAgentRuleInput }) =>
      api.post<AgentDetailDto>(`/api/agents/${agentId}/rules`, input),
    onSuccess: (agent) => storeAgent(client, agent),
  });
}

export function useRemoveAgentRule() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ agentId, ruleId }: { agentId: string; ruleId: string }) =>
      api.delete(`/api/agents/${agentId}/rules/${ruleId}`),
    onSuccess: (_data, { agentId }) => {
      void client.invalidateQueries({ queryKey: keys.agent(agentId) });
      void client.invalidateQueries({ queryKey: keys.agents });
    },
  });
}

// ── Projects ─────────────────────────────────────────────────────────────

export function useProjects() {
  return useQuery({
    queryKey: keys.projects,
    queryFn: () => api.get<ProjectDto[]>('/api/projects'),
  });
}

function invalidateProjects(client: QueryClient) {
  void client.invalidateQueries({ queryKey: keys.projects });
}

export function useCreateProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateProjectInput) => api.post<ProjectDto>('/api/projects', input),
    onSuccess: () => invalidateProjects(client),
  });
}

export function useUpdateProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateProjectInput }) =>
      api.patch<ProjectDto>(`/api/projects/${id}`, input),
    onSuccess: () => invalidateProjects(client),
  });
}

export function useDeleteProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/api/projects/${id}`),
    onSuccess: () => {
      invalidateProjects(client);
      // The project's schedules are deleted with it.
      invalidateSchedules(client);
    },
  });
}

export function useAddWorkspace() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ projectId, input }: { projectId: string; input: AddWorkspaceInput }) =>
      api.post<WorkspaceDto>(`/api/projects/${projectId}/workspaces`, input),
    onSuccess: () => invalidateProjects(client),
  });
}

export function useUpdateWorkspace() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      projectId,
      workspaceId,
      input,
    }: {
      projectId: string;
      workspaceId: string;
      input: { access?: WorkspaceDto['access']; trust?: WorkspaceDto['trust'] };
    }) => api.patch<WorkspaceDto>(`/api/projects/${projectId}/workspaces/${workspaceId}`, input),
    onSuccess: () => invalidateProjects(client),
  });
}

export function useRemoveWorkspace() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ projectId, workspaceId }: { projectId: string; workspaceId: string }) =>
      api.delete(`/api/projects/${projectId}/workspaces/${workspaceId}`),
    onSuccess: () => invalidateProjects(client),
  });
}

// ── Tasks and approvals ──────────────────────────────────────────────────

/** The most recent tasks. Kept current by `task.updated` events (see AppShell). */
export function useTasks() {
  return useQuery({
    queryKey: keys.tasks,
    queryFn: () => api.get<TaskDto[]>('/api/tasks?limit=200'),
  });
}

export function useTask(id: string | undefined) {
  return useQuery({
    queryKey: keys.task(id ?? 'none'),
    queryFn: () => api.get<TaskDetailDto>(`/api/tasks/${id}`),
    enabled: id !== undefined,
  });
}

/** Puts a task's latest state into the list and detail caches. */
export function storeTask(client: QueryClient, task: TaskDto): void {
  client.setQueryData<TaskDto[]>(keys.tasks, (list) => {
    if (!list) {
      return list;
    }
    const others = list.filter((item) => item.id !== task.id);
    return [task, ...others].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  });
  client.setQueryData<TaskDetailDto>(keys.task(task.id), (current) =>
    current ? { ...current, ...task } : current,
  );
}

export function useCreateTask() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTaskInput) => api.post<TaskDto>('/api/tasks', input),
    onSuccess: (task) => storeTask(client, task),
  });
}

export function useCancelTask() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<TaskDto>(`/api/tasks/${id}/cancel`),
    onSuccess: (task) => {
      storeTask(client, task);
      void client.invalidateQueries({ queryKey: ['approvals'] });
    },
  });
}

export function useRetryTask() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<TaskDto>(`/api/tasks/${id}/retry`),
    onSuccess: (task) => {
      storeTask(client, task);
      void client.invalidateQueries({ queryKey: keys.task(task.id) });
    },
  });
}

export function useApprovals(status: 'pending' | 'all') {
  return useQuery({
    queryKey: keys.approvals(status),
    queryFn: () => api.get<ApprovalDto[]>(`/api/approvals?status=${status}&limit=100`),
  });
}

/** Keeps the pending list exact and marks the history stale when an approval changes. */
export function storeApproval(client: QueryClient, approval: ApprovalDto): void {
  client.setQueryData<ApprovalDto[]>(keys.approvals('pending'), (list) => {
    if (!list) {
      return list;
    }
    const others = list.filter((item) => item.id !== approval.id);
    return approval.status === 'pending' ? [approval, ...others] : others;
  });
  void client.invalidateQueries({ queryKey: keys.approvals('all') });
}

export function useDecideApproval() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, choice, note }: { id: string; choice: ApprovalChoice; note?: string }) =>
      api.post<ApprovalDto>(`/api/approvals/${id}/decision`, {
        choice,
        ...(note?.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: (approval) => {
      storeApproval(client, approval);
      void client.invalidateQueries({ queryKey: keys.task(approval.taskId) });
    },
  });
}

// ── Memory ───────────────────────────────────────────────────────────────

export function useMemories(filter: MemoryFilter) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filter)) {
    if (value) {
      params.set(key, value);
    }
  }
  return useQuery({
    queryKey: keys.memories(filter),
    queryFn: () => api.get<MemoryDto[]>(`/api/memories?${params.toString()}`),
  });
}

function invalidateMemories(client: QueryClient) {
  void client.invalidateQueries({ queryKey: ['memories'] });
}

export function useCreateMemory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateMemoryInput) => api.post<MemoryDto>('/api/memories', input),
    onSuccess: () => invalidateMemories(client),
  });
}

export function useUpdateMemory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateMemoryInput }) =>
      api.patch<MemoryDto>(`/api/memories/${id}`, input),
    onSuccess: () => invalidateMemories(client),
  });
}

export function useDeleteMemory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/api/memories/${id}`),
    onSuccess: () => invalidateMemories(client),
  });
}

// ── Schedules ────────────────────────────────────────────────────────────

export function useSchedules() {
  return useQuery({
    queryKey: keys.schedules,
    queryFn: () => api.get<ScheduleDto[]>('/api/schedules'),
  });
}

function invalidateSchedules(client: QueryClient) {
  void client.invalidateQueries({ queryKey: keys.schedules });
}

export function useCreateSchedule() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateScheduleInput) => api.post<ScheduleDto>('/api/schedules', input),
    onSuccess: () => invalidateSchedules(client),
  });
}

export function useUpdateSchedule() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateScheduleInput }) =>
      api.patch<ScheduleDto>(`/api/schedules/${id}`, input),
    onSuccess: () => invalidateSchedules(client),
  });
}

export function useDeleteSchedule() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/api/schedules/${id}`),
    onSuccess: () => invalidateSchedules(client),
  });
}

export function useRunSchedule() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.post<{ schedule: ScheduleDto; task: TaskDto }>(`/api/schedules/${id}/run`),
    onSuccess: ({ task }) => {
      storeTask(client, task);
      invalidateSchedules(client);
    },
  });
}

export function useWorkerStatus() {
  return useQuery({
    queryKey: keys.worker,
    queryFn: () => api.get<WorkerStatusDto>('/api/worker'),
  });
}

export function useSetWorkerPaused() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (paused: boolean) =>
      api.post<WorkerStatusDto>(paused ? '/api/worker/pause' : '/api/worker/resume'),
    onSuccess: (status) => client.setQueryData(keys.worker, status),
  });
}

export function useSearchSettings() {
  return useQuery({
    queryKey: keys.search,
    queryFn: () => api.get<SearchSettingsDto>('/api/search'),
  });
}

export function useUpdateSearch() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateSearchInput) => api.put<SearchSettingsDto>('/api/search', input),
    onSuccess: (settings) => client.setQueryData(keys.search, settings),
  });
}

export function useCheckSearch() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<SearchCheckDto>('/api/search/check'),
    onSettled: () => void client.invalidateQueries({ queryKey: keys.search }),
  });
}

export function useBackups() {
  return useQuery({
    queryKey: keys.backups,
    queryFn: () => api.get<BackupDto[]>('/api/system/backups'),
  });
}

export function useCreateBackup() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<BackupDto>('/api/system/backups'),
    onSuccess: () => void client.invalidateQueries({ queryKey: keys.backups }),
  });
}
