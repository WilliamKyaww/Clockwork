import { createBrowserRouter, Navigate } from 'react-router';
import { AgentEditorPage } from './features/agents/AgentEditorPage.tsx';
import { AgentsPage } from './features/agents/AgentsPage.tsx';
import { ApprovalsPage } from './features/approvals/ApprovalsPage.tsx';
import { ChatPage } from './features/chat/ChatPage.tsx';
import { MemoryPage } from './features/memory/MemoryPage.tsx';
import { OverviewPage } from './features/overview/OverviewPage.tsx';
import { ProjectsPage } from './features/projects/ProjectsPage.tsx';
import { SettingsPage } from './features/settings/SettingsPage.tsx';
import { TaskDetailPage } from './features/tasks/TaskDetailPage.tsx';
import { TasksPage } from './features/tasks/TasksPage.tsx';
import { UsagePage } from './features/usage/UsagePage.tsx';
import { AppShell } from './layout/AppShell.tsx';
import { NotFoundPage, RouteErrorPage } from './layout/ErrorPages.tsx';
import { StartRedirect } from './layout/StartRedirect.tsx';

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
