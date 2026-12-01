/**
 * NHS A&E Performance: the whole dashboard, as data. Names are the semantic layer's own
 * ("NHS A&E Performance"); the data is synthetic, shaped like NHS England's monthly A&E statistics,
 * and lives in two tables, AE_ATTENDANCES and TRUSTS (see the layer's schema/ddl.sql).
 */

import type { ExplorerConfig } from './types';

export type { ChartConfig, ExplorerConfig, MeasureChoice, ValueFormat } from './types';

export const CONFIG: ExplorerConfig = {
  title: 'NHS A&E Performance',
  subtitle: '38 synthetic trusts · Jan 2023 – Sep 2026 · 4-hour standard 95% (interim target 78%) · click any bar to drill',
  accent: { light: '#005eb8', dark: '#41b6e6' },
  kpis: ['Attendances', '4-Hour Performance %', '12-Hour Waits from Arrival', { name: '12-Hour Trolley Waits', label: 'Trolley waits >12h', format: 'integer' }],
  measures: [
    { name: 'Attendances', format: 'integer' },
    { name: '4-Hour Performance %', label: '4-hour %', format: 'percent1' },
    { name: '4-Hour Breaches', label: '4-hour breaches', format: 'integer' },
    { name: '12-Hour Waits from Arrival', label: '12-hour waits', format: 'integer' },
    { name: 'Admission Rate', label: 'Admission rate', format: 'percent1' },
    { name: 'Ambulance Arrivals', label: 'Ambulances', format: 'integer' },
  ],
  hierarchies: [
    ['Region', 'Trust'],
    ['Department Type', 'Region', 'Trust'],
    ['Size Band', 'Region', 'Trust'],
  ],
  drillable: ['Region', 'Trust', 'Town', 'Department Type', 'Size Band', 'Teaching Trust', 'Year'],
  charts: [
    { id: 'explore', type: 'bar', dimension: 'Region', horizontal: true, topN: 12, size: 'hero' },
    { id: 'trend', type: 'line', dimension: 'Month', size: 'side' },
    { id: 'where', type: 'bar', dimension: 'Department Type', topN: 12, size: 'side' },
    { id: 'who', type: 'bar', dimension: 'Size Band', topN: 12, size: 'half' },
    {
      id: 'records',
      type: 'table',
      dimension: 'Trust',
      topN: 60,
      size: 'wide',
      sparkAxis: { view: 'Attendances', field: 'Period' },
      sparklines: [
        { name: 'Attendances', label: 'Attendances trend', format: 'integer' },
        { name: '4-Hour Performance %', label: '4-hour trend', format: 'percent1' },
        { name: '12-Hour Waits from Arrival', label: '12-hour trend', format: 'integer' },
      ],
      
      measures: ['Attendances', '4-Hour Performance %', '12-Hour Waits from Arrival', 'Admission Rate'],
    },
  ],
};
