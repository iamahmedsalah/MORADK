import type { BasketRecommendation, Quote } from '@moradk/api-client';

type QuoteContext = Pick<Quote, 'cartRevision' | 'expiresAt'> & { snapshot: Pick<Quote['snapshot'], 'address'> };
type AvailableStrategy = Extract<BasketRecommendation['results'][number], { available: true }>;

export function checkoutQuoteError(
  quote: QuoteContext,
  addressId: string | undefined,
  revision: number | undefined,
  now: number,
) {
  if (quote.snapshot.address.id !== addressId || quote.cartRevision !== revision) return 'QUOTE_CHANGED';
  if (!(Date.parse(quote.expiresAt) > now)) return 'QUOTE_EXPIRED';
}

export function compareCheckoutQuote(quote: Quote['snapshot'], preference: AvailableStrategy) {
  if (preference.items.some((item) => item.supplierId !== quote.supplierId)) return 'checkoutDifferentSupplier';
  if (
    Number(preference.totalCost.replace('.', '')) !== quote.totals.totalMinor ||
    Number(preference.deliveryCost.replace('.', '')) !== quote.totals.shippingMinor ||
    preference.deliveryDays !== quote.terms.deliveryDays
  )
    return 'checkoutQuoteUpdated';
  return 'checkoutQuoteMatches';
}

export function orderConfirmationUncertain(status: number | undefined) {
  return !status || status < 400 || status >= 500 || status === 408 || status === 425 || status === 429;
}
