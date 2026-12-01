# Northwind Billing (SaaS subscriptions)

Monthly subscription data for a fictional SaaS company, Northwind Cloud: 5,200 customers and 41,580
customer-months from Nov 2023 to Oct 2026, with two writeback tables for the app's workflows. Used by
[northwind-saas-billing](../../examples/northwind-saas-billing/). Built on MotherDuck (DuckDB SQL).

| View | Table | Grain |
| --- | --- | --- |
| Subscriptions | `subscription_months` | one row per customer per month |
| Price Proposals | `price_proposals` | one row per proposal; written by the app |
| Dunning Actions | `dunning_actions` | one row per action on a failed payment; written by the app |

No joins. Two dimensions: **Month** (Month Start) and **Signup Cohort** (Signup Month); the app
groups by raw fields (Plan, Segment, Region, Channel, Country, Payment Method, Churn Reason, Customer
Name) for everything else. 36 measures, none of them stored as business questions.

## Modelling choices

- **Opening MRR is derived**, as MRR − New − Expansion + Contraction + Churned MRR, rather than read
  from the previous month's row. Gross MRR churn, net revenue retention and the MRR bridge then work for
  any month and under any filter, without a self-join or a window over months.
- **Movement columns on the row.** Each customer-month carries its own New, Expansion, Contraction and
  Churned MRR and flags (new customer, churned, trial started, trial converted), so every movement
  measure is a plain sum or count over one table.
- **Workflows, not raw writes.** Three Business Workflows (data actions) on the layer write the two
  workflow tables: *Log dunning action*, *Submit price proposal* and *Decide price proposal*. The app
  sends a workflow name and named arguments only; the SQL, the tables and the acting user (taken from
  the signed-in viewer) live in the layer. Their arguments are listed under `dataActions` in
  [layer.json](layer.json); their SQL bodies are not included.

## Gotchas

- **Measure formulas are not in this export.** The MCP read tools return names, formats and fields but
  not formulas, and the full snapshot could not be read. Rebuild the measures from their names and the
  descriptions above (most are a SUM or COUNT over one Subscriptions column, or a ratio of two).
- **Public publications cannot run workflows.** A public copy of the app shows the Revenue ops
  scenario but its writes are refused; publish it to signed-in viewers to use them.
- **Renamed here.** The original layer named the fees field and measure after a payment provider; this
  copy calls them Processing Fees (`processing_fees`), and the example's source is changed to match.

## Files

- [layer.json](layer.json): views, fields, dimensions, measure names and formats, workflow arguments
- [layer.ossie.yaml](layer.ossie.yaml): datasets and fields as Apache Ossie YAML (no metrics)
- [questions.md](questions.md): the questions an app on this layer should store
- [schema/ddl.sql](schema/ddl.sql): the three tables, empty
