import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import styles from './ErrorPages.module.css';

export function NotFoundPage() {
  return (
    <div className={styles.centre}>
      <div className={styles.box}>
        <h1 className={styles.title}>This page does not exist</h1>
        <p className={styles.text}>The link may be out of date, or the item was deleted.</p>
        <Link to="/" className={styles.link}>
          Go to the start screen
        </Link>
      </div>
    </div>
  );
}

export function RouteErrorPage() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : 'An unexpected error occurred.';
  return (
    <div className={styles.centre} role="alert">
      <div className={styles.box}>
        <h1 className={styles.title}>Something went wrong on this screen</h1>
        <p className={styles.text}>{message}</p>
        <p className={styles.text}>
          Reloading usually helps. Your conversations and settings are stored safely on the server.
        </p>
        <a href="/" className={styles.link}>
          Reload Clockwork
        </a>
      </div>
    </div>
  );
}
