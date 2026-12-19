import { isRouteErrorResponse, Link, useRouteError } from 'react-router';

/** Route-level error screen: calm, with a way back, and the detail for debugging. */
export function ErrorBoundary() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : 'Unknown error';
  return (
    <main className="center">
      <h2>That screen didn't load.</h2>
      <p className="muted">Your data is safe on this device. Going back to Home usually sorts it out.</p>
      <details style={{ maxWidth: '100%' }}>
        <summary className="s13 muted">Details</summary>
        <pre className="raw" style={{ whiteSpace: 'pre-wrap', textAlign: 'left' }}>{message}</pre>
      </details>
      <Link className="btn btn-primary" to="/">
        Go to Home
      </Link>
    </main>
  );
}
