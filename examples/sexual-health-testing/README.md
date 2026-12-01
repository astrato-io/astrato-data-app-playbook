# Sexual Health Testing — a remote testing service, end to end

A service manager or commissioner of a remote sexual health testing service asks: *who orders a
home testing kit and why, do the kits come back, how well does the lab read them, is access fair
across places, and who are we reaching?* The page answers it in a hero, six KPI cards and four tabs.
In the screenshots (synthetic data, January 2025 to September 2026) 46,000 kits were ordered,
73.5% were posted back, the lab rejected 6.6% of returned samples and 8.1% of valid results were
reactive; kits took 5.8 days to come back and 3.1 days to a result. One lab's rejection rate runs
at 9.3% against about 4.8% for the other two, with a spike to over 11% in spring 2026, and the North
East posts back only 64% of its kits.

A hand-written Astrato App on Vite, TypeScript and the public `@astrato-io` packages
(app-runtime 0.8, visualizations 0.8). The service, its labs and its customers are fictional.

<p>
  <img src="screenshots/overview.png" width="240" alt="Who orders and why: the hero, six KPI cards (46,000 kits, 73.5% return rate, 6.6% rejection, 8.1% positivity, 5.8 days to return, 3.1 days lab turnaround), kits ordered each month and kits by reason for testing">
  <img src="screenshots/quality.png" width="240" alt="Returns and quality: rejection rate each month peaking at 11.3% in spring 2026, why samples are rejected, return rate by channel, rejection rate by lab with one lab near 9%, and return rate by region with the North East lowest">
  <img src="screenshots/access.png" width="240" alt="Local access: kits per 1,000 people by region and by deprivation decile, positivity by deprivation decile, clinic referral by region and a table of every area">
  <img src="screenshots/people.png" width="240" alt="Who is served: kits ordered by age band, gender, sexuality, ethnicity and urban or rural area">
</p>

## Tabs

Above every tab: a deep-green hero with the title, a scope line ("Every kit", or what is
selected), the selection chips (only while something is selected) and a theme toggle; then six
KPI cards. **The KPI cards are the metric switcher**: pressing one re-ranks every breakdown that
follows it. Cards that name their own measure keep it. Every card has a chart/table switch and a
"…" menu (also on right-click): show as table, download CSV, download Excel. Clicking a bar filters
the whole page.

- **Who orders and why** — kits ordered each month; kits by reason for testing, channel and test type (these follow the pressed KPI).
- **Returns and quality** — rejection rate each month; why samples are rejected; return rate by channel, region, age band and deprivation decile; rejection rate by lab; positivity by reason for testing.
- **Local access** — kits per 1,000 people by region and by deprivation decile; positivity by deprivation decile; clinic referral by region; *Every area*, one row per local authority area with kits, kits per 1,000, return, rejection, positivity and clinic referral.
- **Who is served** — kits by age band, gender, sexuality, ethnicity and urban or rural area (these follow the pressed KPI).

## Worth copying

**KPI cards that switch the metric.** The six headline measures are one totals query, re-run only
when the applied selections change ([kpis.ts:40](project/src/kpis.ts#L40)). Pressing a card is app
state, not a selection, so it costs no KPI query: every card without a fixed measure swaps to the
pressed one, and its title and subtitle are rewritten from the card config
([app.ts:243](project/src/app.ts#L243)). A card with `fixed` ("Rejection rate by lab") never moves,
so the story on the quality tab reads the same whatever is pressed.

**The page as data.** [config.ts:94](project/src/config.ts#L94) lists every card: tab, kind,
dimension, an optional fixed measure, title, note, sort order and top N. Names are the layer's own
and are resolved to field keys from live metadata at boot; a name the layer does not expose fails
at boot with the list of what it does expose, rather than as an empty chart
([fields.ts:54](project/src/fields.ts#L54)).

**Hidden means unmounted.** Each card has one `MountedObject` per measure and view (chart or
table); only the one on the open tab is mounted, and mount and unmount run through one promise
chain per object so a quick tab switch cannot land a mount after its unmount
([objects.ts:184](project/src/objects.ts#L184)). The chart/table switch is two objects, not one
object restyled ([app.ts:367](project/src/app.ts#L367)).

**A selection bar in manual mode.** Chart clicks write pending selections; the bar applies them,
so a drag across a bar chart is one query per chart, not one per brush step. It sits in the hero
row and appears only while something is selected, so nothing below it moves
([selections.ts:52](project/src/selections.ts#L52)).

Also useful:
- the object menu builds the card's rows from the same governed query with the applied selections, for *Show as table*, CSV (with `sep=;` and a BOM so Excel opens it in any locale) and .xlsx ([app.ts:490](project/src/app.ts#L490));
- a dependency-free single-sheet .xlsx writer ([xlsx.ts:176](project/src/xlsx.ts#L176));
- chart colours read from CSS custom properties and passed to the objects as operations, so both themes stay in step ([objects.ts:74](project/src/objects.ts#L74), [theme.ts](project/src/theme.ts));
- motion that is all off under `prefers-reduced-motion`: count-up numbers, charts that wipe in and a canvas constellation behind the title ([motion.ts:62](project/src/motion.ts#L62)).

## Semantic layer

[`layers/sexual-health-testing`](../../layers/sexual-health-testing/) ("Sexual Health Testing"):
3 views, 2 joins, 1 dimension, 9 measures, no stored business questions.

- **Views:** `Kits` (one row per kit ordered), joined many-to-one to `Customers` (one row per person) and `Areas` (one row per local authority area).
- **Dimension used:** Order Month. The app also groups by raw columns: Reason, Channel, Test Type, Lab, Rejection Reason, Region, Area Name, Age Band, Gender, Sexuality, Ethnicity, Urban Rural and Deprivation Decile.
- **Measures used:** all nine (Kits Ordered, Return Rate, Rejection Rate, Positivity Rate, Samples Rejected, Clinic Referral Rate, Avg Days To Return, Avg Turnaround Days, Kits Per 1000 People), plus the raw column Clinics Per 100K averaged.

## Rebuild from nothing

1. **Data.** Load tables shaped like [`schema/ddl.sql`](../../layers/sexual-health-testing/schema/ddl.sql). No data or generator is included.
2. **Layer.** Recreate it from [`layer.json`](../../layers/sexual-health-testing/layer.json), pointing the views at your tables, and publish it. Consider adding stored business questions for the cards (see [questions.md](../../layers/sexual-health-testing/questions.md)).
3. **App.** See Run it.

## Run it

```sh
cd project
npm install                # public npm: @astrato-io/app-runtime, @astrato-io/sdk, @astrato-io/visualizations, vite, typescript
# set semanticLayerId in astrato.json to your copy of the layer (it ships as a zero placeholder)
astrato login
astrato dev .              # open the sign-in URL it prints
astrato build .
```

## Caveats

- **Synthetic data** for a fictional service, January 2025 to September 2026. Not live.
- **No stored business questions.** Every object is built in the app from the layer's dimensions and measures; the playbook standard is one stored question per object.
- **KPIs have no comparison or mini chart**: they are the metric switcher, values only.
- The layer's `Kits.Brand` and `Areas.Commissioner` columns are not used by the app.
- No writeback or workflow; only the theme choice is kept, in `localStorage`.
- Kits Per 1000 People only means something broken down by an area attribute.
- No kit smoke test or compile check is wired in; checked by eye at 1440 against a copy of the layer, and `npm run build` passes.
- TypeScript on visualizations 0.8, not the plain-JS layout the playbook recommends.
- `layer.json` was rebuilt from the layer's fields and measure definitions read over MCP, not exported byte for byte; database, schema and table names are placeholders.
- `astrato.json` carries a zero placeholder `semanticLayerId`; `layer.json`'s datasource is a placeholder too.

## Data source and licence

Synthetic data; no third-party dataset. See [DATA-SOURCES.md](../../DATA-SOURCES.md).
