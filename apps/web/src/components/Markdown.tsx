import { memo } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import styles from './Markdown.module.css';

/** Only these URL schemes become links; anything else renders as plain text. */
const SAFE_LINK = /^(https?:|mailto:)/i;

const components: Components = {
  a: ({ href, children }) =>
    href && SAFE_LINK.test(href) ? (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  // Remote images are never loaded: an image URL can carry data out of the
  // conversation. Show the address instead, as an ordinary link.
  img: ({ src, alt }) => {
    const url = typeof src === 'string' ? src : '';
    return SAFE_LINK.test(url) ? (
      <a href={url} target="_blank" rel="noopener noreferrer nofollow" className={styles.imageLink}>
        Image: {alt || url}
      </a>
    ) : (
      <span className={styles.imageLink}>Image: {alt || 'not shown'}</span>
    );
  },
  table: ({ children }) => (
    <div className={styles.tableWrap}>
      <table>{children}</table>
    </div>
  ),
};

/**
 * Renders model output as Markdown. Raw HTML is never rendered (react-markdown
 * escapes it by default), links open in a new tab without a referrer, and
 * images are shown as links rather than fetched.
 */
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className={styles.markdown}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components} skipHtml>
        {text}
      </ReactMarkdown>
    </div>
  );
});
