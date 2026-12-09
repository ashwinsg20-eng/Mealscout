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
    <section aria-labelledby="ka-h" className="ms-ck-kitchen relative overflow-hidden rounded-[22px] p-4 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/80 text-[#6D28D9] shadow-sm dark:bg-white/10 dark:text-[#C4B5FD]">
          <Sparkles className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="ka-h" className="text-lg font-extrabold leading-tight tracking-tight text-[#19251E] dark:text-white sm:text-xl">What&rsquo;s in your kitchen?</h2>
          <p className="mt-0.5 text-[13px] leading-snug text-[#3F3A52] dark:text-white/75">Tell us what ingredients you have. We&rsquo;ll help you decide what to cook.</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Your ingredients">
        {items.map((w) => (
          <span key={w} className="ms-a-gp-pop inline-flex h-8 items-center gap-1 rounded-full bg-white pl-3 pr-1 text-xs font-semibold capitalize text-[#19251E] shadow-sm dark:bg-white/15 dark:text-white">
            {w}
            <button type="button" onClick={() => remove(w)} className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10" aria-label={`Remove ${w}`}>
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </span>
        ))}
      </div>
      <form
        className="mt-2.5 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) add(text);
        }}
      >
        <label htmlFor="ka-input" className="sr-only">Add an ingredient</label>
        <input id="ka-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add ingredients, e.g. paneer, curd" maxLength={120} className="h-11 min-w-0 flex-1 rounded-xl border border-white/70 bg-white/90 px-3 text-sm text-[#19251E] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/40 dark:border-white/10 dark:bg-white/10 dark:text-white dark:placeholder:text-white/50" />
        <button type="submit" className="ms-tap flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-[#6D28D9] shadow-sm dark:bg-white/15 dark:text-white" aria-label="Add ingredient">
          <Plus className="h-5 w-5" aria-hidden />
        </button>
      </form>
      {suggestions.length > 0 && (
        <div className="-mx-4 mt-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
          <div className="flex w-max gap-1.5">
            {suggestions.map((s) => (
              <button key={s} type="button" onClick={() => add(s)} className="ms-chip inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-[#6D28D9]/35 px-2.5 text-[11.5px] font-semibold capitalize text-[#4C1D95] hover:bg-white/60 dark:border-white/25 dark:text-white/85">
                <Plus className="h-3 w-3" aria-hidden /> {s}
              </button>
            ))}
          </div>
        </div>
      )}

      <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="mt-3 inline-flex min-h-[36px] items-center gap-1.5 text-xs font-bold text-[#4C1D95] dark:text-[#DDD6FE]">
        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden /> {more ? 'Hide options' : 'Diet, time, servings, cuisine, budget & allergies'}
      </button>
      {more && (
        <div className="ms-a-fade-up mt-2 grid grid-cols-2 gap-2 rounded-2xl bg-white/70 p-3 text-xs dark:bg-black/20 sm:grid-cols-3">
          <label className="flex flex-col gap-1 font-semibold text-[#19251E] dark:text-white">Diet
            <select value={opt.diet} onChange={(e) => setOpt({ ...opt, diet: e.target.value })} className="ka-in">{DIETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <label className="flex flex-col gap-1 font-semibold text-[#19251E] dark:text-white">Max time
            <select value={opt.maxTime ?? ''} onChange={(e) => setOpt({ ...opt, maxTime: e.target.value ? Number(e.target.value) : null })} className="ka-in">{TIMES.map(([v, l]) => <option key={l} value={v ?? ''}>{l}</option>)}</select>
          </label>
          <label className="flex flex-col gap-1 font-semibold text-[#19251E] dark:text-white">Servings
            <input type="number" min={1} max={30} value={opt.servings} onChange={(e) => setOpt({ ...opt, servings: Math.max(1, Math.min(30, Number(e.target.value) || 1)) })} className="ka-in" />
          </label>
          <label className="flex flex-col gap-1 font-semibold text-[#19251E] dark:text-white">Cuisine
            <select value={opt.cuisine} onChange={(e) => setOpt({ ...opt, cuisine: e.target.value })} className="ka-in">{cuisines.map((c) => <option key={c} value={c}>{c || 'Any cuisine'}</option>)}</select>
          </label>
          <label className="flex flex-col gap-1 font-semibold text-[#19251E] dark:text-white">Budget (₹, total)
            <input type="number" min={0} inputMode="numeric" placeholder="No limit" value={opt.budget} onChange={(e) => setOpt({ ...opt, budget: e.target.value })} className="ka-in" />
          </label>
          <label className="col-span-2 flex flex-col gap-1 font-semibold text-[#19251E] dark:text-white sm:col-span-1">Allergies
            <input value={opt.allergies} maxLength={200} placeholder="e.g. peanuts, dairy" onChange={(e) => setOpt({ ...opt, allergies: e.target.value })} className="ka-in" />
          </label>
        </div>
      )}

      <button type="button" onClick={run} disabled={busy || (!items.length && !text.trim())} className="ms-tap mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#183F32] text-sm font-bold text-white shadow-[0_8px_20px_-10px_rgba(24,63,50,.8)] disabled:opacity-60 dark:bg-[#D9F99D] dark:text-[#183F32]">
        <Sparkles className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} aria-hidden /> {busy ? 'Finding recipes…' : 'Suggest what to cook'}
      </button>
      {err && <p role="alert" className="mt-2 text-xs font-semibold text-red-700 dark:text-red-300">{err}</p>}

      {res && (
        <div className="mt-4 space-y-2" aria-live="polite">
          <p className="text-[13px] font-semibold text-[#19251E] dark:text-white">{res.summary}</p>
          {res.unrecognised?.length > 0 && <p className="text-[11.5px] text-[#4B4560] dark:text-white/70">Not in our ingredient list (ignored): {res.unrecognised.join(', ')}</p>}
          {res.allergyNote && <p className="rounded-xl bg-white/70 px-3 py-2 text-[11.5px] text-[#7C2D12] dark:bg-black/20 dark:text-[#FED7AA]">{res.allergyNote}{res.allergyTags?.length ? ` Excluded allergens: ${res.allergyTags.join(', ')}.` : ''}</p>}
          <ul className="space-y-2">
            {res.recipes.slice(0, 6).map((x, i) => (
              <KitchenResult key={x.key} x={x} i={i} onOpenRecipe={onOpenRecipe} />
            ))}
          </ul>
          {res.excluded && Object.values(res.excluded).some(Boolean) && (
            <p className="text-[11px] text-[#4B4560] dark:text-white/60">
              Filtered out: {Object.entries(res.excluded).filter(([, n]) => n).map(([k, n]) => `${n} by ${k}`).join(', ')}.
            </p>
          )}
          <p className="text-[10.5px] text-[#4B4560] dark:text-white/55">Matches come only from MealScout&rsquo;s recipe database. Score = 60% ingredient coverage (weighted by cost share) + 15% time + 15% cost + 10% cuisine.</p>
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
    <li className="ms-a-gp-in rounded-2xl bg-white p-3 shadow-sm dark:bg-[#1B1530]" style={{ animationDelay: `${i * 60}ms` }}>
      <div className="flex items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FFF1E6] dark:bg-white/5">
          <FoodArt name={r.art} className="h-9 w-9" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <DietDot type={r.diet} />
            <p className="truncate text-sm font-bold text-[#19251E] dark:text-white">{r.name}</p>
          </div>
          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[#64748B] dark:text-white/60">
            <Clock className="h-3 w-3" aria-hidden /> {r.time} min · {x.missing?.length ? (x.extraSpendKnown ? `~${inr(x.extraSpendPaise)} to buy the rest` : 'some prices unknown') : 'main ingredients covered'}
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EDE9FE] dark:bg-white/10" aria-hidden>
              <div className="ms-ck-bar h-full rounded-full bg-gradient-to-r from-[#7C3AED] to-[#FF8A3D]" style={{ '--w': `${pct}%` }} />
            </div>
            <span className="text-[11px] font-bold text-[#4C1D95] dark:text-[#DDD6FE]">{pct}% match</span>
          </div>
        </div>
      </div>
      {(x.have?.length > 0 || x.missing?.length > 0) && (
        <p className="mt-2 text-[11.5px] leading-snug text-[#3F3A52] dark:text-white/70">
          {x.have?.length > 0 && (
            <span className="text-[#166534] dark:text-[#BBF7D0]"><Check className="inline h-3 w-3" aria-hidden /> You have: {x.have.join(', ')}. </span>
          )}
          {x.missing?.length > 0 && <span>Missing: {x.missing.join(', ')}.</span>}
        </p>
      )}
      <div className="mt-2 flex gap-2">
        <a href={r.video?.url} target="_blank" rel="noopener noreferrer" className={`ms-tap flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full text-xs font-bold ${isVideo ? 'bg-[#FF0000] text-white' : 'border border-[#FF0000]/40 text-[#D40000] dark:text-[#FF8A8A]'}`}>
          {isVideo ? <Play className="h-3.5 w-3.5 fill-current" aria-hidden /> : <Search className="h-3.5 w-3.5" aria-hidden />} {isVideo ? 'Watch Recipe' : 'Find recipe on YouTube'}
        </a>
        <Link to={`/recipes/${r.key}`} className="ms-tap flex h-9 items-center justify-center rounded-full bg-[#183F32]/[0.08] px-3 text-xs font-semibold text-[#183F32] dark:bg-white/10 dark:text-[#D9F99D]">Cost</Link>
      </div>
    </li>
  );
}
