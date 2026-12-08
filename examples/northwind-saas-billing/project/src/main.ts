import { AstratoAppRuntimeError, createAstratoApp } from '@astrato-io/app-runtime';

import { runApp } from './app';
import { startShader } from './shader';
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

startShader(document.getElementById('shader') as HTMLCanvasElement);

const status = document.getElementById('splash-status')!;
const report = (text: string) => {
  status.textContent = text;
};

(async () => {
  try {
    report('Connecting to Astrato…');
    const app = await createAstratoApp();
    await runApp(app, report);
  } catch (error) {
    console.error(error);
    document.getElementById('splash')!.hidden = true;
    document.getElementById('fault')!.hidden = false;
    document.getElementById('fault-text')!.textContent = describe(error);
  }
})();
