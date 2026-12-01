import type { AstratoApp } from './runtime';

/**
 * The Business Workflows the App runs. Each is a virtual procedure registered in the semantic layer;
 * the SQL lives there and the App names a workflow and sends named arguments. It never sends a table,
 * a procedure name or SQL, and who is acting is not an argument: the workflows take it from the
 * signed-in viewer (`user.email`).
 */
export type WorkflowName = 'Submit price proposal' | 'Decide price proposal' | 'Log dunning action';

export interface WorkflowAnswer {
  readonly status: 'OK';
  readonly message: string;
  readonly [key: string]: unknown;
}

/** The workflow answered and said no: nothing was committed, so the write can be corrected and retried. */
export class WorkflowRefusedError extends Error {}

/** The answer is `{status, message, ...}` as JSON in the first row's `RESULT`. */
const answerOf = (outcome: Record<string, unknown>): Record<string, unknown> | null => {
  const table = outcome['result'] as { rows?: readonly Record<string, unknown>[] } | undefined;
  const cell = table?.rows?.[0]?.['RESULT'];
  try {
    const parsed = typeof cell === 'string' ? JSON.parse(cell) : cell;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

export async function runWorkflow(app: AstratoApp, name: WorkflowName, args: Readonly<Record<string, string | number | boolean | null>>): Promise<WorkflowAnswer> {
  const result = (await app.runDataAction({ name, arguments: [args] })) as { readonly outcomes: readonly Record<string, unknown>[] };
  const outcome = result.outcomes[0];
  if (!outcome) throw new Error(`${name}: the runtime returned no outcome.`);
  const detail = typeof outcome['message'] === 'string' ? outcome['message'] : '';
  // Never replay an unknown outcome: the write may have committed.
  if (outcome['status'] === 'unknown' || outcome['effects'] === 'unknown') {
    throw new Error(`${name}: the outcome is unknown and it may have been saved. Refresh and check before trying again. ${detail}`.trim());
  }
  if (outcome['status'] !== 'ok') throw new WorkflowRefusedError(detail || `${name} was refused.`);
  const answer = answerOf(outcome);
  if (answer && answer['status'] !== 'OK') throw new WorkflowRefusedError(String(answer['message'] ?? `${name} was refused.`));
  return { ...(answer ?? {}), status: 'OK', message: typeof answer?.['message'] === 'string' ? (answer['message'] as string) : `${name} saved.` };
}
