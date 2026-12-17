# Business questions: Astrato Telemetry (Unified)

The layer has **no stored business questions**. The app builds every chart from the measures and
`View|Field` columns in [layer.json](layer.json) (see the example's caveats). To bring an app like
it up to the playbook's standard, store one question per chart first, for example:

- *How many queries does each asset type send per day?* (Queries by Day and Asset Type)
- *When do people query?* (Queries by Hour and Weekday)
- *Which objects are slowest, and what do they cost?* (Avg Duration (s), Queries, Est Cost USD by Asset and Object)
- *Is the warehouse spilling or queueing?* (Local Spill GB, Remote Spill GB, Warehouse Queue (s) by Day, Snowflake)
- *What drives the BigQuery bill?* (GB Billed and BigQuery Jobs by Asset)
- *Which layer fields does nobody use?* (Layer Fields by Semantic Layer, Field and Usage Status)
