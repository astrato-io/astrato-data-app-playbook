# NHS A&E Performance — the four-hour board with drill-down and a capacity scenario

A regional urgent-care lead asks: *are our A&E departments meeting the four-hour standard, where
is the pressure, and what would extra capacity buy?* One board answers it: a metric switcher,
four KPI cards, a bar chart to drill from region to trust or any other dimension, a monthly
trend, department-type and size-band breakdowns and a trust table with trend columns. In the
screenshots 79.2% of 23.8m attendances were seen within four hours, above the 78% interim target
and well below the 95% standard; the capacity scenario shows what four levers would add.

**The data is synthetic.** 38 made-up trusts, January 2023 to September 2026, generated to look
like NHS England's monthly A&E Attendances and Emergency Admissions statistics. Trust names are a
real town plus a generic suffix, so some read like real hospitals; none of the numbers are theirs.

**An explorer built around drill-down**, which the visualization packages do not ship as an
action. A hand-written Astrato App on Vite and the public `@astrato-io` packages.

<p>
  <img src="screenshots/board.png" width="240" alt="Board: title with the data range and targets, the metric switcher, Export to Excel and Capacity scenario buttons, the filter bar, four KPI cards with mini lines, attendances by region, by month and by department type">
  <img src="screenshots/drill.png" width="240" alt="Drill menu opened on the North East and Yorkshire bar: keep only it, drill into it by trust (the next level) or by town, department type, size band, teaching trust or year, or cancel; the pending selection shows in the filter bar with Apply">
  <img src="screenshots/trusts.png" width="240" alt="Lower board: attendances by size band and the trust table with attendances, 4-hour percentage, 12-hour waits, admission rate and attendance and 4-hour trend sparklines">
  <img src="screenshots/scenario.png" width="240" alt="Capacity scenario panel: sliders for extra staffed beds, same-day emergency care diversion, discharge delay reduction and extra ED cover, the resulting 4-hour performance against the 78% and 95% targets, breaches avoided, 12-hour waits, a plan name, Save draft and Submit for approval">
</p>

## The board

- **Header** — the title, the data range and targets, a segmented metric switcher (attendances, 4-hour %, 4-hour breaches, 12-hour waits, admission rate, ambulances) that every chart follows, Export to Excel, Capacity scenario, and a light / dark button.
- **Filter bar** — the packages' `astrato-app-filter-bar` object: chips for applied selections, New filter, and Apply / Cancel / Clear all for pending ones. Selections are manual on purpose (below).
- **KPIs** — attendances, 4-hour %, 12-hour waits from arrival, trolley waits over 12 hours, each with a monthly mini line; one app query that follows the applied selections.
- **Charts** — attendances (or the chosen metric) by region (the hero bar), by month, by department type, by size band, each with a By select to change its dimension; a trust table with attendance, 4-hour and 12-hour trend columns.
- **Capacity scenario** — a side panel with four levers over the live baseline for whatever is selected, the result against both targets, and a mocked save, submit and approve trail.

## Worth copying

**Drill-down from a pending selection.** A chart click is only a pending selection in its group;
there is no click event or drill action. The page notices the new pending selection, attributes
it to the object the pointer went down on, and opens a menu at the pointer: *Keep only North East
and Yorkshire* (apply it, every object filters), *Drill into it by Trust* (the next level in
[config.ts](project/src/config.ts)) or by any other dimension (apply it and swap this chart's
dimension), or *Cancel* ([drill.ts:174](project/src/drill.ts#L174)). That is why selections are
manual: auto-apply would filter the page before the reader chose.

**Change a chart's dimension without remounting.** There is no operation that swaps a chart's
dimension, so a change is a new definition compiled against live metadata and pushed with
`updateInstance` ([objects.ts:293](project/src/objects.ts#L293)): one re-query, same instance,
same selection group, same place on the page.

**One query for the KPI row** ([kpis.ts:99](project/src/kpis.ts#L99)), re-run on every applied
selection and turned into filters by hand, because a plain query does not read the selection
group the way a chart does; otherwise the headline numbers keep showing everything while the
charts below them show one region.

**A small .xlsx writer** ([xlsx.ts:179](project/src/xlsx.ts#L179)): stored zip entries, inline
strings, numbers as numbers, CRC-32, instead of a megabyte-sized dependency for one export.

**A quiet WebGL background** ([shader.ts:51](project/src/shader.ts#L51)) at a third of screen
resolution that stops when the tab is hidden and draws one still frame under reduced motion.

## Semantic layer

[layers/nhs-ae-synthetic](../../layers/nhs-ae-synthetic/): two views (`Attendances`, `Trusts`)
joined on Trust ID, 10 dimensions, 10 measures (rates as ratios of sums), 3 stored questions.

## Run it

```sh
cd project
npm install                # public npm: @astrato-io/app-runtime, @astrato-io/visualizations, vite
# set semanticLayerId in astrato.json to your copy of the layer (it ships as a zero placeholder)
astrato login
astrato dev .              # open the sign-in URL it prints
astrato build .
```

## Caveats

The full list is in [example.yaml](example.yaml). The main ones:

- **Synthetic data**, and the generator is not in this repository: create the two tables from the layer's `schema/ddl.sql` and load NHS England's published monthly figures, or your own.
- The capacity scenario is illustrative arithmetic, not a model of patient flow.
- Save, submit and approve are mocked in `localStorage`, and anyone can approve.
- Leftovers from the retail template the app started from: the header comment of `workflow.ts` and two field names.
- The published demo shows the NHS logo beside the title. The NHS identity is a protected mark, so it is not in this repository.

## Data source

Synthetic, modelled on the structure of NHS England's monthly A&E Attendances and Emergency
Admissions statistics (Open Government Licence v3.0). No NHS England figures are used or included.
