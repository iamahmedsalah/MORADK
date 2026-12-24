import { z } from 'zod';

import { compareAllocations, evaluateAllocation } from './allocation.js';
import { log } from './runtime.js';

type Input = Parameters<typeof evaluateAllocation>[0];
const answer = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('optimal'), indices: z.array(z.number().int().min(0).max(35)).min(1).max(6) }),
  z.strictObject({ status: z.literal('infeasible') }),
  z.strictObject({ status: z.literal('unavailable') }),
]);

// Only send numeric indices, delivery terms and per-line integer prices.
function normalize(input: Input) {
  const candidates = input.candidates.filter((c) => c.counted);
  const lines = [...new Set(candidates.map((c) => c.requestedOfferId))].sort();
  const ids = [...new Set(candidates.map((c) => c.supplierId))].sort();
  if (lines.length !== input.lineCount || !lines.length || lines.length > 6 || ids.length > 6 || candidates.length > 36)
    return;
  const suppliers = ids.map((id) => candidates.find((c) => c.supplierId === id)!.terms);
  const options = candidates.map((c) => ({
    line: lines.indexOf(c.requestedOfferId),
    supplier: ids.indexOf(c.supplierId),
    listed: c.line.listedMinor,
    total: c.line.totalMinor,
  }));
  if (new Set(options.map((o) => o.supplier * 6 + o.line)).size !== options.length) return;
  return { candidates, body: { version: 'whole-lines-v1', lines: lines.length, suppliers, options } };
}

type Domain = NonNullable<ReturnType<typeof normalize>>;
function evaluate(input: Input, domain: Domain, indices: number[], now: Date) {
  if (indices.some((i) => !domain.candidates[i])) return null;
  return evaluateAllocation(
    input,
    indices.map((i) => {
      const c = domain.candidates[i];
      return { requestedOfferId: c.requestedOfferId, offerId: c.line.offerId };
    }),
    now,
  );
}

// At most 6 single suppliers + 15 pairs * 62 assignments per pair.
function reference(input: Input, domain: Domain, now: Date) {
  const { lines, options } = domain.body;
  let best: ReturnType<typeof evaluateAllocation> = null;
  const selected: number[] = [];
  function visit(line: number, used: Set<number>) {
    if (line === lines) {
      const plan = evaluate(input, domain, selected, now);
      if (plan && (!best || compareAllocations(plan, best) < 0)) best = plan;
      return;
    }
    for (const [i, o] of options.entries()) {
      if (o.line !== line || (used.size === 2 && !used.has(o.supplier))) continue;
      selected.push(i);
      visit(line + 1, new Set(used).add(o.supplier));
      selected.pop();
    }
  }
  visit(0, new Set());
  return best as ReturnType<typeof evaluateAllocation>;
}

export async function compareShadow(input: Input, port: number, request = fetch) {
  const domain = normalize(input);
  if (!domain) return { outcome: 'outside_domain', fallbackUsed: false, plan: null };
  let reply: z.infer<typeof answer> | undefined;
  try {
    const response = await request('http://127.0.0.1:' + port + '/v1/allocate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(900),
      body: JSON.stringify(domain.body),
    });
    if (response.ok) reply = answer.parse(await response.json());
    else await response.body?.cancel();
  } catch {
    /* A missing or invalid solver cannot replace the local answer. */
  }
  const now = new Date();
  const plan = reference(input, domain, now);
  if (reply?.status === 'optimal') {
    const proposed = evaluate(input, domain, reply.indices, now);
    if (proposed && plan && compareAllocations(proposed, plan) === 0)
      return { outcome: 'agree', fallbackUsed: false, plan };
    return { outcome: proposed ? 'differ' : 'invalid', fallbackUsed: true, plan };
  }
  if (reply?.status === 'infeasible' && !plan) return { outcome: 'infeasible', fallbackUsed: false, plan };
  return { outcome: reply?.status === 'infeasible' ? 'differ' : 'unavailable', fallbackUsed: true, plan };
}

export class AllocationShadow {
  private pending = 0;
  constructor(private readonly port: number) {}
  async run(input: Input) {
    if (this.pending >= 2) return;
    this.pending++;
    const start = Date.now();
    let outcome = 'error',
      fallbackUsed = false;
    try {
      ({ outcome, fallbackUsed } = await compareShadow(input, this.port));
    } catch {
      outcome = 'error';
    } finally {
      this.pending--;
    }
    log('api', 'info', 'recommendations.allocation_shadow', {
      algorithmVersion: 'whole-lines-v1',
      outcome,
      fallbackUsed,
      durationMs: Date.now() - start,
    });
  }
}
