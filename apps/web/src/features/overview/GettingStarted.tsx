import { useState } from 'react';
import { Link } from 'react-router';
import {
  useAgents,
  useProjects,
  useProviders,
  useSearchSettings,
  useTasks,
} from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { Section } from '../../components/Page.tsx';
import { StationMark } from '../../components/Signage.tsx';
import styles from './GettingStarted.module.css';

const HIDDEN_KEY = 'clockwork.gettingStarted.hidden';

function readHidden(): boolean {
  try {
    return localStorage.getItem(HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
}

interface Step {
  title: string;
  text: string;
  done: boolean;
  optional: boolean;
  to: string;
  action: string;
}

/**
 * The first steps, ticked from what exists, so the list is never out of date.
 * It goes away once the required steps are done, or when the owner hides it.
 */
export function GettingStarted() {
  const providers = useProviders();
  const agents = useAgents();
  const tasks = useTasks();
  const projects = useProjects();
  const search = useSearchSettings();
  const [hidden, setHidden] = useState(readHidden);

  if (!providers.data || !agents.data || !tasks.data || !projects.data) {
    return null;
  }
  const steps: Step[] = [
    {
      title: 'Connect a model provider',
      text: 'FreeLLMAPI, OpenAI or Anthropic. Your messages and tasks go to the one you choose.',
      done: providers.data.length > 0,
      optional: false,
      to: '/settings/providers',
      action: 'Connect a provider',
    },
    {
      title: 'Create an agent',
      text: 'Each agent has its own instructions, tools and autonomy. Supervised is a safe start.',
      done: agents.data.length > 0,
      optional: false,
      to: '/agents/new',
      action: 'Create an agent',
    },
    {
      title: 'Give it a task',
      text: 'It works in the background. You can follow every step and decide what it asks to do.',
      done: tasks.data.length > 0,
      optional: false,
      to: '/tasks?new=1',
      action: 'Give a task',
    },
    {
      title: 'Attach a folder',
      text: 'Agents read and write files only in folders you attach to a project.',
      done: projects.data.some((project) => project.workspaces.length > 0),
      optional: true,
      to: '/projects',
      action: 'Open projects',
    },
    {
      title: 'Set up web search',
      text: 'Lets agents look things up through SearXNG or Brave Search.',
      done: Boolean(search.data?.kind),
      optional: true,
      to: '/settings/providers',
      action: 'Set up search',
    },
  ];
  const required = steps.filter((step) => !step.optional);
  if (hidden || required.every((step) => step.done)) {
    return null;
  }
  const next = steps.find((step) => !step.done && !step.optional);
  const doneCount = required.filter((step) => step.done).length;

  const hide = () => {
    try {
      localStorage.setItem(HIDDEN_KEY, '1');
    } catch {
      // Without storage the list simply returns next time.
    }
    setHidden(true);
  };

  return (
    <Section
      title="Getting started"
      id="getting-started"
      aside={
        <span className={styles.aside}>
          {doneCount} of {required.length} done
          <Button size="sm" variant="ghost" onClick={hide}>
            Hide
          </Button>
        </span>
      }
    >
      <ol className={styles.steps}>
        {steps.map((step) => {
          const state = step.done ? 'passed' : step === next ? 'current' : 'pending';
          return (
            <li key={step.title} className={styles.step} data-state={state}>
              <StationMark
                state={state}
                label={step.done ? 'Done' : step === next ? 'Next step' : 'Not done yet'}
              />
              <div className={styles.body}>
                <p className={styles.title}>
                  {step.title}
                  {step.optional ? <span className={styles.optional}>Optional</span> : null}
                </p>
                <p className={styles.text}>{step.text}</p>
              </div>
              {step.done ? null : (
                <Link to={step.to} className={styles.action}>
                  {step.action}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </Section>
  );
}
