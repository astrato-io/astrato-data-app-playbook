/**
 * Every write the page can make, behind one interface, so the page never knows how a change is
 * stored. Each is a Business Workflow (data action) registered in the semantic layer as a virtual
 * procedure, run with `app.runDataAction` (`@astrato-io/app-runtime` 0.5.0, `astrato dev` from CLI
 * 0.1.3 or later): the SQL lives in the layer, the App names a workflow and sends named arguments.
 *
 *   - `Update bug property`: one row in the bug's history (the BUGS view reads the newest row per
 *     property), for Title, Description, Priority, Reporter, Assignee and Story Points.
 *   - `Set bug status`: the Status row, the Resolved rows when a bug becomes Done (or is reopened)
 *     and the comment the original workbook always left, together in one transaction.
 *   - `Add bug comment`, `Create bug` (a creation event plus its initial values) and `Add person`.
 *
 * Who is acting is not an argument: the workflows record the signed-in viewer (`user.email`), so the
 * `actor` the page still passes is ignored. A public publication cannot run workflows (anonymous
 * viewers are refused) and neither can an older runtime: `enabled` is false, every call rejects with
 * `WritesUnavailableError`, and the page says so instead of pretending the change was saved.
 */

import { AstratoAppRuntimeError } from '@astrato-io/app-runtime';

import type { AstratoApp } from './runtime';
import { runWorkflow, type WorkflowName } from './workflows';

/** The properties a single-row change may set; each becomes a row of that bug's history. */
export type BugProperty = 'Title' | 'Description' | 'Priority' | 'Reporter' | 'Assignee' | 'Story Points';

export interface NewBug {
  readonly title: string;
  readonly description: string;
  readonly priority: number;
  readonly reporter: string;
  /** Empty for unassigned. */
  readonly assignee: string;
  readonly storyPoints: number | undefined;
}

export const WRITES_OFF_MESSAGE =
  'Saving is not switched on here: writes need a signed-in viewer (`astrato dev` with CLI 0.1.3 or later, or a private publication) and a layer with the Business Workflows in writeback mode dataActions. Nothing was changed.';

export class WritesUnavailableError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'WritesUnavailableError';
  }
}

export interface BugStore {
  /** Whether this runtime admits writes at all: a runtime that can run Business Workflows. */
  readonly enabled: boolean;
  /**
   * One property of one bug. A cleared Story Points or Assignee is `null`, never an empty string: the
   * BUGS view runs TO_NUMBER on a story-points value, and TO_NUMBER('') fails the whole view.
   */
  update(bugId: number, actor: string, property: BugProperty, value: string | null): Promise<void>;
  setStatus(bugId: number, actor: string, status: string): Promise<void>;
  comment(bugId: number, actor: string, text: string): Promise<void>;
  /** Resolves to the new bug's id. */
  create(actor: string, bug: NewBug): Promise<number>;
  addPerson(actor: string, email: string, name: string, image: string): Promise<void>;
}

const describe = (error: unknown): string => {
  if (error instanceof AstratoAppRuntimeError) {
    const detail = error.response?.error;
    return [error.code, detail?.code, detail?.message ?? error.message].filter(Boolean).join(': ');
  }
  return error instanceof Error ? error.message : String(error);
};

/** A runtime without the route (404), a gateway that refuses the viewer (401/403) or a public publication. */
const isUnavailable = (error: unknown): boolean =>
  error instanceof AstratoAppRuntimeError &&
  (error.status === 401 || error.status === 403 || error.status === 404 || /not enabled|does not exist|not_found|forbidden|unauthori[sz]ed/i.test(describe(error)));

export const createStore = (app: AstratoApp): BugStore => {
  const canRun = typeof app.runDataAction === 'function';

  const run = async (name: WorkflowName, args: Record<string, string | null>): Promise<number | undefined> => {
    if (!canRun) throw new WritesUnavailableError('This runtime does not run Business Workflows.');
    try {
      const answer = await runWorkflow(app, name, args);
      const id = Number(answer['bugId']);
      return Number.isFinite(id) && id > 0 ? id : undefined;
    } catch (error) {
      if (isUnavailable(error)) throw new WritesUnavailableError(describe(error));
      throw error instanceof Error ? error : new Error(String(error));
    }
  };

  return {
    enabled: canRun,
    async update(bugId, _actor, property, value) {
      await run('Update bug property', { bugId: String(bugId), property, newValue: value });
    },
    async setStatus(bugId, _actor, status) {
      await run('Set bug status', { bugId: String(bugId), newStatus: status });
    },
    async comment(bugId, _actor, text) {
      await run('Add bug comment', { bugId: String(bugId), commentText: text });
    },
    async create(_actor, bug) {
      const bugId = await run('Create bug', {
        title: bug.title,
        description: bug.description || null,
        priority: String(bug.priority),
        reporter: bug.reporter || null,
        assignee: bug.assignee || null,
        storyPoints: bug.storyPoints === undefined ? null : String(bug.storyPoints),
      });
      if (bugId === undefined) throw new Error('The workflow did not return the new bug id.');
      return bugId;
    },
    async addPerson(_actor, email, name, image) {
      await run('Add person', { email, name, image: image || null });
    },
  };
};
