import type { Quote } from '@moradk/api-client';

import type { Choice } from './comparison';

// Synthetic tax-inclusive amounts, never used for real checkout.
export function sampleQuote(offer: Choice, counts: number[], english: boolean, now: number): Quote {
  const lines = offer.items.map((item, index) => {
    const packs = counts[index];
    const unitPriceMinor = Math.round((Number(item.lineTotal) * 100) / item.packs);
    const listedMinor = unitPriceMinor * packs;
    const taxMinor = Math.round((listedMinor * 14) / 114);
    return {
      ...item,
      packs,
      unitPriceMinor,
      listedMinor,
      merchandiseMinor: listedMinor - taxMinor,
      taxMinor,
      totalMinor: listedMinor,
      productId: item.offerId,
      variantId: item.offerId,
      baseUnit: index === 0 ? 'L' : 'kg',
      baseSize: index === 0 ? '1' : '5',
      tierFromPacks: 1,
      taxIncluded: true,
      taxBasisPoints: 1400,
      totalBaseUnits: item.unitsPerPack * packs,
    };
  });
  const listedMinor = lines.reduce((sum, line) => sum + line.listedMinor, 0);
  const taxMinor = lines.reduce((sum, line) => sum + line.taxMinor, 0);
  const shippingMinor = Math.round(Number(offer.deliveryCost) * 100);
  return {
    id: 'preview',
    cartRevision: 1,
    expiresAt: new Date(now + 600000).toISOString(),
    snapshot: {
      lines,
      supplierId: offer.items[0].supplierId,
      supplierName: offer.items[0].supplierName,
      availabilityPromise: 'supplier_confirmation',
      paymentMethod: 'cod',
      address: {
        id: 'dokki',
        zoneCode: 'dokki',
        label: english ? 'Dokki' : 'الدقي',
        details: english ? 'Sample store' : 'متجر تجريبي',
      },
      terms: { minimumSubtotalMinor: 0, shippingMinor, freeShippingFromMinor: null, deliveryDays: offer.deliveryDays },
      totals: {
        currency: 'EGP',
        taxMinor,
        shippingMinor,
        listedMinor,
        merchandiseMinor: listedMinor - taxMinor,
        discountMinor: 0,
        totalMinor: listedMinor + shippingMinor,
      },
    },
  };
}
