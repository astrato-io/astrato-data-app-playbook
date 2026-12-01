/**
 * Governed queries. Names go in (dimensions, stored measures), plain rows come out. Filters name
 * raw columns of the Subscriptions view; identical queries are answered from a cache.
 */

import type { Catalog } from './fields';
import type { AstratoApp } from './runtime';

export type Row = Record<string, string | number>;

export interface Filter {
  /** A field key such as `[Subscriptions].[Segment]`. */
  readonly field: string;
  readonly values: readonly string[];
  /** The column is a whole number: the engine refuses a string filter on one. */
  readonly int?: boolean;
}

export interface Data {
  run(dims: readonly string[], measures: readonly string[], filters?: readonly Filter[], options?: { fresh?: boolean }): Promise<Row[]>;
  /** The distinct values of a dimension, biggest MRR first. */
  values(dim: string): Promise<string[]>;
}

interface Engine {
  response?: { data?: unknown };
}

export const createData = (app: AstratoApp, catalog: Catalog): Data => {
  const cache = new Map<string, Promise<Row[]>>();

  const execute = async (dims: readonly string[], measures: readonly string[], filters: readonly Filter[]): Promise<Row[]> => {
    const query = {
      dimensions: dims.map((name) => {
        const d = catalog.dimension(name);
        return d.kind === 'dimension' ? { itemKey: d.key } : { fieldKey: d.key, name: d.name };
      }),
      calculations: measures.map((name, i) => ({ itemKey: catalog.measure(name).key, label: `m${i}` })),
      filters: filters
        .filter((f) => f.values.length)
        .map((f) => ({
          fieldKey: f.field,
          operator: 'inList',
          values: f.values.map((v) => (f.int ? { dataType: 'int', valueInt: Number(v) } : { dataType: 'string', valueString: v })),
        })),
    };
    const result = (await app.client.hostServices.engine.getData({ semanticLayerId: app.dataBinding.semanticLayerId, query } as never)) as Engine;
    const data = result.response?.data;
    const raw = (Array.isArray(data) ? data : Object.values((data ?? {}) as Record<string, unknown>)) as unknown[][];
    return raw.map((r) => {
      const row: Row = {};
      dims.forEach((name, i) => {
        const v = r[i];
        row[name] = v === null || v === undefined ? '' : String(v);
      });
      measures.forEach((name, i) => {
        row[name] = Number(r[dims.length + i]) || 0;
      });
      return row;
    });
  };

  const self: Data = {
    run(dims, measures, filters = [], options = {}) {
      const key = JSON.stringify([dims, measures, filters]);
      let hit = options.fresh ? undefined : cache.get(key);
      if (!hit) {
        hit = execute(dims, measures, filters);
        cache.set(key, hit);
        hit.catch(() => cache.delete(key));
      }
      return hit;
    },
    async values(dim) {
      const rows = await self.run([dim], ['MRR']);
      return rows.sort((a, b) => Number(b['MRR']) - Number(a['MRR'])).map((r) => String(r[dim]));
    },
  };
  return self;
};
