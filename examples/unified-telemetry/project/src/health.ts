/**
 * Recommendations from telemetry: rules over the core (latency, errors, queueing) and over the
 * connected source's extension (spill, bytes billed, memory, buffer hits). Each rule compares the
 * last 7 days with the 21 before; a metric that has grown 25% or more is "off-track" and is raised
 * one severity level.
 */

import type { Ctx } from './ctx';
import type { Row } from './query';

export type Severity = 'Critical' | 'Warning' | 'Watch';

export interface Recommendation {
  readonly severity: Severity;
  readonly asset: string;
  readonly category: string;
  readonly finding: string;
  readonly action: string;
  readonly impact: string;
  /** Last 7 days against the 21 before, as a ratio minus 1; undefined when there is no baseline. */
  readonly change?: number;
  readonly offTrack: boolean;
}

export interface Rule {
  readonly platform: string;
  readonly category: string;
  readonly test: string;
}

export const RULES: readonly Rule[] = [
  { platform: 'All', category: 'Latency', test: 'A workbook or Data App averaging over 5 s per query, or any object averaging over 15 s (critical)' },
  { platform: 'All', category: 'Errors', test: 'Error rate over 1.5% (warning) or 5% (critical)' },
  { platform: 'All', category: 'Trend', test: 'Key metric up 25% or more, last 7 days vs the 21 before: off-track, one level more severe' },
  { platform: 'Snowflake', category: 'Spilling', test: 'Over 0.5 GB remote spill (critical) or 5 GB local spill (warning) in the period' },
  { platform: 'Snowflake', category: 'Compute size', test: 'Workbooks that spill remotely or over 20 GB locally: one warehouse size up, or a dedicated warehouse' },
  { platform: 'Snowflake', category: 'Queueing', test: 'A warehouse spends over 5% of its query time queued (15%: critical)' },
  { platform: 'BigQuery', category: 'Scan cost', test: 'Over 2 GB billed per job' },
  { platform: 'ClickHouse', category: 'Memory', test: 'Peak memory over 80% of the 9.31 GiB per-query limit (90%: critical)' },
  { platform: 'Postgres', category: 'Cache', test: 'Buffer hit ratio under 99%' },
];

const LIMIT_GB = 9.31 * 1.073741824; // max_memory_usage, GiB to GB
const SIZES = ['X-Small', 'Small', 'Medium', 'Large', 'X-Large', '2X-Large'];
const next = (size: string) => SIZES[Math.min(SIZES.length - 1, SIZES.indexOf(size) + 1)] ?? 'Large';
const up = (s: Severity): Severity => (s === 'Watch' ? 'Warning' : 'Critical');
const MIN_QUERIES = 40;

const n = (r: Row | undefined, k: string): number => Number(r?.[k] ?? NaN);
const fmt = (v: number, d = 1) => v.toLocaleString('en-GB', { maximumFractionDigits: d, minimumFractionDigits: d });
const byKey = (rows: Row[], col: string) => new Map(rows.map((r) => [String(r[col]), r]));

/** Ratio of the last 7 days to the 21 before, both as per-day rates when `perDay`. */
const changeOf = (now: number, before: number, perDay: boolean): number | undefined => {
  const a = perDay ? now / 7 : now;
  const b = perDay ? before / 21 : before;
  return Number.isFinite(a) && Number.isFinite(b) && b > 0 ? a / b - 1 : undefined;
};

export const recommend = async (ctx: Ctx): Promise<Recommendation[]> => {
  const platform = ctx.state.platform;
  const days = ctx.daysInScope();
  const last = days.slice(-7);
  const prior = days.slice(-28, -7);
  const window = (view: Parameters<Ctx['f']>[0], d: string[]) => ctx.f(view, [{ col: 'Day', values: d }]);

  const coreM = ['Queries', 'Avg Duration (s)', 'Error Rate', 'Queue Seconds', 'Total Duration (h)', 'Est Cost USD', 'Slow Query Share'];
  const [core, coreLast, corePrior, objects, errors] = await Promise.all([
    ctx.q(['Queries|Asset'], coreM, ctx.f('Queries')),
    ctx.q(['Queries|Asset'], ['Avg Duration (s)', 'Error Rate'], window('Queries', last)),
    ctx.q(['Queries|Asset'], ['Avg Duration (s)', 'Error Rate'], window('Queries', prior)),
    ctx.q(['Queries|Asset', 'Queries|Sheet', 'Queries|Object'], ['Avg Duration (s)', 'Queries', 'Est Cost USD'], ctx.f('Queries', [{ col: 'Query Type', values: ['Query'] }])),
    ctx.q(['Queries|Asset', 'Queries|Error Message'], ['Failed Queries'], ctx.f('Queries', [{ col: 'Status', values: ['Error', 'Cancelled'] }])),
  ]);
  const L = byKey(coreLast, 'Queries|Asset');
  const P = byKey(corePrior, 'Queries|Asset');
  const worst = (asset: string, by: string) =>
    objects
      .filter((o) => o['Queries|Asset'] === asset && n(o, 'Queries') >= 10)
      .sort((a, b) => n(b, by) - n(a, by))[0];
  const objName = (o: Row | undefined) => (o ? `${o['Queries|Sheet']} / ${o['Queries|Object']}` : 'its heaviest object');
  const topError = (asset: string) =>
    errors.filter((e) => e['Queries|Asset'] === asset).sort((a, b) => n(b, 'Failed Queries') - n(a, 'Failed Queries'))[0];

  const recs: Recommendation[] = [];
  const add = (r: Omit<Recommendation, 'offTrack' | 'severity'> & { severity: Severity }) => {
    const offTrack = (r.change ?? 0) >= 0.25;
    recs.push({ ...r, severity: offTrack ? up(r.severity) : r.severity, offTrack });
  };

  // ── core rules: every source ──
  for (const a of core) {
    const asset = String(a['Queries|Asset']);
    if (n(a, 'Queries') < MIN_QUERIES) continue;
    const avg = n(a, 'Avg Duration (s)');
    const durChange = changeOf(n(L.get(asset), 'Avg Duration (s)'), n(P.get(asset), 'Avg Duration (s)'), false);
    if (avg > 5 || (durChange ?? 0) >= 0.25) {
      const slow = worst(asset, 'Avg Duration (s)');
      add({
        severity: avg > 15 ? 'Critical' : avg > 5 ? 'Warning' : 'Watch',
        asset,
        category: 'Latency',
        finding: `Averages ${fmt(avg, 2)} s per query; ${fmt(n(a, 'Slow Query Share') * 100)}% take over 5 s. Slowest: ${objName(slow)} at ${fmt(n(slow, 'Avg Duration (s)'), 1)} s.`,
        action: `Pre-aggregate or materialise the data behind ${objName(slow)}, and cache it for its busiest hours.`,
        impact: `${fmt(n(a, 'Total Duration (h)'))} h of query time in the period.`,
        change: durChange,
      });
    }
    const err = n(a, 'Error Rate');
    if (err > 0.015) {
      const e = topError(asset);
      add({
        severity: err > 0.05 ? 'Critical' : 'Warning',
        asset,
        category: 'Errors',
        finding: `${fmt(err * 100, 2)}% of queries fail. Most common: “${String(e?.['Queries|Error Message'] ?? 'unknown')}”`,
        action: /timeout/i.test(String(e?.['Queries|Error Message'])) ? 'Raise the statement timeout for this workbook only after fixing the slow object; a larger warehouse also shortens the run.' : 'Review the failing objects and the source limits behind this error.',
        impact: `${fmt(n(a, 'Queries') * err, 0)} failed queries in the period.`,
        change: changeOf(n(L.get(asset), 'Error Rate'), n(P.get(asset), 'Error Rate'), false),
      });
    }
  }

  // ── object rule: one slow object hides inside a workbook's average ──
  const [objLast, objPrior] = await Promise.all([
    ctx.q(['Queries|Object Path'], ['Avg Duration (s)'], window('Queries', last)),
    ctx.q(['Queries|Object Path'], ['Avg Duration (s)'], window('Queries', prior)),
  ]);
  const OL = byKey(objLast, 'Queries|Object Path');
  const OP = byKey(objPrior, 'Queries|Object Path');
  for (const o of objects) {
    const avg = n(o, 'Avg Duration (s)');
    if (n(o, 'Queries') < 20 || !(avg > 15)) continue;
    const asset = String(o['Queries|Asset']);
    const path = `${asset} / ${o['Queries|Sheet']} / ${o['Queries|Object']}`;
    add({
      severity: 'Critical',
      asset,
      category: 'Latency',
      finding: `${o['Queries|Sheet']} / ${o['Queries|Object']} averages ${fmt(avg)} s over ${fmt(n(o, 'Queries'), 0)} queries.`,
      action: `Pre-aggregate the data behind ${o['Queries|Sheet']} / ${o['Queries|Object']}, or limit it to a drill on a filtered selection; check the spill and compute recommendations for the same workbook.`,
      impact: `About ${fmt((avg * n(o, 'Queries')) / 3600)} h of waiting in the period from one object.`,
      change: changeOf(n(OL.get(path), 'Avg Duration (s)'), n(OP.get(path), 'Avg Duration (s)'), false),
    });
  }

  // ── extension rules: the connected source only ──
  if (platform === 'Snowflake') {
    const cols = ['Snowflake|Asset', 'Snowflake|Warehouse', 'Snowflake|Warehouse Size'];
    const m = ['Snowflake Queries', 'Local Spill GB', 'Remote Spill GB', 'Compute Credits'];
    const whCols = ['Snowflake|Warehouse', 'Snowflake|Warehouse Size'];
    const whM = ['Warehouse Queue (s)', 'Snowflake Queries', 'Avg Execution Ms'];
    const [all, l7, p21, wh, wl7, wp21] = await Promise.all([
      ctx.q(cols, m, ctx.f('Snowflake')),
      ctx.q(['Snowflake|Asset'], ['Local Spill GB', 'Remote Spill GB'], window('Snowflake', last)),
      ctx.q(['Snowflake|Asset'], ['Local Spill GB', 'Remote Spill GB'], window('Snowflake', prior)),
      ctx.q(whCols, whM, ctx.f('Snowflake')),
      ctx.q(['Snowflake|Warehouse'], ['Warehouse Queue (s)'], window('Snowflake', last)),
      ctx.q(['Snowflake|Warehouse'], ['Warehouse Queue (s)'], window('Snowflake', prior)),
    ]);
    const wl = byKey(wl7, 'Snowflake|Warehouse');
    const wp = byKey(wp21, 'Snowflake|Warehouse');
    for (const w of wh) {
      const name = String(w['Snowflake|Warehouse']);
      const queue = n(w, 'Warehouse Queue (s)');
      const exec = (n(w, 'Avg Execution Ms') * n(w, 'Snowflake Queries')) / 1000;
      const share = queue / (queue + exec);
      if (!(share > 0.05)) continue;
      add({
        severity: share > 0.15 ? 'Critical' : 'Warning',
        asset: `${name} warehouse`,
        category: 'Queueing',
        finding: `${fmt(share * 100)}% of query time on ${name} (${String(w['Snowflake|Warehouse Size'])}) is spent queued: ${fmt(queue / 3600)} h in the period.`,
        action: `Allow ${name} a second cluster (multi-cluster, max 2), or schedule a resize to ${next(String(w['Snowflake|Warehouse Size']))} for Monday mornings and month end.`,
        impact: 'Queueing slows every workbook on the warehouse at once.',
        change: n(wp.get(name), 'Warehouse Queue (s)') > 60 ? changeOf(n(wl.get(name), 'Warehouse Queue (s)'), n(wp.get(name), 'Warehouse Queue (s)'), true) : undefined,
      });
    }
    const l = byKey(l7, 'Snowflake|Asset');
    const p = byKey(p21, 'Snowflake|Asset');
    for (const r of all) {
      const asset = String(r['Snowflake|Asset']);
      const local = n(r, 'Local Spill GB');
      const remote = n(r, 'Remote Spill GB');
      if (remote < 0.5 && local < 5) continue;
      const spillNow = n(l.get(asset), 'Local Spill GB') + n(l.get(asset), 'Remote Spill GB');
      const spillBefore = n(p.get(asset), 'Local Spill GB') + n(p.get(asset), 'Remote Spill GB');
      // Only call a trend when the baseline is material, so a small spill does not look like a surge.
      const change = spillBefore / 21 > 0.5 ? changeOf(spillNow, spillBefore, true) : undefined;
      const size = String(r['Snowflake|Warehouse Size']);
      const wh = String(r['Snowflake|Warehouse']);
      add({
        severity: remote >= 0.5 ? 'Critical' : 'Warning',
        asset,
        category: 'Spilling',
        finding: `Spilled ${fmt(local)} GB to local disk and ${fmt(remote)} GB to remote storage on ${wh} (${size}).`,
        action: 'Cut the rows each query sorts or joins (filter earlier, aggregate first) so the work fits in memory.',
        impact: remote >= 0.5 ? 'Remote spill is the slowest path in Snowflake: each spilled query runs several times longer.' : 'Local spill slows queries; it turns into remote spill as the data grows.',
        change,
      });
      if (remote < 0.5 && local < 20) continue;
      add({
        severity: 'Warning',
        asset,
        category: 'Compute size',
        finding: `Runs on ${wh}, a ${size} warehouse, and does not fit in its memory.`,
        action: `Give ${asset} a dedicated ${next(size)} warehouse, or move ${wh} up to ${next(size)} while it is in use.`,
        impact: `Each size step doubles credits per hour but also memory and local disk; when spilling stops, runs often finish in half the time, so cost changes little. Now ${fmt(n(r, 'Compute Credits'), 2)} credits in the period.`,
        change,
      });
    }
  }
  if (platform === 'BigQuery') {
    const [all, l7, p21] = await Promise.all([
      ctx.q(['BigQuery|Asset'], ['BigQuery Jobs', 'GB Billed', 'Slot Hours'], ctx.f('BigQuery')),
      ctx.q(['BigQuery|Asset'], ['BigQuery Jobs', 'GB Billed'], window('BigQuery', last)),
      ctx.q(['BigQuery|Asset'], ['BigQuery Jobs', 'GB Billed'], window('BigQuery', prior)),
    ]);
    const l = byKey(l7, 'BigQuery|Asset');
    const p = byKey(p21, 'BigQuery|Asset');
    for (const r of all) {
      const asset = String(r['BigQuery|Asset']);
      const perJob = n(r, 'GB Billed') / n(r, 'BigQuery Jobs');
      if (!(perJob > 2)) continue;
      const costly = worst(asset, 'Est Cost USD');
      add({
        severity: perJob > 5 ? 'Critical' : 'Warning',
        asset,
        category: 'Scan cost',
        finding: `Bills ${fmt(perJob)} GB per job (${fmt(n(r, 'GB Billed'), 0)} GB in the period). Costliest object: ${objName(costly)}.`,
        action: `Partition and cluster the table behind ${objName(costly)} on date, and require a partition filter; or build a materialised view at the grain it shows.`,
        impact: `${fmt(n(r, 'Slot Hours'))} slot hours in the period.`,
        change: changeOf(n(l.get(asset), 'GB Billed') / n(l.get(asset), 'BigQuery Jobs'), n(p.get(asset), 'GB Billed') / n(p.get(asset), 'BigQuery Jobs'), false),
      });
    }
  }
  if (platform === 'ClickHouse') {
    const [all, l7, p21] = await Promise.all([
      ctx.q(['ClickHouse|Asset'], ['ClickHouse Queries', 'Peak Memory GB', 'Avg Memory MB'], ctx.f('ClickHouse')),
      ctx.q(['ClickHouse|Asset'], ['Peak Memory GB', 'Avg Memory MB'], window('ClickHouse', last)),
      ctx.q(['ClickHouse|Asset'], ['Peak Memory GB', 'Avg Memory MB'], window('ClickHouse', prior)),
    ]);
    const l = byKey(l7, 'ClickHouse|Asset');
    const p = byKey(p21, 'ClickHouse|Asset');
    for (const r of all) {
      const asset = String(r['ClickHouse|Asset']);
      const recent = n(l.get(asset), 'Peak Memory GB') / LIMIT_GB;
      const share = n(r, 'Peak Memory GB') / LIMIT_GB;
      if (!(Math.max(share, recent || 0) >= 0.8)) continue;
      add({
        severity: Math.max(share, recent || 0) >= 0.9 ? 'Critical' : 'Warning',
        asset,
        category: 'Memory',
        finding:
          share >= 1
            ? `Hit the ${fmt(LIMIT_GB)} GB per-query memory limit in the period (queries failed), and peaked at ${fmt(recent * 100, 0)}% of it in the last 7 days.`
            : `Peak memory reached ${fmt(share * 100, 0)}% of the ${fmt(LIMIT_GB)} GB per-query limit.`,
        action: 'Pre-aggregate with a materialised view, or run this workbook on a larger replica with a higher max_memory_usage.',
        impact: 'Past the limit, queries fail with MEMORY_LIMIT_EXCEEDED.',
        // Average memory per query is the steadier trend; peaks are dominated by one-off incidents.
        change: changeOf(n(l.get(asset), 'Avg Memory MB'), n(p.get(asset), 'Avg Memory MB'), false),
      });
    }
  }
  if (platform === 'Postgres') {
    const all = await ctx.q(['Postgres|Asset'], ['Postgres Calls', 'Buffer Hit Ratio', 'Mean Exec Ms', 'Max Exec Ms'], ctx.f('Postgres'));
    for (const r of all) {
      const hit = n(r, 'Buffer Hit Ratio');
      if (!(hit < 0.99)) continue;
      add({
        severity: 'Watch',
        asset: String(r['Postgres|Asset']),
        category: 'Cache',
        finding: `Buffer hit ratio ${fmt(hit * 100, 2)}%; worst run ${fmt(n(r, 'Max Exec Ms'), 0)} ms against a ${fmt(n(r, 'Mean Exec Ms'))} ms mean.`,
        action: 'Add a covering index for the statement, or more shared_buffers on the instance.',
        impact: 'Reads from disk make the worst runs much slower than the mean.',
      });
    }
  }

  const rank: Record<Severity, number> = { Critical: 0, Warning: 1, Watch: 2 };
  return recs.sort((a, b) => rank[a.severity] - rank[b.severity] || Number(b.offTrack) - Number(a.offTrack) || a.asset.localeCompare(b.asset));
};
