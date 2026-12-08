import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { Db } from './db.js';
import { fail } from './errors.js';
import { audit, lockOrganization, type Actor } from './identity.js';
import { log } from './runtime.js';

type Status = 'pending' | 'leased' | 'completed' | 'dead';
type Event = {
  id: string;
  eventType: string;
  orderId: string;
  recipientId: string;
  payload: Record<string, unknown>;
  status: Status;
  attempts: number;
  attemptLimit: number;
  leaseToken: string | null;
  lastError: string | null;
  createdAt: Date;
  availableAt: Date;
};
const fields = `id, event_type AS "eventType", order_id AS "orderId", recipient_id AS "recipientId", payload,
  status, attempts, attempt_limit AS "attemptLimit", lease_token AS "leaseToken", last_error AS "lastError",
  created_at AS "createdAt", available_at AS "availableAt"`;

@Injectable()
export class Outbox {
  constructor(private readonly db: Db) {}

  async claim() {
    return this.db.tx(async (connection) => {
      const { rows } = await connection.query<Event>(`SELECT ${fields} FROM outbox_events
        WHERE (status = 'pending' AND available_at <= clock_timestamp())
           OR (status = 'leased' AND lease_until <= clock_timestamp())
        ORDER BY available_at, created_at, id LIMIT 10 FOR UPDATE SKIP LOCKED`);
      const leased: Event[] = [];
      for (const event of rows) {
        if (event.status === 'leased') {
          await connection.query(
            `UPDATE outbox_attempts SET finished_at = now(), result = 'lease_expired',
            error_code = 'LEASE_EXPIRED' WHERE event_id = $1 AND attempt = $2`,
            [event.id, event.attempts],
          );
          if (event.attempts >= event.attemptLimit) {
            await connection.query(
              `UPDATE outbox_events SET status = 'dead', lease_until = NULL,
              lease_token = NULL, last_error = 'LEASE_EXPIRED' WHERE id = $1`,
              [event.id],
            );
          } else {
            await connection.query(
              `UPDATE outbox_events SET status = 'pending', lease_until = NULL,
              lease_token = NULL, last_error = 'LEASE_EXPIRED',
              available_at = now() + $2 * interval '1 second' WHERE id = $1`,
              [event.id, backoff(event.attempts)],
            );
          }
          continue;
        }
        const {
          rows: [started],
        } = await connection.query<Event>(
          `UPDATE outbox_events SET status = 'leased',
          lease_until = clock_timestamp() + interval '30 seconds', lease_token = $2, attempts = attempts + 1
          WHERE id = $1 RETURNING ${fields}`,
          [event.id, randomUUID()],
        );
        await connection.query('INSERT INTO outbox_attempts (event_id, attempt) VALUES ($1, $2)', [
          started.id,
          started.attempts,
        ]);
        leased.push(started);
      }
      return leased;
    });
  }

  async deliver(event: Event) {
    return this.db.tx(async (connection) => {
      const owned = await connection.query(
        `SELECT id FROM outbox_events WHERE id = $1 AND status = 'leased'
        AND lease_token = $2 AND lease_until > clock_timestamp() FOR UPDATE`,
        [event.id, event.leaseToken],
      );
      if (!owned.rowCount) return false;
      await connection.query(
        `INSERT INTO notifications (event_id, recipient_id, event_type, payload)
        SELECT id, recipient_id, event_type, payload FROM outbox_events WHERE id = $1
        ON CONFLICT (event_id) DO NOTHING`,
        [event.id],
      );
      await connection.query(
        `UPDATE outbox_attempts SET finished_at = now(), result = 'completed'
        WHERE event_id = $1 AND attempt = $2`,
        [event.id, event.attempts],
      );
      await connection.query(
        `UPDATE outbox_events SET status = 'completed', completed_at = now(),
        lease_until = NULL, lease_token = NULL, last_error = NULL WHERE id = $1`,
        [event.id],
      );
      return true;
    });
  }

  async failed(event: Event) {
    await this.db.tx(async (connection) => {
      const changed = await connection.query(
        `UPDATE outbox_events
        SET status = CASE WHEN attempts >= attempt_limit THEN 'dead' ELSE 'pending' END,
          lease_until = NULL, lease_token = NULL, available_at = now() + $3 * interval '1 second',
          last_error = 'DELIVERY_FAILED' WHERE id = $1 AND status = 'leased' AND lease_token = $2
          AND lease_until > clock_timestamp()`,
        [event.id, event.leaseToken, backoff(event.attempts)],
      );
      if (changed.rowCount) {
        await connection.query(
          `UPDATE outbox_attempts SET finished_at = now(), result = 'failed', error_code = 'DELIVERY_FAILED'
          WHERE event_id = $1 AND attempt = $2`,
          [event.id, event.attempts],
        );
      }
    });
  }

  async runOnce() {
    const events = await this.claim();
    for (const event of events) {
      try {
        await this.deliver(event);
      } catch {
        log('worker', 'error', 'outbox.delivery_failed', { eventId: event.id });
        await this.failed(event);
      }
    }
    return events.length;
  }

  async jobs(status: Status, limit: number, offset: number) {
    const { rows } = await this.db.query<Omit<Event, 'leaseToken' | 'payload' | 'recipientId'>>(
      `SELECT id,
      event_type AS "eventType", order_id AS "orderId", status, attempts, attempt_limit AS "attemptLimit",
      last_error AS "lastError", created_at AS "createdAt", available_at AS "availableAt"
      FROM outbox_events WHERE status = $1 ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
      [status, limit + 1, offset],
    );
    return { items: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null };
  }

  async retry(actor: Actor, id: string) {
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const changed = await connection.query(
        `UPDATE outbox_events SET status = 'pending', available_at = now(),
        attempt_limit = attempts + 5 WHERE id = $1 AND status = 'dead'`,
        [id],
      );
      if (!changed.rowCount) fail(409, 'JOB_NOT_RETRYABLE');
      await audit(connection, actor, 'outbox.retried', id);
      return { success: true as const };
    });
  }
}

function backoff(attempt: number) {
  return Math.min(2 ** Math.min(attempt, 10), 600);
}
