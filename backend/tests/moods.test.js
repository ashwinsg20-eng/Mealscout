import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MOODS, MOOD_IDS, dishMatchesMood, moodInfo } from '../src/algorithms/moods.js';

const dishes = JSON.parse(readFileSync(new URL('../../datasets/simulated/dishes.json', import.meta.url), 'utf8'));
const match = (mood) => dishes.filter((d) => dishMatchesMood(d, mood));

test('every mood matches at least one dish in the demo catalogue', () => {
  for (const id of MOOD_IDS) assert.ok(match(id).length > 0, `${id} matched nothing`);
});

test('healthy uses only the dataset healthy-food category (no inferred health claims)', () => {
  assert.ok(match('healthy').every((d) => d.category === 'healthy food'));
});

test('spicy needs an explicit spicy word and never includes desserts or drinks', () => {
  const spicy = match('spicy');
  assert.ok(spicy.every((d) => !['desserts', 'beverages'].includes(d.category)));
  assert.ok(spicy.every((d) => /chilli|chili|peri|schezwan|szechuan|spicy|mirchi|jalapeno|kolhapuri|vindaloo|pepper\b/i.test([d.canonicalName, d.ingredients, d.description].join(' '))));
  // "pepperoni" alone is not a spicy signal
  assert.equal(dishMatchesMood({ canonicalName: 'Pepperoni Pizza', category: 'pizza', ingredients: 'pepperoni, cheese' }, 'spicy'), false);
  assert.equal(dishMatchesMood({ canonicalName: 'Chilli Paneer', category: 'chinese' }, 'spicy'), true);
});

test('sweet = desserts plus sweet beverages only', () => {
  for (const d of match('sweet')) assert.ok(d.category === 'desserts' || d.category === 'beverages', d.canonicalName);
  assert.equal(dishMatchesMood({ canonicalName: 'Masala Chai', category: 'beverages', ingredients: 'tea, ginger' }, 'sweet'), false);
});

test('hungry and quick bite are category based and do not overlap', () => {
  const hungry = new Set(match('hungry').map((d) => d.dishId));
  assert.ok(match('quick').every((d) => !hungry.has(d.dishId)));
  assert.ok(match('hungry').every((d) => MOODS.hungry.categories.includes(d.category)));
});

test('unknown mood does not filter; moodInfo exposes label and basis', () => {
  assert.equal(dishMatchesMood(dishes[0], undefined), true);
  assert.equal(moodInfo('nope'), null);
  assert.deepEqual(Object.keys(moodInfo('spicy')), ['id', 'label', 'basis']);
});
