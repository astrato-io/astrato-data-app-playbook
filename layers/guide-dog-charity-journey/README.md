# Guide dog charity journey layer (illustrative, synthetic)

The model behind [guide-dogs](../../examples/guide-dogs/). It is invented data for an illustrative
demo: not Guide Dogs data, and not affiliated with or endorsed by Guide Dogs. A generator simulated
about 5,000 dogs (born, placed with volunteer raisers, trained, qualified, matched or withdrawn, with
breed-specific success rates and regional training queues) and aggregated them with income,
campaigns, supporters, volunteers and services, Jan 2024 to Sep 2026.

| View | Table | Grain |
| --- | --- | --- |
| Income | `FACT_INCOME` | month × region × income stream: income, gifts and fundraising cost in pounds |
| Campaigns | `FACT_CAMPAIGN` | month × region × campaign × channel: spend, income, responses, new supporters |
| Supporters | `FACT_SUPPORTERS` | month × region × supporter type: opening, new, lapsed and closing supporters |
| Pipeline | `FACT_PIPELINE` | month × region × programme × breed: puppies born, placed with raisers, in raising and training, entered training, qualified, matched, withdrawn, awaiting a match, and sums of months in each stage |
| Dogs | `FACT_DOGS` | one row per dog: name, breed, region, programme, stage and since when, months in stage and in training, withdrawal reason |
| Matching | `FACT_MATCHING` | month × region × programme: new applicants, dogs matched, clients waiting, working partnerships |
| Volunteers | `FACT_VOLUNTEERS` | month × region × role: active volunteers, starters, leavers, hours |
| Services | `FACT_SERVICES` | month × region × service: people supported, sessions, people waiting |
| Plan | `FACT_PLAN` | region × programme: the next-twelve-months baseline (puppies bred, dogs ready, trainer capacity, qualified dogs, applicants, waiting list, regular giving, other income, puppy, training and overhead cost) |

91 fields, 1 dimension (Income Stream), 77 measures with descriptions, 0 stored business questions.
See [questions.md](questions.md).

## Modelling choices

- **The plan is parameterised in the layer.** Scenario measures declare four parameters, each
  defaulting to 0: `Puppies Bred Change (%)`, `Trainer Capacity Change (%)`, `Donor Attrition Change
  (pp)` and `Fundraising Uplift (%)`. `Scenario Ready Qualified` (dogs-limited) and `Scenario
  Capacity Qualified` (trainer-limited) are each driven by one parameter; `Scenario Qualified Dogs`
  is the lower of the two, as an `IF` measure, so the binding constraint is governed.
- **Months are text.** Every monthly view carries `MONTH` as `YYYY-MM` and `YEAR`; periods and "last
  year" are lists of month labels.
- **Durations are sums.** The pipeline stores sums of months in each stage; the "Months …" measures
  divide them by the dogs they cover, so averages weigh correctly across regions and breeds.
- **No joins.** Each view stands alone with its own region (and, where it applies, programme and
  breed) columns.

## Gotchas

- A derived measure that combined several measures *and* parameters failed to publish (HTTP 422).
  Scenario Income, Cost and Funding Gap are therefore written over aggregate inputs, and the
  combined scenario measures are `IF` measures over single-parameter measures.
- An `IF` measure inherits the parameters of its operands; read them from
  `calculation.conditional.params` and the operands when listing a measure's parameters.
- A bar chart needs at least one dimension, so the stage view of the pipeline is by breed.

## Recreate it

No data ships with it. Load tables shaped like [schema/ddl.sql](schema/ddl.sql), recreate the views
and measures from [layer.json](layer.json), and publish. Profile your copy over MCP
([playbook step 1](../../playbook/1-read-the-layer.md)) before building on it.

[layer.ossie.yaml](layer.ossie.yaml) carries the same model as Apache Ossie YAML; measures with
parameters or `IF` logic are reference-only, with the engine's SQL as comments.
