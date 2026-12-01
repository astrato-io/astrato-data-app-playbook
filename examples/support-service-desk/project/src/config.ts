/**
 * Everything the app knows about the Bug reporter layer by name. A name that is not in the layer
 * fails at boot with the layer's own list (queries.ts, fields.ts), so a rename is caught early.
 */

export const MEASURES = {
  total: 'No of bugs',
  backlog: 'Bugs in Backlog',
  inProgress: 'Bugs in Progress',
  raisedWeek: 'Raised bugs (L7D)',
  raisedPrev: 'Raised bugs (PW)',
  resolvedWeek: 'Resolved bugs (L7D)',
  resolvedPrev: 'Resolved bugs (PW)',
  comments: 'No of comments',
  raised30: 'Bugs raised L30D',
} as const;

export type PriorityTone = 'critical' | 'high' | 'medium' | 'low';

/** The layer's Priority table: 1 Low, 2 Medium, 3 High, 4 Critical. Shown most urgent first. */
export const PRIORITIES: readonly { readonly id: number; readonly name: string; readonly tone: PriorityTone }[] = [
  { id: 4, name: 'Critical', tone: 'critical' },
  { id: 3, name: 'High', tone: 'high' },
  { id: 2, name: 'Medium', tone: 'medium' },
  { id: 1, name: 'Low', tone: 'low' },
];

/** The layer's Status table, in the order a bug moves through it. */
export const STATUSES = [
  'Backlog',
  'In Development',
  'Code review',
  'In QA',
  'Tested on RC',
  'Done',
  'Rejected',
  'Discontinued',
] as const;

export const DONE = 'Done';

/** What the layer's `Bugs in Progress` counts: everything that is neither Backlog, Done nor Discontinued. */
export const IN_PROGRESS: readonly string[] = ['In Development', 'Code review', 'In QA', 'Tested on RC', 'Rejected'];

export type Scope = 'all' | 'progress' | 'backlog' | 'done';

export const SCOPES: readonly { readonly id: Scope; readonly label: string; readonly statuses?: readonly string[] }[] = [
  { id: 'all', label: 'All' },
  { id: 'progress', label: 'In progress', statuses: IN_PROGRESS },
  { id: 'backlog', label: 'Backlog', statuses: ['Backlog'] },
  { id: 'done', label: 'Done', statuses: [DONE] },
];

/** The four page filters. Each is one field in the shared selection group. */
export const FILTERS = [
  { id: 'priority', label: 'Priority', view: 'Priority', field: 'Priority Name' },
  { id: 'status', label: 'Status', view: 'Bugs', field: 'Status' },
  { id: 'assignee', label: 'Assignee', view: 'Bugs', field: 'Assignee' },
  { id: 'reporter', label: 'Reporter', view: 'Bugs', field: 'Reporter' },
] as const;

export type FilterId = (typeof FILTERS)[number]['id'];

export const priorityOf = (id: number) => PRIORITIES.find((p) => p.id === id);

/**
 * What the original workbook checked before it let a bug be created (its "Event Validate Bug Form"
 * action): a title and a description of at least ten characters that are not the same text, and a
 * priority. The story-point ceiling is this app's own, so a typo cannot store a huge estimate.
 */
export const RULES = { titleMin: 10, titleMax: 200, descriptionMin: 10, pointsMax: 100 } as const;
