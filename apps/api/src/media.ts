import { Injectable } from '@nestjs/common';
import type { Request } from 'express';

import { Db } from './db.js';
import { fail } from './errors.js';
import { audit, lockOrganization, type Actor } from './identity.js';

export const mediaKinds = ['document', 'product', 'avatar'] as const;
export type MediaKind = (typeof mediaKinds)[number];

export const mediaTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type MediaType = (typeof mediaTypes)[number];

export const maxMediaBytes = 2 * 1024 * 1024;
export const maxMediaPerKind = 10;

export type MediaItem = {
  id: string;
  kind: MediaKind;
  contentType: MediaType;
  sizeBytes: number;
  isPrimary: boolean;
  dataUrl: string;
  createdAt: string;
};

type MediaRow = {
  id: string;
  kind: MediaKind;
  contentType: MediaType;
  sizeBytes: number;
  isPrimary: boolean;
  data: Buffer;
  createdAt: Date | string;
};

const mediaFields =
  'id, kind, content_type AS "contentType", size_bytes AS "sizeBytes", is_primary AS "isPrimary", data, created_at AS "createdAt"';

function toItem(row: MediaRow): MediaItem {
  return {
    id: row.id,
    kind: row.kind,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    isPrimary: row.isPrimary,
    dataUrl: `data:${row.contentType};base64,${row.data.toString('base64')}`,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : new Date(row.createdAt).toISOString(),
  };
}

export function detectImageType(buffer: Buffer): MediaType | undefined {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return undefined;
}

function normalizeContentType(header: string | undefined): MediaType {
  const mime = header?.split(';')[0]?.trim().toLowerCase();
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'image/jpeg';
  if (mime === 'image/png') return 'image/png';
  if (mime === 'image/webp') return 'image/webp';
  fail(415, 'MEDIA_TYPE_UNSUPPORTED');
}

async function readBinaryBody(request: Request, limit: number): Promise<Buffer> {
  if (Buffer.isBuffer(request.body)) {
    if (request.body.length > limit) fail(413, 'MEDIA_TOO_LARGE');
    return request.body;
  }
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    const done = (error?: unknown, buffer?: Buffer) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(buffer ?? Buffer.alloc(0));
    };
    request.on('data', (chunk: Buffer | string) => {
      const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += part.length;
      if (total > limit) {
        request.pause();
        done(new Error('MEDIA_TOO_LARGE'));
        return;
      }
      chunks.push(part);
    });
    request.on('end', () => done(undefined, Buffer.concat(chunks, total)));
    request.on('error', (err) => done(err));
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message === 'MEDIA_TOO_LARGE') fail(413, 'MEDIA_TOO_LARGE');
    fail(400, 'MEDIA_INVALID');
  });
}

@Injectable()
export class Media {
  constructor(private readonly db: Db) {}

  async list(actor: Actor, kind?: MediaKind) {
    const { rows } = kind
      ? await this.db.query<MediaRow>(
          `SELECT ${mediaFields} FROM organization_media
           WHERE organization_id = $1 AND kind = $2
           ORDER BY is_primary DESC, created_at DESC`,
          [actor.organizationId, kind],
        )
      : await this.db.query<MediaRow>(
          `SELECT ${mediaFields} FROM organization_media
           WHERE organization_id = $1
           ORDER BY is_primary DESC, created_at DESC`,
          [actor.organizationId],
        );
    return { items: rows.map(toItem) };
  }

  async upload(request: Request, actor: Actor, kind: MediaKind) {
    const declared = normalizeContentType(request.headers['content-type']);
    const data = await readBinaryBody(request, maxMediaBytes);
    if (data.length === 0) fail(400, 'MEDIA_EMPTY');
    const detected = detectImageType(data);
    if (!detected || detected !== declared) fail(400, 'MEDIA_INVALID');

    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const {
        rows: [{ count }],
      } = await connection.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM organization_media WHERE organization_id = $1 AND kind = $2',
        [actor.organizationId, kind],
      );
      const existing = Number(count);
      if (existing >= maxMediaPerKind) fail(422, 'MEDIA_LIMIT_REACHED');

      const {
        rows: [created],
      } = await connection.query<MediaRow>(
        `INSERT INTO organization_media (organization_id, uploaded_by, kind, content_type, size_bytes, is_primary, data)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING ${mediaFields}`,
        [actor.organizationId, actor.userId, kind, detected, data.length, existing === 0, data],
      );
      await audit(connection, actor, 'media.uploaded', created.id, { kind, sizeBytes: data.length });
      return toItem(created);
    });
  }

  async setPrimary(actor: Actor, id: string) {
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const {
        rows: [target],
      } = await connection.query<{ id: string; kind: MediaKind }>(
        'SELECT id, kind FROM organization_media WHERE id = $1 AND organization_id = $2',
        [id, actor.organizationId],
      );
      if (!target) fail(404, 'MEDIA_NOT_FOUND');

      await connection.query(
        'UPDATE organization_media SET is_primary = false WHERE organization_id = $1 AND kind = $2 AND is_primary = true',
        [actor.organizationId, target.kind],
      );
      const {
        rows: [updated],
      } = await connection.query<MediaRow>(
        `UPDATE organization_media SET is_primary = true
         WHERE id = $1 AND organization_id = $2
         RETURNING ${mediaFields}`,
        [id, actor.organizationId],
      );
      await audit(connection, actor, 'media.primary_changed', updated.id, { kind: target.kind });
      return toItem(updated);
    });
  }

  async remove(actor: Actor, id: string) {
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const {
        rows: [deleted],
      } = await connection.query<{ id: string; kind: MediaKind; isPrimary: boolean }>(
        `DELETE FROM organization_media
         WHERE id = $1 AND organization_id = $2
         RETURNING id, kind, is_primary AS "isPrimary"`,
        [id, actor.organizationId],
      );
      if (!deleted) fail(404, 'MEDIA_NOT_FOUND');

      if (deleted.isPrimary) {
        await connection.query(
          `UPDATE organization_media SET is_primary = true
           WHERE id = (
             SELECT id FROM organization_media
             WHERE organization_id = $1 AND kind = $2
             ORDER BY created_at DESC LIMIT 1
           )`,
          [actor.organizationId, deleted.kind],
        );
      }
      await audit(connection, actor, 'media.deleted', deleted.id, { kind: deleted.kind });
      return { success: true };
    });
  }
}
