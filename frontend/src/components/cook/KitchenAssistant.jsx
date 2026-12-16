import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, X, Sparkles, SlidersHorizontal, Play, Search, Check, Clock } from 'lucide-react';
import { api, errMsg, ensureCsrf } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { inr } from '../../utils/format.js';
import FoodArt from '../home/FoodArt.jsx';
import { DietDot } from '../ui.jsx';

const DIETS = [['any', 'Any'], ['veg', 'Vegetarian'], ['egg', 'Veg + egg'], ['vegan', 'Vegan'], ['jain', 'Jain']];
const TIMES = [[null, 'Any time'], [20, '≤ 20 min'], [30, '≤ 30 min'], [45, '≤ 45 min'], [60, '≤ 1 hr']];
const START = ['potato', 'onion', 'tomato'];

export default function KitchenAssistant({ lang = 'any', onOpenRecipe }) {
  const { data: cat } = useApi(() => api.get('/recipes/ingredients').then((r) => r.data), []);
  const [items, setItems] = useState(START);
  const [text, setText] = useState('');
  const [more, setMore] = useState(false);
  const [opt, setOpt] = useState({ diet: 'any', maxTime: null, servings: 2, cuisine: '', budget: '', allergies: '' });
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const add = (raw) => {
    const parts = String(raw).split(/[,\n]/).map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (parts.length) setItems((s) => [...new Set([...s, ...parts])].slice(0, 40));
    setText('');
  };
  const remove = (w) => setItems((s) => s.filter((x) => x !== w));

  const run = async () => {
    const all = text.trim() ? [...new Set([...items, ...text.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)])] : items;
    if (text.trim()) add(text);
    setBusy(true);
    setErr(null);
    try {
      await ensureCsrf();
      const budgetPaise = opt.budget === '' ? null : Math.round(Number(opt.budget) * 100);
      const { data } = await api.post('/recipes/kitchen', { ingredients: all, diet: opt.diet, maxTime: opt.maxTime, servings: opt.servings, cuisine: opt.cuisine, budgetPaise, allergies: opt.allergies, lang });
      setRes(data);
    } catch (e) {
      setErr(errMsg(e, 'Could not get suggestions'));
    } finally {
      setBusy(false);
    }
  };

  const cuisines = ['', 'North Indian', 'South Indian', 'Indo-Chinese', 'Italian', 'Street food', 'Maharashtrian'];
  const suggestions = (cat?.chips || []).map((c) => c.label).filter((l) => !items.includes(l)).slice(0, 10);

  return (
    <section aria-labelledby="ka-h" className="relative overflow-hidden rounded-[32px] bg-sage p-5 text-forest dark:bg-[#1A2E23] dark:text-ivory sm:rounded-[44px] sm:p-12">
      <div className="grid gap-x-16 gap-y-6 lg:grid-cols-[1fr_1.25fr]">
      <div>
        <h2 id="ka-h" className="text-[2.1rem] leading-[1.03] sm:text-5xl lg:text-6xl">What’s in your kitchen?</h2>
        <p className="mt-3 max-w-sm text-base leading-relaxed text-forest/85 dark:text-ivory/80">List what you have. MealScout finds what you can cook with it, and what little you would still need to buy.</p>
      </div>
      <div className="min-w-0">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Your ingredients">
        {items.map((w) => (
          <span key={w} className="ms-a-gp-pop inline-flex h-11 items-center gap-0.5 rounded-full bg-white pl-4 pr-1 text-[15px] font-medium capitalize text-[#191919] dark:bg-white/15 dark:text-white">
            {w}
            <button type="button" onClick={() => remove(w)} className="-my-1 flex h-11 w-11 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10" aria-label={`Remove ${w}`}>
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </span>
        ))}
      </div>
      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) add(text);
        }}
      >
        <label htmlFor="ka-input" className="sr-only">Add an ingredient</label>
        <input id="ka-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add ingredients, e.g. paneer, curd" maxLength={120} className="h-[52px] min-w-0 flex-1 rounded-full border border-transparent bg-white px-5 text-base text-[#191919] placeholder:text-[#68645A] focus:outline-none focus:ring-2 focus:ring-forest/40 dark:border-white/10 dark:bg-white/10 dark:text-white dark:placeholder:text-white/50" />
        <button type="submit" className="ms-tap flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-white text-forest dark:bg-white/15 dark:text-white" aria-label="Add ingredient">
          <Plus className="h-5 w-5" aria-hidden />
        </button>
      </form>
      {suggestions.length > 0 && (
        <div className="ms-scroll-x -mx-5 mt-3 px-5 sm:mx-0 sm:px-0">
          <div className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
            {suggestions.map((s) => (
              <button key={s} type="button" onClick={() => add(s)} className="ms-chip inline-flex h-10 items-center gap-1 whitespace-nowrap rounded-full border border-forest/35 px-3.5 text-sm font-medium capitalize text-forest hover:bg-white/60 dark:border-white/25 dark:text-white/85">
                <Plus className="h-3 w-3" aria-hidden /> {s}
              </button>
            ))}
          </div>
        </div>
      )}

      <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="mt-3 inline-flex min-h-[44px] items-center gap-2 text-left text-sm font-semibold text-forest dark:text-sage">
        <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden /> {more ? 'Hide options' : 'Set diet, time, servings, budget or allergies'}
      </button>
      {more && (
        <div className="ms-a-fade-up mt-2 grid grid-cols-2 gap-3 rounded-3xl bg-white/60 p-4 text-sm dark:bg-black/20 sm:grid-cols-3">
          <label className="flex min-w-0 flex-col gap-1.5 font-medium text-[#191919] dark:text-white">Diet
            <select value={opt.diet} onChange={(e) => setOpt({ ...opt, diet: e.target.value })} className="ka-in">{DIETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <label className="flex min-w-0 flex-col gap-1.5 font-medium text-[#191919] dark:text-white">Max time
            <select value={opt.maxTime ?? ''} onChange={(e) => setOpt({ ...opt, maxTime: e.target.value ? Number(e.target.value) : null })} className="ka-in">{TIMES.map(([v, l]) => <option key={l} value={v ?? ''}>{l}</option>)}</select>
          </label>
          <label className="flex min-w-0 flex-col gap-1.5 font-medium text-[#191919] dark:text-white">Servings
            <input type="number" min={1} max={30} value={opt.servings} onChange={(e) => setOpt({ ...opt, servings: Math.max(1, Math.min(30, Number(e.target.value) || 1)) })} className="ka-in" />
          </label>
          <label className="flex min-w-0 flex-col gap-1.5 font-medium text-[#191919] dark:text-white">Cuisine
            <select value={opt.cuisine} onChange={(e) => setOpt({ ...opt, cuisine: e.target.value })} className="ka-in">{cuisines.map((c) => <option key={c} value={c}>{c || 'Any cuisine'}</option>)}</select>
          </label>
          <label className="flex min-w-0 flex-col gap-1.5 font-medium text-[#191919] dark:text-white">Budget (₹, total)
            <input type="number" min={0} inputMode="numeric" placeholder="No limit" value={opt.budget} onChange={(e) => setOpt({ ...opt, budget: e.target.value })} className="ka-in" />
          </label>
          <label className="col-span-2 flex min-w-0 flex-col gap-1.5 font-medium text-[#191919] dark:text-white sm:col-span-1">Allergies
            <input value={opt.allergies} maxLength={200} placeholder="e.g. peanuts, dairy" onChange={(e) => setOpt({ ...opt, allergies: e.target.value })} className="ka-in" />
          </label>
        </div>
      )}

      <button type="button" onClick={run} disabled={busy || (!items.length && !text.trim())} className="btn-primary mt-3 flex min-h-[54px] w-full px-8 text-base sm:w-auto">
        <Sparkles className={`h-5 w-5 ${busy ? 'animate-spin' : ''}`} aria-hidden /> {busy ? 'Finding recipes…' : 'Suggest what to cook'}
      </button>
      {err && <p role="alert" className="mt-3 text-sm font-medium text-red-800 dark:text-red-300">{err}</p>}

      </div>
      </div>

      {res && (
        <div className="mt-10 space-y-3" aria-live="polite">
          <p className="font-display text-2xl leading-snug sm:text-3xl">{res.summary}</p>
          {res.unrecognised?.length > 0 && <p className="text-sm text-[#45433B] dark:text-white/75">Not in our ingredient list (ignored): {res.unrecognised.join(', ')}</p>}
          {res.allergyNote && <p className="rounded-2xl bg-white/70 px-4 py-3 text-sm text-[#7C2D12] dark:bg-black/20 dark:text-[#FED7AA]">{res.allergyNote}{res.allergyTags?.length ? ` Excluded allergens: ${res.allergyTags.join(', ')}.` : ''}</p>}
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {res.recipes.slice(0, 6).map((x, i) => (
              <KitchenResult key={x.key} x={x} i={i} onOpenRecipe={onOpenRecipe} />
            ))}
          </ul>
          {res.excluded && Object.values(res.excluded).some(Boolean) && (
            <p className="text-[13px] text-[#45433B] dark:text-white/70">
              Filtered out: {Object.entries(res.excluded).filter(([, n]) => n).map(([k, n]) => `${n} by ${k}`).join(', ')}.
            </p>
          )}
          <p className="text-[13px] text-[#45433B] dark:text-white/70">Matches come only from MealScout&rsquo;s recipe database. Score = 60% ingredient coverage (weighted by cost share) + 15% time + 15% cost + 10% cuisine.</p>
        </div>
      )}
    </section>
  );
}

function KitchenResult({ x, i }) {
  const r = x.recipe;
  const isVideo = r.video?.status === 'video';
  const pct = Math.round(x.matchPct ?? 0);
  return (
    <li className="ms-a-gp-in flex flex-col rounded-[26px] bg-white p-4 dark:bg-[#14221B]" style={{ animationDelay: `${i * 60}ms` }}>
      <div className="flex items-center gap-3">
        <FoodArt name={r.art} dish={r.name} diet={r.diet} sizes="88px" className="ms-cut-sm h-[84px] w-[84px] shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-display text-xl leading-tight text-[#191919] dark:text-white">{r.name}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[13px] text-ms-slate"><DietDot type={r.diet} /> <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden /> {r.time} min</span></p>
          <p className="mt-0.5 text-[13px] text-ms-slate">{x.missing?.length ? (x.extraSpendKnown ? `about ${inr(x.extraSpendPaise)} to buy the rest` : 'some prices unknown') : 'main ingredients covered'}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#E6EDDF] dark:bg-white/10" aria-hidden><div className="ms-ck-bar h-full rounded-full bg-leaf" style={{ '--w': `${pct}%` }} /></div>
        <span className="text-[13px] font-semibold text-forest dark:text-sage">{pct}% match</span>
      </div>
      {(x.have?.length > 0 || x.missing?.length > 0) && (
        <p className="mt-3 text-[13px] leading-relaxed text-[#45433B] dark:text-white/75">
          {x.have?.length > 0 && <span className="text-[#166534] dark:text-[#BBF7D0]"><Check className="inline h-3.5 w-3.5" aria-hidden /> You have: {x.have.join(', ')}. </span>}
          {x.missing?.length > 0 && <span>Missing: {x.missing.join(', ')}.</span>}
        </p>
      )}
      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        <Link to={`/recipes/${r.key}`} className="btn-forest min-h-[44px] flex-1">Open recipe</Link>
        <a href={r.video?.url} target="_blank" rel="noopener noreferrer" aria-label={`${isVideo ? 'Watch' : 'Find'} a ${r.name} video on YouTube (opens in a new tab)`} className="btn min-h-[44px] border border-[#C21818]/40 text-[#C21818] dark:text-[#FF8A8A]">
          {isVideo ? <Play className="h-3.5 w-3.5 fill-current" aria-hidden /> : <Search className="h-3.5 w-3.5" aria-hidden />} {isVideo ? 'Watch' : 'Find video'}
        </a>
      </div>
    </li>
  );
}
