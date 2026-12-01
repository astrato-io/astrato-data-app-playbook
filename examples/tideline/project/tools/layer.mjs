/**
 * Build the "UK River Levels and Flood Warnings" semantic layer's model through the Astrato MCP
 * server (tools/mcp.mjs; set ASTRATO_MCP_URL and ASTRATO_PAT). Views and joins were created first
 * (see README: four table views, the "Station Days" SQL view, three joins).
 *
 *   node tools/layer.mjs dimensions [layerId]   # stored dimensions: fields, mappings, bucket, drill, time axis
 *   node tools/layer.mjs measures [layerId]     # stored measures, incl. conditional and day-over-day
 *   node tools/layer.mjs questions [layerId]    # stored business questions
 *   node tools/layer.mjs publish [layerId]      # validate and publish
 *
 * The gateway sometimes answers 502 "SLE service is unavailable"; every call is retried.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLIENT = fileURLToPath(new URL('./mcp.mjs', import.meta.url));
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export const call = (tool, args) => {
  const file = join(tmpdir(), `tideline-${process.pid}-${tool}.json`);
  writeFileSync(file, JSON.stringify(args));
  for (let attempt = 1; ; attempt++) {
    try {
      const out = execFileSync(process.execPath, [CLIENT, tool, `@${file}`], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
      const parsed = JSON.parse(out);
      if (!parsed.ok) throw new Error(`${tool}: ${out.slice(0, 3000)}`);
      return parsed.data;
    } catch (error) {
      const text = String(error.stderr ?? '') + String(error.message ?? '');
      if (attempt < 40 && /HTTP 502|SLE service|fetch failed/.test(text)) { sleep(4000); continue; }
      throw new Error(text.slice(0, 4000));
    }
  }
};
const layerId = (arg) => arg ?? JSON.parse(readFileSync(new URL('../astrato.json', import.meta.url), 'utf8')).semanticLayerId;
const LAYER = layerId(process.argv[3]);

const SD = 'Station Days';
const ST = 'Stations';
const f = (view, field) => ({ view, field });
const cond = (id, field, operator, value) => ({ id, field, operator, ...(value === undefined ? {} : { value }) });

const fieldDim = (name, view, field, description, format) => ({ entity: 'dimension', name, definition: { kind: 'field', field: f(view, field), description, ...(format ? { format } : {}) } });

const POS = f(SD, 'Range Position');
const DOD = f(SD, 'Day over Day Change');

export const DIMENSIONS = [
  fieldDim('Station', ST, 'Label', 'Station name as published by the Environment Agency.'),
  fieldDim('Station ID', ST, 'Station ID', 'Environment Agency station reference.'),
  fieldDim('River', ST, 'River', 'River the station is on (blank for some tidal and groundwater sites).'),
  fieldDim('Catchment', ST, 'Catchment', 'Catchment the station belongs to.'),
  fieldDim('Town', ST, 'Town', 'Nearest town.'),
  fieldDim('Reading Day', SD, 'Reading Day', 'UTC calendar day of the readings (7 complete days).', { mode: 'custom', pattern: 'yyyy-mm-dd' }),
  fieldDim('Level Type', SD, 'Qualifier', "The station's preferred level measure: Stage, Downstream Stage, Tidal Level or Groundwater."),
  fieldDim('Warning Severity', 'Flood Warnings', 'Severity', 'Severe flood warning, flood warning, flood alert, or warning no longer in force.'),
  fieldDim('Flood Area County', 'Flood Areas', 'County', 'County or counties a flood warning/alert area covers.'),
  // Banded categories. Mapping (custom group) dimensions are refused on a SQL view ("Custom groups
  // require a base field on a table"), so the bands are computed in the Station Days SQL with the
  // same thresholds and exposed here as stored dimensions, each with a sort key.
  fieldDim('Level Band', SD, 'Level Band Label', 'Bucketed daily mean level against the typical range: below typical low (position < 0), lower (0-0.33), mid (0.33-0.66), upper (0.66-1) range, above typical high (> 1); No typical range where the station has none or is not a stage measure.'),
  fieldDim('Level Band Order', SD, 'Level Band Sort', 'Sort key for Level Band: 0 below typical low ... 4 above typical high, 9 no typical range.', { mode: 'custom', pattern: '0' }),
  fieldDim('Day over Day Trend', SD, 'Day over Day Trend Label', 'Bucketed day-over-day change in daily mean level: falling > 10 cm, steady within 10 cm, rising 10-50 cm, rising > 50 cm; No data for day pair when either day has under 12 hourly readings.'),
  fieldDim('Day over Day Trend Order', SD, 'Day over Day Trend Sort', 'Sort key for Day over Day Trend: 0 falling ... 3 rising > 50 cm, 9 no data.', { mode: 'custom', pattern: '0' }),
  { entity: 'dimension', name: 'Range Position Bucket', definition: { kind: 'bucket', field: POS, buckets: 5, minValue: 0, maxValue: 1, includeOuterBuckets: true, description: 'Range position (0 = typical low, 1 = typical high) in five equal engine buckets, with outer buckets below 0 and above 1.' } },
  { entity: 'dimension', name: 'River and Station', definition: { kind: 'drillthrough', levels: [{ dimension: 'Catchment' }, { dimension: 'River' }, { dimension: 'Station' }], description: 'Drill from catchment to river to station.' } },
  { entity: 'dimension', name: 'Reading Day Axis', definition: { kind: 'periodAxis', field: f(SD, 'Reading Day'), period: 'today', level: 'day', periodEnd: 'latest', description: 'Time axis on the latest UTC day in the data (period today, anchored at the latest date because the snapshot does not run to the clock). The governed day-over-day measures compare that day with the previous day.' } },
];

const agg = (id, view, field, aggregation, extra = {}) => ({ id, kind: 'aggregate', field: f(view, field), aggregation, ...extra });
const ms = (name, description, inputs, pattern, expression, extra = {}) => ({ entity: 'measure', name, definition: { description, inputs, ...(expression ? { expression } : {}), format: { mode: 'custom', pattern }, categories: [extra.category ?? 'River levels'], ...(extra.periodComparison ? { periodComparison: extra.periodComparison } : {}) } });
const stationsWhere = (id, conditions) => agg(id, SD, 'Station ID', 'COUNT', { distinct: true, filter: { conditions } });
const M = '0.000" m"';
const CM = '+0.000" m";-0.000" m";0.000" m"';
const PCT = '+0.0%;-0.0%;0.0%';

export const MEASURES = [
  ms('Stations Reporting', 'Distinct stations with a valid daily mean (12+ hourly readings) on the days in view.', [stationsWhere('x', [cond('c', f(SD, 'Daily Mean Level'), 'is_set')])], '#,##0'),
  ms('Avg Daily Mean Level', 'Average of station daily mean levels. Mixes datums (mASD, mAOD): read it per station or for one level type.', [agg('x', SD, 'Daily Mean Level', 'AVG')], M),
  ms('Median Day over Day Change', "Median across stations of (daily mean - previous day's daily mean).", [agg('x', SD, 'Day over Day Change', 'MEDIAN')], CM),
  ms('Avg Day over Day Change', "Mean across stations of (daily mean - previous day's daily mean).", [agg('x', SD, 'Day over Day Change', 'AVG')], CM),
  ms('Median Day over Day Change Pct', 'Median station % change vs the previous day, only where the previous day mean is at least 0.1 m.', [agg('x', SD, 'Day over Day Change Pct', 'MEDIAN')], PCT),
  ms('Stations With Day Pair', 'Conditional: distinct stations where both the day and the previous day have a valid daily mean (Day over Day Change is set).', [stationsWhere('x', [cond('c', DOD, 'is_set')])], '#,##0'),
  ms('Stations Rising Over 10 cm', 'Conditional: distinct stations whose daily mean rose more than 10 cm (0.1 m) on the previous day.', [stationsWhere('x', [cond('c', DOD, 'greater_than', 0.1)])], '#,##0'),
  ms('Stations Falling Over 10 cm', 'Conditional: distinct stations whose daily mean fell more than 10 cm (0.1 m) on the previous day.', [stationsWhere('x', [cond('c', DOD, 'less_than', -0.1)])], '#,##0'),
  ms('Share Rising', 'Stations rising more than 10 cm / stations with a day pair.', [stationsWhere('a', [cond('c', DOD, 'greater_than', 0.1)]), stationsWhere('b', [cond('c', DOD, 'is_set')])], '0%', 'a / b'),
  ms('Share Falling', 'Stations falling more than 10 cm / stations with a day pair.', [stationsWhere('a', [cond('c', DOD, 'less_than', -0.1)]), stationsWhere('b', [cond('c', DOD, 'is_set')])], '0%', 'a / b'),
  ms('Stations Above Typical High', 'Conditional: distinct stations whose daily mean is above the typical high (range position > 1).', [stationsWhere('x', [cond('c', POS, 'greater_than', 1)])], '#,##0'),
  ms('Stations Below Typical Low', 'Conditional: distinct stations whose daily mean is below the typical low (range position < 0).', [stationsWhere('x', [cond('c', POS, 'less_than', 0)])], '#,##0'),
  ms('Stations With Typical Range', 'Conditional: distinct stations with a range position (stage measure and published typical range).', [stationsWhere('x', [cond('c', POS, 'is_set')])], '#,##0'),
  ms('Mean Level vs Previous Day', 'Governed period comparison on the Reading Day Axis: Avg Daily Mean Level on the latest day minus the same measure on the previous day (baseline grain day, offset -1). Station mix can differ slightly between the two days.', [agg('x', SD, 'Daily Mean Level', 'AVG')], CM, undefined,
    { periodComparison: { type: 'diff', timeAxis: 'Reading Day Axis', baseline: { grain: 'day', offset: -1 } } }),
  ms('Mean Level vs Previous Day %', 'Governed period comparison on the Reading Day Axis: % growth of Avg Daily Mean Level on the latest day vs the previous day.', [agg('x', SD, 'Daily Mean Level', 'AVG')], PCT, undefined,
    { periodComparison: { type: 'growth', timeAxis: 'Reading Day Axis', baseline: { grain: 'day', offset: -1 } } }),
  ms('Stations Reporting vs Previous Day', 'Governed period comparison: stations with readings on the latest day minus the previous day.', [agg('x', SD, 'Station Day Count', 'SUM')], '+#,##0;-#,##0;0', undefined,
    { periodComparison: { type: 'diff', timeAxis: 'Reading Day Axis', baseline: { grain: 'day', offset: -1 } } }),
  ms('Avg Hourly Level', 'Average of hourly mean levels (Readings). Use for one station measure at a time.', [agg('x', 'Readings', 'Level', 'AVG')], M),
  ms('Hourly Readings', 'Number of station-measure-hours with a level.', [agg('x', 'Readings', 'Level', 'COUNT')], '#,##0'),
  ms('Raw Readings', 'Number of 15-minute readings averaged into the hourly means.', [agg('x', 'Readings', 'N Readings', 'SUM')], '#,##0'),
  ms('Stations', 'Distinct level stations in the station list.', [agg('x', ST, 'Station ID', 'COUNT', { distinct: true })], '#,##0'),
  ms('Warnings Listed', 'Flood warnings and alerts listed at download time, including those no longer in force.', [agg('x', 'Flood Warnings', 'Flood Area ID', 'COUNT')], '#,##0', undefined, { category: 'Flood warnings' }),
  ms('Warnings in Force', 'Conditional: warnings and alerts with severity level 1-3 (severity 4 = no longer in force).', [agg('x', 'Flood Warnings', 'Flood Area ID', 'COUNT', { filter: { conditions: [cond('c', f('Flood Warnings', 'Severity Level'), 'less_than', 4)] } })], '#,##0', undefined, { category: 'Flood warnings' }),
  ms('Flood Areas', 'Distinct flood warning/alert areas.', [agg('x', 'Flood Areas', 'Flood Area ID', 'COUNT', { distinct: true })], '#,##0', undefined, { category: 'Flood warnings' }),
];

const d = (key, dimension) => ({ key, reference: { dimension } });
const m = (key, measure) => ({ key, reference: { measure } });
const by = (ref, direction = 'descending') => ({ reference: ref, direction });
const Q = (name, description, dimensions, measures, orderBy, chart) => ({
  entity: 'businessQuestion', name,
  definition: { question: name, description, categories: ['Tideline app'], dimensions, measures, ...(orderBy ? { orderBy } : {}), preferredCharts: [{ type: chart }] },
});

export const QUESTIONS = [
  Q('How are river levels moving today?', 'Headline figures for the stations and day in view: stations reporting, median day-over-day change, rising and falling counts and shares, stations above typical high and below typical low.',
    [], ['Stations Reporting', 'Median Day over Day Change', 'Median Day over Day Change Pct', 'Stations With Day Pair', 'Stations Rising Over 10 cm', 'Stations Falling Over 10 cm', 'Share Rising', 'Share Falling', 'Stations Above Typical High', 'Stations Below Typical Low'].map((x, i) => m(`k${i}`, x)), null, 'kpi'),
  Q('How did the average level change day over day?', 'Governed comparison on the Reading Day Axis: average daily mean level on the latest day, the change and % change vs the previous day, and the change in stations reporting.',
    [], [m('dod', 'Mean Level vs Previous Day'), m('dodp', 'Mean Level vs Previous Day %'), m('dn', 'Stations Reporting vs Previous Day')], null, 'kpi'),
  Q('What was the average level each day?', 'Average station daily mean level and stations reporting for each UTC day, oldest first.',
    [d('day', 'Reading Day')], [m('lvl', 'Avg Daily Mean Level'), m('n', 'Stations Reporting')], [by({ dimension: 'day' }, 'ascending')], 'line'),
  Q('How many stations are in each level band?', 'Stations by Level Band (daily mean vs typical range), in band order.',
    [d('ord', 'Level Band Order'), d('band', 'Level Band')], [m('n', 'Stations Reporting')], [by({ dimension: 'ord' }, 'ascending')], 'bar'),
  Q('How many stations rose or fell day over day?', 'Stations by Day over Day Trend bucket, in trend order.',
    [d('ord', 'Day over Day Trend Order'), d('trend', 'Day over Day Trend')], [m('n', 'Stations Reporting')], [by({ dimension: 'ord' }, 'ascending')], 'bar'),
  Q('Which stations moved most day over day?', 'Station day-over-day change in daily mean level, largest rise first.',
    [d('st', 'Station'), d('id', 'Station ID'), d('river', 'River')], [m('dod', 'Avg Day over Day Change'), m('pct', 'Median Day over Day Change Pct')], [by({ measure: 'dod' })], 'table'),
  Q('Which rivers are rising?', 'Median station day-over-day change per river, highest first.',
    [d('river', 'River')], [m('dod', 'Median Day over Day Change'), m('n', 'Stations With Day Pair')], [by({ measure: 'dod' })], 'bar'),
  Q('Which flood warnings are listed?', 'Flood warnings and alerts by severity, with how many are still in force.',
    [d('sev', 'Warning Severity')], [m('n', 'Warnings Listed'), m('live', 'Warnings in Force')], [by({ measure: 'n' })], 'table'),
];

const batch = (entries) => {
  const plan = call('astrato_semantic_layer_plan_authoring_batch', {
    semanticLayerId: LAYER,
    items: entries.map((e, i) => ({ id: `i${i}`, entity: e.entity, operation: e.operation ?? 'create', targetName: e.name, request: e.name })),
  });
  if (!plan.readyToCommit) throw new Error(`plan not ready: ${JSON.stringify(plan.ambiguities ?? plan).slice(0, 3000)}`);
  const items = entries.map((e, i) => ({ id: `i${i}`, entity: e.entity, preparedTarget: plan.items[i].preparedTarget ?? null, change: { operation: e.operation ?? 'create', name: e.name, definition: e.definition } }));
  const r = call('astrato_semantic_layer_commit_authoring_batch', { semanticLayerId: LAYER, planId: plan.planId, expectedRevision: plan.revision, items });
  if (!r.committed) throw new Error((r.blockingIssues ?? []).map((i) => `${i.entityKey} :: ${i.code} :: ${i.message}`).join('\n') || JSON.stringify(r).slice(0, 3000));
  console.log('committed revision', r.committedRevision);
};

const cmd = process.argv[2];
if (cmd === 'dimensions') batch(DIMENSIONS);
else if (cmd === 'axis') batch(DIMENSIONS.filter((x) => x.definition.kind === 'periodAxis').map((x) => ({ ...x, operation: 'replace' })));
else if (cmd === 'measures') batch(MEASURES);
else if (cmd === 'questions') {
  const existing = new Set(call('astrato_semantic_layer_list_questions', { semanticLayerId: LAYER }).items.map((item) => item.title ?? item.id));
  batch(QUESTIONS.map((q) => ({ ...q, operation: existing.has(q.name) ? 'replace' : 'create' })));
} else if (cmd === 'publish') {
  const v = call('astrato_semantic_layer_validate', { semanticLayerId: LAYER });
  const errors = (v.issues ?? []).filter((issue) => issue.severity === 'error');
  if (errors.length) throw new Error(`validation errors: ${JSON.stringify(errors).slice(0, 3000)}`);
  const revision = call('astrato_semantic_layer_get_summary', { semanticLayerId: LAYER }).revision;
  console.log('published revision', call('astrato_semantic_layer_publish', { semanticLayerId: LAYER, expectedRevision: revision }).publishedRevision);
} else console.log('usage: node tools/layer.mjs dimensions|measures|questions|publish [layerId]');
