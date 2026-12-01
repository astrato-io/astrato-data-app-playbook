/**
 * Selectable KPI cards: the headline numbers, and the metric switcher for every card that follows
 * one.
 *
 * One query for every total, re-run only when the applied selections change. The pressed measure
 * is app state, not a selection, so pressing a card costs no KPI query. Value-only: the data has no
 * comparison period. Numbers count up from what the card showed to the new value.
 */

import type { MeasureChoice, ValueFormat } from './config';
import type { Catalog } from './fields';
import { countUp } from './motion';
import { measureQuery, runQuery, selectionFilters, toNumber } from './queries';
import type { SelectionLike } from './runtime';

const decimal1 = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const integer = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });

export const formatValue = (value: number | undefined, format: ValueFormat): string => {
  if (value === undefined) return '—';
  switch (format) {
    case 'count':
      return integer.format(value);
    // Rates are fractions in the layer (0.735 is 73.5%).
    case 'rate':
      return `${decimal1.format(value * 100)}%`;
    case 'days':
      return `${decimal1.format(value)} d`;
    case 'per1000':
      return decimal1.format(value);
  }
};

export interface KpiRow {
  readonly element: HTMLElement;
  refresh(applied: readonly SelectionLike[]): Promise<void>;
  press(measure: MeasureChoice): void;
}

export const createKpiRow = (
  app: Parameters<typeof runQuery>[0],
  catalog: Catalog,
  measures: readonly MeasureChoice[],
  onPress: (measure: MeasureChoice) => void,
): KpiRow => {
  const element = document.createElement('div');
  element.className = 'band band--kpis';
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', 'Measure shown in the cards');
  element.dataset.switcher = '';
  element.dataset.group = 'KPI cards';

  const cards = measures.map((measure, index) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'kpi glass';
    card.style.setProperty('--i', String(index));
    card.setAttribute('aria-pressed', 'false');
    card.dataset.measure = measure.name;
    card.dataset.objectId = `kpi:${measure.name}`;
    const label = document.createElement('span');
    label.className = 'kpi-label';
    label.textContent = measure.label;
    const value = document.createElement('span');
    value.className = 'kpi-value';
    value.textContent = '—';
    const note = document.createElement('span');
    note.className = 'kpi-note';
    note.textContent = measure.unit;
    card.append(label, value, note);
    card.addEventListener('click', () => onPress(measure));
    element.append(card);
    return { measure, card, value, note, shown: undefined as number | undefined };
  });

  // Two quick applies start two refreshes; only the newest may paint.
  let latest = 0;

  return {
    element,
    press(measure) {
      for (const card of cards) card.card.setAttribute('aria-pressed', String(card.measure === measure));
    },
    async refresh(applied) {
      const request = ++latest;
      element.dataset.state = 'loading';
      element.setAttribute('aria-busy', 'true');
      try {
        const table = await runQuery(app, {
          dimensions: [],
          calculations: measures.map((measure) => measureQuery(catalog, measure)),
          filters: selectionFilters(applied),
        });
        if (request !== latest) return;
        const row = table.rows[0] ?? [];
        cards.forEach((card, index) => {
          const next = toNumber(row[index]);
          const format = card.measure.format;
          if (next === undefined) card.value.textContent = '—';
          else countUp(card.value, card.shown ?? 0, next, (v) => formatValue(v, format));
          card.shown = next;
          card.note.textContent = card.measure.unit;
        });
        element.dataset.state = 'ready';
      } catch (error) {
        if (request !== latest) return;
        element.dataset.state = 'error';
        console.error('KPI query failed', error);
        for (const card of cards) {
          card.value.textContent = '—';
          card.note.textContent = 'Could not load';
        }
        throw error;
      } finally {
        if (request === latest) element.setAttribute('aria-busy', 'false');
      }
    },
  };
};
