/** Governed queries: column and measure names in, plain rows out. Identical queries share one request. */

import type { Catalog } from './catalog';
import type { AstratoApp } from './runtime';

export type Row = Record<string, string | number>;

export interface Filter {
  /** A field key such as `[Queries].[Platform]`. */
  readonly field: string;
  readonly values: readonly string[];
}

export type Query = (columns: readonly string[], measures: readonly string[], filters?: readonly Filter[]) => Promise<Row[]>;

interface EngineResult {
  response?: { data?: unknown };
}

const MAX_IN_FLIGHT = 4;
const RETRIES = 4;
const isRateLimit = (e: unknown) => /rate limit|429|too many/i.test(e instanceof Error ? e.message : String(e));
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

export const createQuery = (app: AstratoApp, catalog: Catalog): Query => {
  const cache = new Map<string, Promise<Row[]>>();
  // The tenant rate-limits bursts, so queries queue behind a small pool and back off when refused.
  let inFlight = 0;
  const waiting: (() => void)[] = [];
  const slot = async () => {
    while (inFlight >= MAX_IN_FLIGHT) await new Promise<void>((r) => waiting.push(r));
    inFlight++;
  };
  const release = () => {
    inFlight--;
    waiting.shift()?.();
  };

  const run = async (columns: readonly string[], measures: readonly string[], filters: readonly Filter[]): Promise<Row[]> => {
    const query = {
      dimensions: columns.map((c) => {
        const r = catalog.column(c);
        return { fieldKey: r.key, name: r.name };
      }),
      calculations: measures.map((m, i) => ({ itemKey: catalog.measure(m).key, label: `m${i}` })),
      filters: filters
        .filter((f) => f.values.length)
        .map((f) => ({ fieldKey: f.field, operator: 'inList', values: f.values.map((v) => ({ dataType: 'string', valueString: v })) })),
    };
    let result: EngineResult | undefined;
    for (let attempt = 0; ; attempt++) {
      await slot();
      try {
        result = (await app.client.hostServices.engine.getData({ semanticLayerId: app.dataBinding.semanticLayerId, query } as never)) as EngineResult;
        break;
      } catch (e) {
        if (!isRateLimit(e) || attempt >= RETRIES) throw e;
      } finally {
        release();
      }
      await sleep(1200 * 2 ** attempt + Math.random() * 400);
    }
    const data = result.response?.data;
    const raw = (Array.isArray(data) ? data : Object.values((data ?? {}) as Record<string, unknown>)) as unknown[][];
    return raw.map((r) => {
      const row: Row = {};
      columns.forEach((c, i) => (row[c] = r[i] === null || r[i] === undefined ? '' : String(r[i])));
      measures.forEach((m, i) => (row[m] = Number(r[columns.length + i]) || 0));
      return row;
    });
  };

  return (columns, measures, filters = []) => {
    const key = JSON.stringify([columns, measures, filters]);
    let hit = cache.get(key);
    if (!hit) {
      hit = run(columns, measures, filters);
      cache.set(key, hit);
      hit.catch(() => cache.delete(key));
    }
    return hit;
  };
};
