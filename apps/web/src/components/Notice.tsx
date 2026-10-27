import { CircleAlert, Info, OctagonAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from './Notice.module.css';

type Tone = 'info' | 'hold' | 'fail';

const ICONS = { info: Info, hold: CircleAlert, fail: OctagonAlert } as const;

/** An inline notice. Errors use role="alert" so they are announced. */
export function Notice({
  tone = 'info',
  title,
  children,
  action,
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const Icon = ICONS[tone];
  return (
    <div
      className={[styles.notice, styles[tone]].join(' ')}
      role={tone === 'fail' ? 'alert' : undefined}
    >
      <Icon className={styles.icon} aria-hidden="true" />
      <div className={styles.body}>
        {title ? <p className={styles.title}>{title}</p> : null}
        {children ? <div className={styles.text}>{children}</div> : null}
      </div>
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
