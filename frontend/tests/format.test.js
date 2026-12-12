import { describe, it, expect } from 'vitest';
import { inr, rupeesToPaise, platformName } from '../src/utils/format.js';

describe('format helpers', () => {
  it('formats paise as INR', () => {
    expect(inr(24900)).toBe('₹249');
    expect(inr(24950)).toBe('₹249.50');
    expect(inr(null)).toBe('—');
  });
  it('converts rupees to paise', () => {
    expect(rupeesToPaise('249.5')).toBe(24950);
    expect(rupeesToPaise('')).toBe(null);
  });
  it('platform names', () => {
    expect(platformName('toing')).toBe('Toing');
  });
});
