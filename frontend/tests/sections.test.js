import { describe, expect, it } from 'vitest';
import { COOK, DISCOVER, HOME, SCOUT, isSection, sectionMove } from '../src/utils/sections.js';

describe('main navigation', () => {
  it('opens a clean landing page from any nested page', () => {
    for (const from of ['/compare/D002', '/restaurant/x', '/recipes/poha', '/search?q=biryani', '/login']) {
      expect(sectionMove(DISCOVER, from)).toEqual({ go: true, fresh: true, replace: false });
      expect(sectionMove(COOK, from)).toEqual({ go: true, fresh: true, replace: false });
      expect(sectionMove(HOME, from)).toEqual({ go: true });
    }
  });
  it('starts the section again when it is already open', () => {
    expect(sectionMove(DISCOVER, DISCOVER)).toEqual({ go: true, fresh: true, replace: true });
    expect(sectionMove(DISCOVER, `${DISCOVER}&budget=200`)).toEqual({ go: true, fresh: true, replace: false });
    expect(sectionMove(HOME, HOME)).toEqual({ scroll: true });
  });
  it('never restarts Scout', () => {
    expect(sectionMove(SCOUT, SCOUT)).toEqual({ stay: true });
    expect(sectionMove(SCOUT, '/')).toEqual({ go: true });
  });
  it('knows the sections', () => {
    expect(isSection(COOK)).toBe(true);
    expect(isSection('/cart')).toBe(false);
  });
});
