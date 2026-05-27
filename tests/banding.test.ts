import { test } from 'node:test';
import assert from 'node:assert';
import { bandKeys } from '../src/lib/banding.js';

test('hashes within distance 7 share >= 1 band', () => {
  for (let trial = 0; trial < 1000; trial++) {
    const base = BigInt(Math.floor(Math.random() * 2 ** 31)) << 32n
               | BigInt(Math.floor(Math.random() * 2 ** 31));
    let near = base;
    const flips = Math.floor(Math.random() * 8); // 0..7 bits flipped
    for (let i = 0; i < flips; i++) {
      near ^= 1n << BigInt(Math.floor(Math.random() * 64));
    }
    const shared = bandKeys(base).filter(k => bandKeys(near).includes(k));
    assert.ok(shared.length >= 1, `Flipped ${flips} bits but shared no bands`);
  }
});
