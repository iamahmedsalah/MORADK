import type { BasketRecommendation } from '@moradk/api-client';

export function basketStrategyKey(addressId: string, revision: number) {
  return ['basket-strategies', addressId, revision] as const;
}

export function basketSnapshotError(
  snapshot: Pick<BasketRecommendation, 'addressId' | 'cartRevision' | 'snapshotExpiresAt'>,
  addressId: string,
  cartRevision: number,
  now: number,
) {
  if (snapshot.addressId !== addressId || snapshot.cartRevision !== cartRevision) return 'RECOMMENDATION_INPUT_CHANGED';
  if (snapshot.snapshotExpiresAt !== null && !(Date.parse(snapshot.snapshotExpiresAt) > now))
    return 'RECOMMENDATION_EXPIRED';
}
