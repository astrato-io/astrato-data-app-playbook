/** Connects, loads the layer's field catalogue (it also prints every field to the console) and runs the page. */
import { AstratoAppRuntimeError, createAstratoApp } from '@astrato-io/app-runtime';

import { runApp } from './app';
import { loadCatalog } from './fields';
import './styles.css';
import '../../../../kit/ui/controls.css';
import '../../../../kit/ui/controls.js';

/** The boot loader becomes the failure message, with the request ID support asks for and a Reload. */
const fail = (error: unknown): void => {
  console.error(error);
  const boot = document.querySelector<HTMLElement>('.boot');
  const message = document.querySelector<HTMLElement>('.boot__message');
  if (!boot || !message) return;
  boot.dataset.failed = '';

  let text: string;
  let requestId: string | undefined;
  if (error instanceof AstratoAppRuntimeError) {
    const detail = error.response?.error;
    requestId = detail?.requestId;
    text = detail?.message ?? `The app could not start (${error.code}${error.status ? `, HTTP ${error.status}` : ''}).`;
    if (error.code === 'unsupported_environment' || error.code === 'bootstrap_failed') {
      text += ' Open the app through the sign-in URL printed by `astrato dev`, not the raw Vite port.';
    }
  } else {
    text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  }
  message.textContent = requestId ? `${text} Request ID: ${requestId}.` : text;

  const reload = document.createElement('button');
  reload.type = 'button';
  reload.className = 'primary';
  reload.textContent = 'Reload';
  reload.addEventListener('click', () => location.reload());
  boot.append(reload);
};

(async () => {
  try {
    const app = await createAstratoApp();
    const catalog = await loadCatalog(app);
    await runApp(app, catalog);
  } catch (error) {
    fail(error);
  }
})();
