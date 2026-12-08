import type { Db } from './db.js';

type Basket = { period: 'train' | 'test'; buyer: string; products: string[] };
const minimum = { train: { baskets: 100, buyers: 20 }, test: { baskets: 30, buyers: 5 } };
const topK = 5;

function coverage(baskets: Basket[]) {
  return { baskets: baskets.length, buyers: new Set(baskets.map(({ buyer }) => buyer)).size };
}

function bump(counts: Map<string, number>, id: string) {
  counts.set(id, (counts.get(id) ?? 0) + 1);
}

export function evaluateAssociations(baskets: Basket[]) {
  const train = baskets.filter(({ period }) => period === 'train');
  const test = baskets.filter(({ period }) => period === 'test');
  const observed = { train: coverage(train), test: coverage(test) };
  if (
    observed.train.baskets < minimum.train.baskets ||
    observed.train.buyers < minimum.train.buyers ||
    observed.test.baskets < minimum.test.baskets ||
    observed.test.buyers < minimum.test.buyers
  ) {
    return { ready: false as const, observed, minimum };
  }

  const popularity = new Map<string, number>();
  const neighbors = new Map<string, Map<string, number>>();
  for (const { products } of train) {
    for (const anchor of products) {
      bump(popularity, anchor);
      const counts = neighbors.get(anchor) ?? new Map<string, number>();
      for (const item of products) if (item !== anchor) bump(counts, item);
      neighbors.set(anchor, counts);
    }
  }
  const bySupport = ([a, countA]: [string, number], [b, countB]: [string, number]) =>
    countB - countA || a.localeCompare(b);
  const topProducts = [...popularity]
    .sort(bySupport)
    .slice(0, topK + 1)
    .map(([id]) => id);
  const rules = new Map(
    [...neighbors].map(([anchor, counts]) => [
      anchor,
      [...counts]
        .filter(([, support]) => support >= 3)
        .sort(bySupport)
        .slice(0, topK)
        .map(([id]) => id),
    ]),
  );
  let anchors = 0;
  let covered = 0;
  let associationHits = 0;
  let popularityHits = 0;
  for (const { products } of test) {
    for (const anchor of products) {
      const expected = new Set(products.filter((product) => product !== anchor));
      const associated = rules.get(anchor) ?? [];
      anchors += 1;
      if (associated.length) covered += 1;
      if (associated.some((product) => expected.has(product))) associationHits += 1;
      if (
        topProducts
          .filter((product) => product !== anchor)
          .slice(0, topK)
          .some((product) => expected.has(product))
      ) {
        popularityHits += 1;
      }
    }
  }
  return { ready: true as const, observed, minimum, topK, anchors, covered, associationHits, popularityHits };
}

export async function recommendationAssociationReport(db: Pick<Db, 'query'>, splitAt: Date) {
  const { rows } = await db.query<Basket>(
    `WITH deliveries AS (
    SELECT o.id, o.buyer_id, min(e.created_at) AS delivered_at
    FROM orders o JOIN order_status_events e ON e.order_id = o.id AND e.state = 'delivered'
    WHERE o.state = 'delivered' AND o.fulfillment_state = 'delivered' AND e.created_at <= statement_timestamp()
    GROUP BY o.id
  ), baskets AS (
    SELECT d.id, d.buyer_id AS buyer, d.delivered_at,
      CASE WHEN d.delivered_at < $1 THEN 'train' ELSE 'test' END AS period,
      array_agg(DISTINCT v.product_id ORDER BY v.product_id) AS products
    FROM deliveries d JOIN order_lines l ON l.order_id = d.id JOIN supplier_offers f ON f.id = l.offer_id
    JOIN product_variants v ON v.id = f.variant_id GROUP BY d.id, d.buyer_id, d.delivered_at
    HAVING count(DISTINCT v.product_id) BETWEEN 2 AND 50
  ), sampled AS (
    SELECT *, row_number() OVER (PARTITION BY period ORDER BY delivered_at DESC, id) AS position FROM baskets
  ) SELECT buyer, period, products FROM sampled WHERE position <= 25000`,
    [splitAt],
  );
  return { splitAt: splitAt.toISOString(), ...evaluateAssociations(rows) };
}
