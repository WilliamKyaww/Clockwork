import { type ComponentType, lazy } from 'react';
import { createBrowserRouter, Navigate } from 'react-router';
import { AppShell } from './layout/AppShell.tsx';
import { NotFoundPage, RouteErrorPage } from './layout/ErrorPages.tsx';
import { StartRedirect } from './layout/StartRedirect.tsx';

/**
 * Each screen is its own chunk, loaded when it is first opened, so the first
 * load carries only the shell. The shell's outlet shows a loading state while
 * a chunk arrives.
 */
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(async () => ({ default: (await load())[name] }));
}

const OverviewPage = page(() => import('./features/overview/OverviewPage.tsx'), 'OverviewPage');
const ChatPage = page(() => import('./features/chat/ChatPage.tsx'), 'ChatPage');
const TasksPage = page(() => import('./features/tasks/TasksPage.tsx'), 'TasksPage');
const TaskDetailPage = page(() => import('./features/tasks/TaskDetailPage.tsx'), 'TaskDetailPage');
const ApprovalsPage = page(() => import('./features/approvals/ApprovalsPage.tsx'), 'ApprovalsPage');
const SchedulesPage = page(() => import('./features/schedules/SchedulesPage.tsx'), 'SchedulesPage');
const AgentsPage = page(() => import('./features/agents/AgentsPage.tsx'), 'AgentsPage');
const AgentEditorPage = page(
  () => import('./features/agents/AgentEditorPage.tsx'),
  'AgentEditorPage',
);
const ProjectsPage = page(() => import('./features/projects/ProjectsPage.tsx'), 'ProjectsPage');
const MemoryPage = page(() => import('./features/memory/MemoryPage.tsx'), 'MemoryPage');
const UsagePage = page(() => import('./features/usage/UsagePage.tsx'), 'UsagePage');
const SettingsPage = page(() => import('./features/settings/SettingsPage.tsx'), 'SettingsPage');

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <StartRedirect /> },
      { path: 'overview', element: <OverviewPage /> },
      { path: 'chat', element: <ChatPage /> },
      { path: 'chat/:conversationId', element: <ChatPage /> },
      { path: 'tasks', element: <TasksPage /> },
      { path: 'tasks/:taskId', element: <TaskDetailPage /> },
      { path: 'approvals', element: <ApprovalsPage /> },
      { path: 'schedules', element: <SchedulesPage /> },
      { path: 'agents', element: <AgentsPage /> },
      { path: 'agents/new', element: <AgentEditorPage /> },
      { path: 'agents/:agentId', element: <AgentEditorPage /> },
      { path: 'projects', element: <ProjectsPage /> },
      { path: 'memory', element: <MemoryPage /> },
      { path: 'usage', element: <UsagePage /> },
      { path: 'settings', element: <Navigate to="/settings/providers" replace /> },
      { path: 'settings/:section', element: <SettingsPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
