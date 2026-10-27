import { type DiffLineKind, hunkLabel, parsePatch } from '../../lib/diff.ts';
import styles from './Approvals.module.css';

const SIGNS: Record<DiffLineKind, string> = { add: '+', remove: '−', context: '', hunk: '' };
const SPOKEN: Record<DiffLineKind, string> = {
  add: 'Added: ',
  remove: 'Removed: ',
  context: '',
  hunk: '',
};

/** A unified diff with signs in the gutter, so additions and removals read without colour. */
export function DiffView({ patch }: { patch: string }) {
  const lines = parsePatch(patch);
  return (
    <div className={styles.diff}>
      {lines.map((line, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: diff lines are static and positional.
        <div key={index} className={styles.diffLine} data-kind={line.kind}>
          <span className={styles.diffSign} aria-hidden="true">
            {SIGNS[line.kind]}
          </span>
          <span className={styles.diffText}>
            {SPOKEN[line.kind] ? (
              <span className="visually-hidden">{SPOKEN[line.kind]}</span>
            ) : null}
            {line.kind === 'hunk' ? hunkLabel(line.text) : line.text || ' '}
          </span>
        </div>
      ))}
    </div>
  );
}
