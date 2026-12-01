# Business questions — Crew Pocket

0 stored questions. The layer has no `businessQuestions`: the app builds every chart from the
layer's measures directly (see the example's caveats). If you rebuild it to the playbook's
standard, store one question per chart first; the questions the app's charts answer are:

- **Which of my next 8 working days are ready, and which are blocked?** Jobs Ready and Jobs Blocked by Day Label, filtered to one Worker and the coming working days.
- **How many jobs did I finish each week, on time, and ready on arrival?** Jobs Done, On Time Rate and Ready Rate by Week Start, for one Worker, last 8 weeks.
- **What did I plan and finish this week, day by day?** Jobs Planned and Jobs Done by Day Label, for one Worker and Week Start.
- **How ready are the crews' jobs over the last 8 weeks?** Ready Rate, Jobs Done and On Time Rate by Week Start; Ready Rate by Week Start per Crew.
- **How many jobs stay ready if deliveries slip a day or two?** Jobs Ready, Jobs Ready If Delivery Slips 1 Day and Jobs Ready If Delivery Slips 2 Days by Day Label, coming working days.
- **What is holding jobs up, by crew?** Held Up By Delivery, Held Up By Permit, Held Up By Access and Held Up By Weather by Crew, coming working days.
