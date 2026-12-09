// node --test extension/tests/adapters.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { platformFor } from '../adapters/index.js';

test('platform detection uses exact domain or subdomain only', () => {
  assert.equal(platformFor('www.swiggy.com'), 'swiggy');
  assert.equal(platformFor('zomato.com'), 'zomato');
  assert.equal(platformFor('www.eatsure.com'), 'eatsure');
  assert.equal(platformFor('swiggy.com.evil.example'), null);
  assert.equal(platformFor('notzomato.com'), null);
});
