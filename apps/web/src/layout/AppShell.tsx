import type { ApprovalDto, ConversationDto, ServerEvent, TaskDto } from '@clockwork/shared';
import { topics } from '@clockwork/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Menu, Plus, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { Suspense, useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { useServerEvents } from '../api/events.ts';
import { keys, storeApproval, storeTask, useSettings } from '../api/queries.ts';
import { notify, taskEnding } from '../lib/notifications.ts';
import { usePreferenceSync } from '../lib/preferences.ts';
import styles from './AppShell.module.css';
import { PageLoading } from './PageLoading.tsx';
import { Rail, Wordmark } from './Rail.tsx';

function sortConversations(list: ConversationDto[]): ConversationDto[] {
  return list
    .slice()
    .sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt));
}

/**
 * Keeps shared caches current from the global event topic, and, if the owner
 * turned them on, raises desktop notifications for approvals and task endings.
 */
function useGlobalLiveUpdates(notifications: boolean): void {
  const client = useQueryClient();
  const navigate = useNavigate();
  useServerEvents([topics.global], (event: ServerEvent) => {
    if (notifications) {
      if (event.type === 'task.updated') {
        const before = client
          .getQueryData<TaskDto[]>(keys.tasks)
          ?.find((task) => task.id === event.task.id)?.status;
        const ending = taskEnding(before, event.task.status);
        if (ending) {
          notify(
            ending === 'completed' ? 'Task completed' : 'Task failed',
            `${event.task.agentName}: ${event.task.title}`,
            `/tasks/${event.task.id}`,
            navigate,
          );
        }
      } else if (event.type === 'approval.updated' && event.approval.status === 'pending') {
        const known = client
          .getQueryData<ApprovalDto[]>(keys.approvals('pending'))
          ?.some((approval) => approval.id === event.approval.id);
        if (!known) {
          notify(
            'Approval needed',
            `${event.approval.agentName}: ${event.approval.title}`,
            '/approvals',
            navigate,
          );
        }
      }
    }
    switch (event.type) {
      case 'conversation.updated':
        client.setQueryData<ConversationDto[]>(keys.conversations, (list) => {
          if (!list) {
            return list;
          }
          const others = list.filter((item) => item.id !== event.conversation.id);
          return sortConversations([event.conversation, ...others]);
        });
        break;
      case 'conversation.deleted':
        client.setQueryData<ConversationDto[]>(keys.conversations, (list) =>
          list?.filter((item) => item.id !== event.conversationId),
        );
        break;
      case 'task.updated':
        storeTask(client, event.task);
        if (event.task.status !== 'running' && event.task.status !== 'queued') {
          // Usage totals change when a run ends.
          void client.invalidateQueries({ queryKey: ['usage'] });
        }
        break;
      case 'approval.updated':
        storeApproval(client, event.approval);
        break;
      case 'memory.updated':
      case 'memory.deleted':
        void client.invalidateQueries({ queryKey: ['memories'] });
        break;
      case 'schedule.updated':
      case 'schedule.deleted':
        void client.invalidateQueries({ queryKey: keys.schedules });
        break;
      case 'resync':
        void client.invalidateQueries();
        break;
      default:
        break;
    }
  });
}

export function AppShell() {
  const { data: settings } = useSettings();
  usePreferenceSync(settings);
  useGlobalLiveUpdates(settings?.notifications ?? false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    // Close the mobile drawer after navigating.
    void location.pathname;
    setDrawerOpen(false);
  }, [location.pathname]);

  return (
    <div className={styles.shell}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className={styles.rail}>
        <Rail />
      </div>

      <header className={styles.mobileBar}>
        <Dialog.Root open={drawerOpen} onOpenChange={setDrawerOpen}>
          <Dialog.Trigger asChild>
            <button type="button" className={styles.mobileButton} aria-label="Open navigation">
              <Menu aria-hidden="true" />
            </button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className={styles.drawerOverlay} />
            <Dialog.Content className={styles.drawer} aria-describedby={undefined}>
              <Dialog.Title className="visually-hidden">Navigation</Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" className={styles.drawerClose} aria-label="Close navigation">
                  <X aria-hidden="true" />
                </button>
              </Dialog.Close>
              <Rail />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <Wordmark />
        <Link to="/chat" className={styles.mobileButton} aria-label="New conversation">
          <Plus aria-hidden="true" />
        </Link>
      </header>

      <main id="main" className={styles.main} tabIndex={-1} data-scroll-region="">
        <Suspense fallback={<PageLoading />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
