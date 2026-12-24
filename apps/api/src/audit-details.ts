import { z } from 'zod';

const identifier = z.uuid();
const amount = z.number().int().nonnegative();
const active = z.object({ active: z.boolean() });
const product = z.object({ productId: identifier });
const offer = z.object({
  available: z.boolean(),
  minimumPacks: amount,
  incrementPacks: amount,
  tiers: z.array(z.object({ fromPacks: amount, unitPriceMinor: amount })),
});
const empty = z.object({});

const detailsByAction = {
  'address.archived': empty,
  'address.created': empty,
  'address.default_changed': empty,
  'address.updated': empty,
  'business.profile_updated': empty,
  'business.reviewed': z.object({ state: z.enum(['approved', 'rejected']) }),
  'catalog.product_created': empty,
  'catalog.product_status_changed': active,
  'catalog.variant_created': product,
  'catalog.variant_updated': product,
  'catalog.variant_merged': z.object({ targetVariantId: identifier, reason: z.string().max(240) }),
  'identity.google_linked': empty,
  'identity.google_unlinked': empty,
  'media.uploaded': z.object({ kind: z.enum(['document', 'product', 'avatar']), sizeBytes: amount }),
  'media.primary_changed': z.object({ kind: z.enum(['document', 'product', 'avatar']) }),
  'media.deleted': z.object({ kind: z.enum(['document', 'product', 'avatar']) }),
  'offer.created': offer.extend({
    variantId: identifier,
    saleUnit: z.string().max(16),
    unitsPerPack: amount,
    taxBasisPoints: amount,
    taxIncluded: z.boolean(),
  }),
  'offer.sku_updated': z.object({ hasSku: z.boolean() }),
  'offer.status_changed': active,
  'offer.updated': offer,
  'order.accepted': empty,
  'order.cancelled': empty,
  'order.delivered': empty,
  'order.dispatched': empty,
  'order.placed': empty,
  'order.preparing': empty,
  'order.rejected': empty,
  'outbox.retried': empty,
  'supplier.delivery_settings_updated': z.object({
    minimumSubtotalMinor: amount,
    zones: z.array(
      z.object({
        zoneCode: z.string(),
        shippingMinor: amount,
        freeShippingFromMinor: amount.nullable(),
        deliveryDays: amount,
      }),
    ),
  }),
};

export type AuditAction = keyof typeof detailsByAction;

export function auditDetails(action: AuditAction, details: unknown) {
  return detailsByAction[action].parse(details);
}
