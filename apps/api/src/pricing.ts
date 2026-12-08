import { fail } from './errors.js';

export const maxSalePacks = 10000;

export type Tier = { fromPacks: number; unitPriceMinor: number };
export type PriceOffer = {
  id: string;
  version: number;
  minimumPacks: number;
  incrementPacks: number;
  unitsPerPack: number;
  taxBasisPoints: number;
  taxIncluded: boolean;
  tiers: Tier[];
};

function round(numerator: bigint, denominator: bigint) {
  return (numerator + denominator / 2n) / denominator;
}

function asMinor(value: bigint) {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) fail(422, 'AMOUNT_LIMIT');
  return Number(value);
}

export function validatePacks(offer: PriceOffer, packs: number) {
  if (
    !Number.isSafeInteger(packs) ||
    packs < offer.minimumPacks ||
    (packs - offer.minimumPacks) % offer.incrementPacks
  ) {
    fail(422, 'INVALID_PACK_QUANTITY', {
      offerId: offer.id,
      minimum: offer.minimumPacks,
      increment: offer.incrementPacks,
    });
  }
}

export function priceLine(offer: PriceOffer, packs: number) {
  validatePacks(offer, packs);
  const tier = [...offer.tiers].sort((a, b) => b.fromPacks - a.fromPacks).find((tier) => packs >= tier.fromPacks);
  if (!tier) fail(409, 'PRICE_UNAVAILABLE', { offerId: offer.id });
  const listed = BigInt(packs) * BigInt(tier.unitPriceMinor);
  const rate = BigInt(offer.taxBasisPoints);
  const tax = round(listed * rate, offer.taxIncluded ? 10000n + rate : 10000n);
  const merchandise = offer.taxIncluded ? listed - tax : listed;
  return {
    offerId: offer.id,
    offerVersion: offer.version,
    packs,
    unitsPerPack: offer.unitsPerPack,
    totalBaseUnits: packs * offer.unitsPerPack,
    tierFromPacks: tier.fromPacks,
    unitPriceMinor: tier.unitPriceMinor,
    taxIncluded: offer.taxIncluded,
    taxBasisPoints: offer.taxBasisPoints,
    listedMinor: asMinor(listed),
    merchandiseMinor: asMinor(merchandise),
    taxMinor: asMinor(tax),
    totalMinor: asMinor(merchandise + tax),
  };
}

export type DeliveryTerms = {
  minimumSubtotalMinor: number;
  shippingMinor: number;
  freeShippingFromMinor: number | null;
  deliveryDays: number;
};

export function priceOrder(lines: ReturnType<typeof priceLine>[], terms: DeliveryTerms) {
  const listed = lines.reduce((total, line) => total + BigInt(line.listedMinor), 0n);
  if (listed < BigInt(terms.minimumSubtotalMinor)) {
    fail(422, 'SUPPLIER_MINIMUM_NOT_MET', { minimumMinor: terms.minimumSubtotalMinor, currentMinor: asMinor(listed) });
  }
  const merchandise = lines.reduce((total, line) => total + BigInt(line.merchandiseMinor), 0n);
  const tax = lines.reduce((total, line) => total + BigInt(line.taxMinor), 0n);
  const shipping =
    terms.freeShippingFromMinor !== null && listed >= BigInt(terms.freeShippingFromMinor)
      ? 0n
      : BigInt(terms.shippingMinor);
  return {
    currency: 'EGP' as const,
    listedMinor: asMinor(listed),
    merchandiseMinor: asMinor(merchandise),
    taxMinor: asMinor(tax),
    shippingMinor: asMinor(shipping),
    discountMinor: 0,
    totalMinor: asMinor(merchandise + tax + shipping),
  };
}
