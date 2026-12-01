import type { createAstratoApp } from '@astrato-io/app-runtime';

export type AstratoApp = Awaited<ReturnType<typeof createAstratoApp>>;
