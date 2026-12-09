import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, X, Heart, ChevronRight, Languages } from 'lucide-react';
import { api, errMsg } from '../../services/api.js';
import { useDebounced } from '../../hooks/useApi.js';
import { useSavedRecipes } from '../../hooks/useSavedRecipes.js';
import { Modal } from '../ui.jsx';
import FoodArt from '../home/FoodArt.jsx';
import KitchenHero from './KitchenHero.jsx';
import RecipeCard, { RecipeCardSkeleton } from './RecipeCard.jsx';
import KitchenAssistant from './KitchenAssistant.jsx';
import CookVsOrder from './CookVsOrder.jsx';
import SavedRecipeList from './SavedRecipeList.jsx';

// [label, filter kind, value]: diet and meal/tag filters map to fields the backend derives from each recipe.
const CHIPS = [
  ['All Dishes', null, null],
  ['Vegetarian', 'diet', 'veg'],
  ['Non-Vegetarian', 'diet', 'nonveg'],
  ['Vegan', 'diet', 'vegan'],
  ['Jain', 'diet', 'jain'],
  ['Breakfast', 'tag', 'breakfast'],
  ['Lunch', 'tag', 'lunch'],
  ['Dinner', 'tag', 'dinner'],
  ['Quick Recipes', 'tag', 'quick'],
  ['Street Food', 'tag', 'street'],
  ['Desserts', 'tag', 'desserts'],
  ['Beverages', 'tag', 'beverages'],
];
const LANGS = [['any', 'Any'], ['en', 'English'], ['hi', 'Hindi'], ['mr', 'Marathi']];
const PAGE = 12;
const SS = 'ms_cook_filters_v1';
const loadFilters = () => {
  try {
    return { q: '', diet: null, tag: null, category: null, lang: 'any', ...JSON.parse(sessionStorage.getItem(SS) || '{}') };
  } catch {
    return { q: '', diet: null, tag: null, category: null, lang: 'any' };
  }
};

const chipCls = (on) =>
  `ms-chip inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold ${
    on ? 'border-[#183F32] bg-[#183F32] text-white shadow-[0_4px_12px_-4px_rgba(24,63,50,0.5)] dark:border-[#D9F99D] dark:bg-[#D9F99D] dark:text-[#183F32]' : 'border-ms-chip-border bg-ms-chip text-ms-ink hover:border-[#2D6A4F]'
  }`;

const Scroller = ({ children, label }) => (
  <div className="-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
    <div className="flex w-max gap-2" role="group" aria-label={label}>{children}</div>
  </div>
);

export default function CookExplore() {
  const [f, setF] = useState(loadFilters);
  const [text, setText] = useState(f.q);
  const q = useDebounced(text.trim(), 300);
  const filters = useMemo(() => ({ ...f, q }), [f, q]);
  useEffect(() => {
    try {
      sessionStorage.setItem(SS, JSON.stringify(filters));
    } catch {
      /* ignore */
    }
  }, [filters]);

  const [list, setList] = useState({ items: [], page: 0, total: null, hasMore: true, loading: false, error: null, youtube: null, categories: [], notes: null });
  const seq = useRef(0);
  const key = JSON.stringify(filters);

  const fetchPage = async (page, reset) => {
    const id = reset ? ++seq.current : seq.current;
    setList((s) => ({ ...s, loading: true, error: null, ...(reset ? { items: [], page: 0, total: null, hasMore: true } : {}) }));
    try {
      const params = { page, limit: PAGE, lang: filters.lang };
      if (filters.q) params.q = filters.q;
      if (filters.diet) params.diet = filters.diet;
      if (filters.tag) params.tag = filters.tag;
      if (filters.category) params.category = filters.category;
      const { data } = await api.get('/recipes', { params });
      if (id !== seq.current) return;
      setList((s) => ({ ...s, items: reset ? data.recipes : [...s.items, ...data.recipes.filter((r) => !s.items.some((x) => x.key === r.key))], page, total: data.total, hasMore: data.hasMore, loading: false, youtube: data.youtube, categories: data.categories, notes: data.notes }));
    } catch (e) {
      if (id === seq.current) setList((s) => ({ ...s, loading: false, error: errMsg(e, 'Could not load recipes') }));
    }
  };
  useEffect(() => {
    fetchPage(1, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Infinite scroll
  const sentinel = useRef(null);
  const more = useRef(() => {});
  more.current = () => !list.loading && list.hasMore && !list.error && list.page > 0 && fetchPage(list.page + 1, false);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && more.current(), { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
    // Re-arm after every load: if the sentinel is still on screen, the fresh observer fires again.
  }, [list.page, list.loading]);

  const saved = useSavedRecipes();
  const [savedOpen, setSavedOpen] = useState(false);
  const pick = (kind, value) => setF((s) => (kind === null ? { ...s, diet: null, tag: null, category: null } : { ...s, [kind]: s[kind] === value ? null : value }));
  const apiAvailable = Boolean(list.youtube?.available);

  // Cook vs Order dish picker: orderable recipes with an ingredient list.
  const [cvoKey, setCvoKey] = useState('paneer-butter-masala');
  const [orderable, setOrderable] = useState([]);
  useEffect(() => {
    Promise.all([1, 2].map((page) => api.get('/recipes', { params: { page, limit: 40 } }).then((r) => r.data.recipes).catch(() => [])))
      .then((pages) => setOrderable(pages.flat().filter((r) => r.orderable && r.hasRecipe)))
      .catch(() => {});
  }, []);
  const cvoRecipe = orderable.find((r) => r.key === cvoKey);
  const anyFilter = filters.diet || filters.tag || filters.category || filters.q;

  return (
    <div className="space-y-5 sm:space-y-7">
      <KitchenHero />

      {/* search */}
      <form role="search" className="ms-search-hero -mt-1 flex h-[52px] items-center gap-2 rounded-2xl border border-ms-border bg-ms-card pl-3.5 pr-1.5" onSubmit={(e) => e.preventDefault()}>
        <Search className="h-5 w-5 shrink-0 text-[#2D6A4F] dark:text-[#D9F99D]" aria-hidden />
        <label htmlFor="ck-q" className="sr-only">Search for any recipe</label>
        <input id="ck-q" type="search" enterKeyHint="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search for any recipe..." maxLength={80} autoComplete="off" className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-ms-ink placeholder:text-ms-slate focus:outline-none [&::-webkit-search-cancel-button]:hidden" />
        {text && (
          <button type="button" className="ms-tap flex h-10 w-10 items-center justify-center rounded-xl text-ms-slate" onClick={() => setText('')} aria-label="Clear search">
            <X className="h-4 w-4" aria-hidden />
          </button>
        )}
      </form>

      {/* filters */}
      <div className="space-y-2.5">
        <Scroller label="Recipe filters">
          {CHIPS.map(([label, kind, value]) => {
            const on = kind === null ? !filters.diet && !filters.tag && !filters.category : filters[kind] === value;
            return <button key={label} type="button" aria-pressed={on} className={chipCls(on)} onClick={() => pick(kind, value)}>{label}</button>;
          })}
        </Scroller>
        <div className="flex items-center gap-2">
          <span className="flex shrink-0 items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-ms-slate"><Languages className="h-3.5 w-3.5" aria-hidden /> Video</span>
          <Scroller label="Video language">
            {LANGS.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={filters.lang === id} className={`${chipCls(filters.lang === id)} min-h-[34px] px-3`} onClick={() => setF((s) => ({ ...s, lang: id }))}>{label}</button>
            ))}
          </Scroller>
        </div>
      </div>

      <KitchenAssistant lang={filters.lang} />

      {/* category shortcuts */}
      {list.categories.length > 0 && (
        <section aria-labelledby="ck-cat-h">
          <h2 id="ck-cat-h" className="mb-2.5 text-[17px] font-bold tracking-tight text-ms-ink sm:text-xl">Cook by category</h2>
          <Scroller label="Categories">
            {list.categories.map((c) => {
              const on = filters.category === c.category;
              return (
                <button key={c.category} type="button" aria-pressed={on} onClick={() => setF((s) => ({ ...s, category: on ? null : c.category }))} className={`ms-tap flex w-[76px] flex-col items-center gap-1 rounded-2xl border p-2 text-[11px] font-semibold capitalize ${on ? 'border-[#183F32] bg-[#EEF7E4] text-[#183F32] dark:border-[#D9F99D] dark:bg-[#D9F99D]/10 dark:text-[#D9F99D]' : 'border-ms-border bg-ms-card text-ms-ink'}`}>
                  <FoodArt name={c.art} className="h-10 w-10" />
                  <span className="w-full truncate text-center">{c.category}</span>
                </button>
              );
            })}
          </Scroller>
        </section>
      )}

      {/* recipe grid */}
      <section aria-labelledby="ck-grid-h">
        <div className="mb-2.5 flex items-end justify-between gap-2">
          <div>
            <h2 id="ck-grid-h" className="text-[17px] font-bold tracking-tight text-ms-ink sm:text-xl">Cook Your Favourites</h2>
            <p className="text-xs text-ms-slate" aria-live="polite">{list.total == null ? 'Loading recipes…' : `${list.total} recipe${list.total === 1 ? '' : 's'}${anyFilter ? ' match' : ''} · tap a card to watch on YouTube`}</p>
          </div>
          {anyFilter && <button type="button" className="text-xs font-bold text-[#2D6A4F] underline-offset-2 hover:underline dark:text-[#D9F99D]" onClick={() => (setText(''), pick(null))}>Clear</button>}
        </div>
        {list.error && !list.items.length ? (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
            {list.error} <button type="button" className="ml-2 font-bold underline" onClick={() => fetchPage(1, true)}>Try again</button>
          </div>
        ) : list.total === 0 ? (
          <div className="rounded-2xl border border-ms-border bg-ms-card p-6 text-center text-sm text-ms-slate">
            <p className="font-semibold text-ms-ink">No recipe in MealScout matches “{filters.q || 'these filters'}”.</p>
            {filters.q && (
              <a className="mt-3 inline-flex h-10 items-center gap-1.5 rounded-full border border-[#FF0000]/40 px-4 text-xs font-bold text-[#D40000] dark:text-[#FF8A8A]" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${filters.q} recipe${filters.lang !== 'any' ? ` ${LANGS.find((l) => l[0] === filters.lang)[1]}` : ''}`)}`} target="_blank" rel="noopener noreferrer">
                <Search className="h-3.5 w-3.5" aria-hidden /> Find “{filters.q}” recipe on YouTube
              </a>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {list.items.map((r, i) => (
              <RecipeCard key={`${r.key}-${filters.lang}`} recipe={r} lang={filters.lang} apiAvailable={apiAvailable} saved={saved.isSaved(r.key)} onToggleSave={saved.toggle} style={{ animationDelay: `${(i % PAGE) * 35}ms` }} />
            ))}
            {list.loading && Array.from({ length: list.items.length ? 2 : 6 }, (_, i) => <RecipeCardSkeleton key={`sk${i}`} />)}
          </div>
        )}
        <div ref={sentinel} className="h-1" aria-hidden />
        {list.hasMore && !list.loading && list.items.length > 0 && (
          <button type="button" className="ms-tap mx-auto mt-3 flex h-10 items-center rounded-full border border-ms-border bg-ms-card px-5 text-xs font-bold text-ms-ink" onClick={() => more.current()}>Load more recipes</button>
        )}
        {list.error && list.items.length > 0 && <p role="alert" className="mt-2 text-center text-xs text-red-700 dark:text-red-300">{list.error}</p>}
        <p className="mt-3 text-[11px] leading-snug text-ms-slate">
          {apiAvailable
            ? 'Videos are picked by the MealScout backend from the YouTube Data API: 40% title relevance, 20% popularity, 15% engagement, 15% language, 10% tutorial format. Popularity is not a guarantee of recipe quality.'
            : 'Red “Watch Recipe” cards open a manually verified tutorial. Others open a YouTube search for the dish because no YouTube API key is configured on this server.'}{' '}
          {list.notes?.diet}
        </p>
      </section>

      {/* Cook vs Order */}
      <CookVsOrder
        recipeKey={cvoKey}
        video={cvoRecipe?.video}
        picker={
          <label className="flex items-center gap-2 text-xs font-semibold text-ms-slate">
            Dish
            <select value={cvoKey} onChange={(e) => setCvoKey(e.target.value)} className="h-10 min-w-0 flex-1 rounded-xl border border-ms-border bg-ms-card px-2 text-sm font-semibold text-ms-ink">
              {(orderable.length ? orderable : [{ key: 'paneer-butter-masala', name: 'Paneer Butter Masala' }]).map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
            </select>
          </label>
        }
      />

      {/* Saved recipes shortcut */}
      <button type="button" onClick={() => setSavedOpen(true)} className="ms-tap flex w-full items-center gap-3 rounded-[20px] border border-ms-border bg-ms-card p-3.5 text-left">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FFE4E4] text-[#FF0000] dark:bg-[#FF0000]/15"><Heart className="h-5 w-5 fill-current" aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-ms-ink">Saved Recipes</span>
          <span className="block text-xs text-ms-slate">{saved.items.length ? `${saved.items.length} saved ${saved.mode === 'guest' ? 'on this device' : 'to your account'}` : 'Tap the heart on any recipe to save it'}</span>
        </span>
        <ChevronRight className="h-5 w-5 text-ms-slate" aria-hidden />
      </button>
      <SavedSheet open={savedOpen} onClose={() => setSavedOpen(false)} saved={saved} />
    </div>
  );
}

function SavedSheet({ open, onClose, saved }) {
  return (
    <Modal open={open} onClose={onClose} title="Saved Recipes">
      {saved.error && <p role="alert" className="mb-2 text-xs text-red-700">{saved.error}</p>}
      <SavedRecipeList saved={saved} onNavigate={onClose} />
      <p className="mt-3 text-[11px] text-ms-slate">
        {saved.mode === 'guest' ? (
          <>Saved on this device only. <Link to="/login" onClick={onClose} className="font-bold underline">Sign in</Link> to keep them in your account.</>
        ) : (
          <>Also in <Link to="/dashboard?saved=recipes#favorites" onClick={onClose} className="font-bold underline">Saved → Saved Recipes</Link>.</>
        )}
      </p>
    </Modal>
  );
}
