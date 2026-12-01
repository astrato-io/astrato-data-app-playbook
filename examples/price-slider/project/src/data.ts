/** Everything the app knows about prices comes from the semantic layer. These functions only ask and reshape rows. */

import type { Data, Row } from './layer';

export interface ProductRow {
  readonly name: string;
  readonly category: string;
  readonly stance: string;
  readonly price: number;
  readonly best: number;
  readonly upside: number;
  readonly upsidePct: number;
  readonly margin: number;
  readonly stockout: number;
  readonly elasticity: number;
  readonly stock: number;
  readonly inbound: number;
  readonly minPrice: number;
  readonly maxPrice: number;
  readonly revPop: number;
}

export interface PriceRow {
  readonly idx: number;
  readonly label: string;
  readonly price: number;
  readonly changePct: number;
  readonly units: number;
  readonly demand: number;
  readonly revenue: number;
  readonly profit: number;
  readonly marginPct: number;
  readonly profit8: number;
  readonly revenue8: number;
  readonly units8: number;
  readonly stockout: number;
  readonly stockoutShift: number;
  readonly dUnits: number;
  readonly dRevenue: number;
  readonly dProfit: number;
  readonly dProfit8: number;
  readonly stockLeft: number;
}

export interface Standing {
  readonly revenue4: number;
  readonly revenuePop: number;
  readonly profit4: number;
  readonly profitPop: number;
  readonly units4: number;
  readonly unitsPop: number;
}

const n = (r: Row, k: string): number => Number(r[k] ?? 0);

export const loadProducts = async (data: Data): Promise<ProductRow[]> => {
  const rows = await data.query(
    'Products',
    ['Product', 'Category', 'Pricing Stance'],
    ['Today Price', 'Best Price', 'Upside 8 Weeks', 'Upside Pct', 'Today Margin Pct', 'Today Stockout Day', 'Elasticity', 'Stock On Hand', 'Inbound Units', 'Min Price', 'Max Price', 'Revenue PoP'],
  );
  const out = rows.map((r) => ({
    name: String(r['Product']),
    category: String(r['Category']),
    stance: String(r['Pricing Stance']),
    price: n(r, 'Today Price'),
    best: n(r, 'Best Price'),
    upside: n(r, 'Upside 8 Weeks'),
    upsidePct: n(r, 'Upside Pct'),
    margin: n(r, 'Today Margin Pct'),
    stockout: n(r, 'Today Stockout Day'),
    elasticity: n(r, 'Elasticity'),
    stock: n(r, 'Stock On Hand'),
    inbound: n(r, 'Inbound Units'),
    minPrice: n(r, 'Min Price'),
    maxPrice: n(r, 'Max Price'),
    revPop: n(r, 'Revenue PoP'),
  }));
  if (out.length < 20) throw new Error(`Expected 30 products but the layer returned ${out.length}.`);
  return out.sort((a, b) => b.upside - a.upside);
};

export const loadGrid = async (data: Data, product: string): Promise<PriceRow[]> => {
  const rows = await data.query(
    'Grid',
    ['Price Idx', 'Price Label'],
    ['Weekly Units', 'Weekly Demand', 'Weekly Revenue', 'Weekly Profit', 'Price Value', 'Price Margin Pct', 'Price Change Pct', 'Profit 8 Weeks', 'Revenue 8 Weeks', 'Units 8 Weeks', 'Stockout Day', 'Stockout Shift Days', 'Units Change Pct', 'Revenue Change Pct', 'Profit Change Pct', 'Profit Change 8 Weeks', 'Stock Left After 8 Weeks'],
    [{ field: 'Product', values: [product] }],
  );
  const out = rows
    .map((r) => ({
      idx: Number(r['Price Idx']),
      label: String(r['Price Label']),
      price: n(r, 'Price Value'),
      changePct: n(r, 'Price Change Pct'),
      units: n(r, 'Weekly Units'),
      demand: n(r, 'Weekly Demand'),
      revenue: n(r, 'Weekly Revenue'),
      profit: n(r, 'Weekly Profit'),
      marginPct: n(r, 'Price Margin Pct'),
      profit8: n(r, 'Profit 8 Weeks'),
      revenue8: n(r, 'Revenue 8 Weeks'),
      units8: n(r, 'Units 8 Weeks'),
      stockout: n(r, 'Stockout Day'),
      stockoutShift: n(r, 'Stockout Shift Days'),
      dUnits: n(r, 'Units Change Pct'),
      dRevenue: n(r, 'Revenue Change Pct'),
      dProfit: n(r, 'Profit Change Pct'),
      dProfit8: n(r, 'Profit Change 8 Weeks'),
      stockLeft: n(r, 'Stock Left After 8 Weeks'),
    }))
    .sort((a, b) => a.idx - b.idx);
  if (out.length < 41) throw new Error(`Expected 41 price points for ${product} but the layer returned ${out.length}.`);
  return out;
};

export const loadStanding = async (data: Data, product: string): Promise<Standing> => {
  const rows = await data.query('Products', ['Product'], ['Revenue Last 4 Weeks', 'Revenue PoP', 'Profit Last 4 Weeks', 'Profit PoP', 'Units Last 4 Weeks', 'Units PoP'], [{ field: 'Product', values: [product] }]);
  const r = rows[0] ?? {};
  return { revenue4: n(r, 'Revenue Last 4 Weeks'), revenuePop: n(r, 'Revenue PoP') * 100, profit4: n(r, 'Profit Last 4 Weeks'), profitPop: n(r, 'Profit PoP') * 100, units4: n(r, 'Units Last 4 Weeks'), unitsPop: n(r, 'Units PoP') * 100 };
};

export interface Portfolio {
  readonly profitNow: number;
  readonly profitBest: number;
  readonly upside: number;
  readonly revenue4: number;
  readonly revenuePop: number;
  readonly profit4: number;
  readonly profitPop: number;
  readonly units4: number;
  readonly unitsPop: number;
  readonly count: number;
}

export const loadPortfolio = async (data: Data): Promise<Portfolio> => {
  const rows = await data.query('Products', [], ['Profit Now 8 Weeks', 'Profit At Best 8 Weeks', 'Upside 8 Weeks', 'Revenue Last 4 Weeks', 'Revenue PoP', 'Profit Last 4 Weeks', 'Profit PoP', 'Units Last 4 Weeks', 'Units PoP', 'Product Count']);
  const r = rows[0] ?? {};
  return {
    profitNow: n(r, 'Profit Now 8 Weeks'),
    profitBest: n(r, 'Profit At Best 8 Weeks'),
    upside: n(r, 'Upside 8 Weeks'),
    revenue4: n(r, 'Revenue Last 4 Weeks'),
    revenuePop: n(r, 'Revenue PoP') * 100,
    profit4: n(r, 'Profit Last 4 Weeks'),
    profitPop: n(r, 'Profit PoP') * 100,
    units4: n(r, 'Units Last 4 Weeks'),
    unitsPop: n(r, 'Units PoP') * 100,
    count: n(r, 'Product Count'),
  };
};
