// The starting page of each main section, and what "start again" means there.
export const HOME = '/';
export const DISCOVER = '/deals?tab=discover';
export const COOK = '/deals?tab=cook';
export const SCOUT = '/assistant';
export const COOK_FILTERS_KEY = 'ms_cook_filters_v1';

const SECTIONS = [HOME, DISCOVER, COOK, SCOUT];
export const isSection = (to) => SECTIONS.includes(to);

/**
 * How a click on a main-navigation link should behave, given where the person is now.
 *  - scroll:  already on the right page, just return to the top (Home) or leave it as it is (Scout keeps its open chat)
 *  - replace: same address, so no second history entry
 *  - fresh:   show a new copy of the page, without earlier searches and filters
 */
export function sectionMove(to, current) {
  const same = current === to;
  if (to === HOME) return same ? { scroll: true } : { go: true };
  if (to === SCOUT) return current.split('?')[0] === SCOUT ? { stay: true } : { go: true };
  return { go: true, fresh: true, replace: same };
}

/** Temporary Cook Yourself filters live in this tab's storage (so Back from a recipe keeps them). */
export function clearCookFilters() {
  try {
    sessionStorage.removeItem(COOK_FILTERS_KEY);
  } catch {
    /* ignore */
  }
}
