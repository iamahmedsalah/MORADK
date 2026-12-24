// Offline preview only. All amounts are tax-inclusive integer piastres.
export const allocationCases = ['saving', 'shipping', 'tie', 'minimum', 'splitOnly', 'missing'] as const;
export type AllocationCase = (typeof allocationCases)[number];

export function allocationExample(scenario: AllocationCase) {
  const partial = scenario === 'splitOnly' || scenario === 'missing';
  const suppliers = [
    { id: 'A', oil: 30000, rice: partial ? null : 20000, shipping: 3000, days: 2, minimum: 10000 },
    {
      id: 'B',
      oil: partial ? null : 38000,
      rice: scenario === 'missing' ? null : 15000,
      shipping: scenario === 'shipping' ? 6000 : scenario === 'tie' ? 5000 : 2000,
      days: 1,
      minimum: scenario === 'minimum' ? 20000 : 10000,
    },
  ];
  const products = ['oil', 'rice'] as const;
  function option(oil: number, rice: number) {
    const assigned = [oil, rice];
    const shipments = [];
    for (const index of new Set(assigned)) {
      const supplier = suppliers[index];
      const items = [];
      let subtotal = 0;
      for (const [i, product] of products.entries()) {
        if (assigned[i] !== index) continue;
        const price = supplier[product];
        if (price === null) return null;
        items.push({ product, price });
        subtotal += price;
      }
      if (subtotal < supplier.minimum) return null;
      shipments.push({
        id: supplier.id,
        items,
        shipping: supplier.shipping,
        days: supplier.days,
        total: subtotal + supplier.shipping,
      });
    }
    return {
      shipments,
      total: shipments.reduce((n, s) => n + s.total, 0),
      days: Math.max(...shipments.map((s) => s.days)),
    };
  }
  const options = [option(0, 0), option(1, 1), option(0, 1), option(1, 0)]
    .filter((o) => o !== null)
    .sort((a, b) => a.total - b.total || a.shipments.length - b.shipments.length || a.days - b.days);
  const single = options.find((o) => o.shipments.length === 1);
  const split = options.find((o) => o.shipments.length === 2);
  return {
    single,
    split,
    fastest: [...options].sort((a, b) => a.days - b.days || a.total - b.total)[0],
    saving: single && split ? single.total - split.total : null,
    best: options[0],
  };
}
