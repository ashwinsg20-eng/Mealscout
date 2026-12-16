import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Heart, Play, Search, Minus, Plus, Copy, Share2, MessageCircle, Check, ShoppingCart, Pencil, Info, Flame } from 'lucide-react';
import { api, errMsg, ensureCsrf } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useSavedRecipes } from '../hooks/useSavedRecipes.js';
import { useAnimatedNumber } from '../hooks/useMotion.js';
import { inr } from '../utils/format.js';
import { DietDot, Spinner, ErrorState } from '../components/ui.jsx';
import FoodArt, { Ingredient } from '../components/home/FoodArt.jsx';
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
    <article className="space-y-16 pb-4 sm:space-y-24">
      <header className="ms-marble relative overflow-hidden">
        <div className="container-wide relative grid gap-x-10 pt-4 sm:pt-8 lg:min-h-[600px] lg:grid-cols-[1.05fr_1fr] lg:items-center lg:py-12">
          <div className="relative z-10 min-w-0">
            <button type="button" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/deals?tab=cook'))} className="ms-tap inline-flex min-h-[44px] items-center gap-2 text-[15px] font-medium text-ms-ink">
              <ArrowLeft className="h-4 w-4" aria-hidden /> Back to recipes
            </button>
            <h1 className="mt-3 text-[clamp(2.6rem,11vw,4.4rem)] leading-[1] tracking-[-.02em] text-ms-ink sm:mt-6 lg:text-[clamp(3.6rem,5.4vw,5.8rem)]">{r.name}</h1>
            <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px] text-ms-slate">
              <span className="inline-flex items-center gap-2"><DietDot type={r.diet} /> {DIET[r.diet]}{r.vegan ? ', vegan' : ''}{r.jain ? ', Jain' : ''}</span>
              <span>{r.cuisine}</span>
            </p>
            {r.allergens?.length > 0 && <p className="mt-1 text-[15px] font-medium text-ms-accent">Contains {r.allergens.join(', ')}</p>}
            {(r.method || r.time) && (
              <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3 sm:mt-8 sm:gap-x-12">
                {(r.method ? [['Prep', `${r.method.prepMinutes} min`], ['Cook', `${r.method.cookMinutes} min`]] : [['Time', `${r.time} min`]]).concat(r.difficulty ? [['Level', r.difficulty]] : []).map(([k, val]) => (
                  <div key={k}><dt className="text-sm text-ms-slate">{k}</dt><dd className="font-display text-2xl text-ms-ink sm:text-3xl">{val}</dd></div>
                ))}
                {c && <div><dt className="text-sm text-ms-slate">At home, per serving</dt><dd className="font-display text-2xl text-leaf dark:text-sage sm:text-3xl"><Money paise={c.perServingPaise} /></dd></div>}
              </dl>
            )}
            <div className="mt-6 flex flex-wrap items-center gap-2 sm:mt-8">
              <a href={v?.url} target="_blank" rel="noopener noreferrer" className="btn-primary min-h-[50px] px-6 text-[15px]">
                {isVideo ? <Play className="h-4 w-4 fill-current" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />} {isVideo ? 'Watch Recipe' : 'Find recipe on YouTube'}
              </a>
              <button type="button" onClick={() => saved.toggle(r)} aria-pressed={saved.isSaved(r.key)} aria-label={saved.isSaved(r.key) ? 'Remove from saved recipes' : 'Save recipe'} className="btn-outline min-h-[50px] px-6 text-[15px]">
                <Heart className={`h-5 w-5 ${saved.isSaved(r.key) ? 'ms-a-heart fill-[#D92B2B] text-[#D92B2B]' : ''}`} aria-hidden /> {saved.isSaved(r.key) ? 'Saved' : 'Save'}
              </button>
            </div>
            {isVideo && <p className="mt-3 max-w-md text-[13px] leading-snug text-ms-slate">Video: “{v.title}”{v.channelTitle ? ` by ${v.channelTitle}` : ''}{v.source === 'curated' ? ', checked by hand' : ''}</p>}
          </div>
          <div className="relative mx-auto mt-6 aspect-square w-[86vw] max-w-[440px] lg:mt-0 lg:w-full lg:max-w-[600px]" aria-hidden>
            <div className="ms-a-plate h-full w-full"><FoodArt name={r.art} dish={r.name} diet={r.diet} eager sizes="(min-width:1024px) 600px, 86vw" className="ms-cut h-full w-full" /></div>
            <Ingredient name="chilli" className="left-[-5%] top-[2%] w-[20%]" r={20} t={10} delay={1} sx="140px" sy="140px" />
            <Ingredient name="turmeric" className="bottom-[2%] right-[-4%] w-[18%]" r={-12} t={12} delay={3} sx="-140px" sy="-140px" />
          </div>
        </div>
      </header>

      {r.note && <p className="container-wide flex gap-2 text-[15px] text-ms-accent"><Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {r.note}</p>}

      {!r.hasRecipe ? (
        <div className="container-wide"><p className="rounded-3xl bg-ms-paper p-6 text-ms-ink">MealScout doesn’t have an ingredient list for this dish yet, so no cost estimate is shown.</p></div>
      ) : (
        <>
          <div className="container-wide grid items-start gap-x-16 gap-y-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] xl:gap-x-24">
            <section aria-labelledby="ing-h" className="min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="ing-h" className="text-[2rem] leading-tight text-ms-ink sm:text-4xl">Ingredients</h2>
                <div className="flex items-center gap-1 rounded-full bg-ms-paper p-1" role="group" aria-label="Servings">
                  <button type="button" className="ms-tap flex h-11 w-11 items-center justify-center rounded-full text-ms-ink disabled:opacity-40" disabled={plan.servings <= 1} onClick={() => upd({ servings: Math.max(1, plan.servings - 1) })} aria-label="Fewer servings"><Minus className="h-4 w-4" aria-hidden /></button>
                  <span className="min-w-[88px] text-center text-[15px] font-medium text-ms-ink" aria-live="polite">{plan.servings} serving{plan.servings > 1 ? 's' : ''}</span>
                  <button type="button" className="ms-tap flex h-11 w-11 items-center justify-center rounded-full text-ms-ink" onClick={() => upd({ servings: Math.min(20, plan.servings + 1) })} aria-label="More servings"><Plus className="h-4 w-4" aria-hidden /></button>
                </div>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ms-slate">Tick what you already have. {data.priceNote}</p>
              {cost.error && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{cost.error}</p>}
              {!c ? (
                <div className="mt-4 space-y-2" role="status" aria-label="Calculating cost">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="ms-skel h-14 rounded-2xl" />)}</div>
              ) : (
                <>
                  <ul className="mt-4 divide-y divide-ms-border border-y border-ms-border">
                    {c.lines.map((l) => (
                      <IngredientRow key={l.id} l={l} bought={plan.bought.includes(l.id)} onHave={() => toggleIn('have', l.id)} onBought={() => toggleIn('bought', l.id)} userPrice={plan.prices[l.id]} onPrice={(v2) => priceEdit(l.id, v2)} />
                    ))}
                  </ul>
                  <div className="mt-4 space-y-1 text-[15px] text-ms-ink">
                    <label className="flex min-h-[44px] items-center justify-between gap-3">
                      <span className="flex items-center gap-2"><Flame className="h-4 w-4 text-brand" aria-hidden /> Cooking gas or power, about {inr(data.energyDefaultPaisePerHour)} an hour</span>
                      <input type="checkbox" checked={plan.energy} onChange={(e) => upd({ energy: e.target.checked })} className="h-5 w-5 shrink-0 accent-[#287A4D]" />
                    </label>
                    <label className="flex min-h-[44px] items-center justify-between gap-3">
                      <span>Extra expenses (₹)</span>
                      <input type="number" min={0} max={10000} inputMode="decimal" value={plan.extra} placeholder="0" onChange={(e) => upd({ extra: e.target.value })} className="h-11 w-28 rounded-xl border border-ms-border bg-ms-card px-3 text-right text-base text-ms-ink" />
                    </label>
                  </div>
                  <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 rounded-[28px] bg-sage p-5 text-forest dark:bg-[#1A2E23] dark:text-ivory sm:p-7">
                    <Stat k="Total cost" v={c.totalPaise} strong />
                    <Stat k="Per serving" v={c.perServingPaise} strong />
                    <Stat k="Ingredients used" v={c.consumedPaise} />
                    <Stat k="To spend at the shop" v={c.spendPaise} hint="whole packs, minus what you have" />
                  </dl>
                  {!c.complete && <p className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">No reference price for {c.missingPrices.join(', ')}. Tap the pencil to enter your price; totals exclude it until then.</p>}
                  <p className="mt-3 text-[13px] leading-relaxed text-ms-slate">“Used” is the value of the amount this recipe takes. “To spend” is what whole packs of the missing items cost; leftover spices and staples last many meals.</p>
                </>
              )}
            </section>

            <div className="min-w-0 space-y-16 lg:sticky lg:top-28">
              {r.method?.steps?.length > 0 && (
                <section aria-labelledby="method-h">
                  <h2 id="method-h" className="text-[2rem] leading-tight text-ms-ink sm:text-4xl">Method</h2>
                  <ol className="mt-5 space-y-7">
                    {r.method.steps.map((step, i) => (
                      <li key={i} className="grid grid-cols-[2.6rem_1fr] gap-2 sm:grid-cols-[3.6rem_1fr]">
                        <span className="font-display text-[2rem] leading-[.95] text-brand sm:text-5xl sm:leading-[.8]" aria-hidden>{i + 1}</span>
                        <p className="text-base leading-relaxed text-ms-ink sm:text-[17px]">{step}</p>
                      </li>
                    ))}
                  </ol>
                </section>
              )}
              {c && (
                <section aria-labelledby="shop-h" className="rounded-[28px] bg-ms-paper p-5 sm:p-7">
                  <h2 id="shop-h" className="h2 flex items-center gap-2.5 text-ms-ink"><ShoppingCart className="h-5 w-5 text-brand" aria-hidden /> Shopping list</h2>
                  <p className="mt-1 text-sm text-ms-slate">{toBuy.length ? `${toBuy.length} item${toBuy.length > 1 ? 's' : ''} still to buy` : 'Nothing left to buy.'}</p>
                  {toBuy.length > 0 && (
                    <ul className="mt-4 space-y-2 text-[15px] text-ms-ink">
                      {toBuy.map((l) => <li key={l.id} className="flex justify-between gap-3"><span>{l.name} <span className="text-[13px] text-ms-slate">{l.qtyLabel}</span></span><span className="shrink-0 text-[13px] leading-6 text-ms-slate">{l.packsToBuy} × {l.packLabel}{l.spendPaise != null ? `, ${inr(l.spendPaise)}` : ''}</span></li>)}
                    </ul>
                  )}
                  <div className="mt-5 flex flex-wrap gap-2">
                    <button type="button" onClick={copy} className="btn-outline min-h-[44px]">{copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span></button>
                    <button type="button" onClick={share} className="btn-outline min-h-[44px]"><Share2 className="h-4 w-4" aria-hidden /> Share</button>
                    <a href={`https://wa.me/?text=${encodeURIComponent(listText)}`} target="_blank" rel="noopener noreferrer" className="btn min-h-[44px] bg-[#25D366] text-[#0B3D1F]"><MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp</a>
                  </div>
                  <p className="mt-3 text-[13px] text-ms-slate">Your checklist, prices and servings are saved on this device.</p>
                </section>
              )}
            </div>
          </div>

          <div className="container-wide"><CookVsOrder recipeKey={key} servings={plan.servings} onServings={(n) => upd({ servings: n })} prices={plan.prices} have={plan.have} extraPaise={extraPaise} includeEnergy={plan.energy} /></div>
        </>
      )}
      <p className="container-wide"><Link to="/deals?tab=cook" className="link-grow min-h-[44px] text-ms-ink">More recipes to cook</Link></p>
    </article>
  );
}

function Stat({ k, v, strong, hint }) {
  return (
    <div>
      <dt className="text-sm opacity-80">{k}</dt>
      <dd className={`tabular-nums ${strong ? 'text-3xl font-bold tracking-tight' : 'text-xl font-semibold'}`}><Money paise={v} /></dd>
      {hint && <dd className="text-[13px] leading-tight opacity-80">{hint}</dd>}
    </div>
  );
}

function IngredientRow({ l, bought, onHave, onBought, userPrice, onPrice }) {
  const [edit, setEdit] = useState(false);
  const src = l.priceSource === 'user' ? 'your price' : l.priceSource === 'missing' ? 'no price' : 'estimate';
  return (
    <li className="py-3">
      <div className="flex items-center gap-2">
        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
          <input type="checkbox" checked={l.have} onChange={onHave} className="h-5 w-5 shrink-0 accent-[#287A4D]" aria-describedby={`ing-${l.id}`} />
          <span className="min-w-0">
            <span className={`block text-base font-medium leading-snug ${l.have ? 'text-ms-slate line-through' : 'text-ms-ink'}`}>{l.name}</span>
            <span id={`ing-${l.id}`} className="block text-[13px] text-ms-slate">{l.qtyLabel}{l.have ? ', in your kitchen' : ''}</span>
          </span>
        </label>
        <button type="button" onClick={() => setEdit((e) => !e)} className="flex min-h-[44px] w-[112px] shrink-0 items-center justify-end gap-1.5 text-right text-[13px] text-ms-ink" aria-expanded={edit} aria-label={`Edit price of ${l.name}`}>
          <span>
            <span className="block font-semibold">{l.packPricePaise == null ? '—' : inr(l.packPricePaise)}<span className="font-normal text-ms-slate">/{l.packLabel}</span></span>
            <span className={`block text-xs ${l.priceSource === 'missing' ? 'font-bold text-amber-700 dark:text-amber-300' : 'text-ms-slate'}`}>{src}</span>
          </span>
          <Pencil className="h-3.5 w-3.5 text-ms-slate" aria-hidden />
        </button>
        <span className="w-[66px] shrink-0 text-right text-[15px] font-semibold tabular-nums text-ms-ink">{l.consumedPaise == null ? '—' : inr(l.consumedPaise)}</span>
      </div>
      {!l.have && (
        <label className="ml-[30px] mt-0.5 inline-flex min-h-[32px] cursor-pointer items-center gap-2 text-[13px] text-ms-slate">
          <input type="checkbox" checked={bought} onChange={onBought} className="h-4 w-4 accent-[#FF641E]" /> Purchased
        </label>
      )}
      {edit && (
        <div className="ml-[30px] mt-1.5 flex items-center gap-2 text-[13px]">
          <label htmlFor={`p-${l.id}`} className="text-ms-slate">Your price for {l.packLabel} (₹)</label>
          <input id={`p-${l.id}`} type="number" min={0} max={1000} inputMode="decimal" autoFocus defaultValue={userPrice != null ? userPrice / 100 : ''} onChange={(e) => onPrice(e.target.value)} className="h-11 w-24 rounded-xl border border-ms-border bg-ms-card px-3 text-right text-base text-ms-ink" />
          {userPrice != null && <button type="button" className="font-bold text-[#287A4D] underline dark:text-[#DCE7D5]" onClick={() => (onPrice(''), setEdit(false))}>Reset</button>}
        </div>
      )}
    </li>
  );
}
