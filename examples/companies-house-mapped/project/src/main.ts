/**
 * A blank Astrato App: it connects, loads the layer's metadata, prints every field the layer has
 * to the console, and shows nothing. Build the page in app.ts.
 */
import { AstratoAppRuntimeError, createAstratoApp } from '@astrato-io/app-runtime';

import { runApp } from './app';
import { loadCatalog } from './fields';
import './styles.css';
import '../../../../kit/ui/controls.css';
import '../../../../kit/ui/controls.js';

const describe = (error: unknown): string => {
  if (error instanceof AstratoAppRuntimeError) {
    const detail = error.response?.error;
    return [
      `${error.code}${error.status ? ` (HTTP ${error.status})` : ''}`,
      error.message,
      detail ? `${detail.code}: ${detail.message}` : '',
      error.code === 'unsupported_environment' || error.code === 'bootstrap_failed'
        ? 'Open the app through the sign-in URL printed by `astrato dev`, not the raw Vite port.'
        : '',
    ]
      .filter(Boolean)
      .join('\n');
  }
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
};

(async () => {
  try {
    const app = await createAstratoApp();
    // The metadata call can meet a rate limit (HTTP 429) or a slow start: retry with backoff.
    let catalog: Awaited<ReturnType<typeof loadCatalog>> | undefined;
    for (let attempt = 1; !catalog; attempt += 1) {
      try {
        catalog = await loadCatalog(app);
      } catch (error) {
        if (attempt >= 4) throw error;
        console.warn(`Layer metadata attempt ${attempt} failed; retrying`, error);
        await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
      }
    }
    await runApp(app, catalog);
  } catch (error) {
    console.error(error);
    document.getElementById('fault')!.hidden = false;
    document.getElementById('fault-text')!.textContent = describe(error);
  }
})();
