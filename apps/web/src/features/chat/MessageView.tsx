import type { Density, MessageDto, UsageDto } from '@clockwork/shared';
import { Check, Copy, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Button, IconButton } from '../../components/Button.tsx';
import { Markdown } from '../../components/Markdown.tsx';
import { Notice } from '../../components/Notice.tsx';
import { RouteLine, type RouteStop } from '../../components/Signage.tsx';
import { Spinner } from '../../components/Spinner.tsx';
import { elapsedMs, formatCount, formatDuration, usageSourceLabel } from '../../lib/format.ts';
import { lineColourFor, upstreamPlatform } from '../../lib/line-colours.ts';
import styles from './MessageView.module.css';

function TokenFigures({
  usage,
  providerName,
}: {
  usage: UsageDto;
  providerName: string | undefined;
}) {
  const estimated = usage.source !== 'provider';
  const title = usageSourceLabel(usage.source, providerName);
  return (
    <span className={estimated ? styles.estimated : undefined} title={title}>
      <span>{formatCount(usage.inputTokens)} in</span>
      <span>{formatCount(usage.outputTokens)} out</span>
      {estimated ? <span className={styles.estTag}>est.</span> : null}
      <span className="visually-hidden">({title})</span>
    </span>
  );
}

function routeStops(message: MessageDto, providerName: string | undefined): RouteStop[] {
  const stops: RouteStop[] = [{ label: 'Clockwork' }];
  if (providerName) {
    stops.push({ label: providerName, colour: lineColourFor(message.providerId) });
  }
  const target = message.routedVia ?? message.modelId;
  if (target) {
    // The final stop is always an identifier: the upstream that answered, or the model asked for.
    stops.push({
      label: target,
      code: true,
      colour: lineColourFor(upstreamPlatform(message.routedVia) ?? message.providerId),
      state:
        message.status === 'streaming'
          ? 'current'
          : message.status === 'failed'
            ? 'failed'
            : 'passed',
    });
  }
  return stops;
}

const STATUS_TEXT: Partial<Record<MessageDto['status'], string>> = {
  cancelled: 'Stopped. The text above is what arrived before you stopped it.',
  interrupted: 'Interrupted when Clockwork stopped. The text above is what arrived before then.',
};

export function MessageView({
  message,
  providerName,
  density,
  canRetry,
  onRetry,
  retrying,
}: {
  message: MessageDto;
  providerName: string | undefined;
  density: Density;
  canRetry: boolean;
  onRetry: () => void;
  retrying: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);

  if (message.role === 'user') {
    return (
      <div className={styles.userRow}>
        <div className={styles.user}>{message.content}</div>
      </div>
    );
  }

  const streaming = message.status === 'streaming';
  const showDetails = density !== 'sparse' || detailsOpen;
  const duration = streaming ? null : elapsedMs(message.createdAt, message.updatedAt);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <article className={styles.reply} aria-busy={streaming || undefined}>
      {showDetails ? (
        <RouteLine
          stops={routeStops(message, providerName)}
          label={`Route: ${routeStops(message, providerName)
            .map((stop) => stop.label)
            .join(' to ')}`}
        />
      ) : null}

      {message.content.length > 0 ? (
        <div className={streaming ? styles.streaming : undefined}>
          <Markdown text={message.content} />
        </div>
      ) : streaming ? (
        <p className={styles.waiting}>
          <Spinner size={14} /> Waiting for the first words…
        </p>
      ) : null}

      {STATUS_TEXT[message.status] ? (
        <p className={styles.status}>{STATUS_TEXT[message.status]}</p>
      ) : null}

      {message.status === 'failed' && message.error ? (
        <Notice
          tone="fail"
          title="The reply failed"
          action={
            canRetry ? (
              <Button
                size="sm"
                icon={<RotateCcw aria-hidden="true" />}
                onClick={onRetry}
                busy={retrying}
              >
                Try again
              </Button>
            ) : undefined
          }
        >
          {message.error.message}
        </Notice>
      ) : null}

      {!streaming ? (
        <div className={styles.meta}>
          {showDetails ? (
            <span className={styles.figures}>
              {message.usage ? (
                <TokenFigures usage={message.usage} providerName={providerName} />
              ) : null}
              {duration !== null ? <span>{formatDuration(duration)}</span> : null}
            </span>
          ) : null}
          <span className={styles.actions}>
            {density === 'sparse' ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setDetailsOpen((open) => !open)}
                aria-expanded={detailsOpen}
              >
                {detailsOpen ? 'Hide details' : 'Details'}
              </Button>
            ) : null}
            {message.content.length > 0 ? (
              <IconButton
                size="sm"
                label={copied ? 'Copied' : 'Copy reply'}
                icon={copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                onClick={copy}
              />
            ) : null}
            {canRetry && message.status !== 'failed' ? (
              <IconButton
                size="sm"
                label="Regenerate reply"
                icon={<RotateCcw aria-hidden="true" />}
                onClick={onRetry}
                disabled={retrying}
              />
            ) : null}
          </span>
        </div>
      ) : null}
    </article>
  );
}
