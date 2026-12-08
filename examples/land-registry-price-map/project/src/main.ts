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
    const catalog = await loadCatalog(app);
    await runApp(app, catalog);
  } catch (error) {
    console.error(error);
    document.getElementById('fault')!.hidden = false;
    document.getElementById('fault-text')!.textContent = describe(error);
  }
})();
