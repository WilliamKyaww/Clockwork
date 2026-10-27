import { ArrowRight, ExternalLink } from 'lucide-react';
import { Link } from 'react-router';
import styles from './SetupPrompt.module.css';

const FREELLMAPI_REPO = 'https://github.com/tashfeenahmed/freellmapi';

/** First-run guidance shown until a model provider is connected. */
export function SetupPrompt() {
  return (
    <section className={styles.setup} aria-labelledby="setup-heading">
      <h2 id="setup-heading" className={styles.title}>
        Connect a model provider to start
      </h2>
      <p className={styles.lead}>
        Clockwork sends your messages to models through FreeLLMAPI, a gateway you run on this
        computer. Your API keys stay in your operating system’s credential store.
      </p>
      <ol className={styles.steps}>
        <li>
          <span className={styles.step}>1</span>
          <div>
            <p className={styles.stepTitle}>Start FreeLLMAPI</p>
            <p className={styles.stepText}>
              Run it locally, add your provider keys in its dashboard, and copy the unified API key
              from its Keys page.
            </p>
            <a
              href={FREELLMAPI_REPO}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.external}
            >
              FreeLLMAPI on GitHub <ExternalLink aria-hidden="true" />
              <span className="visually-hidden">(opens in a new tab)</span>
            </a>
          </div>
        </li>
        <li>
          <span className={styles.step}>2</span>
          <div>
            <p className={styles.stepTitle}>Connect it to Clockwork</p>
            <p className={styles.stepText}>
              Paste the address and key. Clockwork checks the connection and lists the models you
              can use.
            </p>
            <Link to="/settings/providers?add=freellmapi" className={styles.primary}>
              Connect FreeLLMAPI <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </li>
      </ol>
      <p className={styles.alternative}>
        Have an OpenAI or Anthropic API key instead?{' '}
        <Link to="/settings/providers?add=anthropic">Use Anthropic</Link> or{' '}
        <Link to="/settings/providers?add=openai">use OpenAI</Link>. Requests are then billed to
        that account.
      </p>
    </section>
  );
}
