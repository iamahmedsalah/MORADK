import type { Choice, Strategy } from './comparison';

export function sampleOffers(english: boolean): Choice[] {
  function offer(
    strategy: Strategy,
    id: string,
    name: string,
    oil: number,
    rice: number,
    shipping: number,
    deliveryDays: number,
  ): Choice {
    const products = oil * 2 + rice * 3;
    return {
      strategy,
      available: true,
      deliveryDays,
      totalProductCost: products.toFixed(2),
      deliveryCost: shipping.toFixed(2),
      totalCost: (products + shipping).toFixed(2),
      rankingWeights: strategy === 'balanced' ? { costWeightBps: 5000, deliveryWeightBps: 5000 } : undefined,
      items: [
        {
          supplierName: name,
          supplierId: id,
          offerId: id + '-oil',
          offerVersion: 1,
          packs: 2,
          unitsPerPack: 12,
          saleUnit: 'carton',
          productName: english ? 'Sunflower oil' : 'زيت عباد الشمس',
          variantName: english ? '1 L' : '١ لتر',
          lineTotal: (oil * 2).toFixed(2),
        },
        {
          supplierName: name,
          supplierId: id,
          offerId: id + '-rice',
          offerVersion: 1,
          packs: 3,
          unitsPerPack: 1,
          saleUnit: 'bag',
          productName: english ? 'Egyptian rice' : 'أرز مصري',
          variantName: english ? '5 kg' : '٥ كيلو',
          lineTotal: (rice * 3).toFixed(2),
        },
      ],
    };
  }
  return [
    offer('lowest_total_cost', 'nile', english ? 'Nile' : 'النيل', 800, 180, 50, 4),
    offer('balanced', 'downtown', english ? 'Downtown' : 'وسط البلد', 820, 190, 40, 2),
    offer('fastest', 'delta', english ? 'Delta' : 'الدلتا', 880, 200, 30, 1),
  ];
}
