import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, Link2, Loader2, ImageUp } from 'lucide-react';
import { api } from '../services/api.js';
import { useDebounced } from '../hooks/useApi.js';

const RECENT = 'ms_recent_searches';
const DEFAULT_PLACEHOLDER = 'Search “chicken biryani”, a restaurant, or paste a Swiggy/Zomato link';
// Home (hero) mode: the first entry is the resting placeholder (shown while focused);
// the rest rotate with a fade while the box is empty and unfocused.
const HERO_HINTS = ['What are you craving?', 'Chicken Biryani', 'Pizza near me', 'Burgers under ₹200', 'Find my favourite restaurant', "Compare today's food deals"];
const isUrl = (s) => /^https?:\/\//i.test(s);

// Index rotation only (one re-render every few seconds); skips ticks while the tab is hidden.
function useRotatingHint(list, enabled, interval = 3000) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!enabled || !list) return;
    const t = setInterval(() => !document.hidden && setI((x) => (x + 1) % list.length), interval);
    return () => clearInterval(t);
  }, [enabled, list, interval]);
  return list ? list[i] : '';
}

export default function SearchBar({ initial = '', large = false, autoFocus = false, hero = false }) {
  const [q, setQ] = useState(initial);
  const [sugs, setSugs] = useState([]);
  const [sugLoading, setSugLoading] = useState(false);
  const [sugError, setSugError] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [focused, setFocused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [emptyHint, setEmptyHint] = useState(0); // >0 = show "type something" after an empty submit
  const nav = useNavigate();
  const dq = useDebounced(q, 200);
  const boxRef = useRef();
  const inputRef = useRef();
  const formRef = useRef();
  const showRotating = hero && !q && !focused;
  const hint = useRotatingHint(hero ? HERO_HINTS : null, showRotating);

  useEffect(() => setQ(initial), [initial]);
  useEffect(() => {
    setSugError(false);
    if (dq.trim().length < 2 || isUrl(dq)) {
      setSugs([]);
      setSugLoading(false);
      return;
    }
    let alive = true;
    setSugLoading(true);
    api
      .get('/foods/suggestions', { params: { q: dq } })
      .then((r) => alive && setSugs(r.data.suggestions))
      .catch(() => alive && (setSugs([]), setSugError(true)))
      .finally(() => alive && setSugLoading(false));
    return () => {
      alive = false;
    };
  }, [dq]);
  useEffect(() => {
    const h = (e) => boxRef.current && !boxRef.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const recent = (() => {
    try {
      const v = JSON.parse(localStorage.getItem(RECENT));
      return Array.isArray(v) ? v.filter((s) => typeof s === 'string') : [];
    } catch {
      return [];
    }
  })();

  const go = (value) => {
    const v = (value ?? q).trim();
    if (!v) {
      if (hero) {
        setEmptyHint((n) => n + 1);
        inputRef.current?.focus();
        if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
          formRef.current?.animate?.([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }], { duration: 320, easing: 'ease-out' });
      }
      return;
    }
    setOpen(false);
    setSubmitting(true);
    if (isUrl(v)) return nav(`/link?url=${encodeURIComponent(v)}`);
    try {
      localStorage.setItem(RECENT, JSON.stringify([v, ...recent.filter((r) => r !== v)].slice(0, 6)));
    } catch {
      /* ignore */
    }
    nav(`/search?q=${encodeURIComponent(v)}`);
  };
  // If we stay mounted after navigating (e.g. same page), clear the spinner shortly after.
  useEffect(() => {
    if (!submitting) return;
    const t = setTimeout(() => setSubmitting(false), 1200);
    return () => clearTimeout(t);
  }, [submitting]);

  const list = q.trim().length >= 2 ? sugs : recent.map((r) => ({ type: 'recent', label: r, value: r }));
  // Hero-only dropdown status once the debounced query has settled with nothing to show.
  const status = hero && open && q.trim().length >= 2 && !isUrl(q) && dq === q && !sugLoading && !sugs.length ? (sugError ? 'error' : 'empty') : null;
  const onKey = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(list.length - 1, a + 1));
      setOpen(true);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(-1, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(active >= 0 ? list[active]?.value : undefined);
    } else if (e.key === 'Escape') setOpen(false);
  };

  return (
    <div ref={boxRef} className="relative w-full">
      <form
        ref={formRef}
        onSubmit={(e) => (e.preventDefault(), go())}
        role="search"
        className={
          hero
            ? 'ms-search-hero flex items-center gap-2 rounded-[14px] bg-white p-1.5 pl-3 dark:bg-[#16231D] dark:ring-1 dark:ring-white/10'
            : `flex items-center gap-2 rounded-2xl border border-gray-200 bg-white pl-4 shadow-card focus-within:border-brand dark:border-gray-700 dark:bg-gray-900 ${large ? 'py-2 pr-2' : 'py-1 pr-1'}`
        }
      >
        <Search className={`${hero ? 'h-[18px] w-[18px]' : 'h-5 w-5'} shrink-0 ${hero ? (focused ? 'text-[#183F32] dark:text-[#D9F99D]' : 'text-[#8A7464] dark:text-gray-400') : 'text-muted dark:text-gray-400'} transition-colors`} aria-hidden />
        <label htmlFor="ms-search" className="sr-only">Search dishes or restaurants, or paste a food link</label>
        <div className="relative min-w-0 flex-1">
          <input
            ref={inputRef}
            id="ms-search"
            autoFocus={autoFocus}
            className={`w-full min-w-0 bg-transparent outline-none ${hero ? 'h-10 text-base text-[#19251E] placeholder:text-[#8A7464] dark:text-[#F5F1EA] dark:placeholder:text-gray-400' : `placeholder:text-gray-400 dark:placeholder:text-gray-500 ${large ? 'text-lg' : 'text-sm'}`}`}
            placeholder={hero ? (showRotating ? '' : HERO_HINTS[0]) : DEFAULT_PLACEHOLDER}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(true);
              setActive(-1);
              if (emptyHint) setEmptyHint(0);
            }}
            onFocus={() => (setOpen(true), setFocused(true))}
            onBlur={() => setFocused(false)}
            onKeyDown={onKey}
            maxLength={2000}
            role="combobox"
            aria-expanded={open && list.length > 0}
            aria-controls="ms-sugs"
            aria-autocomplete="list"
            aria-describedby={hero ? 'ms-search-help' : undefined}
            autoComplete="off"
            enterKeyHint="search"
          />
          {showRotating && (
            <span key={hint} className="ms-ph pointer-events-none absolute inset-0 flex items-center truncate text-base text-[#8A7464] dark:text-gray-400" aria-hidden>
              {hint}
            </span>
          )}
        </div>
        {hero && sugLoading && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#183F32] dark:text-[#D9F99D]" aria-label="Loading suggestions" />}
        <button
          className={
            hero
              ? 'ms-tap inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-[9px] bg-[#183F32] px-3 text-[14px] font-bold text-white hover:bg-[#123D30] dark:bg-[#D9F99D] dark:text-[#163D2B] min-[360px]:px-4 sm:px-5'
              : `btn-primary shrink-0 ${large ? 'px-6 py-3' : ''}`
          }
          aria-busy={submitting || undefined}
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : isUrl(q) ? <Link2 className="h-4 w-4" aria-hidden /> : null}
          {isUrl(q) ? 'Compare link' : 'Compare'}
        </button>
        {hero && (
          // Smart Bill Scanner shortcut: client-side route to /cart (the scanner, not /cart/items).
          // A Link, not a submit button, so it works with an empty search box and never opens a file dialog here.
          <Link to="/cart" aria-label="Scan your food bill" className="ms-scan-btn group relative inline-flex h-11 min-h-[44px] w-11 shrink-0 items-center justify-center rounded-[9px] bg-[#7C3AED] text-white">
            <span className="ms-a-scan-pulse pointer-events-none absolute inset-0 rounded-[9px]" aria-hidden />
            <ImageUp className="relative h-5 w-5" aria-hidden />
            <span role="tooltip" className="ms-scan-tip pointer-events-none absolute right-0 top-full z-40 mt-2 whitespace-nowrap rounded-lg bg-[#312E81] px-2.5 py-1.5 text-[11.5px] font-semibold text-white shadow-lg">
              Scan your food bill
            </span>
          </Link>
        )}
      </form>
      {hero && (
        <p id="ms-search-help" role="status" className={`mt-2 text-center text-xs font-semibold text-[#8A2E07] dark:text-[#FDBA74] ${emptyHint ? '' : 'sr-only'}`}>
          {emptyHint ? 'Type a dish or restaurant name to search.' : 'Type a dish or restaurant, or paste a food link, then press Enter.'}
        </p>
      )}
      {open && list.length > 0 && (
        <ul id="ms-sugs" role="listbox" className="card absolute z-30 mt-2 w-full overflow-hidden py-1">
          {list.map((s, i) => (
            <li key={s.type + s.label} role="option" aria-selected={i === active}>
              <button type="button" className={`flex min-h-[44px] w-full items-center justify-between px-4 py-2 text-left text-sm ${i === active ? 'bg-brand-50 dark:bg-gray-700' : 'hover:bg-gray-50 dark:hover:bg-gray-700'}`} onMouseDown={(e) => e.preventDefault()} onClick={() => go(s.value)}>
                <span>{s.label}</span>
                <span className="muted text-xs capitalize">{s.type}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {status && (
        <div role="status" className="card absolute z-30 mt-2 w-full px-4 py-3 text-left text-sm text-[#64748B] dark:text-gray-400">
          {status === 'error' ? 'Suggestions are unavailable right now. Press Enter to search anyway.' : <>No quick matches. Press Enter to search for “{q.trim()}”.</>}
        </div>
      )}
    </div>
  );
}
