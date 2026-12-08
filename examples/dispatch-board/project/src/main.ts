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
      error.code === 'unsupported_environment' || error.code === 'bootstrap_failed' ? 'Open the app through the sign-in URL printed by `astrato dev`, not the raw Vite port.' : '',
    ]
      .filter(Boolean)
      .join('\n');
  }
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
};

startShader(document.getElementById('shader') as HTMLCanvasElement);

(async () => {
  try {
    const app = await createAstratoApp();
    await runApp(app, document.getElementById('root')!);
  } catch (error) {
    console.error(error);
    document.getElementById('fault')!.hidden = false;
    document.getElementById('fault-text')!.textContent = describe(error);
  }
})();
