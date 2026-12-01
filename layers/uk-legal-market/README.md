# UK Legal Market layer (synthetic)

The model behind [recruitment-desk-market-pulse](../../examples/recruitment-desk-market-pulse/):
invented lateral moves of UK lawyers, Oct 2023 to Sep 2026, across 51 firms, 10 practice areas and
5 PQE bands.

| View | Table | Grain |
| --- | --- | --- |
| Market | `LAWYER_MARKET` | one row per month × firm × practice area × PQE band: `MONTH_LABEL` (`YYYY-MM`), `MONTH_START`, firm, firm type, HQ region, headcount, joiners, leavers, open roles, placements, fees in pounds and the sum of days to fill over those placements |

14 fields, 0 dimensions, 15 measures, 0 stored business questions. See [questions.md](questions.md).

## Modelling choices

- **Stocks are averaged over months, flows are summed.** Headcount and open roles are month-end
  stocks, so `Lawyers Tracked` and `Open Roles` are `SUM` over the rows divided by
  `Months In Scope` (`COUNT(DISTINCT Month Label)`): with 12 months selected they show the average
  month, not twelve months added up. Joiners, leavers, placements and fees are summed.
- **Rates divide by headcount-months.** `Monthly Attrition %` is leavers over `Headcount Months`,
  and `Churn Index` is joiners plus leavers over the same, so both stay monthly rates whatever the
  period.
- **Days to fill is a weighted average.** Each row carries the *sum* of days to fill over its
  placements; `Days To Fill` divides `Days To Fill Total` by `Placements`, so months and firms with
  more placements weigh more.
- **No dimensions.** The layer exposes raw fields only; the app resolves them by field name and
  sorts months on the `YYYY-MM` label.

## Gotchas

- The firm names in the original data are real firms used as labels for invented figures. Load your
  own firm list.
- Fees are pounds in `FEES_GBP`, but the layer's locale keeps the default `$` money format; the
  measures use plain number formats and the app formats currency itself.

## Recreate it

No data ships with it. Load a table shaped like [schema/ddl.sql](schema/ddl.sql), recreate the view
and measures from [layer.json](layer.json), and publish. Profile your copy over MCP
([playbook step 1](../../playbook/1-read-the-layer.md)) before building on it.

[layer.ossie.yaml](layer.ossie.yaml) carries the same model as Apache Ossie YAML; seven of its
measures (the ratios and averages) are reference-only, with the engine's SQL as comments.
