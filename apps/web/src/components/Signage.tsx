import { type CSSProperties, Fragment } from 'react';
import styles from './Signage.module.css';

/**
 * The transit-signage vocabulary: route discs identify agents and providers,
 * route lines show where a request travelled, station marks show state.
 */

export const LINE_COLOURS = [
  'blue',
  'green',
  'orange',
  'purple',
  'teal',
  'brown',
  'crimson',
  'grey',
] as const;
export type LineColour = (typeof LINE_COLOURS)[number];

export function RouteDisc({
  letter,
  colour = 'grey',
  size = 'md',
  label,
}: {
  letter: string;
  colour?: LineColour | 'ink';
  size?: 'sm' | 'md' | 'lg';
  label?: string;
}) {
  return (
    <span
      className={[styles.disc, styles[`disc-${size}`]].join(' ')}
      style={{ background: colour === 'ink' ? 'var(--ink)' : `var(--line-${colour})` }}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {letter.slice(0, 1).toUpperCase()}
    </span>
  );
}

export type StationState = 'passed' | 'current' | 'hold' | 'failed' | 'stopped' | 'pending';

const STATION_LABELS: Record<StationState, string> = {
  passed: 'done',
  current: 'in progress',
  hold: 'waiting for you',
  failed: 'failed',
  stopped: 'not done',
  pending: 'not started',
};

/** A station mark. Shape carries the state as well as colour, so it reads without colour vision. */
export function StationMark({
  state,
  colour,
  label,
}: {
  state: StationState;
  colour?: string;
  label?: string;
}) {
  return (
    <span
      className={[styles.station, styles[`station-${state}`]].join(' ')}
      style={colour ? ({ '--station': colour } as CSSProperties) : undefined}
      role="img"
      aria-label={label ?? STATION_LABELS[state]}
    />
  );
}

export interface RouteStop {
  label: string;
  /** Monospace for identifiers such as `google/gemini-2.5-flash`; display names stay in the text face. */
  code?: boolean;
  state?: StationState;
  /** The stop's line colour (providers and upstreams each have a fixed one). */
  colour?: LineColour;
}

/**
 * A short route line, e.g. Clockwork → FreeLLMAPI → the upstream model that
 * served a reply. The final stop is the one that matters, so it never
 * truncates; middle labels give way first. Exposed to assistive technology as
 * one labelled diagram.
 */
export function RouteLine({ stops, label }: { stops: RouteStop[]; label: string }) {
  return (
    <div className={styles.route} role="img" aria-label={label}>
      {stops.map((stop, index) => {
        const position = index === 0 ? 'origin' : index === stops.length - 1 ? 'last' : 'middle';
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: stops are positional and never reordered; labels can repeat.
          <Fragment key={`${stop.label}-${index}`}>
            {index > 0 ? <span className={styles.segment} /> : null}
            <span className={styles.stop} data-position={position}>
              <span
                className={styles.dot}
                data-state={stop.state ?? 'passed'}
                style={
                  stop.colour
                    ? ({ '--stop-colour': `var(--line-${stop.colour})` } as CSSProperties)
                    : undefined
                }
              />
              <span
                className={[styles.label, stop.code ? styles.code : ''].join(' ')}
                title={stop.label}
              >
                {stop.label}
              </span>
            </span>
          </Fragment>
        );
      })}
    </div>
  );
}

/** A dormant line: a grey track with hollow stations, shown when nothing is running. */
export function IdleLine({ stations = 5, label }: { stations?: number; label: string }) {
  return (
    <div className={styles.idle} role="img" aria-label={label}>
      {Array.from({ length: stations }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: identical decorative stations; position is their only identity.
        <Fragment key={index}>
          {index > 0 ? <span className={styles.idleTrack} /> : null}
          <span className={styles.idleStation} />
        </Fragment>
      ))}
    </div>
  );
}
