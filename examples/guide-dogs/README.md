# Guide Dogs: charity and volunteering — from a supporter's gift to a working partnership

**An illustrative demo on synthetic data.** Every figure, dog, client and campaign is invented. It
is not Guide Dogs data, and the app is not affiliated with or endorsed by Guide Dogs.

A charity that turns gifts into guide dog partnerships asks: *is the whole journey healthy, from the
money we raise to the people still waiting for a dog, and what happens next year if we breed more
puppies, hire trainers or lose more donors?* Five pages follow the journey in order: income and
supporters, the dog pipeline, volunteers and services, and a plan whose sliders re-price stored
measures in the engine, with a queue of decisions to approve. In the screenshots (2026 year to date)
the charity has raised £92m at 18.6p per £1, regular-giver attrition is 1.34% a month (+0.28 pp on
last year), 588 dogs qualified and 1,640 people are waiting; growing both puppies and trainers by
15% with 6% more fundraising would qualify 881 dogs a year instead of 766 and cut the funding gap
from £7.8m to £6.3m.

Built from one prompt as a demo, which the app shows under its sparkle button. A hand-written
Astrato App on Vite and TypeScript; every chart is a native Astrato object on the layer.

<p>
  <img src="screenshots/journey.png" width="240" alt="The journey: a hero sentence with income raised, dogs qualified and people waiting, six KPI cards with sparklines, the four-stage strip from supporters to partnerships, and four callouts">
  <img src="screenshots/supporters.png" width="240" alt="Supporters and income: six KPI cards with sparklines, income by stream as bars, and monthly donor attrition by supporter type as lines">
  <img src="screenshots/dogs.png" width="240" alt="Dog pipeline: six KPI cards, four callouts on breeds and regions, dogs at each stage month by month as stacked bars, and success by breed">
  <img src="screenshots/people.png" width="240" alt="Volunteers and services: six KPI cards, volunteers by role month by month as stacked bars, and the monthly leaving rate by role">
  <img src="screenshots/plan.png" width="240" alt="Plan and decisions: the Grow both, fund it preset selected with its sliders, six outcome cards against the baseline, the trainer-capacity note, and qualified dogs and the bottleneck by region">
</p>

## Tabs

Above every page: the journey rail (1 to 5), a period control (year to date, the latest quarter,
last 12 months, latest month), the filters that page takes (region, programme, breed, campaign,
channel) with **Clear filters**, the sample prompt and **Export to Excel** (one workbook of the
page's tables). `#/overview`, `#/supporters`, `#/dogs`, `#/people` and `#/plan` open a page directly.

- **The journey** — a hero sentence; income raised, cost per £ raised, regular-giver attrition, qualified dogs, people waiting and active volunteers, each with its change on last year and a sparkline; a four-stage strip (supporters give, puppies are born and raised, dogs train, partnerships begin); callouts for the highest donor attrition, the slowest region to qualify a dog and the best and weakest campaigns; income by month and stream; puppy to partnership by breed; the waiting list; a regional table.
- **Supporters and income** — income, regular giving, attrition, new regular givers, cost per £ and campaign return per £1; income by stream; monthly attrition by supporter type; campaigns; return per £1 by channel; attrition by region; supporters gained and lost.
- **Dog pipeline** — puppies born, qualified dogs, training success, months from birth to qualified, dogs awaiting a match, people waiting; the most successful and hardest breeds, the slowest region and the share lost before training; dogs at each stage month by month; success by breed; why dogs leave; months in the pipeline by region; the dogs waiting to be matched.
- **Volunteers and services** — active volunteers, hours, leaving rate, puppy-raising families, people supported and waiting for a service; volunteers by role; who is leaving; the puppy-raiser leaving rate by region; people supported and waiting by service.
- **Plan and decisions** — five presets (plan as it stands, breed more puppies, hire trainers, grow both and fund it, a donor attrition shock) and four sliders: puppies bred, trainer capacity, donor attrition and fundraising uplift. Six cards show qualified dogs a year, people waiting a year on, income, cost, the funding gap and cost per qualified dog against the baseline; a note says how many regions trainers hold back; qualified dogs, the bottleneck and the funding gap by region. Below, a decision queue of dog-to-client matches, campaign budget releases and saved plans to approve or decline, with a status history.

## Worth copying

**Sliders that re-price stored measures in the engine.** The scenario measures (Scenario Qualified
Dogs, Scenario Income, Scenario Cost, Scenario Funding Gap and their inputs) declare four layer
parameters: `Puppies Bred Change (%)`, `Trainer Capacity Change (%)`, `Donor Attrition Change (pp)`
and `Fundraising Uplift (%)`. Moving a slider re-runs the cards' governed query with the new values
and calls `charts.reparam` ([plan.ts:239](project/src/pages/plan.ts#L239)), which sends
`setMeasureDefinedParameter` to each mounted chart ([charts.ts:235](project/src/charts.ts#L235)):
the charts stay mounted and only re-query.

**Reading a measure's parameters, inherited ones included.** `Scenario Qualified Dogs` is an `IF`
over two single-parameter measures and takes their parameters. The catalog reads
`calculation.conditional.params` and walks the operands
([fields.ts:65](project/src/fields.ts#L65)), so the app knows which parameters each chart needs.

**Unjoined views filtered as one.** The nine views are not joined. Each page names the filters it
takes, and `scopeFilters` turns them into `inList` filters only on the columns the queried view has
([data.ts:36](project/src/data.ts#L36)): a breed filter narrows the pipeline but not income.

**The binding constraint in one sentence.** Per region, the plan compares the dogs the programme
could qualify if dogs were the limit with if trainers were, and says how many regions trainers hold
back ([plan.ts:233](project/src/pages/plan.ts#L233)). In the screenshots, 3 of 9 are: breeding more
puppies there only lengthens the queue.

Also useful:
- "vs last year" on every KPI, computed from the same months shifted back twelve ([app.ts:226](project/src/app.ts#L226));
- the four-stage journey strip under a hero sentence ([overview.ts:53](project/src/pages/overview.ts#L53));
- a multi-sheet .xlsx writer with no library ([xlsx.ts:142](project/src/xlsx.ts#L142));
- paw prints across the header and a shader wash, both one still frame under `prefers-reduced-motion` ([fx.ts:114](project/src/fx.ts#L114)).

## Semantic layer

[`layers/guide-dog-charity-journey`](../../layers/guide-dog-charity-journey/) ("Guide Dogs Journey
(illustrative)"): 9 views, no joins, 91 fields, 1 dimension, 77 measures with descriptions,
0 stored business questions.

- **Views:** Income, Campaigns, Supporters (monthly by region and stream, campaign or supporter type), Pipeline (monthly by region, programme and breed), Dogs (one row per dog), Matching, Volunteers, Services (monthly), and Plan (the next-twelve-months baseline by region and programme).
- **Measures used:** income, cost per £ raised, campaign return per £1, attrition, supporters gained and lapsed; puppies born, placed, in training, qualified, matched, success rates and months in each stage; volunteers, hours and leaving rate; people supported and waiting; the Plan baseline measures and the parameterised Scenario measures.

## Run it

```sh
cd project
npm install                # public npm: @astrato-io/app-runtime, @astrato-io/sdk, @astrato-io/visualizations, vite
# set semanticLayerId in astrato.json to your copy of the layer (it ships as a zero placeholder)
astrato login
astrato dev .              # open the sign-in URL it prints
astrato build .
```

Load tables shaped like [`schema/ddl.sql`](../../layers/guide-dog-charity-journey/schema/ddl.sql)
first. `Month` is a `YYYY-MM` string on every monthly view: the period control and "vs last year"
shift it as text.

## Caveats

- **Illustrative and synthetic.** Every figure, dog, client and campaign was invented by a data generator, which is not included. Not Guide Dogs data; not affiliated with or endorsed by Guide Dogs. The app says so in its footer.
- **Placeholder logo.** The live demo uses the charity's own logo and favicon; this copy ships placeholders (`public/brand/logo.svg`, `public/favicon.svg`).
- **Built from one prompt as a demo**, not to the playbook's standard: one dimension and no stored business questions; charts are built from raw fields and measures.
- **Parameter workaround.** A derived measure that combined several measures *and* parameters failed to publish (HTTP 422), so Scenario Income, Cost and Funding Gap are written over aggregate inputs, and Scenario Qualified Dogs and Scenario Waiting End are `IF` measures over single-parameter measures.
- **Nothing is written back.** The decision queue lives in `localStorage` (`gd-decisions-v2`, [plan.ts:69](project/src/pages/plan.ts#L69)); its first items are seeded from the data.
- Changes on last year are computed in the app from a second query, not stored.
- The volunteers-by-role stacked chart sorts its segments by value each month, so colours move between bars.
- It builds and was screenshotted against the live layer; no kit smoke test was run.
- `astrato.json` carries a zero placeholder `semanticLayerId`; `layer.json`'s datasource is a placeholder too.
