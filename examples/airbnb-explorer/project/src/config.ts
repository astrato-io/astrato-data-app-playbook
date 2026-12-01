/**
 * The whole dashboard, as data.
 *
 * This is the only file that changes from one dataset to the next; the shape is in types.ts.
 * Everything else — the drill menu, the breadcrumbs, the dimension pickers, the KPI row, the tabs,
 * the range filter, theming — reads this and the live metadata. Names are the semantic layer's own:
 * a stored dimension or measure by its name, or a raw view column by its column name. `Name (View)`
 * picks a column of one view where several views share its name. Nothing here is a field key; those
 * are looked up at boot.
 *
 * Reads `Airbnb [Gallery]`. Its Listings view is copied twice (`Listings Scores`, `Listings Scores
 * copy`) and the copies join nothing the measures reach, so every shared column is pinned to
 * `(Listings)`. Several numeric-looking columns are text (`Number Of Reviews`, `Availability 365`,
 * `Host Since`, `Price`): reviews are counted from the Reviews view, availability read from
 * `AVAILABILITY_365_INT`, prices from `Price Number`, and dates from the Reviews view.
 */

import type { ExplorerConfig, MeasureChoice } from './types';

export type {
  ChartConfig,
  ExplorerConfig,
  FiltersConfig,
  MapConfig,
  MapMetric,
  MeasureChoice,
  RangeFilterConfig,
  TabConfig,
  ValueFormat,
} from './types';

const LISTINGS: MeasureChoice = { name: '# Listings', label: 'Listings', format: 'integer', unit: '#' };
const AVG_PRICE: MeasureChoice = { name: 'Avg Price', label: 'Avg price', format: 'currency0', unit: '$' };
const RATING: MeasureChoice = { name: 'Score Rating (Listings)', label: 'Rating', aggregation: 'AVG', format: 'decimal1', unit: 'pts' };
const NIGHTS_FREE: MeasureChoice = { name: 'AVAILABILITY_365_INT', label: 'Nights free / yr', aggregation: 'AVG', format: 'integer', unit: '#' };
const REVIEWS: MeasureChoice = { name: 'Id (Reviews)', label: 'Reviews', aggregation: 'COUNT', format: 'integer', unit: '#' };
const CATEGORY_SCORE: MeasureChoice = { name: 'Score (Scores By Category)', label: 'Score', aggregation: 'AVG', format: 'decimal1' };

export const CONFIG: ExplorerConfig = {
  title: 'Explorer',
  subtitle: 'Boston listings, prices and guest ratings · click any bar to drill',
  entity: 'Airbnb Boston',
  accent: '#FF385C',
  kpis: ['# Listings', 'Avg Price', 'Score Rating (Listings)', REVIEWS],
  measures: [LISTINGS, AVG_PRICE, RATING, NIGHTS_FREE],
  hierarchies: [
    ['Room Type (Listings)', 'Property Type (Listings)', 'Name (Listings)'],
    ['Price Group', 'Room Type (Listings)', 'Name (Listings)'],
    ['Neighbourhood Cleansed (Listings)', 'Name (Listings)'],
    ['Host Name (Listings)', 'Name (Listings)'],
  ],
  drillable: [
    'Neighbourhood Cleansed (Listings)',
    'Room Type (Listings)',
    'Property Type (Listings)',
    'Price Group',
    'Accomodates / Beds',
    'Bed Type (Listings)',
    // Superhost and Instant Bookable hold `t`/`f`, which a mounted chart cannot relabel: they are
    // `split` charts and Filters toggles instead, never a bar chart's dimension.
    'Host Response Time (Listings)',
    'Cancellation Policy (Listings)',
    'Host Name (Listings)',
    // The layer's stored Name dimension compiles to invalid SQL (V1.NAME); the raw column works.
    'Name (Listings)',
  ],
  rangeFilter: {
    title: 'Price range',
    subtitle: 'Nightly prices before fees',
    field: 'Price Number (Listings)',
    countBy: LISTINGS,
    clipPercentile: 0.98,
    bins: 40,
  },
  valueLabels: {
    'Host Is Superhost (Listings)': { t: 'Yes', f: 'No' },
    'Instant Bookable (Listings)': { t: 'Yes', f: 'No' },
  },
  filters: {
    roomType: 'Room Type (Listings)',
    // Text columns ("1", "1.5"): "2+" selects every value that reads as 2 or more.
    rooms: [
      { label: 'Bedrooms', field: 'Bedrooms (Listings)' },
      { label: 'Beds', field: 'Beds (Listings)' },
      { label: 'Bathrooms', field: 'Bathrooms (Listings)' },
    ],
    // `Vw Amenities` does not reach the listing measures (every amenity counts 0), so amenities are
    // read from the listing's own array and matched here.
    amenities: {
      idField: 'Id (Listings)',
      listField: 'Amenities_Array (Listings)',
      choices: [
        { label: 'Wifi', match: ['Wireless Internet', 'Internet'], icon: 'wifi' },
        { label: 'Free parking', match: ['Free Parking on Premises', 'Free Parking on Street'], icon: 'parking' },
        { label: 'Air conditioning', match: ['Air Conditioning'], icon: 'snow' },
        { label: 'Heating', match: ['Heating'], icon: 'heat' },
        { label: 'TV', match: ['TV', 'Cable TV'], icon: 'tv' },
        { label: 'Kitchen', match: ['Kitchen'], icon: 'kitchen' },
        { label: 'Washer', match: ['Washer', 'Washer / Dryer'], icon: 'washer' },
        { label: 'Tumble dryer', match: ['Dryer', 'Washer / Dryer'], icon: 'dryer' },
        { label: 'Workspace', match: ['Laptop Friendly Workspace'], icon: 'laptop' },
        { label: 'Pets allowed', match: ['Pets Allowed'], icon: 'paw' },
      ],
    },
    booking: [
      { label: 'Instant Book', description: 'Listings you can book without waiting for host approval', field: 'Instant Bookable (Listings)', value: 't' },
      { label: 'Superhost', description: 'Stay with hosts recognised for great hospitality', field: 'Host Is Superhost (Listings)', value: 't' },
    ],
    countBy: LISTINGS,
    noun: 'listings',
  },
  map: {
    id: 'map',
    latitude: 'Latitude (Listings)',
    longitude: 'Longitude (Listings)',
    name: 'Name (Listings)',
    roomType: 'Room Type (Listings)',
    neighbourhood: 'Neighbourhood Cleansed (Listings)',
    price: 'Price Number (Listings)',
    rating: 'Score Rating (Listings)',
    nightsFree: 'AVAILABILITY_365_INT (Listings)',
    reviews: REVIEWS,
    metrics: [
      { id: 'price', label: 'Price', format: 'currency0' },
      { id: 'rating', label: 'Rating', format: 'integer', higherIsBetter: true },
      { id: 'nightsFree', label: 'Nights free / yr', format: 'integer' },
      { id: 'reviews', label: 'Reviews', format: 'integer', higherIsBetter: true },
    ],
  },
  tabs: [
    {
      id: 'overview',
      label: 'Overview',
      icon: 'home',
      notation: 'ibcs',
      charts: [
        { id: 'explore', type: 'bar', dimension: 'Neighbourhood Cleansed (Listings)', horizontal: true, topN: 40, size: 'hero' },
        { id: 'trend', type: 'line', dimension: 'Date (Reviews)', grains: ['year', 'quarter', 'month'], size: 'side' },
        { id: 'where', type: 'bar', dimension: 'Room Type (Listings)', topN: 12, size: 'side' },
        { id: 'who', type: 'bar', dimension: 'Price Group', topN: 12, size: 'half' },
        {
          id: 'records',
          type: 'table',
          dimension: 'Name (Listings)',
          topN: 200,
          size: 'wide',
          measures: ['Avg Price', 'Score Rating (Listings)', 'AVAILABILITY_365_INT'],
        },
      ],
    },
    { id: 'map', label: 'Map', icon: 'mapfold', kind: 'map', charts: [] },
    {
      id: 'neighbourhoods',
      label: 'Neighbourhoods',
      icon: 'map',
      charts: [
        { id: 'nb-price', type: 'bar', dimension: 'Neighbourhood Cleansed (Listings)', horizontal: true, topN: 40, size: 'hero', measure: AVG_PRICE },
        { id: 'nb-rating', type: 'bar', dimension: 'Neighbourhood Cleansed (Listings)', horizontal: true, topN: 40, size: 'side', measure: RATING },
        { id: 'nb-free', type: 'bar', dimension: 'Neighbourhood Cleansed (Listings)', horizontal: true, topN: 40, size: 'side', measure: NIGHTS_FREE },
        { id: 'nb-property', type: 'bar', dimension: 'Property Type (Listings)', horizontal: true, topN: 20, size: 'half' },
        {
          id: 'nb-table',
          type: 'table',
          dimension: 'Neighbourhood Cleansed (Listings)',
          topN: 100,
          size: 'wide',
          measures: ['# Listings', 'Avg Price', 'Score Rating (Listings)', 'AVAILABILITY_365_INT'],
        },
      ],
    },
    {
      id: 'hosts',
      label: 'Hosts',
      icon: 'host',
      charts: [
        { id: 'host-super', type: 'split', dimension: 'Host Is Superhost (Listings)', size: 'third', measure: LISTINGS },
        { id: 'host-response', type: 'bar', dimension: 'Host Response Time (Listings)', topN: 8, size: 'third' },
        { id: 'host-cancel', type: 'bar', dimension: 'Cancellation Policy (Listings)', topN: 8, size: 'third' },
        { id: 'host-top', type: 'bar', dimension: 'Host Name (Listings)', horizontal: true, topN: 50, size: 'half', measure: LISTINGS },
        {
          id: 'host-table',
          type: 'table',
          dimension: 'Host Name (Listings)',
          topN: 300,
          size: 'wide',
          measures: ['# Listings', 'Avg Price', 'Score Rating (Listings)'],
        },
      ],
    },
    {
      id: 'reviews',
      label: 'Reviews',
      icon: 'star',
      charts: [
        { id: 'rev-trend', type: 'line', dimension: 'Date (Reviews)', grains: ['month', 'quarter', 'year'], size: 'hero', measure: REVIEWS },
        { id: 'rev-category', type: 'bar', dimension: 'Category (Scores By Category)', horizontal: true, topN: 12, size: 'side', measure: CATEGORY_SCORE },
        { id: 'rev-top', type: 'bar', dimension: 'Name (Listings)', horizontal: true, topN: 50, size: 'side', measure: REVIEWS },
      ],
    },
    { id: 'report', label: 'Report', icon: 'table', kind: 'report', charts: [] },
    {
      id: 'availability',
      label: 'Availability',
      icon: 'calendar',
      charts: [
        { id: 'av-room', type: 'bar', dimension: 'Room Type (Listings)', topN: 8, size: 'third', measure: NIGHTS_FREE },
        { id: 'av-instant', type: 'split', dimension: 'Instant Bookable (Listings)', size: 'third', measure: LISTINGS },
        { id: 'av-guests', type: 'bar', dimension: 'Accomodates / Beds', topN: 16, size: 'third' },
        { id: 'av-cancel', type: 'bar', dimension: 'Cancellation Policy (Listings)', topN: 8, size: 'half', measure: AVG_PRICE },
        {
          id: 'av-table',
          type: 'table',
          dimension: 'Name (Listings)',
          topN: 200,
          size: 'wide',
          measures: ['AVAILABILITY_365_INT', 'Avg Price', 'Score Rating (Listings)'],
        },
      ],
    },
  ],
};
