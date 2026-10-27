import type { ConversationDetailDto, ServerEvent } from '@clockwork/shared';
import { topics } from '@clockwork/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Check, PanelRightOpen, Pencil, Trash2, X } from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { errorMessage } from '../../api/client.ts';
import { useServerEvents } from '../../api/events.ts';
import {
  keys,
  useCancelMessage,
  useConversation,
  useCreateConversation,
  useDeleteConversation,
  useModels,
  useProjects,
  useProviders,
  useRegenerate,
  useSendMessage,
  useSettings,
  useUpdateConversation,
} from '../../api/queries.ts';
import { IconButton } from '../../components/Button.tsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { SelectInput } from '../../components/Field.tsx';
import { Notice } from '../../components/Notice.tsx';
import { RouteLine } from '../../components/Signage.tsx';
import { Spinner } from '../../components/Spinner.tsx';
import { lineColourFor } from '../../lib/line-colours.ts';
import { applyDelta, upsertMessage } from '../../lib/messages.ts';
import { ActivityPanel } from '../activity/ActivityPanel.tsx';
import styles from './ChatPage.module.css';
import { Composer } from './Composer.tsx';
import { MessageView } from './MessageView.tsx';
import { ModelPicker, type ModelRef } from './ModelPicker.tsx';
import { SetupPrompt } from './SetupPrompt.tsx';

const PANEL_KEY = 'clockwork.activityPanelHidden';

function readPanelHidden(): boolean {
  try {
    return window.localStorage.getItem(PANEL_KEY) === '1';
  } catch {
    return false;
  }
}

function TitleEditor({
  title,
  onSave,
  onCancel,
}: {
  title: string;
  onSave: (title: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(title);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = value.trim();
    if (trimmed.length > 0) {
      onSave(trimmed);
    }
  };
  return (
    <form className={styles.titleForm} onSubmit={submit}>
      <label htmlFor="conversation-title" className="visually-hidden">
        Conversation title
      </label>
      <input
        id="conversation-title"
        className={styles.titleInput}
        value={value}
        maxLength={200}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            onCancel();
          }
        }}
        // biome-ignore lint/a11y/noAutofocus: the field appears only after the user asked to rename.
        autoFocus
      />
      <IconButton type="submit" label="Save title" icon={<Check aria-hidden="true" />} size="sm" />
      <IconButton
        label="Cancel renaming"
        icon={<X aria-hidden="true" />}
        size="sm"
        onClick={onCancel}
      />
    </form>
  );
}

export function ChatPage() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const client = useQueryClient();
  const { data: settings } = useSettings();
  const providersQuery = useProviders();
  const providers = providersQuery.data ?? [];
  const { data: models = [] } = useModels();
  const conversationQuery = useConversation(conversationId);
  const conversation = conversationQuery.data;
  const density = settings?.density ?? 'balanced';
  const { data: projects = [] } = useProjects();
  const [params] = useSearchParams();
  // A new conversation started from a project page belongs to that project.
  const startProjectId = conversationId
    ? null
    : (projects.find((project) => project.id === params.get('project'))?.id ?? null);

  const createConversation = useCreateConversation();
  const sendMessage = useSendMessage();
  const cancelMessage = useCancelMessage();
  const regenerate = useRegenerate();
  const updateConversation = useUpdateConversation();
  const deleteConversation = useDeleteConversation();

  const [error, setError] = useState<string | null>(null);
  const [draftModel, setDraftModel] = useState<ModelRef | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [panelHidden, setPanelHidden] = useState(readPanelHidden);

  useEffect(() => {
    void conversationId;
    setDraftModel(null);
    setError(null);
    setRenaming(false);
  }, [conversationId]);

  const togglePanel = (hidden: boolean) => {
    setPanelHidden(hidden);
    try {
      window.localStorage.setItem(PANEL_KEY, hidden ? '1' : '0');
    } catch {
      // Not persisted; the choice still applies now.
    }
  };

  const onEvent = useCallback(
    (event: ServerEvent) => {
      if (!conversationId) {
        return;
      }
      const key = keys.conversation(conversationId);
      switch (event.type) {
        case 'message.created':
        case 'message.updated':
          client.setQueryData<ConversationDetailDto>(key, (current) =>
            current ? upsertMessage(current, event.message) : current,
          );
          if (event.type === 'message.updated' && event.message.role === 'assistant') {
            const status = event.message.status;
            setAnnouncement(
              status === 'complete'
                ? 'Reply finished.'
                : status === 'failed'
                  ? `Reply failed: ${event.message.error?.message ?? 'unknown error'}`
                  : status === 'cancelled'
                    ? 'Reply stopped.'
                    : '',
            );
          }
          break;
        case 'message.delta': {
          let resync = false;
          client.setQueryData<ConversationDetailDto>(key, (current) => {
            if (!current) {
              return current;
            }
            const result = applyDelta(current, event.messageId, event.offset, event.text);
            resync = result.outcome === 'gap' || result.outcome === 'unknown_message';
            return result.conversation;
          });
          if (resync) {
            void client.invalidateQueries({ queryKey: key });
          }
          break;
        }
        case 'conversation.updated':
          client.setQueryData<ConversationDetailDto>(key, (current) =>
            current ? { ...current, ...event.conversation } : current,
          );
          break;
        case 'resync':
          void client.invalidateQueries({ queryKey: key });
          break;
        default:
          break;
      }
    },
    [client, conversationId],
  );
  useServerEvents(conversationId ? [topics.conversation(conversationId)] : [], onEvent, {
    catchUp: true,
  });

  // Keep the newest message in view while the user is reading at the bottom.
  const scroller = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const lastMessage = conversation?.messages.at(-1);
  useLayoutEffect(() => {
    void lastMessage?.content;
    void lastMessage?.id;
    const element = scroller.current;
    if (element && nearBottom.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [lastMessage?.content, lastMessage?.id]);

  const defaultRef: ModelRef | null =
    settings?.defaultProviderId && settings.defaultModelId
      ? { providerId: settings.defaultProviderId, modelId: settings.defaultModelId }
      : null;
  const selected: ModelRef | null = conversation
    ? conversation.providerId && conversation.modelId
      ? { providerId: conversation.providerId, modelId: conversation.modelId }
      : defaultRef
    : (draftModel ?? defaultRef);
  const selectedModel = selected
    ? models.find(
        (model) => model.providerId === selected.providerId && model.id === selected.modelId,
      )
    : undefined;
  const providerName = (id: string | null | undefined) =>
    providers.find((provider) => provider.id === id)?.name;
  const selectedProvider = providers.find((provider) => provider.id === selected?.providerId);

  const streamingMessage = conversation?.messages.find((message) => message.status === 'streaming');
  const lastAssistant = [...(conversation?.messages ?? [])]
    .reverse()
    .find((message) => message.role === 'assistant');
  const noProviders = providersQuery.isSuccess && providers.length === 0;

  const onModelChange = (ref: ModelRef) => {
    if (conversation) {
      updateConversation.mutate(
        { id: conversation.id, providerId: ref.providerId, modelId: ref.modelId },
        { onError: (failure) => setError(errorMessage(failure)) },
      );
    } else {
      setDraftModel(ref);
    }
  };

  const onSend = async (content: string): Promise<boolean> => {
    setError(null);
    nearBottom.current = true;
    try {
      if (conversationId) {
        await sendMessage.mutateAsync({ conversationId, content });
      } else {
        const created = await createConversation.mutateAsync({
          ...(selected ?? {}),
          ...(startProjectId ? { projectId: startProjectId } : {}),
        });
        await sendMessage.mutateAsync({ conversationId: created.id, content });
        navigate(`/chat/${created.id}`);
      }
      return true;
    } catch (failure) {
      setError(errorMessage(failure));
      return false;
    }
  };

  const onStop = () => {
    if (streamingMessage) {
      cancelMessage.mutate(streamingMessage.id);
    }
  };

  const onRetry = () => {
    if (conversationId) {
      setError(null);
      regenerate.mutate(
        { conversationId },
        { onError: (failure) => setError(errorMessage(failure)) },
      );
    }
  };

  const onDelete = () => {
    if (!conversationId) {
      return;
    }
    deleteConversation.mutate(conversationId, {
      onSuccess: () => navigate('/chat', { replace: true }),
      onError: (failure) => setError(errorMessage(failure)),
    });
  };

  const notFound = conversationQuery.isError && conversationId !== undefined;
  const showPanel = !panelHidden && density !== 'sparse';
  const title = conversation?.title ?? 'New conversation';
  const isRouter = selectedModel?.kind === 'router';

  return (
    <div className={styles.page}>
      <div className={styles.column}>
        <header className={styles.header}>
          {renaming && conversation ? (
            <TitleEditor
              title={conversation.title}
              onCancel={() => setRenaming(false)}
              onSave={(next) =>
                updateConversation.mutate(
                  { id: conversation.id, title: next },
                  {
                    onSuccess: () => setRenaming(false),
                    onError: (failure) => setError(errorMessage(failure)),
                  },
                )
              }
            />
          ) : (
            <h1 className={styles.title}>{title}</h1>
          )}
          <div className={styles.headerActions}>
            {conversation && !renaming && projects.length > 0 ? (
              <SelectInput
                aria-label="Project"
                className={styles.projectSelect}
                value={conversation.projectId ?? ''}
                disabled={updateConversation.isPending}
                onChange={(event) =>
                  updateConversation.mutate(
                    { id: conversation.id, projectId: event.target.value || null },
                    { onError: (failure) => setError(errorMessage(failure)) },
                  )
                }
              >
                <option value="">No project</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </SelectInput>
            ) : null}
            {!conversation && startProjectId ? (
              <span className={styles.projectNote}>
                In {projects.find((project) => project.id === startProjectId)?.name}
              </span>
            ) : null}
            {conversation && !renaming ? (
              <>
                <IconButton
                  label="Rename conversation"
                  icon={<Pencil aria-hidden="true" />}
                  onClick={() => setRenaming(true)}
                />
                <ConfirmDialog
                  trigger={
                    <IconButton label="Delete conversation" icon={<Trash2 aria-hidden="true" />} />
                  }
                  title="Delete this conversation?"
                  description="Its messages are removed from this computer. Usage records are kept so your totals stay accurate."
                  confirmLabel="Delete conversation"
                  onConfirm={onDelete}
                  busy={deleteConversation.isPending}
                />
              </>
            ) : null}
            {panelHidden && density !== 'sparse' ? (
              <IconButton
                label="Show running now"
                icon={<PanelRightOpen aria-hidden="true" />}
                onClick={() => togglePanel(false)}
              />
            ) : null}
          </div>
        </header>

        <div
          ref={scroller}
          className={styles.thread}
          data-scroll-region=""
          onScroll={(event) => {
            const element = event.currentTarget;
            nearBottom.current =
              element.scrollHeight - element.scrollTop - element.clientHeight < 120;
          }}
        >
          <div className={styles.threadInner}>
            {noProviders ? (
              <SetupPrompt />
            ) : notFound ? (
              <Notice tone="fail" title="This conversation could not be opened">
                It may have been deleted. Start a new conversation from the rail.
              </Notice>
            ) : conversationId && conversationQuery.isPending ? (
              <p className={styles.loading}>
                <Spinner size={16} /> Loading conversation…
              </p>
            ) : (conversation?.messages.length ?? 0) === 0 ? (
              <div className={styles.start}>
                <p className={styles.startText}>
                  {selected
                    ? 'Messages in this conversation will travel this route:'
                    : 'Choose a model below to start.'}
                </p>
                {selected ? (
                  <RouteLine
                    label={`Planned route: Clockwork to ${selectedProvider?.name ?? 'the provider'} to ${selected.modelId}`}
                    stops={[
                      { label: 'Clockwork' },
                      ...(selectedProvider
                        ? [
                            {
                              label: selectedProvider.name,
                              colour: lineColourFor(selectedProvider.id),
                            },
                          ]
                        : []),
                      // Which upstream answers is unknown until the reply arrives, so this stop is pending.
                      { label: selected.modelId, code: true, state: 'pending' as const },
                    ]}
                  />
                ) : null}
              </div>
            ) : (
              <ol className={styles.messages} aria-label="Messages">
                {conversation?.messages.map((message) => (
                  <li key={message.id}>
                    <MessageView
                      message={message}
                      providerName={providerName(message.providerId)}
                      density={density}
                      canRetry={
                        message.id === lastAssistant?.id &&
                        message.status !== 'streaming' &&
                        !streamingMessage
                      }
                      onRetry={onRetry}
                      retrying={regenerate.isPending}
                    />
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>

        <div className={styles.composerWrap}>
          {error ? (
            <Notice tone="fail" title="That did not work">
              {error}
            </Notice>
          ) : null}
          {!noProviders ? (
            <Composer
              onSend={onSend}
              onStop={onStop}
              generating={Boolean(streamingMessage)}
              sending={sendMessage.isPending || createConversation.isPending}
              disabled={!selected || notFound}
              disabledReason={
                models.length === 0
                  ? 'No models listed yet — refresh them in Settings → Providers'
                  : !selected
                    ? 'Choose a model to start'
                    : undefined
              }
              autoFocus={!conversationId}
              picker={
                <ModelPicker
                  value={selected}
                  onChange={onModelChange}
                  models={models}
                  providers={providers}
                  disabled={Boolean(streamingMessage)}
                />
              }
              footnote={
                isRouter
                  ? `${selectedProvider?.name ?? 'The gateway'} chooses the upstream model for each request, so this conversation may reach any provider enabled there. Each reply shows where it went.`
                  : undefined
              }
            />
          ) : null}
          {streamingMessage ? (
            <p className={styles.streamingNote}>
              <Spinner size={12} /> Generating on this computer’s server — you can leave this page;
              the reply is saved.
            </p>
          ) : null}
        </div>
        <div className="visually-hidden" aria-live="polite">
          {announcement}
        </div>
      </div>

      {showPanel ? (
        <div className={styles.panel}>
          <ActivityPanel onHide={() => togglePanel(true)} />
        </div>
      ) : null}
    </div>
  );
}
