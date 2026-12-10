/**
 * Boot: connect, read the two views, draw the page. `?preview` on the raw Vite port (not the sign-in URL)
 * draws the same page from the 73 groups (src/preview-data.json) and made-up heroes with no Astrato session, which
 * is how the look is checked. That branch is dev-only: the built app has neither it nor that data.
 */
import { AstratoAppRuntimeError, createAstratoApp } from '@astrato-io/app-runtime';

import { runApp } from './app';
import { loadFromAstrato } from './data';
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
    if (import.meta.env.DEV && new URLSearchParams(location.search).has('preview')) {
      const { previewData } = await import('./preview');
      runApp(await previewData());
      return;
    }
    const app = await createAstratoApp();
    const catalog = await loadCatalog(app);
    runApp(await loadFromAstrato(app, catalog));
  } catch (error) {
    console.error(error);
    document.getElementById('fault')!.hidden = false;
    document.getElementById('fault-text')!.textContent = describe(error);
  }
})();
