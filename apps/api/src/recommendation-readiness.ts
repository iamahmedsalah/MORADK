import type { Db } from './db.js';

type DatasetCounts = {
  deliveredOrders: number;
  multiProductOrders: number;
  buyerOrganizations: number;
};

const topK = 10;

type PopularityMetrics = {
  rankedProducts: number;
  evaluatedItems: number;
  matchingItems: number;
  ordersWithHit: number;
};

export type DatasetReadiness = {
  splitAt: string;
  beforeSplit: DatasetCounts;
  fromSplit: DatasetCounts;
  popularityBaseline: (PopularityMetrics & { topK: number; evaluatedOrders: number }) | null;
};

export async function recommendationReadiness(reader: Pick<Db, 'query'>, splitAt: Date): Promise<DatasetReadiness> {
  const { rows } = await reader.query<
    DatasetCounts & PopularityMetrics & { period: 'beforeSplit' | 'fromSplit' | null }
  >(
    `WITH delivered AS (
      SELECT o.id, o.buyer_id, MIN(e.created_at) AS delivered_at
      FROM orders o JOIN order_status_events e ON e.order_id = o.id AND e.state = 'delivered'
      WHERE o.state = 'delivered' AND o.fulfillment_state = 'delivered'
      GROUP BY o.id, o.buyer_id
    ), basket_products AS (
      SELECT DISTINCT d.id, d.buyer_id, d.delivered_at, v.product_id
      FROM delivered d
      JOIN order_lines l ON l.order_id = d.id
      JOIN supplier_offers s ON s.id = l.offer_id
      JOIN product_variants v ON v.id = s.variant_id
      WHERE d.delivered_at <= statement_timestamp()
    ), baskets AS (
      SELECT id, buyer_id, delivered_at, COUNT(*) AS products
      FROM basket_products GROUP BY id, buyer_id, delivered_at
    ), periods AS (
      SELECT CASE WHEN delivered_at < $1 THEN 'beforeSplit' ELSE 'fromSplit' END AS period,
        COUNT(*)::int AS "deliveredOrders",
        COUNT(*) FILTER (WHERE products >= 2)::int AS "multiProductOrders",
        COUNT(DISTINCT buyer_id)::int AS "buyerOrganizations"
      FROM baskets GROUP BY 1
    ), top_products AS (
      SELECT product_id FROM basket_products WHERE delivered_at < $1
      GROUP BY product_id ORDER BY COUNT(*) DESC, product_id LIMIT $2
    ), popularity AS (
      SELECT (SELECT COUNT(*)::int FROM top_products) AS "rankedProducts",
        COUNT(*)::int AS "evaluatedItems",
        COUNT(t.product_id)::int AS "matchingItems",
        COUNT(DISTINCT b.id) FILTER (WHERE t.product_id IS NOT NULL)::int AS "ordersWithHit"
      FROM basket_products b LEFT JOIN top_products t USING (product_id)
      WHERE b.delivered_at >= $1
    )
    SELECT periods.*, popularity.* FROM popularity LEFT JOIN periods ON TRUE`,
    [splitAt, topK],
  );
  const empty = { deliveredOrders: 0, multiProductOrders: 0, buyerOrganizations: 0 };
  const report: DatasetReadiness = {
    splitAt: splitAt.toISOString(),
    beforeSplit: { ...empty },
    fromSplit: { ...empty },
    popularityBaseline: null,
  };
  for (const { period, deliveredOrders, multiProductOrders, buyerOrganizations } of rows) {
    if (period) report[period] = { deliveredOrders, multiProductOrders, buyerOrganizations };
  }
  const { rankedProducts, evaluatedItems, matchingItems, ordersWithHit } = rows[0];
  if (rankedProducts && evaluatedItems) {
    report.popularityBaseline = {
      topK,
      rankedProducts,
      evaluatedOrders: report.fromSplit.deliveredOrders,
      ordersWithHit,
      evaluatedItems,
      matchingItems,
    };
  }
  return report;
}
