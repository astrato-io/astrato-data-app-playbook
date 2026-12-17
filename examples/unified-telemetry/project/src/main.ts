import { AstratoAppRuntimeError, createAstratoApp } from '@astrato-io/app-runtime';

import { start } from './app';
import { startField } from './field';
import { applyMode } from './theme';
import './styles.css';

const explain = (error: unknown): string => {
  if (error instanceof AstratoAppRuntimeError) {
    const detail = error.response?.error;
    return [
      `${error.code}${error.status ? ` (HTTP ${error.status})` : ''}`,
      error.message,
      detail ? `${detail.code}: ${detail.message}` : '',
      error.code === 'unsupported_environment' || error.code === 'bootstrap_failed'
        ? 'Open the app through the sign-in URL that `astrato dev` prints, not the raw Vite port.'
        : '',
    ]
      .filter(Boolean)
      .join('\n');
  }
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
};

applyMode();
startField(document.getElementById('field') as HTMLCanvasElement);

const status = document.getElementById('splash-status')!;

const rateLimited = (e: unknown) =>
  (e instanceof AstratoAppRuntimeError && (e.status === 429 || /rate/i.test(e.code))) || /rate limit/i.test(e instanceof Error ? e.message : String(e));

(async () => {
  try {
    // A busy tenant answers 429 for a short while: wait and try again before showing the fault.
    for (let attempt = 0; ; attempt++) {
      try {
        document.getElementById('root')!.replaceChildren();
        const app = await createAstratoApp();
        await start(app, (text) => (status.textContent = text));
        break;
      } catch (e) {
        if (!rateLimited(e) || attempt >= 3) throw e;
        status.textContent = 'Astrato is busy. Trying again shortly…';
        await new Promise((r) => window.setTimeout(r, 5000 * 2 ** attempt));
      }
    }
  } catch (error) {
    console.error(error);
    document.getElementById('splash')!.hidden = true;
    document.getElementById('fault')!.hidden = false;
    document.getElementById('fault-text')!.textContent = explain(error);
  }
})();
