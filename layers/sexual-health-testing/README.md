# Sexual Health Testing layer

The model behind [sexual-health-testing](../../examples/sexual-health-testing/): 46,000 synthetic
home testing kits ordered from a fictional remote sexual health testing service between January
2025 and September 2026, the people who ordered them and the local authority areas they live in.

| View | Table | Grain |
| --- | --- | --- |
| Kits | `TEST_KITS` | one row per kit ordered: order, dispatch, return and result dates, channel, reason, test type, lab, sample status and rejection reason, `RETURNED` / `REACTIVE` / `CLINIC_OFFERED` booleans, days to return and lab turnaround |
| Customers | `TEST_CUSTOMERS` | one row per person: age and age band, gender, sexuality, ethnicity, home area; many kits to one customer |
| Areas | `TEST_AREAS` | one row per local authority area: region, population, urban or rural, deprivation decile, clinic count and clinics per 100,000; many kits to one area |

3 views, 2 joins, 1 dimension (Order Month), 9 measures and no stored business questions. See
[questions.md](questions.md).

## Modelling choices

- **Rates are ratios of distinct kit counts with a filter inside each count.** Return Rate is
  returned ÷ ordered; Rejection Rate is rejected ÷ returned; Positivity Rate is reactive ÷ valid;
  Clinic Referral Rate is clinic offered ÷ reactive. Each denominator is the step before, so the
  four read as a funnel and stay correct under any breakdown.
- **Kits Per 1000 People divides by the population of the areas in scope**, with the population
  summed once per area (`allowFanOut` with `reduceToRelationDimensionality`), so it only means
  something broken down by an area attribute: region, deprivation decile, urban or rural, area.
- **Durations are plain averages** of the per-kit `DAYS_TO_RETURN` and `TURNAROUND_DAYS` columns.
- `Kits.Brand` (the service brand a kit was ordered under) and `Areas.Commissioner` are in the
  model but not used by the example app.

## Recreate it

No data ships with it. Load your own tables shaped like [schema/ddl.sql](schema/ddl.sql), recreate
the layer from [layer.json](layer.json) pointing at them, publish it, and profile your copy over MCP
([playbook step 1](../../playbook/1-read-the-layer.md)) before building on it.

`layer.json` was rebuilt from the layer's views, fields, joins and measure definitions as read over
MCP, not exported byte for byte; `layer.ossie.yaml` is generated from it, with each metric's SQL
written out by hand. Database, schema and table names are placeholders.
