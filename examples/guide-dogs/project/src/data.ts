/**
 * Queries, scopes and the period.
 *
 * `run` asks the engine for raw-column dimensions of one view and stored measures by name. The scope
 * (months, region, programme, breed, campaign, channel) becomes inList filters on whichever of those
 * columns the view really has, so one scope drives every table. Identical queries are cached.
 */

import type { Catalog } from './fields';
import type { AstratoApp } from './runtime';

export type Row = Record<string, string | number>;
export type Params = Readonly<Record<string, number>>;

export interface Scope {
  months?: readonly string[];
  region?: string;
  programme?: string;
  breed?: string;
  campaign?: string;
  channel?: string;
  /** Any other column of the view: `{ Stage: 'Awaiting match' }`. */
  extra?: Readonly<Record<string, string>>;
}

const SCOPE_COLUMNS: readonly [keyof Omit<Scope, 'extra'>, string][] = [
  ['months', 'Month'],
  ['region', 'Region'],
  ['programme', 'Programme'],
  ['breed', 'Breed'],
  ['campaign', 'Campaign'],
  ['channel', 'Channel'],
];

/** The filters a scope implies for one view, as field keys with plain string values. */
export const scopeFilters = (catalog: Catalog, view: string, scope: Scope | undefined): { fieldKey: string; values: string[] }[] => {
  if (!scope) return [];
  const out: { fieldKey: string; values: string[] }[] = [];
  for (const [key, column] of SCOPE_COLUMNS) {
    const v = scope[key];
    const values = Array.isArray(v) ? [...v] : typeof v === 'string' && v ? [v] : [];
    if (values.length && catalog.has(view, column)) out.push({ fieldKey: catalog.column(view, column), values });
  }
  for (const [column, value] of Object.entries(scope.extra ?? {})) if (value && catalog.has(view, column)) out.push({ fieldKey: catalog.column(view, column), values: [value] });
  return out;
};

export interface Data {
  run(view: string, dims: readonly string[], measures: readonly string[], scope?: Scope, params?: Params): Promise<Row[]>;
}

interface Engine {
  response?: { data?: unknown };
}

export const createData = (app: AstratoApp, catalog: Catalog): Data => {
  const cache = new Map<string, Promise<Row[]>>();

  const calculation = (name: string, label: string, params: Params | undefined): Record<string, unknown> => {
    const declared = catalog.parameters(name);
    const formula = Object.fromEntries(
      declared.flatMap((p) => {
        const value = params?.[p.name] ?? p.value;
        return value === undefined ? [] : [[`[${p.name}].[${p.dataType}]`, value]];
      }),
    );
    return { itemKey: catalog.measure(name).key, label, ...(Object.keys(formula).length ? { namedParameters: { formula, filter: {} } } : {}) };
  };

  const execute = async (view: string, dims: readonly string[], measures: readonly string[], scope: Scope | undefined, params: Params | undefined): Promise<Row[]> => {
    const query = {
      dimensions: dims.map((name) => ({ fieldKey: catalog.column(view, name), name })),
      calculations: measures.map((name, i) => calculation(name, `m${i}`, params)),
      filters: scopeFilters(catalog, view, scope).map((f) => ({ fieldKey: f.fieldKey, operator: 'inList', values: f.values.map((v) => ({ dataType: 'string', valueString: v })) })),
    };
    const result = (await app.client.hostServices.engine.getData({ semanticLayerId: app.dataBinding.semanticLayerId, query } as never)) as Engine;
    const data = result.response?.data;
    const rows = (Array.isArray(data) ? data : Object.values((data ?? {}) as Record<string, unknown>)) as unknown[][];
    return rows.map((r) => {
      const row: Row = {};
      dims.forEach((name, i) => {
        const v = r[i];
        row[name] = v === null || v === undefined ? '' : String(v);
      });
      measures.forEach((name, i) => {
        const v = r[dims.length + i];
        row[name] = v === null || v === undefined || v === '' ? Number.NaN : Number(v);
      });
      return row;
    });
  };

  return {
    run(view, dims, measures, scope, params) {
      const key = JSON.stringify([view, dims, measures, scope ?? null, params ?? null]);
      let hit = cache.get(key);
      if (!hit) {
        hit = execute(view, dims, measures, scope, params);
        cache.set(key, hit);
        hit.catch(() => cache.delete(key));
      }
      return hit;
    },
  };
};

// ── Period ───────────────────────────────────────────────────────────────────────────────────
export interface Period {
  readonly id: string;
  readonly label: string;
  readonly months: readonly string[];
}

export const shiftMonth = (m: string, by: number): string => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(Date.UTC(y!, (mo ?? 1) - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

export const periodChoices = (all: readonly string[]): Period[] => {
  const last = all.at(-1)!;
  const year = last.slice(0, 4);
  const qNum = Math.ceil(Number(last.slice(5)) / 3);
  return [
    { id: 'ytd', label: `${year} year to date`, months: all.filter((m) => m.startsWith(year)) },
    { id: 'q', label: `Q${qNum} ${year}`, months: all.slice(-3) },
    { id: 'l12', label: 'Last 12 months', months: all.slice(-12) },
    { id: 'm', label: 'Latest month', months: [last] },
  ];
};

export const n = (row: Row | undefined, key: string): number => (row ? Number(row[key]) : Number.NaN);
export const sum = (rows: readonly Row[], key: string): number => rows.reduce((s, r) => s + (Number.isFinite(Number(r[key])) ? Number(r[key]) : 0), 0);
