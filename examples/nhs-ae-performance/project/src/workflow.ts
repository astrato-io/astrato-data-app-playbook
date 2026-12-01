/**
 * Excel export and a mocked-up decision workflow (a scenario model with an approval trail).
 *
 * The scenario starts from the live baseline (revenue, cost of goods, average discount for whatever
 * is currently filtered) and re-prices it from five levers in the browser. Saving, submitting and
 * approving are mocked: the trail is kept in localStorage, nothing is written to the warehouse.
 */

import type { Catalog } from './fields';
import { calculationFor, dimensionFor, formatValue, runTable, selectionFilters } from './kpis';
import type { AstratoApp, SelectionLike } from './runtime';
import { toXlsx } from './xlsx';

const STORE = 'nhs-ae-scenarios';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const download = (name: string, blob: Blob) => {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const toast = (text: string) => {
  const t = el('div', 'toast', text);
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
};

/** One row per trust with the headline measures, for whatever filters are applied. */
export const exportToExcel = async (app: AstratoApp, catalog: Catalog, applied: readonly SelectionLike[]) => {
  const measures = ['Attendances', '4-Hour Performance %', '4-Hour Breaches', '12-Hour Waits from Arrival', '12-Hour Trolley Waits', 'Admission Rate'];
  const dims = ['Region', 'Trust'];
  const { rows } = await runTable(app, {
    dimensions: dims.map((d) => dimensionFor(catalog.dimension(d), d)),
    calculations: measures.map((m, i) => calculationFor(catalog.measure(m), `m${i}`)),
    filters: selectionFilters(applied),
  });
  const table = { columns: [...dims, ...measures], rows: rows.map((r) => r.map((v, i) => (i >= dims.length ? Number(v) : v))) };
  download(`nhs-ae-trusts-${new Date().toISOString().slice(0, 10)}.xlsx`, toXlsx(table as never));
  toast(`Excel exported (${rows.length} trusts)`);
};

type Status = 'Draft' | 'Submitted' | 'Approved' | 'Rejected';
interface Saved {
  id: number;
  name: string;
  status: Status;
  at: string;
  profit: number;
  margin: number;
}

const load = (): Saved[] => {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? '[]') as Saved[];
  } catch {
    return [];
  }
};
const save = (list: Saved[]) => {
  try {
    localStorage.setItem(STORE, JSON.stringify(list));
  } catch {
    // Not remembered; the session still shows it.
  }
};

const LEVERS = [
  { key: 'beds', label: 'Extra staffed beds per trust', min: 0, max: 60, step: 5, unit: ' beds' },
  { key: 'sdec', label: 'Same-day emergency care diversion', min: 0, max: 10, step: 0.5, unit: '%' },
  { key: 'discharge', label: 'Discharge delay reduction', min: 0, max: 30, step: 5, unit: '%' },
  { key: 'staff', label: 'Extra ED clinical cover', min: 0, max: 20, step: 1, unit: '%' },
] as const;

export const createScenarioPanel = (app: AstratoApp, catalog: Catalog, getApplied: () => readonly SelectionLike[]) => {
  const panel = el('aside', 'scenario');
  panel.hidden = true;
  const pct = (v: number) => formatValue(v, 'percent1');
  let base = { attendances: 0, perf: 0, waits12: 0 };
  let list = load();
  const levers: Record<string, number> = Object.fromEntries(LEVERS.map((l) => [l.key, 0]));
  const signed = (key: string, unit: string) => `${levers[key] > 0 ? '+' : ''}${levers[key]}${unit}`;

  /** Illustrative model: each lever adds percentage points to 4-hour performance, and 12-hour waits shrink with it. */
  const compute = () => {
    const gain = levers.beds * 0.08 + levers.sdec * 0.6 + levers.discharge * 0.15 + levers.staff * 0.25;
    const perf = Math.min(0.99, base.perf + gain / 100);
    const waits12 = Math.round(base.waits12 * Math.max(0.1, 1 - gain * 0.045));
    const breachesAvoided = Math.round(base.attendances * (perf - base.perf));
    return { perf, waits12, breachesAvoided };
  };

  const render = () => {
    panel.replaceChildren();
    const head = el('header', 'scenario-head');
    const close = el('button', 'icon-button', '✕');
    close.type = 'button';
    close.addEventListener('click', () => {
      panel.hidden = true;
    });
    head.append(el('h2', undefined, 'Capacity scenario'), close);
    panel.append(
      head,
      el('p', 'scenario-note', 'Models the effect of four capacity levers on the current selection (illustrative maths). Mocked workflow: plans and approvals are kept in this browser only.'),
    );

    const result = el('div', 'scenario-result');
    const renderResult = () => {
      const o = compute();
      result.replaceChildren();
      const line = (label: string, now: string, delta: string, good: boolean) => {
        const r = el('div', 'result-row');
        r.append(el('span', undefined, label), el('strong', undefined, now), el('em', good ? 'up' : 'down', delta));
        result.append(r);
      };
      line('4-hour performance', pct(o.perf), `${o.perf >= base.perf ? '+' : ''}${((o.perf - base.perf) * 100).toFixed(1)} pts`, o.perf >= base.perf);
      line('vs 78% interim target', `${((o.perf - 0.78) * 100).toFixed(1)} pts`, o.perf >= 0.78 ? 'met' : 'below', o.perf >= 0.78);
      line('vs 95% standard', `${((o.perf - 0.95) * 100).toFixed(1)} pts`, o.perf >= 0.95 ? 'met' : 'below', o.perf >= 0.95);
      line('4-hour breaches avoided', formatValue(o.breachesAvoided, 'integer'), 'per period', o.breachesAvoided > 0);
      line('12-hour waits', formatValue(o.waits12, 'integer'), `${o.waits12 <= base.waits12 ? '' : '+'}${formatValue(o.waits12 - base.waits12, 'integer')}`, o.waits12 <= base.waits12);
    };

    for (const lever of LEVERS) {
      const row = el('label', 'lever');
      const val = el('strong', undefined, signed(lever.key, lever.unit));
      const input = el('input');
      input.type = 'range';
      Object.assign(input, { min: String(lever.min), max: String(lever.max), step: String(lever.step), value: String(levers[lever.key]) });
      input.addEventListener('input', () => {
        levers[lever.key] = Number(input.value);
        val.textContent = signed(lever.key, lever.unit);
        renderResult();
      });
      const top = el('div', 'lever-top');
      top.append(el('span', undefined, lever.label), val);
      row.append(top, input);
      panel.append(row);
    }
    renderResult();
    panel.append(result);

    const name = el('input', 'scenario-name');
    name.placeholder = 'Name this plan, e.g. Winter 2026 same-day emergency care';
    const add = (status: Status) => {
      const o = compute();
      list = [{ id: Date.now(), name: name.value.trim() || 'Untitled scenario', status, at: new Date().toLocaleString('en-GB'), profit: o.perf, margin: o.breachesAvoided }, ...list];
      save(list);
      toast(status === 'Draft' ? 'Draft saved' : 'Submitted for approval');
      render();
    };
    const actions = el('div', 'scenario-actions');
    const draft = el('button', 'btn', 'Save draft');
    const submit = el('button', 'btn btn--primary', 'Submit for approval');
    draft.type = 'button';
    submit.type = 'button';
    draft.addEventListener('click', () => add('Draft'));
    submit.addEventListener('click', () => add('Submitted'));
    actions.append(draft, submit);
    panel.append(name, actions, el('h3', undefined, 'Decision trail'));

    if (!list.length) panel.append(el('p', 'scenario-note', 'No scenarios yet.'));
    for (const item of list) {
      const card = el('div', `trail trail--${item.status.toLowerCase()}`);
      const top = el('div', 'trail-top');
      top.append(el('strong', undefined, item.name), el('span', 'chip', item.status));
      card.append(top, el('p', undefined, `${item.at} · 4-hour ${pct(item.profit)} · ${formatValue(item.margin, 'integer')} breaches avoided`));
      if (item.status === 'Submitted' || item.status === 'Draft') {
        const decide = el('div', 'scenario-actions');
        const options: readonly Status[] = item.status === 'Draft' ? ['Submitted'] : ['Approved', 'Rejected'];
        for (const outcome of options) {
          const label = outcome === 'Submitted' ? 'Submit for approval' : outcome === 'Approved' ? 'Approve (as COO)' : 'Reject';
          const button = el('button', 'btn', label);
          button.type = 'button';
          button.addEventListener('click', () => {
            item.status = outcome;
            save(list);
            toast(outcome === 'Submitted' ? 'Submitted for approval' : `Scenario ${outcome.toLowerCase()}`);
            render();
          });
          decide.append(button);
        }
        card.append(decide);
      }
      panel.append(card);
    }
  };

  const open = async () => {
    panel.hidden = false;
    const names = ['Attendances', '4-Hour Performance %', '12-Hour Waits from Arrival'];
    const { rows } = await runTable(app, {
      dimensions: [],
      calculations: names.map((n, i) => calculationFor(catalog.measure(n), `b${i}`)),
      filters: selectionFilters(getApplied()),
    });
    const r = rows[0] ?? [];
    base = { attendances: Number(r[0]) || 0, perf: Number(r[1]) || 0, waits12: Number(r[2]) || 0 };
    render();
  };

  return { element: panel, open };
};
