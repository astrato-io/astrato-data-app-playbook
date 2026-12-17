import type { Ctx, View } from '../ctx';
import { PLATFORM } from '../palette';
import { card, compact, el, num, pct, secs, usd } from '../ui';

const CORE_STATS = [
  { label: 'Queries', measure: 'Queries', format: compact },
  { label: 'Avg duration', measure: 'Avg Duration (s)', format: secs },
  { label: 'Cache hit rate', measure: 'Cache Hit Rate', format: (v: number) => pct(v) },
  { label: 'Error rate', measure: 'Error Rate', format: (v: number) => pct(v, 2) },
  { label: 'Est. cost', measure: 'Est Cost USD', format: usd },
];

const CORE = ['Queries', 'Avg Duration (s)', 'Cache Hit Rate', 'Error Rate', 'Slow Query Share', 'GB Scanned', 'Est Cost USD'];

interface Lens {
  readonly id: string;
  readonly view: View;
  readonly title: string;
  readonly table: string;
  readonly carrier: string;
  readonly fields: readonly string[];
  readonly stats: readonly { label: string; measure: string; format: (v: number) => string }[];
  readonly charts: (ctx: Ctx, grid: HTMLElement) => void;
  readonly note: string;
}

const LENSES: readonly Lens[] = [
  {
    id: 'snowflake',
    view: 'Snowflake',
    title: 'Snowflake',
    table: 'ext_snowflake_query',
    carrier: 'JSON comment after the last -- in QUERY_TEXT, from ACCOUNT_USAGE.QUERY_HISTORY',
    fields: ['warehouse_size', 'compilation_time_ms', 'queued_overload_ms', 'bytes_spilled_to_remote_storage', 'credits_attributed_compute', 'percentage_scanned_from_cache', 'cortex_model'],
    stats: [
      { label: 'Compute credits', measure: 'Compute Credits', format: (v) => num(v, 1) },
      { label: 'Warehouse queue', measure: 'Warehouse Queue (s)', format: (v) => `${compact(v)} s` },
      { label: 'Remote spill', measure: 'Remote Spill GB', format: (v) => `${num(v, 1)} GB` },
    ],
    charts: (ctx, grid) => {
      ctx.charts.place(card(grid, 'Spill to storage by object', 'Local and remote spill: the slow P&L drill-through spills on every run', 'half'), () => ({
        type: 'bar', dims: ['Snowflake|Object Path'], measures: ['Local Spill GB', 'Remote Spill GB'], filters: ctx.f('Snowflake'), horizontal: true, topN: 6,
      }));
      ctx.charts.place(card(grid, 'Queueing by hour', 'FINANCE_WH queues on Monday mornings and at month end', 'half'), () => ({
        type: 'bar', dims: ['Snowflake|Hour', 'Snowflake|Warehouse'], measures: ['Warehouse Queue (s)'], filters: ctx.f('Snowflake'), stacked: true, sortBy: 'dimension',
      }));
    },
    note: 'Compute credits per query come from QUERY_ATTRIBUTION_HISTORY; QUERY_HISTORY alone only has cloud-services credits.',
  },
  {
    id: 'bigquery',
    view: 'BigQuery',
    title: 'BigQuery',
    table: 'ext_bigquery_job',
    carrier: 'Job labels in INFORMATION_SCHEMA.JOBS_BY_PROJECT: snake_case keys, dimensions as d1, d2…',
    fields: ['total_bytes_billed', 'total_slot_ms', 'priority', 'cache_hit', 'error_reason', 'dimension_keys', 'field_values'],
    stats: [
      { label: 'Bytes billed', measure: 'GB Billed', format: (v) => `${compact(v)} GB` },
      { label: 'Slot time', measure: 'Slot Hours', format: (v) => `${num(v, 1)} h` },
      { label: 'Jobs', measure: 'BigQuery Jobs', format: compact },
    ],
    charts: (ctx, grid) => {
      ctx.charts.place(card(grid, 'Bytes billed by object', 'One unpartitioned detail table drives most of the bill', 'half'), () => ({
        type: 'bar', dims: ['BigQuery|Object Path'], measures: ['GB Billed'], filters: ctx.f('BigQuery'), horizontal: true, topN: 8, colour: PLATFORM.BigQuery,
      }));
      ctx.charts.place(card(grid, 'Failed jobs by reason', '14 October: concurrent-query quota exceeded mid-morning', 'half'), () => ({
        type: 'bar', dims: ['BigQuery|Day', 'BigQuery|Error Reason'], measures: ['BigQuery Jobs'], stacked: true, sortBy: 'dimension',
        filters: ctx.f('BigQuery', [{ col: 'Error Reason', values: ['quotaExceeded', 'backendError', 'stopped', 'invalidQuery'] }]),
      }));
    },
    note: 'Every key is a job label: dimensions, measures and fields as d1…, m1… and f1…, and Data App keys as app_id, app_name, object_type and so on. Label values are lower case and encoded, so names are decoded on load and matched to layer fields by their normalised form.',
  },
  {
    id: 'clickhouse',
    view: 'ClickHouse',
    title: 'ClickHouse',
    table: 'ext_clickhouse_query',
    carrier: 'log_comment JSON in system.query_log',
    fields: ['memory_usage', 'read_rows', 'selected_marks', 'peak_threads_usage', 'query_cache_usage', 'normalized_query_hash', 'type'],
    stats: [
      { label: 'CPU time', measure: 'CPU Seconds', format: (v) => `${compact(v)} s` },
      { label: 'Peak memory', measure: 'Peak Memory GB', format: (v) => `${num(v, 2)} GB` },
      { label: 'Rows read', measure: 'Rows Read (M)', format: (v) => compact(v * 1e6) },
    ],
    charts: (ctx, grid) => {
      ctx.charts.place(card(grid, 'Peak memory by object', 'Route Efficiency’s pivot hit the 9.3 GiB limit on 22–23 October', 'half'), () => ({
        type: 'bar', dims: ['ClickHouse|Object Path'], measures: ['Peak Memory GB'], filters: ctx.f('ClickHouse'), horizontal: true, topN: 8, colour: PLATFORM.ClickHouse,
      }));
      ctx.charts.place(card(grid, 'Average memory per query', 'MB per query, by day', 'half'), () => ({
        type: 'line', dims: ['ClickHouse|Day'], measures: ['Avg Memory MB'], filters: ctx.f('ClickHouse'), colour: PLATFORM.ClickHouse,
      }));
    },
    note: 'The Astrato set-up keeps only QueryFinish rows; the unified core also keeps exceptions so error rates compare across platforms.',
  },
  {
    id: 'postgres',
    view: 'Postgres',
    title: 'Postgres (Supabase)',
    table: 'ext_postgres_statement',
    carrier: 'JSON comment in pg_stat_statements.query, snapshotted every 15 minutes',
    fields: ['queryid', 'calls', 'mean_exec_time', 'max_exec_time', 'stddev_exec_time', 'shared_blks_hit', 'snapshot_taken_at'],
    stats: [
      { label: 'Calls', measure: 'Postgres Calls', format: compact },
      { label: 'Mean execution', measure: 'Mean Exec Ms', format: (v) => `${num(v, 1)} ms` },
      { label: 'Buffer hit ratio', measure: 'Buffer Hit Ratio', format: (v) => pct(v, 2) },
    ],
    charts: (ctx, grid) => {
      ctx.charts.place(card(grid, 'Calls by statement', 'One row per object per 15-minute snapshot', 'half'), () => ({
        type: 'bar', dims: ['Postgres|Object Path'], measures: ['Postgres Calls'], filters: ctx.f('Postgres'), horizontal: true, topN: 8, colour: PLATFORM.Postgres,
      }));
      ctx.charts.place(card(grid, 'Mean and worst execution by asset', 'Milliseconds', 'half'), () => ({
        type: 'bar', dims: ['Postgres|Asset'], measures: ['Mean Exec Ms', 'Max Exec Ms'], filters: ctx.f('Postgres'),
      }));
    },
    note: 'pg_stat_statements ignores comments when it computes queryid, so a snapshot keeps the first Astrato comment it saw: user attribution is approximate.',
  },
];

export const renderPlatforms = (ctx: Ctx, host: HTMLElement): void => {
  const lens = LENSES.find((l) => l.view === ctx.state.platform) ?? LENSES[0]!;

  // ── core: the columns every source fills ──
  const coreHead = el('div', 'section-head');
  coreHead.append(el('p', 'eyebrow', 'Core model · tel_query_event'), el('h2', undefined, `${lens.title}: the shared measures`));
  host.append(coreHead);
  const core = el('div', 'stats stats-five');
  const coreCells = CORE_STATS.map((s) => {
    const cell = el('div', 'stat');
    const v = el('b', undefined, '…');
    cell.append(el('span', undefined, s.label), v);
    core.append(cell);
    return { s, v };
  });
  host.append(core);
  const coreGrid = el('div', 'grid');
  host.append(coreGrid);
  ctx.charts.place(card(coreGrid, 'Core measures by compute and layer', 'Warehouse, project, cluster or database the queries ran on', 'wide'), () => ({
    type: 'table',
    dims: ['Queries|Compute', 'Queries|Semantic Layer', 'Queries|Event Grain'],
    measures: CORE,
    labels: ['Compute', 'Semantic layer', 'Event grain', 'Queries', 'Avg s', 'Cache hit', 'Error rate', 'Slow share', 'GB scanned', 'Est. cost'],
    filters: ctx.f('Queries'),
    rows: 8,
  }));

  // ── extension: what only this source reports ──
  const section = el('section', 'lens');
  const head = el('div', 'lens-head');
  const titles = el('div');
  titles.append(el('p', 'eyebrow', `Extension · ${lens.table}`), el('h2', undefined, `What only ${lens.title} can tell you`));
  head.append(titles);
  section.append(head);

  const meta = el('div', 'lens-meta');
  const table = el('p');
  table.append('Joined 1:1 on ', el('code', undefined, 'event_id'), '. Metadata carrier: ', lens.carrier, '.');
  const chips = el('ul', 'chips');
  for (const f of lens.fields) chips.append(el('li', undefined, f));
  meta.append(table, chips);
  section.append(meta);

  const stats = el('div', 'stats');
  const cells = lens.stats.map((s) => {
    const cell = el('div', 'stat');
    const v = el('b', undefined, '…');
    cell.append(el('span', undefined, s.label), v);
    stats.append(cell);
    return { s, v };
  });
  section.append(stats);
  const grid = el('div', 'grid');
  section.append(grid);
  lens.charts(ctx, grid);
  section.append(el('p', 'footnote', lens.note));
  host.append(section);

  const paint = async () => {
    const [c, x] = await Promise.all([
      ctx.q([], CORE_STATS.map((s) => s.measure), ctx.f('Queries')).catch(() => []),
      ctx.q([], lens.stats.map((s) => s.measure), ctx.f(lens.view)).catch(() => []),
    ]);
    for (const cell of coreCells) cell.v.textContent = c.length ? cell.s.format(Number(c[0]![cell.s.measure])) : '–';
    for (const cell of cells) cell.v.textContent = x.length ? cell.s.format(Number(x[0]![cell.s.measure])) : '–';
  };
  ctx.onRefresh(paint);
  void paint();

  ctx.setExport(`${lens.id}-by-compute`, async () => {
    const cols = [...CORE, 'Active Users', 'Queue Seconds'];
    const rows = await ctx.q(['Queries|Compute', 'Queries|Semantic Layer', 'Queries|Asset'], cols, ctx.f('Queries'));
    return {
      columns: ['Compute', 'Semantic Layer', 'Asset', ...cols],
      rows: rows.map((r) => [r['Queries|Compute'], r['Queries|Semantic Layer'], r['Queries|Asset'], ...cols.map((m) => r[m])]),
    };
  });
};
