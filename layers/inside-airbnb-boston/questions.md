# Business questions — Inside Airbnb – Boston

No stored questions are exported. The original layer had 11 throwaway bar-chart questions (listings
and average price by host, location, price group and state, a record count and a test question),
and the app uses none of them. If you rebuild the app to the playbook's standard, store a question
for each object first; the app's charts suggest these:

- How many listings are there by neighbourhood, and at what average price and rating? (`# Listings`, `Avg Price`, average `Score Rating` by `Neighbourhood Cleansed`)
- How have reviews grown over time? (count of `Reviews.Id` by `Reviews.Date` month)
- Which room types and price bands hold the listings? (`# Listings` by `Room Type`, by `Price Group`)
- How do guests score each review category? (average `Score` by `Scores By Category.Category`)
- How do hosts respond, and which cancellation policies do they use? (`# Listings` by `Host Response Time`, by `Cancellation Policy`)
- How many nights a year stay free by room type? (average `AVAILABILITY_365_INT` by `Room Type`)
