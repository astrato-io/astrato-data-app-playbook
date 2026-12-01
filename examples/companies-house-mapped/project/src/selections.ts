/**
 * The filter bar the packages do not ship.
 *
 * Clicking a bar or a pie slice writes a *pending* selection into the chart's selection group and
 * highlights the matching points elsewhere. Nothing is filtered until the page applies them, and
 * the visualization packages deliberately ship no control that does — the workbook's filter pane,
 * with its Apply and its chips, is part of the Workbook Editor. Without this bar the charts look
 * interactive and never filter, which is what "no way to apply selections" looks like from the
 * outside.
 *
 * Manual mode on purpose. Applying turns into one query per mounted chart in the group, so
 * auto-applying on every brush turns a drag across a bar chart into a burst of queries.
 */

import { GROUP, type AstratoApp } from './runtime';

/** Charts only share selections when they share this. */
export const SELECTION_GROUP = GROUP;

interface SelectionLike {
  readonly field?: { readonly fieldKey?: unknown; readonly name?: unknown };
  readonly values?: readonly unknown[];
}

type SelectionService = AstratoApp['client']['hostServices']['selections'];

/** The field a selection is on, as a reader would name it. */
const fieldName = (selection: SelectionLike): string => {
  const field = selection.field ?? {};
  if (typeof field.name === 'string') return field.name;
  // `[View].[Column]` — show the column, which is what the chart's axis is labelled with.
  if (typeof field.fieldKey === 'string') {
    const column = /\[([^\]]+)\]$/.exec(field.fieldKey)?.[1] ?? field.fieldKey;
    // Filters sit on the raw columns behind the dimensions (app.ts); name them as the page does.
    return ({ 'Post Town': 'Town', Age_Band: 'Age band', Status_Group: 'Status', 'Company Name': 'Company' } as Record<string, string>)[column] ?? column.replaceAll('_', ' ');
  }
  return 'Field';
};

const describe = (selection: SelectionLike): string => {
  const values = (selection.values ?? []).map((value) => String(value));
  const shown = values.slice(0, 3).join(', ');
  return `${fieldName(selection)}: ${values.length > 3 ? `${shown} +${values.length - 3}` : shown}`;
};

export interface SelectionBar {
  readonly element: HTMLElement;
  /** The selections currently filtering the sheet. */
  applied(): readonly { field?: { fieldKey?: unknown }; values?: readonly unknown[] }[];
  /** Fires when what is actually filtering changes — not when a pending selection is drawn. */
  onApplied(listener: () => void): () => void;
}

export const createSelectionBar = (app: AstratoApp): SelectionBar => {
  const selections: SelectionService = app.client.hostServices.selections;
  selections.setSelectionMode?.('manual', SELECTION_GROUP);

  /*
   * funnel-io keeps this bar in its own row, always present, because appearing and vanishing made
   * the board jump. Here it lives at the right end of the filter row instead, so it can appear
   * only when something is selected without moving anything below it.
   */
  const element = document.createElement('section');
  element.className = 'apply-bar';
  element.setAttribute('aria-label', 'Filters applied');

  const chips = document.createElement('div');
  chips.className = 'selection-chips';


  /*
   * Confirm and discard as icon buttons at the right end, the way Astrato's own filter bar puts
   * them: the bar is read left to right — what is filtered, then what to do about it — and two
   * word-width buttons at that end crowd the chips they belong to.
   */
  const iconButton = (className: string, label: string, glyph: string): HTMLButtonElement => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = className;
    element.setAttribute('aria-label', label);
    element.title = label;
    element.textContent = glyph;
    return element;
  };

  /*
   * Three controls, each shown only when it has something to do.
   *
   * Discard and apply belong to a pending selection and mean nothing without one, so they appear
   * with the first pending chip and go again when it is applied — which is also what tells you at a
   * glance that a chip is still pending. Clear all belongs to whatever is filtering, pending or
   * applied, and sits with the chips rather than with the pair.
   */
  const clearAll = document.createElement('button');
  clearAll.type = 'button';
  clearAll.className = 'selection-clear-all';
  clearAll.textContent = 'Clear all';
  clearAll.addEventListener('click', () => selections.clearAllSelections(SELECTION_GROUP));

  const discard = iconButton('selection-clear', 'Discard pending filters', '✕');
  discard.addEventListener('click', () => selections.clearPendingSelections(SELECTION_GROUP));

  const apply = iconButton('selection-apply', 'Apply pending filters', '✓');
  apply.addEventListener('click', () => selections.applyPendingSelections(SELECTION_GROUP));

  element.append(chips, clearAll, discard, apply);

  const chip = (selection: SelectionLike, state: 'pending' | 'applied'): HTMLElement => {
    const item = document.createElement('span');
    item.className = 'selection-chip';
    item.dataset.state = state;
    item.title = describe(selection);

    // A count badge and the field, as Astrato's chips read: how many values, on what.
    const badge = document.createElement('span');
    badge.className = 'selection-chip-count';
    badge.textContent = String((selection.values ?? []).length);

    const label = document.createElement('span');
    label.className = 'selection-chip-label';
    label.textContent = fieldName(selection);

    item.append(badge, label);
    const fieldKey = selection.field?.fieldKey;
    if (typeof fieldKey === 'string') {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'selection-remove';
      remove.setAttribute('aria-label', `Remove ${describe(selection)}`);
      remove.title = `Remove ${describe(selection)}`;
      remove.textContent = '×';
      // `removeSelection` emits synchronously from inside the subscriber that is rebuilding these
      // chips, so it is called from a click rather than from the render itself.
      remove.addEventListener('click', () => selections.removeSelection(SELECTION_GROUP, { fieldKey }));
      item.append(remove);
    }
    return item;
  };

  const appliedListeners = new Set<() => void>();
  let appliedSignature = '';
  let appliedNow: readonly SelectionLike[] = [];

  selections.onActiveSelectionChange(SELECTION_GROUP).subscribe((state) => {
    const applied = (state.applied ?? []) as SelectionLike[];
    appliedNow = applied;
    const pending = (state.pending ?? []) as SelectionLike[];
    const all = [
      ...applied.map((selection) => chip(selection, 'applied')),
      ...pending.map((selection) => chip(selection, 'pending')),
    ];
    // Shown only when something is filtering or pending (Karl, 2026-09-28: a standing "No filters
    // applied" line was chrome for nothing). It sits at the end of the filter row, so showing it
    // moves nothing below.
    chips.replaceChildren(...all);
    element.hidden = all.length === 0;
    clearAll.hidden = all.length === 0;
    discard.hidden = pending.length === 0;
    apply.hidden = pending.length === 0;

    // Pending selections change on every brush and filter nothing, so only a change to what is
    // applied is worth re-querying for.
    const signature = JSON.stringify(applied.map((selection) => [selection.field?.fieldKey, selection.values]));
    if (signature !== appliedSignature) {
      appliedSignature = signature;
      for (const listener of appliedListeners) listener();
    }
  });

  return {
    element,
    applied: () => appliedNow,
    onApplied(listener) {
      appliedListeners.add(listener);
      return () => appliedListeners.delete(listener);
    },
  };
};
