import { test } from 'node:test';
import assert from 'node:assert';
import { popcount64, hamming, similarityPct } from '../src/lib/hamming.js';

test('popcount64 works correctly', () => {
  assert.equal(popcount64(0n), 0);
  assert.equal(popcount64(7n), 3); // 111
  assert.equal(popcount64((1n << 64n) - 1n), 64);
});

test('hamming calculation works', () => {
  assert.equal(hamming(0n, 0n), 0);
  assert.equal(hamming(1n, 0n), 1);
  assert.equal(hamming(3n, 5n), 2); // 011 xor 101 = 110 (2 bits)
});

test('similarityPct works', () => {
  assert.equal(similarityPct(0), 100);
  assert.equal(similarityPct(16), 75);
  assert.equal(similarityPct(64), 0);
});
