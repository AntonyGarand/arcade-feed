import { telemetry } from './analytics';

/** Errors reported per page load: one broken frame loop must not flood the endpoint. */
const MAX = 5;

/** The first segment of the path (`/c/bricks-…` → `c`): enough to tell which page broke. */
const page = () => location.pathname.split('/')[1] || 'feed';

/** The message and the first stack line in our own code, without the origin or query strings. */
function describe(e: unknown): { message: string; at: string } {
  const err = e instanceof Error ? e : new Error(typeof e === 'string' ? e : 'unknown');
  const line = err.stack?.split('\n').find((l) => l.includes(location.origin)) ?? '';
  const at = /\/([^/?#\s]+?)(?:\?[^:]*)?:(\d+):(\d+)/.exec(line);
  return { message: `${err.name}: ${err.message}`.slice(0, 200), at: at ? `${at[1]}:${at[2]}:${at[3]}` : '' };
}

/** Report uncaught errors as anonymous `app.error` events (only when the player shares stats). */
export function reportErrors() {
  const sent = new Set<string>();
  const report = (e: unknown) => {
    const { message, at } = describe(e);
    const key = `${message} ${at}`;
    if (sent.size >= MAX || sent.has(key)) return;
    sent.add(key);
    telemetry.track('app.error', { 'error.message': message, 'error.at': at, 'app.page': page() });
  };
  // Without `error` it's a failed resource or a ResizeObserver notice: nothing to act on.
  addEventListener('error', (e) => e.error && report(e.error));
  addEventListener('unhandledrejection', (e) => report(e.reason));
}
