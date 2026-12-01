# Price Slider — what happens if I change this price?

A pricing analyst at Hartwell Home & Garden, a made-up DIY and garden retailer, asks: *if I move
this product's price, what happens to units, revenue, profit and stock, and is it worth sending for
approval?* Pick a product, drag one slider, and the board answers from a demand curve fitted on 52
weeks of sales (promotions and seasonality included). The profit-maximising price is marked, the
guardrails are checked as the slider moves, and **Send for approval** runs a propose, approve, go
live and undo trail. In the screenshots, Premium Matt Emulsion 5L is under-priced at £28.00: its
best price, £30.94 (+10.5%), is worth +£9,809 (+19.6%) of gross profit over 8 weeks with no
stock-out; across the 30 products, £41.1k of profit is available at best prices.

Everything is synthetic. It was built from one prompt as a demo, which the app shows under its
**i** button. A hand-written Astrato App on Vite and TypeScript; every chart is a native Astrato
object on the layer.

<p>
  <img src="screenshots/board.png" width="320" alt="Pricing board: the product rail sorted by profit upside, today's price struck through against the new price, the slider with today and the profit-maximising price marked, the 8-week profit change, and KPI cards with sparklines">
  <img src="screenshots/range.png" width="320" alt="Range: the six biggest pricing prizes, range KPIs with sparklines, profit available at best prices, and every product in a table with sales and profit trend columns">
  <img src="screenshots/approvals.png" width="320" alt="Approvals: one proposal for Premium Matt Emulsion 5L from £28.00 to £30.94 at the Proposed stage, its trail entry and an Open trail button">
</p>

## Tabs

In the header on every tab: **As: Analyst / Approver**, **Undo**, **Where numbers come from**
(which layer measure is behind each part of the screen) and **Export to Excel**.

- **Pricing board** — a rail of products sorted by profit upside; the chosen product's category, elasticity in words and margin today; today's price against the new price and the change; the slider (41 price points, ±30%) with today and the profit-maximising price marked, and **Jump to profit-maximising price**; gross profit over the next 8 weeks against today; revenue, profit and units for the last 4 weeks against the 4 before; units, revenue and profit a week and the stock-out day at the new price; the demand and profit curves with today, the new price and the best price coloured; an 8-week forecast at today's price against the new one (units, revenue, profit or stock); 52 weeks of sales split by promotion; the guardrails (minimum margin, largest price move) and **Send for approval**, which becomes *Send as exception* when a guardrail is broken.
- **Range** — the six biggest pricing prizes (open one on the board); revenue, profit and units for the last 4 weeks; profit available at best prices; all 30 products with category, profit upside, price, best price, margin, elasticity, stock-out day and sales and profit trend columns.
- **Approvals** — every proposal with its stage (Proposed, Approved, Live), the trail and the actions the current role may take: the approver approves or declines, an approved change goes live with a mock write-back to the pricing system, and a live change can be reverted.

## Worth copying

**A what-if with no browser maths.** The layer materialises a 41-point price grid per product
(`PRICE_GRID_FLAT`): weekly units, demand, revenue and profit, 8-week totals, margin, stock-out day
and each one's change on today's price. `loadGrid` reads all 41 rows for the product once
([data.ts:83](project/src/data.ts#L83)); moving the slider only picks a row
([board.ts:321](project/src/board.ts#L321)). The best price and the upside are stored too.

**Charts that follow the slider without remounting.** Each chart on the board is mounted with a
filters callback and an optional patch (colours, measure). When the slider settles, the board pushes
new filters to every live chart through `update` ([board.ts:214](project/src/board.ts#L214),
[charts.ts:285](project/src/charts.ts#L285)), so the 8-week forecast and the outcome sparklines
re-query in place. The curves colour today, the chosen price and the best price by value
([board.ts:184](project/src/board.ts#L184)).

**Guardrails beside governed numbers.** Minimum margin and largest price move are plain inputs
([board.ts:145](project/src/board.ts#L145)); the grid row's margin and change are checked against
them, and a breach turns the button into *Send as exception* with the reason in the proposal.

Also useful:
- the mocked propose, approve, go live and revert workflow with a trail per proposal ([approvals.ts:26](project/src/approvals.ts#L26)), and an undo stack of snapshots taken before each change ([store.ts:48](project/src/store.ts#L48));
- **Where numbers come from**, which names the layer measures behind each part of the screen and what is still done in the browser ([app.ts:19](project/src/app.ts#L19));
- trend columns in the range table, drawn as mini lines over the sales week ([range.ts:50](project/src/range.ts#L50));
- a multi-sheet .xlsx writer with no library ([xlsx.ts:142](project/src/xlsx.ts#L142));
- an iso-revenue shader background, paused under `prefers-reduced-motion` and when the tab is hidden ([shader.ts:76](project/src/shader.ts#L76)).

## Semantic layer

[`layers/diy-retail-pricing`](../../layers/diy-retail-pricing/) ("Price Slider (synthetic DIY
retailer)"): 4 views, no joins, 93 fields, 3 dimensions, 54 measures, 0 stored business questions.

- **Views:** `Products` (one row per product: today's price, cost, elasticity, best price, upside, stock and the last 4 weeks), `Sales` (52 weeks per product, with promotion and season), `Grid` (41 price points per product with their 8-week outcome), `Forecast` (product × price point × 8 weeks).
- **Measures used:** the grid measures (Weekly Units, Weekly Demand, Weekly Revenue, Weekly Profit, Price Value, Price Margin Pct, Price Change Pct, Profit / Revenue / Units 8 Weeks, Stockout Day, Stockout Shift Days and the change measures), Today Price, Best Price, Upside 8 Weeks, Elasticity, the last-4-weeks and PoP measures, the Forecast and Hist measures, and the Range measures for the table.

## Run it

```sh
cd project
npm install                # public npm: @astrato-io/app-runtime, @astrato-io/sdk, @astrato-io/visualizations, vite
# set semanticLayerId in astrato.json to your copy of the layer (it ships as a zero placeholder)
astrato login
astrato dev .              # open the sign-in URL it prints
astrato build .
```

Load tables shaped like [`schema/ddl.sql`](../../layers/diy-retail-pricing/schema/ddl.sql) first.
The app expects exactly 41 price points per product in the grid and stops with an error if it finds
fewer ([data.ts:113](project/src/data.ts#L113)).

## Caveats

- **Built from one prompt as a demo**, not to the playbook's standard: no stored business questions; charts are built from raw fields and measures.
- **Synthetic data**: 30 invented products; the price grid and the forecast were materialised from a fitted elasticity curve, capped by stock on hand plus the next delivery. The generator and loader are not included.
- **Nothing is written back.** Proposals, the trail, live prices and the undo stack live in `localStorage` (`price-slider-v1`, [store.ts:35](project/src/store.ts#L35)); going live is a mock write-back.
- The analyst and approver are role labels; anyone can switch role.
- The header of `charts.ts` still calls the app "Time Machine" and mentions a replay scrubber: it was copied from another app.
- The live demo shows two invented people's names in the approval trail; this copy shows role names instead.
- Moved from the older `@astrato/*` packages to `@astrato-io/*` 0.7–0.8 by renaming the imports. It builds and was screenshotted against the live layer; no kit smoke test was run.
- `astrato.json` carries a zero placeholder `semanticLayerId`; `layer.json`'s datasource is a placeholder too.
