import { HttpException } from '@nestjs/common';

import type { Catalog } from './catalog.js';
import { priceOrder } from './pricing.js';

type Input = Awaited<ReturnType<Catalog['basketCandidates']>>;
type Assignment = { requestedOfferId: string; offerId: string };

// Evaluate an internal proposal against one server snapshot. This cannot reserve stock.
export function evaluateAllocation(input: Input, proposal: Assignment[], now: Date) {
  const { lineCount, candidates } = input;
  if (
    !lineCount ||
    proposal.length !== lineCount ||
    new Set(proposal.map((p) => p.requestedOfferId)).size !== lineCount ||
    new Set(proposal.map((p) => p.offerId)).size !== lineCount
  )
    return null;
  const suppliers = new Map<string, typeof candidates>();
  for (const item of proposal) {
    const match = candidates.find(
      (c) => c.requestedOfferId === item.requestedOfferId && c.line.offerId === item.offerId,
    );
    if (!match || match.expiresAt <= now) return null;
    const group = suppliers.get(match.supplierId);
    if (group) group.push(match);
    else suppliers.set(match.supplierId, [match]);
    if (suppliers.size > 2) return null;
  }
  if (suppliers.size > 1 && [...suppliers.values()].some((group) => group.some((c) => !c.counted))) return null;
  try {
    const shipments = [...suppliers.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([supplierId, group]) => {
        const { terms } = group[0];
        const lines = group.map((c) => c.line);
        return { supplierId, lines, deliveryDays: terms.deliveryDays, totals: priceOrder(lines, terms) };
      });
    const totalMinor = shipments.reduce((n, s) => n + s.totals.totalMinor, 0);
    if (!Number.isSafeInteger(totalMinor)) return null;
    const tieKey = [...suppliers.values()]
      .flat()
      .sort((a, b) => a.requestedOfferId.localeCompare(b.requestedOfferId))
      .map((c) => c.supplierId)
      .join('|');
    return { tieKey, shipments, totalMinor, deliveryDays: Math.max(...shipments.map((s) => s.deliveryDays)) };
  } catch (error) {
    if (error instanceof HttpException) {
      const response = error.getResponse();
      if (typeof response === 'object' && 'code' in response && response.code === 'SUPPLIER_MINIMUM_NOT_MET')
        return null;
    }
    throw error;
  }
}

type Allocation = NonNullable<ReturnType<typeof evaluateAllocation>>;

// Trial objective. Keep it separate from the weighted single-supplier ranking.
export function compareAllocations(a: Allocation, b: Allocation) {
  return (
    a.totalMinor - b.totalMinor ||
    a.shipments.length - b.shipments.length ||
    a.deliveryDays - b.deliveryDays ||
    a.tieKey.localeCompare(b.tieKey)
  );
}
