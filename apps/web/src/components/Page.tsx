import { type ReactNode, useEffect } from 'react';
import styles from './Page.module.css';

/** Gives each screen its own document title, so tabs and history entries are distinguishable. */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title === 'Clockwork' ? title : `${title} · Clockwork`;
  }, [title]);
}

/** Standard page frame: a title row with optional actions, then content. */
export function Page({
  title,
  description,
  actions,
  children,
  width = 'normal',
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  width?: 'normal' | 'wide';
}) {
  useDocumentTitle(title);
  return (
    <div className={[styles.page, styles[width]].join(' ')}>
      <header className={styles.header}>
        <div className={styles.titles}>
          <h1 className={styles.title}>{title}</h1>
          {description ? <p className={styles.description}>{description}</p> : null}
        </div>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </header>
      {children}
    </div>
  );
}

/** A section introduced by a heavy rule, like a sign's header band. */
export function Section({
  title,
  aside,
  children,
  id,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section className={styles.section} aria-labelledby={id}>
      <div className={styles.sectionHead}>
        <h2 id={id} className={styles.sectionTitle}>
          {title}
        </h2>
        {aside ? <div className={styles.sectionAside}>{aside}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** A quiet empty state: what is missing, and the one thing to do about it. */
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={styles.empty}>
      <p className={styles.emptyTitle}>{title}</p>
      {children ? <div className={styles.emptyText}>{children}</div> : null}
      {action ? <div className={styles.emptyAction}>{action}</div> : null}
    </div>
  );
}
