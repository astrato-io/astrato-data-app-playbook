# Recruitment Desk & Market Pulse — who is moving in the UK legal market?

A UK legal recruitment desk asks: *where are lawyers moving, which firms are winning and losing
talent, and where should we go looking for the next placement?* Three pages walk from the market,
to the firms, to the desk's own fees, a scenario model and an approach queue of firms losing the
most lawyers. In the screenshots (12 months to Sep 2026) the desk tracks 22,431 lawyers, with 5,466
joiners against 4,267 leavers (+1,199 net), 936 open roles and a 3.62% churn index; it placed 1,176
lawyers for £27.2m in fees at about 47 days to fill.

The data is synthetic: 51 firms, 10 practice areas, 5 PQE bands and 36 months of invented moves.
It was built from one prompt as a demo, which the app shows under its sparkle button. A hand-written
Astrato App on Vite and TypeScript; every chart and KPI sparkline is a native Astrato object.

<p>
  <img src="screenshots/pulse.png" width="320" alt="Market pulse: six KPI cards with change on the prior 12 months and area sparklines, joiners and leavers by month, and moves by firm type as a donut">
  <img src="screenshots/desk.png" width="320" alt="Recruiter desk: placements, fees, average fee and days to fill KPIs with sparklines, fees by practice area, and days to fill by firm type">
</p>

## Tabs

Above every page: the period strip (3M, 6M, 12M, 36M) with the months it covers, the selection as
chips with **Clear selection**, the sample prompt and **Export to Excel**. Clicking a bar, slice or
row filters every chart on the page. `#/pulse`, `#/firms` and `#/desk` open a page directly.

- **Market pulse** — lawyers tracked, joiners, leavers, net moves, open roles and churn index, each with its change on the prior period of the same length and an area sparkline; joiners and leavers by month; moves by firm type (donut); net moves by practice area; joiners by PQE band.
- **Firms & practices** — a firm league table (firm type, lawyers, joiners, leavers, net, monthly attrition) with a net-moves trend column; the top 12 net gainers; open roles by HQ region.
- **Recruiter desk** — placements, fees, average fee and days to fill; fees by practice area; days to fill by firm type; a scenario model with three sliders (lateral demand, fee rate change, faster time to fill) over the governed baseline; an approach queue of the firms with the most leavers, each to approve, reject or raise a ticket, with a history.

## Worth copying

**A KPI row from one list of definitions.** Each `KpiDef` names a label, a stored measure, a format,
whether up is good and a colour ([app.ts:86](project/src/app.ts#L86)). The row runs one governed
query for the period and one for the previous period of the same length, colours the change by
whether up is good, and mounts a native area sparkline on the same measure beside it.

**A period picker over the months the layer holds.** The app reads the months once, and a period is
a window over them: the current window and the one before it become `inList` filters on
`Month Label` ([app.ts:450](project/src/app.ts#L450)). Selections on other fields are added to the
same filters, so every KPI compares like with like.

**Click-to-filter through one selection group.** Charts write to the `desk` selection group; the app
subscribes to it ([app.ts:498](project/src/app.ts#L498)), shows the selection as chips and re-runs
its own governed queries (KPIs, the scenario baseline, the queue) with it.

**One chart factory.** A page describes a chart as a small spec (type, dimensions, measures, filters,
colour). `createCharts` compiles it to a definition, then themes it with the visualisation's own
operations, keeping only the ones that chart type supports ([lib.ts:174](project/src/lib.ts#L174)).
The league table's trend column is an extra measure drawn as a mini line over `Month Label`
([app.ts:172](project/src/app.ts#L172)).

Also useful:
- a multi-sheet .xlsx writer with no library ([xlsx.ts:90](project/src/xlsx.ts#L90)), fed by each page's own governed queries;
- a contour shader behind the cards that stops under `prefers-reduced-motion` ([shader.ts:29](project/src/shader.ts#L29)).

## Semantic layer

[`layers/uk-legal-market`](../../layers/uk-legal-market/) ("UK Legal Market (synthetic)"): 1 view,
no joins, 14 fields, 0 dimensions, 15 measures, 0 stored business questions.

- **View:** `Market` (`LAWYER_MARKET`): one row per month × firm × practice area × PQE band, with headcount, joiners, leavers, open roles, placements, fees and the sum of days to fill.
- **Measures used:** Lawyers Tracked, Joiners, Leavers, Net Moves, Open Roles, Churn Index, Monthly Attrition %, Placements, Fees, Average Fee, Days To Fill.
- **Helpers:** Headcount Months, Months In Scope, Open Role Months and Days To Fill Total exist to build the averages above.

## Run it

```sh
cd project
npm install                # public npm: @astrato-io/app-runtime, @astrato-io/sdk, @astrato-io/visualizations, vite
# set semanticLayerId in astrato.json to your copy of the layer (it ships as a zero placeholder)
astrato login
astrato dev .              # open the sign-in URL it prints
astrato build .
```

Load a table shaped like [`schema/ddl.sql`](../../layers/uk-legal-market/schema/ddl.sql) first.
`Month Label` must be a sortable `YYYY-MM` string: the period picker and the sparklines sort on it.

## Caveats

- **Built from one prompt as a demo**, not to the playbook's standard: the layer has no dimensions and no stored business questions, and charts are built from raw fields and measures.
- **Synthetic data with real firm names.** The figures are invented, but the data uses real UK and US law firms (and two banks' in-house teams) as labels; no affiliation is implied, and the app says so in its footer. Use your own firm list.
- **The scenario model is browser maths** over three governed baseline numbers ([app.ts:228](project/src/app.ts#L228)), not a layer parameter.
- **Nothing is written back.** The approach queue's decisions, tickets and history live in `localStorage` (`rdmp-history`, `rdmp-status`, [app.ts:274](project/src/app.ts#L274)).
- KPI changes are worked out in the app from two governed queries; there is no stored change measure.
- No kit smoke test was run on this copy; it builds (`tsc` and `vite`) and was screenshotted against the live layer.
- `astrato.json` carries a zero placeholder `semanticLayerId`; `layer.json`'s datasource is a placeholder too.
