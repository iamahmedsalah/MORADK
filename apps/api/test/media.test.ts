import assert from 'node:assert/strict';
import test from 'node:test';

import { detectImageType } from '../src/media.js';

void test('detectImageType identifies JPEG, PNG, and WebP magic bytes and rejects non-images', () => {
  assert.equal(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00])), 'image/jpeg');
  assert.equal(detectImageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png');
  assert.equal(detectImageType(Buffer.from('RIFF\x00\x00\x00\x00WEBP', 'binary')), 'image/webp');
  assert.equal(detectImageType(Buffer.from('<html>not an image</html>')), undefined);
  assert.equal(detectImageType(Buffer.alloc(0)), undefined);
});
