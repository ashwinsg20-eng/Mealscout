import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Heart, Play, Search, Clock, Minus, Plus, Copy, Share2, MessageCircle, Check, ShoppingCart, Pencil, Info, Flame } from 'lucide-react';
import { api, errMsg, ensureCsrf } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useSavedRecipes } from '../hooks/useSavedRecipes.js';
import { useAnimatedNumber } from '../hooks/useMotion.js';
import { inr } from '../utils/format.js';
import { DietDot, Spinner, ErrorState } from '../components/ui.jsx';
import FoodArt from '../components/home/FoodArt.jsx';
import CookVsOrder from '../components/cook/CookVsOrder.jsx';

const LS = (key) => `ms_recipe_plan_v1:${key}`;
const loadPlan = (key) => {
  try {
    const p = JSON.parse(localStorage.getItem(LS(key)) || '{}');
    return { servings: 2, have: [], bought: [], prices: {}, extra: '', energy: true, ...p };
  } catch {
    return { servings: 2, have: [], bought: [], prices: {}, extra: '', energy: true };
  }
};
const DIET = { veg: 'Vegetarian', 'non-veg': 'Non-vegetarian', egg: 'Contains egg' };

const Money = ({ paise }) => <>{inr(Math.round(useAnimatedNumber(paise ?? 0, 450)))}</>;

// Remount per recipe so one recipe's saved plan can never be written under another's key.
export default function RecipeDetailRoute() {
  const { key } = useParams();
  return <RecipeDetail key={key} recipeKey={key} />;
}

function RecipeDetail({ recipeKey: key }) {
  const nav = useNavigate();
  const { data, loading, error, reload } = useApi(() => api.get(`/recipes/${key}`).then((r) => r.data), [key]);
  const [plan, setPlan] = useState(() => loadPlan(key));
  useEffect(() => {
    try {
      localStorage.setItem(LS(key), JSON.stringify(plan));
    } catch {
      /* ignore */
    }
  }, [key, plan]);
  const upd = (patch) => setPlan((p) => ({ ...p, ...patch }));
  const toggleIn = (field, id) => setPlan((p) => ({ ...p, [field]: p[field].includes(id) ? p[field].filter((x) => x !== id) : [...p[field], id] }));

  const extraPaise = plan.extra === '' ? 0 : Math.max(0, Math.round(Number(plan.extra) * 100) || 0);
  const costBody = useMemo(() => ({ servings: plan.servings, prices: plan.prices, have: plan.have, extraPaise, includeEnergy: plan.energy }), [plan.servings, plan.prices, plan.have, extraPaise, plan.energy]);
  const [cost, setCost] = useState({ data: null, error: null });
  const hasRecipe = data?.recipe?.hasRecipe;
  useEffect(() => {
    if (!hasRecipe) return undefined;
    let live = true;
    const t = setTimeout(async () => {
      try {
        await ensureCsrf();
        const r = await api.post(`/recipes/${key}/cost`, costBody);
        if (live) setCost({ data: r.data, error: null });
      } catch (e) {
        if (live) setCost((c) => ({ ...c, error: errMsg(e, 'Could not calculate the cost') }));
      }
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [key, costBody, hasRecipe]);

  const saved = useSavedRecipes();
  const [copied, setCopied] = useState(false);

  if (loading) return <Spinner />;
  if (error) return <div className="container-page py-8"><ErrorState message={error} onRetry={reload} /></div>;
  const r = data.recipe;
  const v = r.video;
  const isVideo = v?.status === 'video';
  const c = cost.data;
  const toBuy = c ? c.lines.filter((l) => !l.have && !plan.bought.includes(l.id)) : [];
  const listText = c
    ? `${r.name}: shopping list for ${plan.servings} serving${plan.servings > 1 ? 's' : ''}\n${toBuy.map((l) => `• ${l.name}: ${l.qtyLabel} (buy ${l.packsToBuy} × ${l.packLabel})`).join('\n') || '• Nothing to buy: you have everything.'}\n\nRecipe video: ${v?.url || ''}\n(Prices are MealScout estimates, check your shop.)`
    : '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(listText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt('Copy your shopping list:', listText);
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: `${r.name} shopping list`, text: listText });
      } catch {
        /* cancelled */
      }
    } else copy();
  };
  const priceEdit = (id, rupees) => {
    const next = { ...plan.prices };
    if (rupees === '' || rupees == null) delete next[id];
    else next[id] = Math.max(0, Math.min(100000, Math.round(Number(rupees) * 100) || 0));
    upd({ prices: next });
  };

  return (
    <div className="container-page max-w-3xl space-y-5 py-4 sm:py-6">
      <button type="button" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/deals?tab=cook'))} className="ms-tap inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-ms-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to recipes
      </button>

      <header className="ms-ck-hero overflow-hidden rounded-[24px] text-white">
        <div className="grid grid-cols-[1fr_auto] items-center gap-3 p-4 sm:p-6">
          <div className="min-w-0">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#D9F99D]/85">{r.cuisine} · {r.category}</p>
            <h1 className="mt-1 text-[24px] font-extrabold leading-tight tracking-tight sm:text-3xl">{r.name}</h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/80">
              <span className="inline-flex items-center gap-1 rounded bg-white px-1 py-0.5"><DietDot type={r.diet} /><span className="text-[10px] font-bold text-[#19251E]">{DIET[r.diet]}</span></span>
              {r.vegan && <span className="font-bold text-[#D9F99D]">Vegan</span>}
              {r.jain && <span className="font-bold text-[#D9F99D]">Jain</span>}
              <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden /> {r.method ? `Prep ${r.method.prepMinutes} min · Cook ${r.method.cookMinutes} min` : `${r.time} min`}</span>
              <span>{r.difficulty}</span>
            </p>
            {r.allergens?.length > 0 && <p className="mt-1 text-[11px] text-[#FFD0AA]">Contains: {r.allergens.join(', ')}</p>}
          </div>
          {isVideo && v.thumbnailUrl ? (
            <img src={v.thumbnailUrl} alt="" className="h-[84px] w-[112px] rounded-xl object-cover shadow-lg sm:h-[120px] sm:w-[160px]" loading="lazy" />
          ) : (
            <span className="flex h-[84px] w-[84px] items-center justify-center rounded-2xl bg-white/10 sm:h-[110px] sm:w-[110px]"><FoodArt name={r.art} className="h-[70%] w-[70%]" /></span>
          )}
        </div>
        <div className="flex gap-2 bg-black/10 p-3 sm:px-6">
          <a href={v?.url} target="_blank" rel="noopener noreferrer" className={`ms-tap flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl text-sm font-bold ${isVideo ? 'bg-[#FF0000] text-white' : 'bg-white text-[#D40000]'}`}>
            {isVideo ? <Play className="h-4 w-4 fill-current" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />} {isVideo ? 'Watch Recipe' : 'Find recipe on YouTube'}
          </a>
          <button type="button" onClick={() => saved.toggle(r)} aria-pressed={saved.isSaved(r.key)} aria-label={saved.isSaved(r.key) ? 'Remove from saved recipes' : 'Save recipe'} className="ms-tap flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15">
            <Heart className={`h-5 w-5 ${saved.isSaved(r.key) ? 'ms-a-heart fill-[#FF0000] text-[#FF0000]' : 'text-white'}`} aria-hidden />
          </button>
        </div>
        {isVideo && <p className="bg-black/10 px-4 pb-2 text-[10.5px] text-white/65 sm:px-6">Video: “{v.title}”{v.channelTitle ? ` · ${v.channelTitle}` : ''}{v.source === 'curated' ? ' · manually verified' : ''}</p>}
      </header>
      {r.note && <p className="flex gap-2 rounded-2xl bg-[#FFF4EC] p-3 text-xs text-[#9A3412] dark:bg-[#2A1E16] dark:text-[#FDBA74]"><Info className="h-4 w-4 shrink-0" aria-hidden /> {r.note}</p>}

      {!r.hasRecipe ? (
        <p className="rounded-2xl border border-ms-border bg-ms-card p-4 text-sm text-ms-slate">MealScout doesn&rsquo;t have an ingredient list for this dish yet, so no cost estimate is shown.</p>
      ) : (
        <>
          <section aria-labelledby="ing-h" className="rounded-[22px] border border-ms-border bg-ms-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="ing-h" className="text-[17px] font-extrabold tracking-tight text-ms-ink sm:text-xl">Ingredients &amp; cost</h2>
              <div className="flex items-center gap-1 rounded-full border border-ms-border p-0.5" role="group" aria-label="Servings">
                <button type="button" className="ms-tap flex h-9 w-9 items-center justify-center rounded-full text-ms-ink disabled:opacity-40" disabled={plan.servings <= 1} onClick={() => upd({ servings: Math.max(1, plan.servings - 1) })} aria-label="Fewer servings"><Minus className="h-4 w-4" aria-hidden /></button>
                <span className="min-w-[78px] text-center text-xs font-bold text-ms-ink" aria-live="polite">{plan.servings} serving{plan.servings > 1 ? 's' : ''}</span>
                <button type="button" className="ms-tap flex h-9 w-9 items-center justify-center rounded-full text-ms-ink" onClick={() => upd({ servings: Math.min(20, plan.servings + 1) })} aria-label="More servings"><Plus className="h-4 w-4" aria-hidden /></button>
              </div>
            </div>
            <p className="mt-1 text-[11px] text-ms-slate">{data.priceNote}</p>
            {cost.error && <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">{cost.error}</p>}
            {!c ? (
              <div className="mt-3 space-y-2" aria-hidden>{[0, 1, 2, 3].map((i) => <div key={i} className="ms-skel h-12 rounded-xl" />)}</div>
            ) : (
              <>
                <div className="mt-3 hidden grid-cols-[1fr_auto_auto] gap-2 px-1 text-[10.5px] font-bold uppercase tracking-wide text-ms-slate sm:grid">
                  <span>Ingredient · need</span><span className="w-[96px] text-right">Pack price</span><span className="w-[70px] text-right">Used</span>
                </div>
                <ul className="mt-1 divide-y divide-ms-border">
                  {c.lines.map((l) => (
                    <IngredientRow key={l.id} l={l} bought={plan.bought.includes(l.id)} onHave={() => toggleIn('have', l.id)} onBought={() => toggleIn('bought', l.id)} userPrice={plan.prices[l.id]} onPrice={(v2) => priceEdit(l.id, v2)} />
                  ))}
                </ul>
                <div className="mt-3 grid gap-2 rounded-2xl bg-[#FFFAF4] p-3 text-xs text-ms-slate dark:bg-white/5 sm:grid-cols-2">
                  <label className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1"><Flame className="h-3.5 w-3.5 text-[#FF8A3D]" aria-hidden /> Cooking gas/power (~{inr(data.energyDefaultPaisePerHour)}/hr)</span>
                    <input type="checkbox" checked={plan.energy} onChange={(e) => upd({ energy: e.target.checked })} className="h-5 w-5 accent-[#2D6A4F]" />
                  </label>
                  <label className="flex items-center justify-between gap-2">
                    <span>Extra expenses (₹)</span>
                    <input type="number" min={0} max={10000} inputMode="decimal" value={plan.extra} placeholder="0" onChange={(e) => upd({ extra: e.target.value })} className="h-9 w-24 rounded-lg border border-ms-border bg-ms-card px-2 text-right text-sm text-ms-ink" />
                  </label>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Stat k="Ingredients used" v={c.consumedPaise} />
                  <Stat k="Total cost" v={c.totalPaise} strong />
                  <Stat k="Per serving" v={c.perServingPaise} />
                  <Stat k="To spend at the shop" v={c.spendPaise} hint="whole packs, minus what you have" />
                </dl>
                {!c.complete && <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">No reference price for {c.missingPrices.join(', ')}. Tap the pencil to enter your price; totals exclude it until then.</p>}
                <p className="mt-2 text-[11px] text-ms-slate">“Used” is the value of the amount this recipe consumes. “To spend” is what you pay for whole packs of the items you don&rsquo;t have; leftover spices and staples last many meals.</p>
              </>
            )}
          </section>

          {c && (
            <section aria-labelledby="shop-h" className="rounded-[22px] border border-ms-border bg-ms-card p-4 sm:p-5">
              <h2 id="shop-h" className="flex items-center gap-2 text-[17px] font-extrabold tracking-tight text-ms-ink sm:text-xl"><ShoppingCart className="h-5 w-5 text-[#FF8A3D]" aria-hidden /> Shopping list</h2>
              <p className="text-xs text-ms-slate">{toBuy.length ? `${toBuy.length} item${toBuy.length > 1 ? 's' : ''} still to buy` : 'Nothing left to buy.'}</p>
              {toBuy.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm text-ms-ink">
                  {toBuy.map((l) => <li key={l.id} className="flex justify-between gap-2"><span>{l.name} <span className="text-xs text-ms-slate">· {l.qtyLabel}</span></span><span className="shrink-0 text-xs text-ms-slate">{l.packsToBuy} × {l.packLabel}{l.spendPaise != null ? ` · ${inr(l.spendPaise)}` : ''}</span></li>)}
                </ul>
              )}
              <div className="mt-3 grid grid-cols-3 gap-2">
                <button type="button" onClick={copy} className="ms-tap flex h-10 items-center justify-center gap-1.5 rounded-xl border border-ms-border text-xs font-bold text-ms-ink">{copied ? <Check className="h-4 w-4 text-[#2D6A4F]" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} {copied ? 'Copied' : 'Copy'}</button>
                <button type="button" onClick={share} className="ms-tap flex h-10 items-center justify-center gap-1.5 rounded-xl border border-ms-border text-xs font-bold text-ms-ink"><Share2 className="h-4 w-4" aria-hidden /> Share</button>
                <a href={`https://wa.me/?text=${encodeURIComponent(listText)}`} target="_blank" rel="noopener noreferrer" className="ms-tap flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#25D366] text-xs font-bold text-[#0B3D1F]"><MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp</a>
              </div>
              <p className="mt-2 text-[11px] text-ms-slate">Your checklist, prices and servings are saved on this device.</p>
            </section>
          )}

          {r.method?.steps?.length > 0 && (
            <section aria-labelledby="method-h" className="rounded-[22px] border border-ms-border bg-ms-card p-4 sm:p-5">
              <h2 id="method-h" className="text-[17px] font-extrabold tracking-tight text-ms-ink sm:text-xl">Method</h2>
              <p className="text-xs text-ms-slate">Prep {r.method.prepMinutes} min · Cook {r.method.cookMinutes} min · quantities are in the ingredient list above</p>
              <ol className="mt-3 space-y-2.5">
                {r.method.steps.map((step, i) => (
                  <li key={i} className="flex gap-3 text-sm leading-relaxed text-ms-ink">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#183F32] text-[11px] font-bold text-white dark:bg-[#D9F99D] dark:text-[#183F32]" aria-hidden>{i + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <CookVsOrder recipeKey={key} servings={plan.servings} onServings={(n) => upd({ servings: n })} prices={plan.prices} have={plan.have} extraPaise={extraPaise} includeEnergy={plan.energy} video={v} />
        </>
      )}
      <p className="text-center text-xs"><Link to="/deals?tab=cook" className="font-bold text-[#2D6A4F] underline-offset-2 hover:underline dark:text-[#D9F99D]">More recipes to cook</Link></p>
    </div>
  );
}

function Stat({ k, v, strong, hint }) {
  return (
    <div className={`rounded-2xl p-2.5 ${strong ? 'bg-[#183F32] text-white dark:bg-[#D9F99D] dark:text-[#183F32]' : 'bg-[#FFFAF4] text-ms-ink dark:bg-white/5'}`}>
      <dt className={`text-[10.5px] font-semibold ${strong ? 'opacity-80' : 'text-ms-slate'}`}>{k}</dt>
      <dd className="text-base font-extrabold tabular-nums"><Money paise={v} /></dd>
      {hint && <dd className="text-[9.5px] leading-tight text-ms-slate">{hint}</dd>}
    </div>
  );
}

function IngredientRow({ l, bought, onHave, onBought, userPrice, onPrice }) {
  const [edit, setEdit] = useState(false);
  const src = l.priceSource === 'user' ? 'your price' : l.priceSource === 'missing' ? 'no price' : 'estimate';
  return (
    <li className="py-2">
      <div className="flex items-center gap-2">
        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
          <input type="checkbox" checked={l.have} onChange={onHave} className="h-5 w-5 shrink-0 accent-[#2D6A4F]" aria-describedby={`ing-${l.id}`} />
          <span className="min-w-0">
            <span className={`block truncate text-sm font-semibold ${l.have ? 'text-ms-slate line-through' : 'text-ms-ink'}`}>{l.name}</span>
            <span id={`ing-${l.id}`} className="block text-[11px] text-ms-slate">{l.qtyLabel}{l.have ? ' · in your kitchen' : ''}</span>
          </span>
        </label>
        <button type="button" onClick={() => setEdit((e) => !e)} className="flex min-h-[36px] w-[96px] shrink-0 items-center justify-end gap-1 text-right text-xs text-ms-ink" aria-expanded={edit} aria-label={`Edit price of ${l.name}`}>
          <span>
            <span className="block font-semibold">{l.packPricePaise == null ? '—' : inr(l.packPricePaise)}<span className="font-normal text-ms-slate">/{l.packLabel}</span></span>
            <span className={`block text-[10px] ${l.priceSource === 'missing' ? 'font-bold text-amber-700 dark:text-amber-300' : 'text-ms-slate'}`}>{src}</span>
          </span>
          <Pencil className="h-3 w-3 text-ms-slate" aria-hidden />
        </button>
        <span className="w-[70px] shrink-0 text-right text-sm font-bold tabular-nums text-ms-ink">{l.consumedPaise == null ? '—' : inr(l.consumedPaise)}</span>
      </div>
      {!l.have && (
        <label className="ml-[30px] mt-1 inline-flex min-h-[28px] cursor-pointer items-center gap-1.5 text-[11px] text-ms-slate">
          <input type="checkbox" checked={bought} onChange={onBought} className="h-4 w-4 accent-[#FF8A3D]" /> Purchased
        </label>
      )}
      {edit && (
        <div className="ml-[30px] mt-1.5 flex items-center gap-2 text-xs">
          <label htmlFor={`p-${l.id}`} className="text-ms-slate">Your price for {l.packLabel} (₹)</label>
          <input id={`p-${l.id}`} type="number" min={0} max={1000} inputMode="decimal" autoFocus defaultValue={userPrice != null ? userPrice / 100 : ''} onChange={(e) => onPrice(e.target.value)} className="h-9 w-20 rounded-lg border border-ms-border bg-ms-card px-2 text-right text-sm text-ms-ink" />
          {userPrice != null && <button type="button" className="font-bold text-[#2D6A4F] underline dark:text-[#D9F99D]" onClick={() => (onPrice(''), setEdit(false))}>Reset</button>}
        </div>
      )}
    </li>
  );
}
