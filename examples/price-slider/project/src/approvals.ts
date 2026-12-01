/** The mocked approval workflow: propose, approve or decline, go live with a mock write-back to the pricing system, undo. */

import type { Ctx } from './board';
import { stamp, type Proposal } from './store';
import { download, el, esc, gbp, html, signedGbp, signedPct, toast } from './ui';
import { toXlsx } from './xlsx';

const ANALYST = 'Pricing analyst';
const APPROVER = 'Head of Trading';
const SYSTEM = 'Pricing system (mock)';

export interface NewProposal {
  product: string;
  from: number;
  to: number;
  changePct: number;
  profitDelta8: number;
  marginPct: number;
  stockout: number;
  exception: boolean;
  why: string;
}

const STEPS = ['Proposed', 'Approved', 'Live'] as const;

export const submitProposal = (ctx: Ctx, n: NewProposal): void => {
  const { store } = ctx;
  store.checkpoint(`Sent ${n.product} for approval`);
  const p: Proposal = {
    id: `PC-${String(41000 + store.state.proposals.length * 7 + 13)}`,
    product: n.product,
    from: n.from,
    to: n.to,
    changePct: n.changePct,
    profitDelta8: n.profitDelta8,
    marginPct: n.marginPct,
    stockout: n.stockout,
    exception: n.exception,
    status: 'Proposed',
    trail: [{ at: stamp(), who: ANALYST, what: `Proposed ${gbp(n.from, 2)} to ${gbp(n.to, 2)} (${signedPct(n.changePct)}), worth ${signedGbp(n.profitDelta8)} over 8 weeks${n.exception ? `. Guardrail exception: ${n.why}` : ''}` }],
  };
  store.state.proposals.unshift(p);
  store.emit();
  ctx.refreshHeader();
  openTrail(ctx, p.id);
};

const find = (ctx: Ctx, id: string) => ctx.store.state.proposals.find((p) => p.id === id);
const act = (ctx: Ctx, id: string, label: string, fn: (p: Proposal) => void) => {
  const p = find(ctx, id);
  if (!p) return;
  ctx.store.checkpoint(`${label} ${p.product}`);
  fn(p);
  ctx.store.emit();
  ctx.refreshHeader();
};
const approve = (ctx: Ctx, id: string) =>
  act(ctx, id, 'Approved', (p) => {
    p.status = 'Approved';
    p.trail.push({ at: stamp(), who: APPROVER, what: `Approved ${gbp(p.to, 2)}${p.exception ? ' as a guardrail exception' : ''}` });
  });
const decline = (ctx: Ctx, id: string) =>
  act(ctx, id, 'Declined', (p) => {
    p.status = 'Declined';
    p.trail.push({ at: stamp(), who: APPROVER, what: 'Declined. Keep today\'s price and review next week.' });
  });
const goLive = (ctx: Ctx, id: string) =>
  act(ctx, id, 'Went live on', (p) => {
    p.status = 'Live';
    p.changeId = `CHG-${p.id.slice(3)}-${Math.abs(Math.round(p.to * 100)) % 997}`;
    ctx.store.state.live[p.product] = p.to;
    p.trail.push({ at: stamp(), who: SYSTEM, what: `202 Accepted ${p.changeId}. Shelf-edge labels queued for 214 stores, web price updated.` });
  });
const revert = (ctx: Ctx, id: string) =>
  act(ctx, id, 'Reverted', (p) => {
    p.status = 'Reverted';
    delete ctx.store.state.live[p.product];
    p.trail.push({ at: stamp(), who: SYSTEM, what: `Reverted to ${gbp(p.from, 2)}. Write-back sent: DELETE ${p.changeId ?? ''}` });
  });

const payload = (p: Proposal): string =>
  JSON.stringify({ method: 'POST', url: '/pricing-api/v2/price-changes', body: { product: p.product, current_price: p.from, new_price: p.to, effective: 'next 06:00 store open', approved_by: APPROVER, guardrail_exception: p.exception, expected_profit_delta_8w: Math.round(p.profitDelta8) } }, null, 2);

const trailHtml = (p: Proposal): string => {
  const reached = p.status === 'Declined' ? 0 : p.status === 'Reverted' ? 2 : STEPS.indexOf(p.status as (typeof STEPS)[number]);
  const stepper = STEPS.map((s, i) => `<li class="${i <= reached ? 'done' : ''} ${STEPS[reached] === s && p.status !== 'Declined' && p.status !== 'Reverted' ? 'now' : ''}"><i></i><span>${s === 'Live' ? 'Live in store' : s}</span></li>`).join('');
  const end = p.status === 'Declined' ? '<li class="end no"><i></i><span>Declined</span></li>' : p.status === 'Reverted' ? '<li class="end rev"><i></i><span>Reverted</span></li>' : '';
  const events = p.trail.map((t) => `<li><time>${esc(t.at)}</time><b>${esc(t.who)}</b><span>${esc(t.what)}</span></li>`).join('');
  return `<ol class="stepper">${stepper}${end}</ol><ul class="events">${events}</ul>`;
};

const actionsFor = (ctx: Ctx, p: Proposal): { label: string; cls: string; fn: () => void }[] => {
  const approver = ctx.store.state.role === 'Approver';
  const out: { label: string; cls: string; fn: () => void }[] = [];
  if (p.status === 'Proposed') {
    if (approver) {
      out.push({ label: 'Approve', cls: 'cta sm', fn: () => approve(ctx, p.id) });
      out.push({ label: 'Decline', cls: 'ghost sm', fn: () => decline(ctx, p.id) });
    }
  } else if (p.status === 'Approved') out.push({ label: 'Go live: write back to pricing system', cls: 'cta sm', fn: () => goLive(ctx, p.id) });
  else if (p.status === 'Live') out.push({ label: 'Undo: revert price', cls: 'ghost sm', fn: () => revert(ctx, p.id) });
  return out;
};

export const openTrail = (ctx: Ctx, id: string): void => {
  const d = html('<div class="modal" role="dialog" aria-modal="true" aria-label="Approval trail"><div class="sheet"></div></div>');
  const sheet = d.querySelector<HTMLElement>('.sheet')!;
  const draw = () => {
    const p = find(ctx, id);
    if (!p) return d.remove();
    const approver = ctx.store.state.role === 'Approver';
    sheet.innerHTML = `
      <div class="sheet-head"><div><span class="eyebrow">${esc(p.id)} &middot; ${esc(p.status)}</span><h3>${esc(p.product)}</h3><p>${gbp(p.from, 2)} to <b>${gbp(p.to, 2)}</b> &middot; ${signedPct(p.changePct)} &middot; ${signedGbp(p.profitDelta8)} gross profit over 8 weeks${p.exception ? ' &middot; <span class="pill no">guardrail exception</span>' : ''}</p></div><button class="x" data-x="close" aria-label="Close">&times;</button></div>
      ${trailHtml(p)}
      ${p.status === 'Approved' || p.status === 'Live' ? `<div class="wb"><span class="eyebrow">${p.status === 'Live' ? 'Write-back sent (mock)' : 'Write-back ready (mock)'}</span><pre>${esc(payload(p))}</pre></div>` : ''}
      <div class="who">Viewing as <select data-x="role"><option${approver ? '' : ' selected'}>Analyst</option><option${approver ? ' selected' : ''}>Approver</option></select>${p.status === 'Proposed' && !approver ? '<span class="hintline">Switch to Approver to approve or decline this proposal.</span>' : ''}</div>
      <div class="sheet-actions"></div>`;
    const bar = sheet.querySelector<HTMLElement>('.sheet-actions')!;
    for (const a of actionsFor(ctx, p)) {
      const b = el('button', `btn ${a.cls}`, a.label);
      b.type = 'button';
      b.addEventListener('click', () => {
        a.fn();
        toast(a.label.startsWith('Go live') ? 'Price is live (mock write-back sent)' : a.label.startsWith('Undo') ? 'Price reverted' : `${a.label}d`.replace('Declined', 'Declined').replace('Approved', 'Approved'));
        draw();
      });
      bar.append(b);
    }
    const close = el('button', 'btn light sm', 'Close');
    close.dataset.x = 'close';
    bar.append(close);
    sheet.querySelector<HTMLSelectElement>('[data-x="role"]')!.addEventListener('change', (e) => {
      ctx.store.state.role = (e.target as HTMLSelectElement).value as 'Analyst' | 'Approver';
      ctx.refreshHeader();
      draw();
    });
  };
  d.addEventListener('click', (e) => {
    if (e.target === d || (e.target as HTMLElement).dataset.x === 'close') d.remove();
  });
  const off = () => d.isConnected && draw();
  ctx.store.onChange(off);
  draw();
  document.body.append(d);
};

export const renderApprovals = (ctx: Ctx): void => {
  const { page, store } = ctx;
  const wrap = el('div', 'approvals');
  page.append(wrap);
  const draw = () => {
    if (!wrap.isConnected) return;
    const ps = store.state.proposals;
    wrap.replaceChildren(
      html(`<div class="ap-head"><div><h2>Approvals</h2><p>Every price change goes propose, approve, live. Going live writes back to the pricing system (mocked here) and can be undone.</p></div></div>`),
    );
    if (!ps.length) {
      wrap.append(html('<div class="card empty"><h3>Nothing waiting yet</h3><p>Drag the price slider on the Pricing board and press Send for approval. The proposal and its audit trail will appear here.</p></div>'));
      const b = el('button', 'btn cta sm', 'Go to the pricing board');
      b.addEventListener('click', () => ctx.go('board'));
      wrap.lastElementChild!.append(b);
    }
    for (const p of ps) {
      const c = el('section', `card proposal ${p.status.toLowerCase()}`);
      c.innerHTML = `<div class="pr-top"><div><span class="eyebrow">${esc(p.id)}</span><h3>${esc(p.product)}</h3><p>${gbp(p.from, 2)} to <b>${gbp(p.to, 2)}</b> &middot; ${signedPct(p.changePct)} &middot; ${signedGbp(p.profitDelta8)} over 8 weeks${p.exception ? ' &middot; <span class="pill no">exception</span>' : ''}</p></div><span class="status ${p.status.toLowerCase()}">${p.status}</span></div>${trailHtml(p)}`;
      const bar = el('div', 'sheet-actions');
      for (const a of actionsFor(ctx, p)) {
        const b = el('button', `btn ${a.cls}`, a.label);
        b.type = 'button';
        b.addEventListener('click', () => {
          a.fn();
          draw();
        });
        bar.append(b);
      }
      const view = el('button', 'btn light sm', 'Open trail');
      view.addEventListener('click', () => openTrail(ctx, p.id));
      bar.append(view);
      c.append(bar);
      wrap.append(c);
    }
    ctx.setExport(() => ({
      columns: ['Id', 'Product', 'From', 'To', 'Change %', 'Profit change over 8 weeks', 'Margin %', 'Exception', 'Status', 'Last step'],
      rows: ps.map((p) => [p.id, p.product, p.from, p.to, p.changePct, p.profitDelta8, p.marginPct, p.exception ? 'Yes' : 'No', p.status, p.trail[p.trail.length - 1]?.what ?? '']),
    }));
  };
  store.onChange(draw);
  draw();
};

export const exportXlsx = (name: string, table: Parameters<typeof toXlsx>[0]): void => download(name, toXlsx(table));
