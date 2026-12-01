/**
 * Revenue ops scenario. Every write goes through a Business Workflow (a data action registered in the
 * semantic layer): `Log dunning action`, `Submit price proposal` and `Decide price proposal`. The App
 * names a workflow and sends named arguments; the workflows write to MotherDuck and record the
 * signed-in viewer. What was saved is read back through the same layer, in native Astrato tables.
 * A filter change updates the page in place.
 */

import type { ChartFilter, Ctx } from '../ctx';
import type { Row } from '../data';
import type { AstratoApp } from '../runtime';
import { dropdown, el, money, moneyFull, monthName, num, pct, slider, toast } from '../ui';
import { runWorkflow, WorkflowRefusedError, type WorkflowName } from '../workflows';
import { card, chartCard, grid } from './shared';

type Action = 'retry' | 'email' | 'discount';

const ACTION_NAME: Record<Action, string> = { retry: 'Retry charge', email: 'Send update-card email', discount: 'Offer 10% off' };

const DUNNING = 'Dunning Actions';
const PROPOSALS = 'Price Proposals';

export const renderActions = async (ctx: Ctx, host: HTMLElement, app: AstratoApp): Promise<void> => {
  // ── Run a workflow, report the result, and read the table back ─────────────────────────────
  const hostsOf = (...roots: HTMLElement[]) => roots.map((r) => r.querySelector('.chart') as HTMLElement).filter(Boolean);
  const run = async (name: WorkflowName, args: Record<string, string | number | boolean | null>, button?: HTMLButtonElement): Promise<Record<string, unknown> | null> => {
    if (button) button.disabled = true;
    try {
      const answer = await runWorkflow(app, name, args);
      toast(answer.message);
      return answer;
    } catch (error) {
      console.error(error);
      toast(error instanceof WorkflowRefusedError ? error.message : 'Could not save. Nothing was changed; check the connection and try again.');
      return null;
    } finally {
      if (button) button.disabled = false;
    }
  };

  /** Rows whose charge failed this month and was not recovered: both are whole-number columns. */
  const queueFilters = (): ChartFilter[] => [
    ...ctx.f({ month: true }),
    { field: ctx.key('Failed Payments'), values: ['1'], int: true } as ChartFilter,
    { field: ctx.key('Recovered Payments'), values: ['0'], int: true } as ChartFilter,
  ];
  const readQueue = async (): Promise<Row[]> =>
    (await ctx.data.run(['Customer Name', 'Customer ID', 'Plan', 'Country', 'Payment Method'], ['MRR'], queueFilters())).sort((a, b) => Number(b['MRR']) - Number(a['MRR']));
  /** Accounts a workflow has already acted on this month, read back from the Dunning Actions table. */
  const readActed = async (): Promise<Map<string, string>> => {
    const rows = await ctx.data.run([`${DUNNING}|Customer ID`, `${DUNNING}|Outcome`], ['Logged Actions'], [{ field: ctx.key(`${DUNNING}|Billing Month`), values: [ctx.state.month] }], { fresh: true });
    return new Map(rows.map((r) => [String(r[`${DUNNING}|Customer ID`]), String(r[`${DUNNING}|Outcome`])]));
  };
  /** Proposals waiting for a decision. */
  const readPending = async (): Promise<Row[]> =>
    ctx.data.run(
      [`${PROPOSALS}|Proposal ID`, `${PROPOSALS}|Plan`, `${PROPOSALS}|Price Change Pct`, `${PROPOSALS}|Extra Churn Pct`, `${PROPOSALS}|Submitted By`],
      ['Proposed MRR Change'],
      [{ field: ctx.key(`${PROPOSALS}|Status`), values: ['Pending'] }],
      { fresh: true },
    );

  let [queue, acted, pending] = await Promise.all([readQueue(), readActed(), readPending()]);
  const atRisk = () => `${monthName(ctx.state.month)}: ${queue.length} accounts with an unrecovered failed charge, ${money(queue.reduce((s, r) => s + Number(r['MRR']), 0))} of MRR at risk`;

  const exportQueue = () =>
    ctx.setExport('failed-payments', {
      columns: ['Customer', 'Customer ID', 'Plan', 'Country', 'Payment method', 'MRR'],
      rows: queue.map((r) => [r['Customer Name'], r['Customer ID'], r['Plan'], r['Country'], r['Payment Method'], r['MRR']]),
    });
  exportQueue();

  // ── Native objects ───────────────────────────────────────────────────────────────────────
  const table = chartCard(
    ctx,
    'Failed-payment queue',
    atRisk,
    () => ({ type: 'table', dims: ['Customer Name', 'Plan', 'Country', 'Payment Method'], measures: [{ name: 'MRR', label: 'MRR' }], filters: queueFilters(), rows: 12 }),
    '',
    430,
  );
  const byMethod = chartCard(ctx, 'MRR at risk by payment method', () => monthName(ctx.state.month), () => ({ type: 'bar', dims: ['Payment Method'], measures: [{ name: 'MRR' }], filters: queueFilters(), colour: '#FF6118' }), '', 240);
  const mixCard = chartCard(ctx, 'MRR by plan', () => `${monthName(ctx.state.month)}: where a price change lands`, () => ({ type: 'bar', dims: ['Plan'], measures: [{ name: 'MRR' }], filters: ctx.f({ month: true }) }), '', 220);
  const actionLog = chartCard(
    ctx,
    'Action log',
    'Every step taken on a failed-payment account, saved by the Log dunning action workflow',
    {
      type: 'table',
      dims: [`${DUNNING}|Customer Name`, `${DUNNING}|Action`, `${DUNNING}|Outcome`, `${DUNNING}|Acted By`, `${DUNNING}|Acted At`],
      measures: [{ name: 'Logged MRR', label: 'MRR' }],
      rows: 8,
      sortKey: 'd4',
      sortDir: 'desc',
    },
    '',
    300,
  );
  const proposalLog = chartCard(
    ctx,
    'Price proposals',
    'Saved by Submit price proposal, decided by Decide price proposal',
    {
      type: 'table',
      dims: [`${PROPOSALS}|Plan`, `${PROPOSALS}|Price Change Pct`, `${PROPOSALS}|Status`, `${PROPOSALS}|Decided By`, `${PROPOSALS}|Submitted At`],
      measures: [{ name: 'Proposed MRR Change', label: 'MRR change' }],
      rows: 8,
      sortKey: 'd4',
      sortDir: 'desc',
    },
    '',
    300,
  );

  // ── Work an account ──────────────────────────────────────────────────────────────────────
  const work = card('Work an account', 'Pick an account from the queue and choose the next step', '');
  const picker = el('div', 'picker');
  const buttons = el('div', 'work-actions');
  const status = el('div', 'work-status');
  work.body.append(picker, buttons, status);
  let selected = '';

  const paintWork = () => {
    const row = queue.find((r) => String(r['Customer ID']) === selected);
    buttons.replaceChildren();
    status.replaceChildren();
    if (!row) {
      status.append(el('span', 'note', queue.length ? 'No account selected.' : 'No unrecovered failed payments this month.'));
      return;
    }
    const id = String(row['Customer ID']);
    status.append(el('span', 'note', `${String(row['Customer Name'])} · ${String(row['Plan'])} · ${moneyFull(Number(row['MRR']))} MRR`));
    const done = acted.get(id);
    if (done) {
      status.append(el('span', `pill ${done === 'Retry failed' ? 'warn' : 'good'}`, `${done} (saved)`));
      return;
    }
    for (const action of Object.keys(ACTION_NAME) as Action[]) {
      const b = el('button', action === 'retry' ? 'btn primary small' : 'btn small', ACTION_NAME[action]);
      b.type = 'button';
      b.addEventListener('click', async () => {
        const answer = await run(
          'Log dunning action',
          { customerId: id, customerName: String(row['Customer Name']), plan: String(row['Plan']), billingMonth: ctx.state.month, mrr: Number(row['MRR']), action: ACTION_NAME[action] },
          b,
        );
        if (!answer) return;
        acted = await readActed();
        paintWork();
        void ctx.charts.update({ force: true, hosts: hostsOf(actionLog) });
      });
      buttons.append(b);
    }
  };
  const paintPicker = () => {
    if (!queue.some((r) => String(r['Customer ID']) === selected)) selected = String(queue[0]?.['Customer ID'] ?? '');
    picker.replaceChildren(
      dropdown({
        label: 'Account',
        options: queue.slice(0, 40).map((r) => ({ value: String(r['Customer ID']), label: `${String(r['Customer Name'])} · ${money(Number(r['MRR']))}` })),
        value: selected,
        width: '100%',
        onChange: (v) => {
          selected = v;
          paintWork();
        },
      }),
    );
    paintWork();
  };
  paintPicker();

  // ── Price-change scenario: sliders ──────────────────────────────────────────────────────
  const planRows = () => ctx.data.run(['Plan'], ['MRR', 'Active Customers'], ctx.f({ month: true }));
  let byPlan = await planRows();
  const plans = ['Starter', 'Growth', 'Scale', 'Enterprise'];
  const model = { plan: 'Starter', price: 8, churn: 2, rollout: 100 };
  const scenario = card('Price-change scenario', 'Slide the price, the churn you expect and how much of the plan it reaches', '');
  const result = el('div', 'result');
  const submit = el('button', 'btn primary', 'Submit for approval');
  submit.type = 'button';
  const projection = () => {
    const row = byPlan.find((r) => r['Plan'] === model.plan);
    const base = Number(row?.['MRR'] ?? 0);
    const share = model.rollout / 100;
    const projected = base * (1 + (model.price / 100) * share) * (1 - (model.churn / 100) * share);
    return { base, customers: Math.round(Number(row?.['Active Customers'] ?? 0) * share), projected, delta: projected - base };
  };
  const paintResult = () => {
    const { base, customers, projected, delta } = projection();
    const breakEven = model.price / 100 / (1 + model.price / 100);
    result.replaceChildren();
    const stat = (label: string, value: string, cls = '') => {
      const s = el('div', `stat ${cls}`.trim());
      s.append(el('span', 'stat-label', label), el('strong', undefined, value));
      result.append(s);
    };
    stat('Accounts affected', num(customers));
    stat('MRR today', money(base));
    stat('MRR in 12 months', money(projected));
    stat('Change', `${delta >= 0 ? '+' : ''}${money(delta)}`, delta >= 0 ? 'good' : 'bad');
    stat('Break-even extra churn', pct(Math.max(0, breakEven)));
    submit.disabled = base === 0;
  };
  const controls = el('div', 'controls');
  controls.append(
    dropdown({ label: 'Plan', options: plans.map((p) => ({ value: p, label: p })), value: model.plan, width: '100%', onChange: (v) => { model.plan = v; paintResult(); } }),
    slider({ label: 'List price change', value: model.price, min: -30, max: 60, step: 1, format: (n) => `${n > 0 ? '+' : ''}${n}%`, hint: 'per month, on the plan', onChange: (v) => { model.price = v; paintResult(); } }),
    slider({ label: 'Extra churn expected', value: model.churn, min: 0, max: 40, step: 0.5, format: (n) => `${n.toFixed(1)}%`, hint: 'over 12 months', onChange: (v) => { model.churn = v; paintResult(); } }),
    slider({ label: 'Rollout', value: model.rollout, min: 10, max: 100, step: 5, format: (n) => `${n}%`, hint: 'of the plan’s accounts', onChange: (v) => { model.rollout = v; paintResult(); } }),
  );
  scenario.body.append(controls, result, el('p', 'note', 'Projection: MRR × (1 + price × rollout) × (1 − extra churn × rollout). It does not model seat growth or timing.'), submit);

  // ── Approvals (Decide price proposal) ───────────────────────────────────────────────────
  const approvalCard = card('Approval queue', 'Proposals waiting for finance, decided through the Decide price proposal workflow', '');
  const list = el('ul', 'approvals');
  approvalCard.body.append(list);
  const paintApprovals = () => {
    list.replaceChildren();
    if (!pending.length) list.append(el('li', 'empty', 'Nothing waiting. Submit a scenario to see how sign-off works.'));
    for (const r of pending) {
      const id = String(r[`${PROPOSALS}|Proposal ID`]);
      const change = Number(r['Proposed MRR Change']);
      const li = el('li');
      li.append(
        el('div', 'ap-text', `${String(r[`${PROPOSALS}|Plan`])}: ${Number(r[`${PROPOSALS}|Price Change Pct`]) >= 0 ? '+' : ''}${Number(r[`${PROPOSALS}|Price Change Pct`])}% price, ${Number(r[`${PROPOSALS}|Extra Churn Pct`])}% extra churn → ${change >= 0 ? '+' : ''}${money(change)} MRR`),
        el('div', 'ap-meta', `Submitted by ${String(r[`${PROPOSALS}|Submitted By`])}`),
      );
      const row = el('div', 'ap-actions');
      for (const decision of ['Approved', 'Declined'] as const) {
        const b = el('button', decision === 'Approved' ? 'btn small primary' : 'btn small', decision === 'Approved' ? 'Approve' : 'Decline');
        b.type = 'button';
        b.addEventListener('click', async () => {
          if (!(await run('Decide price proposal', { proposalId: id, decision }, b))) return;
          pending = await readPending();
          paintApprovals();
          void ctx.charts.update({ force: true, hosts: hostsOf(proposalLog) });
        });
        row.append(b);
      }
      li.append(row);
      list.append(li);
    }
  };
  submit.addEventListener('click', async () => {
    const { base, customers, projected } = projection();
    const answer = await run(
      'Submit price proposal',
      { plan: model.plan, priceChangePct: model.price, extraChurnPct: model.churn, accountsAffected: customers, mrrToday: Math.round(base * 100) / 100, projectedMrr: Math.round(projected * 100) / 100 },
      submit,
    );
    if (!answer) return;
    pending = await readPending();
    paintApprovals();
    void ctx.charts.update({ force: true, hosts: hostsOf(proposalLog) });
  });
  paintResult();
  paintApprovals();

  // A filter or month change: re-read the queue, the acted-on accounts and the plan mix; the charts update themselves.
  ctx.onRefresh(async () => {
    [queue, acted, byPlan] = await Promise.all([readQueue(), readActed(), planRows()]);
    exportQueue();
    paintPicker();
    paintResult();
    const sub = table.querySelector('.card-head p');
    if (sub) sub.textContent = atRisk();
  });

  const left = el('div', 'stack');
  left.append(table, grid('g-2', work.root, byMethod));
  const right = el('div', 'stack');
  right.append(scenario.root, approvalCard.root, mixCard);
  host.append(grid('g-ops', left, right), grid('g-2', proposalLog, actionLog));
};
