# Business questions — Warehouse picking (illustrative synthetic data)

The layer stores no business questions. The app queries its measures directly. If you rebuild it
to the playbook's standard, store a question for each object first; the app's objects suggest these:

- What is my pick rate, accuracy and fair pace by week? (`Pick Rate`, `Accuracy`, `Pace Vs Standard` by `Week`, filtered to one `Picker`)
- How does my pace move through the shift? (`Pick Rate` by `Hour Of Shift`)
- Where do my errors come from? (`Wrong Item Errors`, `Short Qty Errors`, `Damaged Errors` by `Zone`)
- Which aisles will be tough tomorrow? (`Forecast Difficulty`, `Forecast Lines` by `Aisle`, filtered to a `Scenario`)
- How far is the usual walk against the suggested sweep? (`Cumulative Metres` by `Leg No` and `Route`)
- Which aisles were hardest this week? (`Aisle Difficulty`, `Blocked Minutes Total`, `Short Picks Total` by `Aisle`)
- How many pickers are we short tomorrow at this volume? (`Pickers Short`, `Lines At Risk`, `Coverage Pct` by `Shift` and `Zone`, filtered to a `Scenario`)
