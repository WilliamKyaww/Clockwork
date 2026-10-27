import { MAX_MESSAGE_LENGTH } from '@clockwork/shared';
import { ArrowUp, Square } from 'lucide-react';
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Button } from '../../components/Button.tsx';
import styles from './Composer.module.css';

/**
 * The message box. Enter sends; Shift+Enter starts a new line. While a reply
 * is streaming, the main action becomes Stop.
 */
export function Composer({
  onSend,
  onStop,
  generating,
  sending,
  disabled,
  disabledReason,
  picker,
  footnote,
  autoFocus,
}: {
  onSend: (content: string) => Promise<boolean>;
  onStop: () => void;
  generating: boolean;
  sending: boolean;
  disabled: boolean;
  disabledReason?: string;
  picker: ReactNode;
  footnote?: ReactNode;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState('');
  const textarea = useRef<HTMLTextAreaElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the textarea's height depends on its text, so re-measure when it changes.
  useEffect(() => {
    const element = textarea.current;
    if (!element) {
      return;
    }
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, Math.round(window.innerHeight * 0.4))}px`;
  }, [text]);

  useEffect(() => {
    if (autoFocus) {
      textarea.current?.focus();
    }
  }, [autoFocus]);

  const trimmed = text.trim();
  const tooLong = text.length > MAX_MESSAGE_LENGTH;
  const canSend = !disabled && !generating && !sending && trimmed.length > 0 && !tooLong;

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSend) {
      return;
    }
    const sent = await onSend(trimmed);
    if (sent) {
      setText('');
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <form className={styles.composer} onSubmit={submit} aria-label="Send a message">
      <label htmlFor="composer-input" className="visually-hidden">
        Message
      </label>
      <textarea
        id="composer-input"
        ref={textarea}
        className={styles.input}
        rows={1}
        value={text}
        placeholder={disabled ? (disabledReason ?? 'Set up a model to start') : 'Ask anything…'}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        disabled={disabled}
        aria-describedby="composer-hint"
      />
      <div className={styles.bar}>
        <div className={styles.left}>{picker}</div>
        <div className={styles.right}>
          <span id="composer-hint" className={styles.hint}>
            {tooLong
              ? `${(text.length - MAX_MESSAGE_LENGTH).toLocaleString('en-GB')} characters over the limit`
              : 'Enter to send · Shift+Enter for a new line'}
          </span>
          {generating ? (
            <Button variant="secondary" icon={<Square aria-hidden="true" />} onClick={onStop}>
              Stop
            </Button>
          ) : (
            <Button
              type="submit"
              variant="primary"
              icon={<ArrowUp aria-hidden="true" />}
              disabled={!canSend}
              busy={sending}
            >
              Send
            </Button>
          )}
        </div>
      </div>
      {footnote ? <div className={styles.footnote}>{footnote}</div> : null}
    </form>
  );
}
