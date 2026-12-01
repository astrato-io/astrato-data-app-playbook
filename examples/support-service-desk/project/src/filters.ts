/**
 * The four page filters (priority, status, assignee, reporter), and what the rest of the page needs
 * to know about them.
 *
 * The control is `astrato-app-filter-bar`: chips for what is applied, an editor behind each, a field
 * picker limited to these four fields, and Clear all. It joins the shared selection group, so the
 * same state filters the headline numbers, the table and the side cards (data.ts passes the applied
 * selections to every query). Selections apply the moment they are made, so the bar runs in auto
 * mode and there is no Apply step. This module mounts it and watches the group: `applied()` and
 * `onApplied()` drive the refresh, `describe()` the header's scope line. The bar's row has a fixed
 * height, so applying or clearing a filter moves nothing below it.
 */

import { createDefaultVSpec, createVisualizationRuntime, registry } from '@astrato-io/visualizations';
import { applyRuntimeOperations } from '@astrato-io/visualizations/operations';

import { FILTERS, type FilterId } from './config';
import type { User } from './data';
import { fieldKey } from './queries';
import { GROUP, selectionKey, type AstratoApp, type SelectionLike } from './runtime';
import type { Catalog } from './fields';
import { el } from './ui';

export interface Filters {
  /** The host the filter bar mounts into; place it in the layout, then call `mount`. */
  readonly element: HTMLElement;
  /** Mounts the filter bar into `element`. Call once, after `element` is in the document. */
  mount(): Promise<void>;
  applied(): readonly SelectionLike[];
  onApplied(listener: () => void): void;
  setUsers(users: readonly User[]): void;
  /** "Priority: Critical", one per applied filter, for the header's scope line. */
  describe(): string[];
  clearAll(): void;
}

export const createFilters = (app: AstratoApp, catalog: Catalog): Filters => {
  const selections = app.client.hostServices.selections;
  selections.setSelectionMode?.('auto', GROUP);

  const element = el('div', 'app-filters');
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', 'Filters');

  let users = new Map<string, User>();
  const keys = new Map(FILTERS.map((f) => [f.id, fieldKey(catalog, f.view, f.field)]));

  const display = (id: FilterId, value: string): string =>
    id === 'assignee' || id === 'reporter' ? (users.get(value)?.name ?? value) : value;

  const listeners = new Set<() => void>();
  let appliedNow: readonly SelectionLike[] = [];
  let signature = '';

  const describe = (): string[] =>
    FILTERS.flatMap((filter) => {
      const key = keys.get(filter.id)!;
      const value = appliedNow.find((s) => selectionKey(s) === key)?.values?.map(String)[0] ?? '';
      return value ? [`${filter.label}: ${display(filter.id, value)}`] : [];
    });

  selections.onActiveSelectionChange(GROUP).subscribe((state) => {
    appliedNow = (state.applied ?? []) as SelectionLike[];
    const next = JSON.stringify(appliedNow.map((s) => [selectionKey(s), s.values]));
    if (next !== signature) {
      signature = next;
      for (const listener of listeners) listener();
    }
  });

  const mount = async () => {
    const runtime = createVisualizationRuntime({ client: app.client, registry });
    const id = 'app-filters';
    runtime.createInstance({
      id,
      type: 'astrato-app-filter-bar',
      groupId: GROUP,
      vSpec: createDefaultVSpec('astrato-app-filter-bar') as never,
      dataBinding: { ...app.dataBinding, fieldMetadata: catalog.metadata } as never,
    });
    await applyRuntimeOperations({
      runtime,
      instanceId: id,
      operationRequests: [
        { id: 'mode', name: 'setAppFilterBarSelectionMode', payload: 'auto' },
        { id: 'fields', name: 'setAppFilterBarSelectableFieldKeys', payload: [...keys.values()] },
        { id: 'associative', name: 'setAppFilterBarAssociativeFilterEnabled', payload: false },
      ],
    });
    await runtime.mount(element, id);
  };

  return {
    element,
    mount,
    applied: () => appliedNow,
    onApplied: (listener) => void listeners.add(listener),
    setUsers(list) {
      users = new Map(list.map((u) => [u.email, u]));
    },
    describe,
    clearAll: () => selections.clearAllSelections(GROUP),
  };
};
