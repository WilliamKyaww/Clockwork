import type { FormEventHandler, ReactNode } from 'react';
import styles from './Plate.module.css';

/**
 * A form that opens inside a page, hung like a plate under the signage band:
 * square, with the band's top rule (DESIGN.md, "Forms as plates").
 */
export function PlateForm({
  title,
  label,
  onSubmit,
  children,
  actions,
}: {
  title: string;
  /** Accessible name of the form; defaults to the title. */
  label?: string;
  onSubmit: FormEventHandler<HTMLFormElement>;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <form className={styles.plate} onSubmit={onSubmit} noValidate aria-label={label ?? title}>
      <h2 className={styles.title}>{title}</h2>
      {children}
      <div className={styles.actions}>{actions}</div>
    </form>
  );
}

/** Fields side by side, wrapping on narrow screens. */
export function FieldRow({ children }: { children: ReactNode }) {
  return <div className={styles.row}>{children}</div>;
}
