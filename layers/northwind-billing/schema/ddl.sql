-- Tables behind the "Northwind Billing (SaaS subscriptions)" semantic layer, in DuckDB / MotherDuck types.
-- Written from the layer's fields (names, source columns, logical types); point the layer at your own
-- database and schema. Price Proposals and Dunning Actions start empty: the app writes them through
-- the layer's workflows.

-- Layer view: Subscriptions
CREATE TABLE IF NOT EXISTS subscription_months (
  mrr DOUBLE,
  plan VARCHAR,
  seats INTEGER,
  region VARCHAR,
  status VARCHAR,
  channel VARCHAR,
  country VARCHAR,
  new_mrr DOUBLE,
  segment VARCHAR,
  disputed INTEGER,
  industry VARCHAR,
  movement VARCHAR,
  active_flag INTEGER,
  churned_mrr DOUBLE,
  customer_id VARCHAR,
  month_label VARCHAR,
  month_start DATE,
  signup_plan VARCHAR,
  processing_fees DOUBLE,
  churn_reason VARCHAR,
  churned_flag INTEGER,
  signup_month DATE,
  customer_name VARCHAR,
  expansion_mrr DOUBLE,
  tenure_months INTEGER,
  trial_started INTEGER,
  payment_method VARCHAR,
  contraction_mrr DOUBLE,
  failed_payments INTEGER,
  invoiced_amount DOUBLE,
  refunded_amount DOUBLE,
  subscription_id VARCHAR,
  trial_converted INTEGER,
  billing_interval VARCHAR,
  collected_amount DOUBLE,
  new_customer_flag INTEGER,
  recovered_payments INTEGER
);

-- Layer view: Price Proposals
CREATE TABLE IF NOT EXISTS price_proposals (
  plan VARCHAR,
  status VARCHAR,
  mrr_today DOUBLE,
  decided_at TIMESTAMP,
  decided_by VARCHAR,
  mrr_change DOUBLE,
  proposal_id VARCHAR,
  submitted_at TIMESTAMP,
  submitted_by VARCHAR,
  projected_mrr DOUBLE,
  extra_churn_pct DOUBLE,
  price_change_pct DOUBLE,
  accounts_affected INTEGER
);

-- Layer view: Dunning Actions
CREATE TABLE IF NOT EXISTS dunning_actions (
  mrr DOUBLE,
  plan VARCHAR,
  action VARCHAR,
  outcome VARCHAR,
  acted_at TIMESTAMP,
  acted_by VARCHAR,
  action_id VARCHAR,
  customer_id VARCHAR,
  billing_month VARCHAR,
  customer_name VARCHAR
);
