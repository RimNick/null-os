/**
 * Crash reports to Sentry (0.3.65), for the PC program's main process. Off until the player turns them on. A report holds the error,
 * where in the code it happened, the version and the operating system. It never holds a name, an address, a screenshot, what was typed,
 * or a picture of the program's memory, which could contain any of those (so Sentry's "minidump" part is left out).
 */
import { release as osVersion } from 'node:os';
import * as Sentry from '@sentry/electron/main';
import { scrub } from './scrub';

let left = 20, allowed = false;
/** The player's choice. Until it is yes, every report is thrown away on this PC. */
export const allowCrashReports = (on: boolean) => { allowed = on; };
export function startCrashReports(dsn: string, release: string, on: boolean) {
  allowed = on;
  Sentry.init({
    debug: !!process.env.NULL_SENTRY_DEBUG, dsn, release: `null@${release}`, tracesSampleRate: 0, maxBreadcrumbs: 0, initialScope: { contexts: { os: { name: process.platform === 'win32' ? 'Windows' : process.platform, version: osVersion() } } }, dataCollection: { userInfo: false },
    defaultIntegrations: false,
    integrations: [Sentry.onUncaughtExceptionIntegration(), Sentry.onUnhandledRejectionIntegration(), Sentry.linkedErrorsIntegration()],
    // At most a few per launch: one broken screen can fail on every frame.
    beforeSend: (event) => (allowed && left-- > 0 ? scrub(event) : null),
  });
}
/** An error from the program's window, sent across as plain text. */
export function reportWindowError(e: { name?: unknown; message?: unknown; stack?: unknown }) {
  const err = new Error(String(e?.message ?? 'Unknown error').slice(0, 2000)); err.name = String(e?.name ?? 'Error').slice(0, 80);
  if (typeof e?.stack === 'string') err.stack = e.stack.slice(0, 8000);
  Sentry.captureException(err, { tags: { where: 'window' } });
}
export const reportGone = (reason: string) => { Sentry.captureMessage(`Window stopped: ${reason}`, 'fatal'); };
