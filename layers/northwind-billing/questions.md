# Business questions — Northwind Billing (SaaS subscriptions)

The layer has **no stored business questions**. The app builds every chart from the measures in
[layer.json](layer.json) directly (see the example's caveats). To bring an app like it up to the
playbook's standard, store one question per chart first, for example:

- *How is MRR moving, and from which plans?* (MRR by Month and Plan)
- *What moved MRR from the start of the month to the end?* (Opening MRR, New, Expansion, Contraction and Churned MRR, MRR)
- *Is net revenue retention holding?* (Net Revenue Retention and Gross MRR Churn Rate by Month)
- *Which channels' trials convert?* (Trials Started, Trials Converted, Trial Conversion Rate by Channel)
- *Which payment methods fail most?* (Payment Failure Rate by Payment Method)
- *Which accounts have an unrecovered failed payment this month?* (Failed Payments, Recovered Payments, MRR by Customer Name)
