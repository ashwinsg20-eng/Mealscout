import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const INPUT = ['wheel', 'touchstart', 'keydown', 'pointerdown']; // the reader takes over
const STORE = 'ms_scroll_v1';
const load = () => {
  try {
    return JSON.parse(sessionStorage.getItem(STORE) || '{}');
  } catch {
    return {};
  }
};

// Opened by reload or Back/Forward, as opposed to a typed address or a link from elsewhere, which starts at the top
const revisited = () => ['reload', 'back_forward'].includes(performance.getEntriesByType('navigation')[0]?.type);

/**
 * Where a page opens: a new page at its top, Back/Forward/reload where the reader left it. Pages load their content after
 * they open, so the old position is approached for a few seconds while the page grows, and dropped at the first touch,
 * wheel or key. `pageId` changes when a different page (or a fresh copy of the same one) is shown.
 */
export function useScrollMemory(pageId) {
  const { key: entry, hash, pathname, search } = useLocation();
  // the first page of every visit has the entry key "default", so its address is part of the key
  const key = entry === 'default' ? pathname + search : entry;
  const type = useNavigationType();
  const spots = useRef(null);
  spots.current ??= load();
  const keyRef = useRef(key);
  const restoring = useRef(false);

  useEffect(() => {
    const before = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    const onScroll = () => {
      if (!restoring.current) spots.current[keyRef.current] = Math.round(window.scrollY);
    };
    const save = () => {
      try {
        sessionStorage.setItem(STORE, JSON.stringify(Object.fromEntries(Object.entries(spots.current).slice(-60))));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', save);
    return () => {
      window.history.scrollRestoration = before;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', save);
    };
  }, []);

  const lastPage = useRef(null);
  const first = useRef(key + pageId);
  const moved = useRef(false); // has another page been shown since the visit started?
  useLayoutEffect(() => {
    const newPage = lastPage.current !== pageId;
    lastPage.current = pageId;
    const here = window.scrollY;
    keyRef.current = key;
    if (first.current !== key + pageId) moved.current = true;
    const justArrived = !moved.current && !revisited();
    const jump = (top) => window.scrollTo({ top, behavior: 'instant' });
    // "#section" in the address: pages load in steps, so keep it in view until it stays in place or the reader moves
    const showSection = () => {
      const until = performance.now() + 2500;
      const timer = setInterval(() => {
        document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
        if (performance.now() > until) end();
      }, 100);
      const end = () => {
        clearInterval(timer);
        for (const e of INPUT) window.removeEventListener(e, end);
      };
      for (const e of INPUT) window.addEventListener(e, end, { passive: true });
      return end;
    };
    if (type !== 'POP') {
      if (hash && newPage) return showSection();
      if (newPage) jump(0);
      else spots.current[key] = here; // same page with other filters: a new history key for the same place
      return undefined;
    }
    if (hash && justArrived) return showSection();
    if (hash && entry === 'default' && moved.current) return undefined; // a plain "#section" link: the browser scrolls
    const target = justArrived ? 0 : spots.current[key] || 0;
    if (!target) {
      if (newPage) jump(0);
      return undefined;
    }
    restoring.current = true;
    const until = performance.now() + 4000;
    let raf = 0;
    const stop = () => {
      cancelAnimationFrame(raf);
      restoring.current = false;
      for (const e of INPUT) window.removeEventListener(e, stop);
    };
    const step = () => {
      jump(target);
      if (Math.abs(window.scrollY - target) < 2 || performance.now() > until) return stop();
      raf = requestAnimationFrame(step);
      return undefined;
    };
    for (const e of INPUT) window.addEventListener(e, stop, { passive: true });
    step();
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, pageId]);
}
