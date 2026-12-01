# Business questions — Dispatch Board

The layer has **no stored business questions**. The app builds every chart and query from the
measures in [layer.json](layer.json) directly (see the example's caveats). To bring an app like it
up to the playbook's standard, store one question per chart first, for example:

- *Which jobs are running late right now, and where?* (Map Lat, Map Lon, Map Status by Job Label)
- *When does each driver reach each job today?* (Map Status by Eta Slot and Driver Name)
- *If this late job moves to another driver, how does the whole day change?* (the Cand measures by To Name, for one Job ID)
- *How have on-time rate, late jobs and overtime moved over the last two weeks?* (Hist measures by Day)
- *Which drivers will finish in overtime?* (Plan Overtime Hours and Driver Load % by Driver Name)
