import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, X, Heart, ArrowRight } from 'lucide-react';
import { COOK_FILTERS_KEY } from '../../utils/sections.js';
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
const AUTO_PAGES = 2;
const SS = COOK_FILTERS_KEY;
const loadFilters = () => {
  try {
    return { q: '', diet: null, tag: null, category: null, lang: 'any', ...JSON.parse(sessionStorage.getItem(SS) || '{}') };
  } catch {
    return { q: '', diet: null, tag: null, category: null, lang: 'any' };
  }
};

const chipCls = (on) =>
  `ms-chip inline-flex min-h-[42px] items-center whitespace-nowrap rounded-full border px-4 text-sm font-medium ${
    on ? 'border-forest bg-forest text-ivory dark:border-sage dark:bg-sage dark:text-forest' : 'border-ms-chip-border bg-ms-chip text-ms-ink hover:border-forest dark:hover:border-sage'
  }`;

const Scroller = ({ children, label }) => (
  <div className="ms-scroll-x -mx-4 px-4 pb-1 sm:-mx-8 sm:px-8 lg:mx-0 lg:px-0">
    <div className="flex w-max gap-2 lg:w-auto lg:flex-wrap" role="group" aria-label={label}>{children}</div>
  </div>
);

export default function CookExplore({ tabs }) {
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
    <div className="space-y-16 pb-4 sm:space-y-24">
      <KitchenHero tabs={tabs}>
        <form role="search" className="ms-search-hero flex h-[58px] items-center gap-2 rounded-full bg-white pl-5 pr-2 dark:bg-[#1A2A21]" onSubmit={(e) => (e.preventDefault(), document.getElementById('ck-grid-h')?.scrollIntoView({ block: 'start' }))}>
          <Search className="h-5 w-5 shrink-0 text-ms-slate" aria-hidden />
          <label htmlFor="ck-q" className="sr-only">Search for any recipe</label>
          <input id="ck-q" type="search" enterKeyHint="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search any dish" maxLength={80} autoComplete="off" className="h-full min-w-0 flex-1 bg-transparent text-base text-ms-ink placeholder:text-[#7A7466] focus:outline-none dark:placeholder:text-gray-400 [&::-webkit-search-cancel-button]:hidden" />
          {text && (
            <button type="button" className="ms-tap flex h-11 w-11 items-center justify-center rounded-full text-ms-slate" onClick={() => setText('')} aria-label="Clear search">
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
          <button className="btn-primary min-h-[44px] px-5">Find</button>
        </form>
      </KitchenHero>

      {/* recipe pages */}
      <section aria-labelledby="ck-grid-h" className="container-wide">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <h2 id="ck-grid-h" className="text-[2.1rem] leading-[1.05] text-ms-ink sm:text-5xl">Cook your favourites</h2>
          <button type="button" onClick={() => setSavedOpen(true)} className="link-grow min-h-[44px] text-ms-ink"><Heart className="h-4 w-4 fill-[#D92B2B] text-[#D92B2B]" aria-hidden /> Saved recipes{saved.items.length ? ` (${saved.items.length})` : ''}</button>
        </div>

        {list.categories.length > 0 && (
          <div className="ms-scroll-x -mx-4 mt-6 px-4 sm:-mx-8 sm:px-8 lg:-mx-12 lg:px-12">
            <div className="flex w-max gap-1 pb-1 sm:gap-3" role="group" aria-label="Categories">
              {list.categories.map((c) => {
                const on = filters.category === c.category;
                return (
                  <button key={c.category} type="button" aria-pressed={on} onClick={() => setF((x) => ({ ...x, category: on ? null : c.category }))} className="ms-tap group flex w-[84px] flex-col items-center gap-1.5 sm:w-[100px]">
                    <span className={`relative block h-[72px] w-[72px] rounded-full transition-colors duration-300 sm:h-[88px] sm:w-[88px] ${on ? 'bg-brand' : 'bg-ms-paper group-hover:bg-sage dark:group-hover:bg-white/10'}`}>
                      <FoodArt name={c.category === 'pasta' ? 'pasta' : c.art} sizes="90px" className="ms-cut-sm absolute inset-0 h-full w-full p-2 transition-transform duration-500 group-hover:-translate-y-1 group-hover:rotate-6" />
                    </span>
                    <span className={`text-center text-[13px] capitalize leading-tight text-ms-ink ${on ? 'font-bold' : 'font-medium'}`}>{c.category}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <Scroller label="Recipe filters">
            {CHIPS.map(([label, kind, value]) => {
              const on = kind === null ? !filters.diet && !filters.tag && !filters.category : filters[kind] === value;
              return <button key={label} type="button" aria-pressed={on} className={chipCls(on)} onClick={() => pick(kind, value)}>{label}</button>;
            })}
          </Scroller>
          <label className="flex shrink-0 items-center gap-2 text-sm text-ms-slate">
            Video language
            <select value={filters.lang} onChange={(e) => setF((x) => ({ ...x, lang: e.target.value }))} className="h-11 rounded-full border border-ms-chip-border bg-ms-chip px-4 text-sm font-medium text-ms-ink">
              {LANGS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-5 flex items-center justify-between gap-3">
          <p className="text-sm text-ms-slate" aria-live="polite">{list.total == null ? 'Loading recipes…' : `${list.total.toLocaleString('en-IN')} dish${list.total === 1 ? '' : 'es'}${anyFilter ? ' match' : ', full recipes first'}`}</p>
          {anyFilter && <button type="button" className="min-h-[40px] text-sm font-semibold text-ms-ink underline underline-offset-4" onClick={() => (setText(''), pick(null))}>Clear</button>}
        </div>

        <div className="mt-4">
          {list.error && !list.items.length ? (
            <div role="alert" className="rounded-3xl border border-red-200 bg-red-50 p-6 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
              {list.error} <button type="button" className="ml-2 min-h-[40px] font-semibold underline" onClick={() => fetchPage(1, true)}>Try again</button>
            </div>
          ) : list.total === 0 ? (
            <div className="rounded-3xl bg-ms-paper p-10 text-center">
              <p className="font-display text-2xl text-ms-ink">No recipe here matches “{filters.q || 'these filters'}”</p>
              {filters.q && (
                <a className="btn-outline mt-4 min-h-[46px]" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${filters.q} recipe${filters.lang !== 'any' ? ` ${LANGS.find((l) => l[0] === filters.lang)[1]}` : ''}`)}`} target="_blank" rel="noopener noreferrer">
                  <Search className="h-4 w-4" aria-hidden /> Find “{filters.q}” recipe on YouTube
                </a>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-12 lg:grid-cols-4">
              {list.items.map((r, i) => (
                <RecipeCard key={`${r.key}-${filters.lang}`} recipe={r} lang={filters.lang} apiAvailable={apiAvailable} saved={saved.isSaved(r.key)} onToggleSave={saved.toggle} style={{ animationDelay: `${(i % PAGE) * 35}ms` }} />
              ))}
              {list.loading && Array.from({ length: list.items.length ? 4 : 8 }, (_, i) => <RecipeCardSkeleton key={`sk${i}`} />)}
            </div>
          )}
        </div>
        {/* The first pages load by themselves; after that a button, so the sections below stay reachable. */}
        {list.page < AUTO_PAGES && <div ref={sentinel} className="h-1" aria-hidden />}
        {list.hasMore && !list.loading && list.items.length > 0 && list.page >= AUTO_PAGES && (
          <div className="mt-10 text-center"><button type="button" className="btn-outline min-h-[48px] px-8" onClick={() => more.current()}>Load more recipes</button></div>
        )}
        {list.error && list.items.length > 0 && <p role="alert" className="mt-3 text-center text-sm text-red-700 dark:text-red-300">{list.error}</p>}
        <p className="mt-8 max-w-3xl text-[13px] leading-relaxed text-ms-slate">
          {apiAvailable
            ? 'Videos are picked by the MealScout backend from the YouTube Data API: 40% title relevance, 20% popularity, 15% engagement, 15% language, 10% tutorial format. Popularity is not a guarantee of recipe quality.'
            : '“Watch” opens a tutorial that was checked by hand. “Find video” opens a YouTube search for the dish, because no YouTube API key is configured on this server.'}{' '}
          Food photos are illustrations of the kind of dish. {list.notes?.diet}
        </p>
      </section>

      <div className="container-wide"><KitchenAssistant lang={filters.lang} /></div>

      <div className="container-wide">
        <CookVsOrder
          recipeKey={cvoKey}
          video={cvoRecipe?.video}
          picker={
            <label className="flex items-center gap-3 text-sm text-ms-slate">
              Dish
              <select value={cvoKey} onChange={(e) => setCvoKey(e.target.value)} className="h-12 min-w-0 flex-1 rounded-full border border-ms-border bg-ms-card px-5 text-base font-medium text-ms-ink">
                {(orderable.length ? orderable : [{ key: 'paneer-butter-masala', name: 'Paneer Butter Masala' }]).map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
              </select>
            </label>
          }
        />
      </div>

      <div className="container-wide">
        <button type="button" onClick={() => setSavedOpen(true)} className="group flex w-full items-center gap-4 border-y border-ms-border py-6 text-left">
          <Heart className="h-8 w-8 shrink-0 fill-[#D92B2B] text-[#D92B2B]" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-display text-2xl text-ms-ink sm:text-3xl">Saved recipes</span>
            <span className="block text-[15px] text-ms-slate">{saved.items.length ? `${saved.items.length} saved ${saved.mode === 'guest' ? 'on this device' : 'to your account'}` : 'Tap the heart on any recipe to keep it here'}</span>
          </span>
          <ArrowRight className="h-6 w-6 text-ms-ink transition-transform duration-300 group-hover:translate-x-1.5" strokeWidth={1.5} aria-hidden />
        </button>
      </div>
      <SavedSheet open={savedOpen} onClose={() => setSavedOpen(false)} saved={saved} />
    </div>
  );
}

function SavedSheet({ open, onClose, saved }) {
  return (
    <Modal open={open} onClose={onClose} title="Saved recipes">
      {saved.error && <p role="alert" className="mb-2 text-xs text-red-700">{saved.error}</p>}
      <SavedRecipeList saved={saved} onNavigate={onClose} />
      <p className="mt-3 text-[13px] text-ms-slate">
        {saved.mode === 'guest' ? (
          <>Saved on this device only. <Link to="/login" onClick={onClose} className="font-bold underline">Sign in</Link> to keep them in your account.</>
        ) : (
          <>Also in <Link to="/dashboard?saved=recipes#favorites" onClick={onClose} className="font-bold underline">Saved → Saved Recipes</Link>.</>
        )}
      </p>
    </Modal>
  );
}
