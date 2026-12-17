/** Health: what is going wrong on this connection, what is drifting, and what to do about it. */

import { tabs } from '../controls';
import type { Ctx } from '../ctx';
import { RULES, recommend, type Recommendation, type Severity } from '../health';
import { card, el, num } from '../ui';

const TREND: Record<string, { title: string; note: string; view: 'Snowflake' | 'BigQuery' | 'ClickHouse' | 'Postgres'; measures: string[] }> = {
  Snowflake: { title: 'Spill to storage by day', note: 'Local and remote spill, GB: memory pressure on the warehouse', view: 'Snowflake', measures: ['Local Spill GB', 'Remote Spill GB'] },
  BigQuery: { title: 'Bytes billed by day', note: 'GB billed across all jobs', view: 'BigQuery', measures: ['GB Billed'] },
  ClickHouse: { title: 'Peak query memory by day', note: 'GB; the per-query limit is 10 GB', view: 'ClickHouse', measures: ['Peak Memory GB'] },
  Postgres: { title: 'Mean execution time by day', note: 'Milliseconds per call', view: 'Postgres', measures: ['Mean Exec Ms'] },
};

export const renderHealth = async (ctx: Ctx, host: HTMLElement): Promise<void> => {
  const summary = el('div', 'stats stats-four');
  host.append(summary);
  const grid = el('div', 'grid');
  host.append(grid);
  const listCard = el('section', 'card recs');
  host.append(listCard);
  const rules = el('details', 'rules');
  rules.append(el('summary', undefined, 'How recommendations are raised'));
  const table = el('table', 'rules-table');
  table.innerHTML = '<thead><tr><th>Source</th><th>Area</th><th>Raised when</th></tr></thead>';
  const body = el('tbody');
  for (const r of RULES.filter((x) => x.platform === 'All' || x.platform === ctx.state.platform)) {
    const tr = el('tr');
    tr.append(el('td', undefined, r.platform), el('td', undefined, r.category), el('td', undefined, r.test));
    body.append(tr);
  }
  table.append(body);
  rules.append(table);
  host.append(rules);

  // Native trend charts: the source's own pressure metric, and latency for the flagged workbooks.
  const trend = TREND[ctx.state.platform] ?? TREND.Snowflake!;
  ctx.charts.place(card(grid, trend.title, trend.note, 'half'), () => ({
    type: 'line', dims: [`${trend.view}|Day`], measures: trend.measures, filters: ctx.f(trend.view),
  }));
  const latencyHost = card(grid, 'Latency of flagged assets', 'Average seconds per query, by day', 'half');

  let recs: Recommendation[] = [];
  let failed = false;
  let filter: Severity | 'All' = 'All';
  const paintList = () => {
    listCard.replaceChildren();
    const head = el('div', 'recs-head');
    head.append(el('h3', undefined, `Recommendations for ${ctx.state.platform}`));
    head.append(
      tabs(
        [{ value: 'All', label: `All ${recs.length}` }, ...(['Critical', 'Warning', 'Watch'] as const).map((s) => ({ value: s, label: `${s} ${recs.filter((r) => r.severity === s).length}` }))],
        filter,
        (v) => {
          filter = v as Severity | 'All';
          paintList();
        },
      ),
    );
    listCard.append(head);
    const shown = recs.filter((r) => filter === 'All' || r.severity === filter);
    if (failed) {
      const retry = el('button', 'btn btn-ghost btn-small', 'Check again');
      retry.type = 'button';
      retry.addEventListener('click', () => void paint());
      listCard.append(el('p', 'card-note', 'The checks could not run: Astrato did not answer every query. Nothing has been judged yet.'), retry);
      return;
    }
    if (!shown.length) {
      listCard.append(el('p', 'card-note', 'Nothing raised for these filters. Every rule is inside its threshold.'));
      return;
    }
    const ul = el('ul', 'rec-list');
    for (const r of shown) {
      const li = el('li', `rec rec-${r.severity.toLowerCase()}`);
      const top = el('div', 'rec-top');
      top.append(el('span', `sev sev-${r.severity.toLowerCase()}`, r.severity), el('b', 'rec-asset', r.asset), el('span', 'rec-cat', r.category));
      if (r.offTrack) top.append(el('span', 'offtrack', `Off-track ▲ ${num((r.change ?? 0) * 100, 0)}% last 7 days`));
      else if (r.change !== undefined && Math.abs(r.change) >= 0.05) top.append(el('span', 'rec-trend', `${r.change > 0 ? '▲' : '▼'} ${num(Math.abs(r.change) * 100, 0)}% last 7 days`));
      const action = el('p', 'rec-action');
      action.append(el('span', undefined, 'Recommended: '), r.action);
      li.append(top, el('p', 'rec-finding', r.finding), action, el('p', 'rec-impact', r.impact));
      ul.append(li);
    }
    listCard.append(ul);
  };

  const cells = (['Critical', 'Warning', 'Watch', 'Off-track'] as const).map((k) => {
    const c = el('div', `stat stat-${k.toLowerCase()}`);
    const v = el('b', undefined, '…');
    c.append(el('span', undefined, k === 'Off-track' ? 'Off-track, last 7 days' : k), v);
    summary.append(c);
    return { k, v };
  });

  const flagged = () => [...new Set(recs.filter((r) => r.severity !== 'Watch' || r.offTrack).map((r) => r.asset))].slice(0, 4);
  const paint = async () => {
    listCard.replaceChildren(el('p', 'card-note', 'Checking the rules…'));
    failed = false;
    recs = await recommend(ctx).catch((e: unknown) => {
      console.error(e);
      failed = true;
      return [];
    });
    for (const c of cells) c.v.textContent = failed ? '–' : String(c.k === 'Off-track' ? recs.filter((r) => r.offTrack).length : recs.filter((r) => r.severity === c.k).length);
    paintList();
  };
  ctx.onRefresh(paint);
  await paint();

  const assets = flagged();
  if (assets.length) {
    ctx.charts.place(latencyHost, () => ({
      type: 'line', dims: ['Queries|Day', 'Queries|Asset'], measures: ['Avg Duration (s)'], filters: ctx.f('Queries', [{ col: 'Asset', values: assets }]),
    }));
  } else {
    latencyHost.append(el('p', 'card-note', 'Nothing flagged.'));
  }

  ctx.setExport(`recommendations-${ctx.state.platform.toLowerCase()}`, async () => ({
    columns: ['Severity', 'Off-track', 'Change last 7 days', 'Asset', 'Area', 'Finding', 'Recommended action', 'Impact'],
    rows: recs.map((r) => [r.severity, r.offTrack ? 'Yes' : 'No', r.change ?? '', r.asset, r.category, r.finding, r.action, r.impact]),
  }));
};
