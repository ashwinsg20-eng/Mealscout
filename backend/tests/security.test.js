// Security unit tests: sanitizer (no deps), password policy & token helpers (need npm install).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripDangerousKeys } from '../src/utils/sanitize.js';

test('sanitizer strips Mongo operators, dotted keys and prototype pollution', () => {
  const input = JSON.parse('{"email":{"$ne":null},"a.b":1,"ok":"x","nested":{"$gt":"","keep":[{"$where":"1"},{"v":2}]},"__proto__":{"admin":true}}');
  const out = stripDangerousKeys(input);
  assert.deepEqual(out, { email: {}, ok: 'x', nested: { keep: [{}, { v: 2 }] } });
  assert.equal({}.admin, undefined);
});

let deps = true;
try {
  await import('bcryptjs');
  await import('jsonwebtoken');
} catch {
  deps = false;
}

test('password policy', { skip: !deps && 'run npm install first' }, async () => {
  const { passwordProblems, hashPassword, verifyPassword, passwordStrength } = await import('../src/security/password.js');
  assert.ok(passwordProblems('short1').length);
  assert.ok(passwordProblems('password123').includes('too common'));
  assert.ok(passwordProblems('ashwin2026x', { email: 'ashwin@x.com' }).includes('must not contain your email'));
  assert.ok(passwordProblems('a'.repeat(70) + 'éé1').length); // > 72 bytes
  assert.deepEqual(passwordProblems('Tandoori-Night-42'), []);
  assert.ok(passwordStrength('Tandoori-Night-42') >= 3);
  const h = await hashPassword('Tandoori-Night-42');
  assert.ok(h.startsWith('$2'));
  assert.ok(await verifyPassword('Tandoori-Night-42', h));
  assert.ok(!(await verifyPassword('wrong', h)));
});

test('tokens: access JWT, wrong type rejected, AES-GCM round trip, tamper detection', { skip: !deps && 'run npm install first' }, async () => {
  const t = await import('../src/security/tokens.js');
  const secret = 'x'.repeat(40);
  const user = { _id: { toString: () => '64b000000000000000000001' }, role: 'user' };
  const at = t.signAccessToken(user, secret);
  assert.equal(t.verifyAccessToken(at, secret).sub, '64b000000000000000000001');
  assert.throws(() => t.verifyAccessToken(at, 'y'.repeat(40)));
  const ch = t.signChallengeToken('64b000000000000000000001', true, secret);
  assert.throws(() => t.verifyAccessToken(ch, secret)); // challenge token is not an access token
  const enc = t.encrypt('JBSWY3DPEHPK3PXP', secret);
  assert.equal(t.decrypt(enc, secret), 'JBSWY3DPEHPK3PXP');
  const parts = enc.split('.');
  parts[2] = Buffer.from('tampered').toString('base64');
  assert.throws(() => t.decrypt(parts.join('.'), secret));
  assert.equal(t.sha256('a').length, 64);
  assert.ok(t.safeEqual('abc', 'abc') && !t.safeEqual('abc', 'abd'));
});
