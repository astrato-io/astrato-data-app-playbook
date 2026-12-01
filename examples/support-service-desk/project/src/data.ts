/**
 * Typed loaders: every query the page runs, each returning plain objects. Nothing here draws.
 *
 * The table and the headline numbers obey the page filters (the selection group); a bug's own
 * history and comments do not, because they are looked up by its id.
 */

import { DONE, MEASURES } from './config';
import type { Catalog } from './fields';
import {
  aggregate,
  dimension,
  fieldKey,
  inList,
  measure,
  runQuery,
  selectionFilters,
  since,
  toNumber,
  toText,
  type Row,
} from './queries';
import type { AstratoApp, SelectionLike } from './runtime';

export interface User {
  readonly email: string;
  readonly name: string;
  readonly image: string;
}

export interface BugRow {
  readonly id: number;
  readonly title: string;
  readonly status: string;
  readonly priority: number;
  readonly assignee: string;
  readonly reporter: string;
  readonly updatedBy: string;
  readonly updatedAt: number;
  readonly createdAt: number;
  /** When the bug last became Done, in ms; 0 if never. */
  readonly resolvedAt: number;
}

export interface BugDetail extends BugRow {
  readonly description: string;
  readonly storyPoints: number | undefined;
  readonly createdBy: string;
}

export interface HistoryRow {
  readonly property: string;
  readonly message: string;
  readonly previous: string;
  readonly current: string;
  readonly by: string;
  readonly at: number;
}

export interface CommentRow {
  readonly id: number;
  readonly text: string;
  readonly by: string;
  readonly at: number;
}

export interface Kpis {
  readonly total: number;
  readonly backlog: number;
  readonly inProgress: number;
  readonly raisedWeek: number;
  readonly raisedPrev: number;
  readonly resolvedWeek: number;
  readonly resolvedPrev: number;
}

export interface Ranked {
  readonly email: string;
  readonly value: number;
}

const num = (raw: unknown): number => toNumber(raw) ?? 0;

export class Data {
  constructor(
    private readonly app: AstratoApp,
    private readonly catalog: Catalog,
  ) {}

  private dim(view: string, field: string): object {
    return dimension(this.catalog, view, field);
  }

  private key(view: string, field: string): string {
    return fieldKey(this.catalog, view, field);
  }

  /** Everyone the layer knows, by email: names and pictures for every avatar on the page. */
  async users(): Promise<User[]> {
    const table = await runQuery(this.app, {
      dimensions: [this.dim('Assignee', 'Email'), this.dim('Assignee', 'Name'), this.dim('Assignee', 'Image')],
      calculations: [],
      filters: [],
      limit: 2000,
    });
    return table.rows
      .map((row) => ({ email: toText(row[0]), name: toText(row[1]), image: toText(row[2]) }))
      .filter((user) => user.email !== '');
  }

  async kpis(applied: readonly SelectionLike[]): Promise<Kpis> {
    const table = await runQuery(this.app, {
      dimensions: [],
      calculations: (['total', 'backlog', 'inProgress', 'raisedWeek', 'raisedPrev', 'resolvedWeek', 'resolvedPrev'] as const).map(
        (id) => measure(this.catalog, MEASURES[id]),
      ),
      filters: selectionFilters(applied),
    });
    const row = table.rows[0] ?? [];
    return {
      total: num(row[0]),
      backlog: num(row[1]),
      inProgress: num(row[2]),
      raisedWeek: num(row[3]),
      raisedPrev: num(row[4]),
      resolvedWeek: num(row[5]),
      resolvedPrev: num(row[6]),
    };
  }

  /** One row per bug. Sorting, searching and the status scope happen in the page. */
  async bugs(applied: readonly SelectionLike[]): Promise<BugDetail[]> {
    const table = await runQuery(this.app, {
      dimensions: [
        this.dim('Bugs', 'Bug ID'),
        this.dim('Bugs', 'Title'),
        this.dim('Bugs', 'Status'),
        this.dim('Bugs', 'Priority'),
        this.dim('Bugs', 'Assignee'),
        this.dim('Bugs', 'Reporter'),
        this.dim('Bugs', 'Updated By'),
        this.dim('Bugs', 'Updated At'),
        this.dim('Bugs', 'Created At'),
        this.dim('Bugs', 'Description'),
        this.dim('Bugs', 'Story Points'),
        this.dim('Bugs', 'Created By'),
        this.dim('Bugs', 'Resolved At'),
      ],
      calculations: [],
      filters: selectionFilters(applied),
      limit: 10000,
    });
    return table.rows.map(toDetail);
  }

  async bug(id: number): Promise<BugDetail | undefined> {
    const table = await runQuery(this.app, {
      dimensions: [
        this.dim('Bugs', 'Bug ID'),
        this.dim('Bugs', 'Title'),
        this.dim('Bugs', 'Status'),
        this.dim('Bugs', 'Priority'),
        this.dim('Bugs', 'Assignee'),
        this.dim('Bugs', 'Reporter'),
        this.dim('Bugs', 'Updated By'),
        this.dim('Bugs', 'Updated At'),
        this.dim('Bugs', 'Created At'),
        this.dim('Bugs', 'Description'),
        this.dim('Bugs', 'Story Points'),
        this.dim('Bugs', 'Created By'),
        this.dim('Bugs', 'Resolved At'),
      ],
      calculations: [],
      filters: [inList(this.key('Bugs', 'Bug ID'), [id])],
      limit: 5,
    });
    const row = table.rows[0];
    return row ? toDetail(row) : undefined;
  }

  /** Newest first. */
  async history(id: number): Promise<HistoryRow[]> {
    const table = await runQuery(this.app, {
      dimensions: [
        this.dim('Bugs History', 'Property'),
        this.dim('Bugs History', 'Update Message'),
        this.dim('Bugs History', 'Previous Value'),
        this.dim('Bugs History', 'Current Value'),
        this.dim('Bugs History', 'Updated By'),
        this.dim('Bugs History', 'Updated At'),
      ],
      calculations: [],
      filters: [inList(this.key('Bugs History', 'Bug ID'), [id])],
      limit: 500,
    });
    return table.rows
      .map((row) => ({
        property: toText(row[0]),
        message: toText(row[1]),
        previous: toText(row[2]),
        current: toText(row[3]),
        by: toText(row[4]),
        at: num(row[5]),
      }))
      .sort((a, b) => b.at - a.at);
  }

  /** Newest first, without the ones marked deleted. */
  async comments(id: number): Promise<CommentRow[]> {
    const table = await runQuery(this.app, {
      dimensions: [
        this.dim('Comments', 'ID'),
        this.dim('Comments', 'Comment'),
        this.dim('Comments', 'Created By'),
        this.dim('Comments', 'Created At'),
        this.dim('Comments', 'Is Deleted'),
      ],
      calculations: [],
      filters: [inList(this.key('Comments', 'Bug ID'), [id])],
      limit: 1000,
    });
    return table.rows
      .filter((row) => row[4] !== true)
      .map((row) => ({ id: num(row[0]), text: toText(row[1]), by: toText(row[2]), at: num(row[3]) }))
      .sort((a, b) => b.at - a.at || b.id - a.id);
  }

  /** Every bug's history, newest first, by bug id: loaded once so no panel waits for its own. */
  async allHistory(): Promise<Map<number, HistoryRow[]>> {
    const table = await runQuery(this.app, {
      dimensions: [
        this.dim('Bugs History', 'Bug ID'),
        this.dim('Bugs History', 'Property'),
        this.dim('Bugs History', 'Update Message'),
        this.dim('Bugs History', 'Previous Value'),
        this.dim('Bugs History', 'Current Value'),
        this.dim('Bugs History', 'Updated By'),
        this.dim('Bugs History', 'Updated At'),
      ],
      calculations: [],
      filters: [],
      limit: 200000,
    });
    const byBug = new Map<number, HistoryRow[]>();
    for (const row of table.rows) {
      const id = num(row[0]);
      const list = byBug.get(id) ?? [];
      list.push({ property: toText(row[1]), message: toText(row[2]), previous: toText(row[3]), current: toText(row[4]), by: toText(row[5]), at: num(row[6]) });
      byBug.set(id, list);
    }
    for (const list of byBug.values()) list.sort((a, b) => b.at - a.at);
    return byBug;
  }

  /** Every bug's comments, newest first, without the deleted ones, by bug id. */
  async allComments(): Promise<Map<number, CommentRow[]>> {
    const table = await runQuery(this.app, {
      dimensions: [
        this.dim('Comments', 'Bug ID'),
        this.dim('Comments', 'ID'),
        this.dim('Comments', 'Comment'),
        this.dim('Comments', 'Created By'),
        this.dim('Comments', 'Created At'),
        this.dim('Comments', 'Is Deleted'),
      ],
      calculations: [],
      filters: [],
      limit: 200000,
    });
    const byBug = new Map<number, CommentRow[]>();
    for (const row of table.rows) {
      if (row[5] === true) continue;
      const id = num(row[0]);
      const list = byBug.get(id) ?? [];
      list.push({ id: num(row[1]), text: toText(row[2]), by: toText(row[3]), at: num(row[4]) });
      byBug.set(id, list);
    }
    for (const list of byBug.values()) list.sort((a, b) => b.at - a.at || b.id - a.id);
    return byBug;
  }

  /** Average days open of the bugs that reached Done, per priority name. */
  async daysToDone(applied: readonly SelectionLike[]): Promise<{ priority: string; days: number; bugs: number }[]> {
    const table = await runQuery(this.app, {
      dimensions: [this.dim('Priority', 'Priority Name')],
      calculations: [aggregate(this.catalog, 'Bugs', 'No Of Days Open', 'AVG', 'Avg days'), measure(this.catalog, MEASURES.total)],
      filters: [...selectionFilters(applied), inList(this.key('Bugs', 'Status'), [DONE])],
      limit: 20,
    });
    return table.rows.map((row) => ({ priority: toText(row[0]), days: num(row[1]), bugs: num(row[2]) }));
  }

  /** Reporters ranked by bugs raised, over the last 30 days or ever. */
  async topReporters(applied: readonly SelectionLike[], recent: boolean): Promise<Ranked[]> {
    const table = await runQuery(this.app, {
      dimensions: [this.dim('Reporters', 'Email')],
      calculations: [measure(this.catalog, recent ? MEASURES.raised30 : MEASURES.total)],
      filters: selectionFilters(applied),
      limit: 2000,
    });
    return rank(table.rows);
  }

  /** People ranked by comments made in the last `days` days. */
  async activeCommenters(applied: readonly SelectionLike[], days: number): Promise<Ranked[]> {
    const from = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
    const table = await runQuery(this.app, {
      dimensions: [this.dim('CommentMadeBy', 'Email')],
      calculations: [measure(this.catalog, MEASURES.comments)],
      filters: [...selectionFilters(applied), since(this.key('Comments', 'Created At'), from)],
      limit: 2000,
    });
    return rank(table.rows);
  }
}

const rank = (rows: readonly Row[]): Ranked[] =>
  rows
    .map((row) => ({ email: toText(row[0]), value: num(row[1]) }))
    .filter((entry) => entry.email !== '' && entry.value > 0)
    .sort((a, b) => b.value - a.value);

const toDetail = (row: Row): BugDetail => ({
  ...toBugRow(row),
  description: toText(row[9]),
  storyPoints: toNumber(row[10]),
  createdBy: toText(row[11]),
});

const toBugRow = (row: Row): BugRow => ({
  id: num(row[0]),
  title: toText(row[1]),
  status: toText(row[2]),
  priority: num(row[3]),
  assignee: toText(row[4]),
  reporter: toText(row[5]),
  updatedBy: toText(row[6]),
  updatedAt: num(row[7]),
  createdAt: num(row[8]),
  resolvedAt: num(row[12]),
});
