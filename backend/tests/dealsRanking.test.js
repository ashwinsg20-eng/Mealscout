// Deals search: exact dish matches rank before partial ones, whatever the sort.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchTier } from '../src/services/comparisonService.js';

const dish = (canonicalName, aliases = []) => ({ canonicalName, aliases: aliases.map((text) => ({ text })) });

test('deals ranking: exact name or alias is tier 0', () => {
  assert.equal(matchTier('masala dosa', dish('Masala Dosa'), 1), 0);
  assert.equal(matchTier('Masala  DOSA', dish('Masala Dosa'), 1), 0);
  assert.equal(matchTier('biryani', dish('Chicken Dum Biryani', ['biryani']), 0.9), 0);
});

test('deals ranking: every query word present (typos tolerated) is tier 1', () => {
  assert.equal(matchTier('masala dosa', dish('Mysore Masala Dosa'), 0.96), 1);
  assert.equal(matchTier('chiken biryani', dish('Hyderabadi Chicken Biryani'), 0.95), 1);
  assert.equal(matchTier('dosa', dish('Neer Dosa'), 0.94), 1);
});

test('deals ranking: a partial match is tier 2, so "Masala Chai" never outranks a masala dosa', () => {
  assert.equal(matchTier('masala dosa', dish('Masala Chai'), 0.7), 2);
  assert.equal(matchTier('chiken biryani', dish('Egg Biryani'), 0.8), 2);
  assert.equal(matchTier('chai', dish('Chainsoo'), 0.95), 2);
  assert.ok(matchTier('masala dosa', dish('Mysore Masala Dosa'), 0.96) < matchTier('masala dosa', dish('Masala Chai'), 0.7));
});

test('deals ranking: native-script queries fall back to the search score', () => {
  assert.equal(matchTier('बिरयानी', dish('Chicken Biryani'), 1), 0);
  assert.equal(matchTier('बिरयानी', dish('Egg Biryani'), 0.9), 1);
  assert.equal(matchTier('dosa', undefined, 1), 2);
});
