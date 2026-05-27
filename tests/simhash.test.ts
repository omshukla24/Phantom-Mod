import { test } from 'node:test';
import assert from 'node:assert';
import { simhash } from '../src/lib/simhash.js';
import { hamming } from '../src/lib/hamming.js';

test('simhash determinism', () => {
  assert.equal(simhash('cat on a table'), simhash('cat on a table'));
});

test('simhash reworded near-dupe is close', () => {
  const a = simhash('Cat knocks glass off the table');
  const b = simhash('Cat pushes a glass off the table');
  assert.ok(hamming(a, b) <= 10, `distance was ${hamming(a, b)}`);
});

test('simhash unrelated text is far', () => {
  const a = simhash('Cat knocks glass off the table');
  const c = simhash('Quarterly election results for the county board');
  assert.ok(hamming(a, c) > 8);
});
