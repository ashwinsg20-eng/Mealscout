import { useEffect, useRef, useState } from 'react';

export const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Pause looping decorative animations while the element is off-screen or the tab is hidden. Use with data-ms-paused. */
export function usePauseOffscreen() {
  const ref = useRef(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    let visible = true;
    const sync = () => setPaused(!visible || document.hidden);
    const io = new IntersectionObserver(([e]) => ((visible = e.isIntersecting), sync()), { threshold: 0 });
    io.observe(el);
    document.addEventListener('visibilitychange', sync);
    return () => (io.disconnect(), document.removeEventListener('visibilitychange', sync));
  }, []);
  return [ref, paused];
}

/** Smoothly tween a displayed number (instant under reduced motion). */
export function useAnimatedNumber(value, ms = 380) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (prefersReducedMotion() || typeof requestAnimationFrame === 'undefined') {
      from.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf;
    const tick = (t) => {
      const k = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const v = a + (value - a) * e;
      setShown(v);
      from.current = v;
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

/**
 * Scroll reveal for the whole app, mounted once in MainLayout: every .ms-rise / .ms-roll element gets data-in the
 * first time it enters the viewport. One observer serves all pages; elements added later (lazy routes, API results)
 * are picked up by the mutation observer.
 */
export function useScrollReveal() {
  useEffect(() => {
    const SEL = '.ms-rise:not([data-in]), .ms-roll:not([data-in])';
    const show = (el) => el.setAttribute('data-in', '');
    if (typeof IntersectionObserver === 'undefined' || prefersReducedMotion()) {
      document.documentElement.classList.remove('ms-js');
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && (show(e.target), io.unobserve(e.target))),
      { rootMargin: '0px 0px -8% 0px', threshold: 0.01 },
    );
    const scan = (root) => {
      if (root.matches?.(SEL)) io.observe(root);
      root.querySelectorAll?.(SEL).forEach((el) => io.observe(el));
    };
    scan(document.body);
    const mo = new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach((n) => n.nodeType === 1 && scan(n))));
    mo.observe(document.body, { childList: true, subtree: true });
    return () => (io.disconnect(), mo.disconnect());
  }, []);
}

/** Subtle parallax: writes --drift (-1…1, position of the element in the viewport) for .ms-par children. */
export function useParallax() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || !window.matchMedia?.('(min-width: 768px)').matches) return undefined;
    let raf = 0;
    const paint = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;
      el.style.setProperty('--drift', ((r.top + r.height / 2 - window.innerHeight / 2) / window.innerHeight).toFixed(3));
    };
    const on = () => (raf ||= requestAnimationFrame(paint));
    paint();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => (cancelAnimationFrame(raf), window.removeEventListener('scroll', on), window.removeEventListener('resize', on));
  }, []);
  return ref;
}

/** Dialog behaviour shared by drawers and modals: focus moves in, Tab stays in, Escape closes, page scroll is locked,
 *  and focus returns to the opener. */
export function useDialog(open, onClose) {
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    const el = ref.current;
    const items = () => [...(el?.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])') || [])].filter((n) => n.offsetParent !== null);
    if (el && !el.contains(opener)) (el.querySelector('[data-autofocus]') || items()[0])?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') return close.current?.();
      if (e.key !== 'Tab') return undefined;
      const list = items();
      if (!list.length) return undefined;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus());
      else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
      return undefined;
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      if (opener?.isConnected) opener.focus?.({ preventScroll: true });
    };
  }, [open]);
  return ref;
}
