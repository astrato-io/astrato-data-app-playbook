import { AstratoAppRuntimeError, createAstratoApp } from '@astrato-io/app-runtime';

import { runApp } from './app';
import './styles.css';
import '../../../../kit/ui/controls.css';
import '../../../../kit/ui/controls.js';
import { startShader } from './shader';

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

const status = document.getElementById('boot-status')!;
const report = (text: string) => {
  status.textContent = text;
};

startShader();

(async () => {
  try {
    report('Connecting to Astrato…');
    const app = await createAstratoApp();
    await runApp(app, report);
    document.getElementById('boot')!.hidden = true;
  } catch (error) {
    console.error(error);
    document.getElementById('boot')!.hidden = true;
    document.getElementById('fault')!.hidden = false;
    document.getElementById('fault-text')!.textContent = describe(error);
  }
})();
