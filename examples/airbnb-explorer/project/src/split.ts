/**
 * A `split` object: the share of listings under each value of a few-valued column, drawn by the
 * app as labelled bars.
 *
 * It exists because a mounted chart shows a column's raw values and no operation relabels them —
 * `Host Is Superhost` reads `t` and `f`. Here every value passes through `valueLabels`. A click on a
 * row keeps only that value, page-wide, as a chart's "Keep only" would; a second click releases it.
 */

import type { Catalog } from './fields';
import { calculationFor, formatValue, selectionFilters } from './kpis';
import type { MountedObject, ObjectState } from './objects';
import { selectionKey, type AstratoApp, type SelectionLike } from './runtime';

export interface SplitHooks {
  applied(): readonly SelectionLike[];
  label(fieldKey: string, value: string): string;
  toggle(fieldKey: string, value: string, on: boolean): void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export const createSplit = (app: AstratoApp, catalog: Catalog, hooks: SplitHooks): MountedObject => {
  const host = el('div', 'object-host split');
  let latest = 0;

  const render = async (state: ObjectState) => {
    const request = ++latest;
    const field = catalog.dimension(state.dimension);
    const measure = catalog.measure(state.measure.name);
    const applied = hooks.applied();
    // Its own selection must not filter it: the other rows stay visible, dimmed, to click back to.
    const own = applied.find((selection) => selectionKey(selection) === field.key);
    host.dataset.status = 'loading';
    const result = (await app.client.hostServices.engine.getData({
      semanticLayerId: app.dataBinding.semanticLayerId,
      query: {
        dimensions: [{ fieldKey: field.column ?? field.key }],
        calculations: [calculationFor(measure, 'n', state.measure.aggregation)],
        filters: selectionFilters(applied.filter((selection) => selection !== own)),
        limit: 20,
      },
    } as never)) as { response?: { data?: Record<string, unknown[]> | unknown[][] } };
    if (request !== latest) return;
    const data = result.response?.data ?? [];
    const rows = ((Array.isArray(data) ? data : Object.values(data)) as unknown[][])
      .filter((row) => row[0] !== null && row[0] !== '')
      .map((row) => ({ value: String(row[0]), n: Number(row[1]) || 0 }))
      .sort((a, b) => b.n - a.n);
    const total = rows.reduce((sum, row) => sum + row.n, 0) || 1;
    const chosen = new Set((own?.values ?? []).map(String));

    const list = el('div', 'split-list');
    for (const row of rows) {
      const on = chosen.has(row.value);
      const item = el('button', `split-row${on ? ' is-on' : ''}${chosen.size && !on ? ' is-off' : ''}`);
      item.type = 'button';
      item.setAttribute('aria-pressed', String(on));
      const share = row.n / total;
      const top = el('span', 'split-top');
      top.append(
        el('span', 'split-label', hooks.label(field.key, row.value)),
        el('span', 'split-value', `${formatValue(row.n, state.measure.format)} · ${formatValue(share, 'percent1')}`),
      );
      const bar = el('span', 'split-bar');
      const fill = el('span', 'split-fill');
      fill.style.width = `${share * 100}%`;
      bar.append(fill);
      item.append(top, bar);
      item.title = on ? 'Show every value again' : `Keep only ${hooks.label(field.key, row.value)}`;
      item.addEventListener('click', () => hooks.toggle(field.key, row.value, !on));
      list.append(item);
    }
    host.replaceChildren(list);
    host.dataset.status = 'rendered';
  };

  return {
    host,
    selfDrawn: true,
    async render(state) {
      try {
        await render(state);
      } catch (error) {
        host.dataset.status = 'error';
        throw error;
      }
    },
  };
};
