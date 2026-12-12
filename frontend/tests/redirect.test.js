import { describe, expect, it } from 'vitest';
import { safeNext } from '../src/utils/redirect.js';

describe('safeNext (post-login redirect)', () => {
  it('keeps same-site paths', () => {
    expect(safeNext('/cart')).toBe('/cart');
    expect(safeNext('/compare/D002?quantity=2#bill')).toBe('/compare/D002?quantity=2#bill');
  });
  it('blocks open redirects to other sites', () => {
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', '/\\/evil.example', '\\\\evil.example', '/\tevil', ' /cart', 'javascript:alert(1)', '', null, undefined]) {
      expect(safeNext(bad)).toBe('/dashboard');
    }
  });
});
