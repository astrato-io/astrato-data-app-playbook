# Northwind SaaS Billing — subscription revenue and revenue operations

The head of revenue operations at a fictional SaaS company, Northwind Cloud, asks each month: *how
did recurring revenue move, why, and what do we do about failed payments and pricing?* Four pages
read the month (Overview, Growth, Retention, Payments); the fifth acts on it, working the
failed-payment queue and modelling a price change that goes to finance for approval. Every write
goes through a Business Workflow registered in the semantic layer. In the screenshots (Oct 2026)
MRR is $683K, up 4.1% on September; net revenue retention is 99.1%; 57 accounts have an
unrecovered failed charge, $14.5K of MRR at risk.

It is the example to open for **writeback through Business Workflows** in a read-mostly analytics
app, and for **an MRR bridge and KPI strip that follow the filters in place**. A hand-written
Astrato App on Vite and TypeScript with the public `@astrato-io` packages (visualizations 0.6,
app-runtime 0.5).

<p>
  <img src="screenshots/overview.png" width="240" alt="Overview: animated gradient header, filter bar with month stepper, six KPI cards with deltas and sparklines, MRR by plan stacked by month, and the MRR bridge for October">
  <img src="screenshots/growth.png" width="240" alt="Growth: new MRR, new customers, trial conversion and expansion MRR KPIs; net new MRR by month; new against churned customers by month">
  <img src="screenshots/retention.png" width="240" alt="Retention: net revenue retention, gross MRR churn, logo churn and churned MRR KPIs; gross MRR churn rate and net revenue retention by month">
  <img src="screenshots/revenue-ops.png" width="240" alt="Revenue ops scenario: the failed-payment queue of 57 accounts by MRR, and the price-change scenario with list price, extra churn and rollout sliders">
</p>

## Pages

Above every page: the tabs, **Export to Excel**, and a sticky filter bar with a month stepper and
picker, Segment, Plan, Region and Channel, and **Reset filters**. Filters and the month update every
chart in place and are remembered per browser.

- **Overview** — six KPI cards (MRR, net new MRR, active customers, net revenue retention, gross MRR churn, ARPA), each with its change on the previous month and a native sparkline; MRR by plan, stacked by month; the MRR bridge for the month (opening, new, expansion, contraction, churn, closing) as a native waterfall; MRR by region and segment; the largest accounts.
- **Growth** — new MRR, new customers, trial conversion and expansion MRR; net new MRR by month; new against churned customers; trials started and converted; trial conversion by channel; expansion.
- **Retention** — net revenue retention, gross MRR churn, logo churn and churned MRR; the two rates by month; logo churn by plan; why customers leave; a segment × channel heat map.
- **Payments** — collected, collection rate, payment failures, recovery rate, processing fees and disputes; invoiced against collected by month; failure rate by payment method, plan and country; a payment-method table.
- **Revenue ops scenario** — the month's unrecovered failed payments in a native table; an account worker (retry the charge, send the update-card email, offer 10% off), each logged through *Log dunning action*; a price-change scenario for one plan driven by three sliders (list price change, extra churn expected, rollout) with accounts affected, MRR today and in 12 months; *Submit for approval* through *Submit price proposal*; an approval queue decided through *Decide price proposal*; native tables of every saved action and proposal.

## Worth copying

**Writes through Business Workflows.** The app never sends SQL, a table name or the user: it calls
`app.runDataAction({ name, arguments: [args] })` with a workflow name and named arguments
([workflows.ts:32](project/src/workflows.ts#L32)). The workflow's SQL, its tables and the acting user
(taken from the signed-in viewer) live in the layer. The answer distinguishes three cases: saved; refused
by the workflow (for example deciding a proposal twice), where nothing was committed and the workflow's
message is shown; and an unknown outcome, which is never replayed because the write may have committed.
After each write the page reads the tables back through the same layer with uncached queries
([actions.ts:50](project/src/pages/actions.ts#L50)), so what the native tables show is what was saved.

**One series query for every KPI.** `SERIES_MEASURES` lists every measure a KPI card shows; one governed
query reads them all by month under the current filters ([app.ts:106](project/src/app.ts#L106)). Each
card takes its value and the previous month's from that map for its delta chip, and the Excel export
writes the same map ([app.ts:233](project/src/app.ts#L233)). The sparkline under each card is a bare
native line on the same filters ([shared.ts:89](project/src/pages/shared.ts#L89)).

**Charts that follow the filters in place.** A chart is declared as a function that returns its spec
from the current state; on a filter change `charts.update` re-reads each function, recompiles and calls
`updateInstance`, with no remount ([charts.ts:292](project/src/charts.ts#L292)).

Also useful:
- the MRR bridge as a native waterfall over six stored measures, with Opening MRR derived in the layer so it works for any month and filter ([overview.ts:33](project/src/pages/overview.ts#L33));
- the price-change projection from governed MRR and active customers, submitted with its inputs for a decision ([actions.ts:186](project/src/pages/actions.ts#L186));
- a month stepper and dropdown picker ([ui.ts:143](project/src/ui.ts#L143));
- a WebGL gradient header capped near 30 fps that draws one still frame under reduced motion ([shader.ts:50](project/src/shader.ts#L50));
- field lookup by name and kind from the layer's metadata, logged once at start ([fields.ts:33](project/src/fields.ts#L33)).

## Semantic layer

[`layers/northwind-billing`](../../layers/northwind-billing/) ("Northwind Billing (SaaS
subscriptions)"): 3 views, no joins, 2 dimensions, 36 measures, 3 Business Workflows, no stored
business questions.

- **Views:** `Subscriptions` (one row per customer per month, with MRR movement, trial, billing and payment columns), `Price Proposals` and `Dunning Actions` (written by the workflows).
- **Measures used:** MRR, ARR, New / Expansion / Contraction / Churned / Net New / Opening MRR, Lost to Contraction and Lost to Churn (for the bridge), Net Revenue Retention, Gross MRR Churn Rate, Active / New / Churned Customers, ARPA, Logo Churn Rate, Trials Started / Converted, Trial Conversion Rate, Invoiced, Collected, Collection Rate, Failed / Recovered Payments, Payment Failure Rate, Recovery Rate, Refunds, Disputes, Processing Fees, Net Revenue Collected; Logged Actions, Logged MRR, Proposals, Proposed MRR Change on the workflow views.

## Rebuild from nothing

1. **Data.** Create the three tables in [`schema/ddl.sql`](../../layers/northwind-billing/schema/ddl.sql) (DuckDB / MotherDuck types) and load your own monthly subscription data into `subscription_months`. The generator is **not included**. Leave `price_proposals` and `dunning_actions` empty.
2. **Layer.** Recreate the views, dimensions and measures from [`layer.json`](../../layers/northwind-billing/layer.json); the measure formulas are not in the export, so write them from the names and descriptions. Register the three workflows with the arguments listed under `dataActions`, set the layer's writeback mode to Business Workflows, and publish.
3. **App.** See Run it.

## Run it

```sh
cd project
npm install                # public npm: @astrato-io/app-runtime, @astrato-io/sdk, @astrato-io/visualizations, vite
# set semanticLayerId in astrato.json to your copy of the layer (it ships as a zero placeholder)
astrato login
astrato dev .              # open the sign-in URL it prints
astrato build .
```

## Caveats

- **Dummy data.** 5,200 customers over 36 months for a fictional company, with planted stories (paid search churns more, a Starter price rise in March 2026 lifts churn, cards fail most). The generator is not included.
- **No stored questions.** Charts are declared on measures and raw fields in the app; it falls short of the playbook's "every object on a stored question" rule.
- **KPI values are HTML** from a governed query; only the sparklines are native. The price-change projection is arithmetic in the app over governed figures, not a layer parameter.
- **Public publications cannot run workflows.** A public copy shows the Revenue ops scenario, but its writes are refused; publish to signed-in viewers to use them.
- **Renamed here.** The original layer and app named the fees measure after a payment provider; it is `Processing Fees` here. The original also loaded a commercial brand typeface, which is not included; the app falls back to Inter or the system UI font.
- **Measure formulas are not in `layer.json`**; names, formats, fields and workflow arguments are.
- The screenshots were taken from the original build, with its brand typeface.
- Builds; not checked with the kit smoke test.
- `astrato.json` carries a zero placeholder `semanticLayerId`; `layer.json`'s datasource is a placeholder too.
