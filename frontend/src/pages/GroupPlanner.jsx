// Smart Group Meal Planner: 4 steps (Group Details → Food Preferences → Smart Meal Plan → Split & Share).
// State persists in sessionStorage so moving between steps (or reloading) never loses selections.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Minus, Plus, Users, Wallet, ChevronDown, MapPin, Wand2, Check, UserPlus, PartyPopper, Info } from 'lucide-react';
import { api, locParams } from '../services/api.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import FoodArt, { FoodPhoto } from '../components/home/FoodArt.jsx';
import { PeopleRow, BudgetRing, AnimatedRupees, GenerateLoader, Confetti, DIET_SWATCH } from '../components/group/GroupArt.jsx';
import PlanResults, { Conflicts } from '../components/group/PlanResults.jsx';
import SplitBill, { ShareMealPlan, planSummaryText } from '../components/group/SplitBill.jsx';
import { usePauseOffscreen } from '../hooks/useMotion.js';
import { inr } from '../utils/format.js';

const KEY = 'ms_group_planner_v1';
const STEPS = ['Your group', 'Food', 'Meal plan', 'Split and share'];
export const DIETS = [
  ['veg', 'Vegetarian'],
  ['nonveg', 'Non-vegetarian'],
  ['vegan', 'Vegan'],
  ['jain', 'Jain'],
  ['none', 'No restriction'],
];
export const CARDS = [
  ['pizza_party', 'Pizza Party', 'pizza'],
  ['indian_meals', 'Indian Meals', 'north indian'],
  ['fast_food', 'Fast Food', 'burgers'],
  ['chinese', 'Chinese Food', 'chinese'],
  ['biryani_party', 'Biryani Party', 'biryani'],
  ['south_indian', 'South Indian', 'south indian'],
  ['party_snacks', 'Party Snacks', 'snacks'],
  ['healthy', 'Healthy Options', 'healthy food'],
  ['desserts', 'Desserts', 'desserts'],
  ['mixed', 'Mixed Cuisine', 'thali'],
  ['surprise', 'Surprise Us', 'momos'],
];
export const ETAS = [
  [20, '20 min'],
  [30, '30 min'],
  [40, '40 min'],
  [60, '60 min'],
  [null, 'No preference'],
];
export const GOALS = [
  ['value', 'Best overall value'],
  ['price', 'Lowest total price'],
  ['fastest', 'Fastest delivery'],
  ['rating', 'Best ratings'],
  ['satisfaction', 'Most people happy'],
];
const newMember = (i) => ({ name: `Friend ${i + 1}`, diet: 'none', preferredFood: '', cuisine: '', spice: 'any', avoid: '', allergies: '', maxContribution: '' });
const DEFAULT = { step: 0, size: 4, budget: 800, members: Array.from({ length: 4 }, (_, i) => newMember(i)), cards: [], maxEta: 40, optimizeFor: 'value', singlePlatformOnly: false, includeDrinks: false, individual: false, groupName: 'Friends’ dinner' };

function load() {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY));
    return s && Array.isArray(s.members) ? { ...DEFAULT, ...s, step: Math.min(s.step ?? 0, 1) } : DEFAULT;
  } catch {
    return DEFAULT;
  }
}
export const dietCounts = (members) => Object.fromEntries(DIETS.map(([d]) => [d, members.filter((m) => m.diet === d).length]));
export const memberPayload = (m, individual) => ({
  name: (m.name || '').slice(0, 40),
  diet: m.diet,
  ...(individual
    ? { preferredFood: m.preferredFood.slice(0, 80), cuisine: m.cuisine.slice(0, 40), spice: m.spice, avoid: m.avoid.slice(0, 120), allergies: m.allergies.slice(0, 120), maxContributionPaise: m.maxContribution ? Math.min(2_000_000, Math.round(Number(m.maxContribution) * 100)) || null : null }
    : {}),
});

export default function GroupPlanner() {
  const nav = useNavigate();
  const { location, setPickerOpen } = useLocationCtx();
  const { user } = useAuth();
  const [st, setSt] = useState(load);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activePlan, setActivePlan] = useState(null);
  const [split, setSplit] = useState(null);
  const [paid, setPaid] = useState([]);
  const [finalized, setFinalized] = useState(false);
  const [creating, setCreating] = useState(false);
  const [artRef, artPaused] = usePauseOffscreen();
  const set = (patch) => setSt((s) => ({ ...s, ...(typeof patch === 'function' ? patch(s) : patch) }));
  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ ...st, step: Math.min(st.step, 1) }));
    } catch {
      /* storage full / disabled */
    }
  }, [st]);
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' }); }, [st.step]);

  const diets = dietCounts(st.members);
  const budgetPaise = Math.round(st.budget * 100);
  const requestBody = () => ({
    location: locParams(location),
    size: st.size,
    diets,
    budgetPaise,
    cards: st.cards,
    maxEta: st.maxEta,
    optimizeFor: st.optimizeFor,
    singlePlatformOnly: st.singlePlatformOnly,
    includeDrinks: st.includeDrinks,
    members: st.members.map((m) => memberPayload(m, st.individual)),
  });

  const generate = async () => {
    if (!location) return setPickerOpen(true);
    setLoading(true);
    setError('');
    setFinalized(false);
    set({ step: 2 });
    try {
      const [r] = await Promise.all([api.post('/group/plan', requestBody()), new Promise((res) => setTimeout(res, 700))]);
      setResult(r.data);
    } catch (e) {
      setResult(null);
      setError(e?.response?.data?.error?.message || e?.response?.data?.message || 'Could not generate a plan. Please try again.');
    } finally {
      setLoading(false);
    }
  };
  const evaluate = async (items) => (await api.post('/group/evaluate', { ...requestBody(), items })).data.plan;

  const createGroup = async () => {
    if (!user) return nav(`/login?next=${encodeURIComponent('/group-planner')}`);
    setCreating(true);
    setError('');
    try {
      const me = st.members[0];
      const r = await api.post('/groups', {
        name: st.groupName.slice(0, 60) || 'Group meal',
        size: st.size,
        budgetPaise,
        prefs: { diets, cards: st.cards, maxEta: st.maxEta, optimizeFor: st.optimizeFor, singlePlatformOnly: st.singlePlatformOnly, includeDrinks: st.includeDrinks },
        location: { ...locParams(location), label: location?.label?.slice(0, 120) },
        ownerName: user.name?.slice(0, 40),
        ownerPrefs: { diet: me.diet, ...(st.individual ? memberPayload(me, true) : {}), name: undefined },
      });
      try {
        sessionStorage.setItem(`ms_group_invite_${r.data.sessionId}`, JSON.stringify(r.data.invite));
      } catch {
        /* ignore */
      }
      nav(`/group/${r.data.sessionId}`);
    } catch (e) {
      setError(e?.response?.data?.error?.message || 'Could not create the group.');
    } finally {
      setCreating(false);
    }
  };

  const canGoTo = (i) => i <= 1 || (i >= 2 && (result || loading)) || false;
  const back = () => (st.step > 0 ? set({ step: st.step - 1 }) : nav(-1));

  return (
    <div className="container-wide max-w-5xl pb-16 pt-3 sm:pt-5">
      <Confetti show={finalized} />
      <div ref={artRef} data-ms-paused={artPaused ? 'true' : 'false'} className={`ms-gp-card relative overflow-hidden rounded-[32px] text-forest dark:text-ivory sm:rounded-[44px] ${st.step < 2 ? 'min-h-[250px] sm:min-h-[300px]' : ''}`}>
        <div className="relative z-10 p-5 sm:p-10">
          <button onClick={back} className="ms-tap -ml-1 grid h-11 w-11 place-items-center rounded-full bg-ivory text-forest" aria-label={st.step > 0 ? `Back to ${STEPS[st.step - 1]}` : 'Back'}>
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </button>
          <h1 className="mt-4 max-w-[9ch] text-[2.6rem] leading-[1.02] sm:text-7xl">Plan your group meal</h1>
        </div>
        {st.step < 2 && (
          <div className="pointer-events-none absolute inset-0" aria-hidden>
            <FoodPhoto photo="pizza" eager sizes="300px" className="ms-a-plate ms-cut absolute -right-[14%] -top-[8%] h-auto w-[50%] max-w-[300px] sm:right-[16%] sm:top-[-12%] sm:w-[34%]" />
            <FoodPhoto photo="pav-bhaji" eager sizes="300px" className="ms-a-plate ms-cut absolute -bottom-[12%] -right-[12%] h-auto w-[40%] max-w-[300px] sm:-right-[4%] sm:w-[32%]" />
          </div>
        )}
      </div>

      <Progress step={st.step} onStep={(i) => canGoTo(i) && set({ step: i })} canGoTo={canGoTo} />

      <div key={st.step} className="ms-a-gp-step mt-4 space-y-4">
        {st.step === 0 && <StepGroup st={st} set={set} diets={diets} />}
        {st.step === 1 && <StepFood st={st} set={set} onGenerate={generate} loading={loading} hasLocation={Boolean(location)} onPickLocation={() => setPickerOpen(true)} />}
        {st.step === 2 && (
          <>
            {loading ? (
              <GenerateLoader />
            ) : error ? (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300" role="alert">
                {error}
                <button className="ml-2 font-bold underline" onClick={generate}>Try again</button>
              </div>
            ) : result ? (
              <>
                <Conflicts conflicts={result.conflicts} />
                {!result.plans.length ? (
                  <div className="rounded-2xl bg-white p-5 text-center dark:bg-[#14221B]">
                    <p className="font-bold">No valid meal plan for these settings.</p>
                    <p className="mt-1 text-sm text-ms-slate">MealScout never breaks a diet or the budget to show a result. Adjust the settings above and try again.</p>
                    <div className="mt-3 flex justify-center gap-2">
                      <button className="ms-tap min-h-[44px] rounded-full border border-[#E3DFCF] px-4 text-sm font-bold" onClick={() => set({ step: 0 })}>Edit group & budget</button>
                      <button className="ms-tap min-h-[44px] rounded-full bg-[#1E5B3C] px-4 text-sm font-bold text-white" onClick={() => set({ step: 1 })}>Edit preferences</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <PlanResults result={result} size={st.size} budgetPaise={budgetPaise} members={st.members} onEvaluate={evaluate} onRegenerate={generate} regenerating={loading} onActivePlan={setActivePlan} />
                    <button onClick={() => set({ step: 3 })} disabled={!activePlan?.evaluation?.chosen} className="ms-tap flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-brand text-base font-semibold text-[#191919] disabled:opacity-50">
                      Split & share this plan <ArrowRight className="h-4 w-4" aria-hidden />
                    </button>
                  </>
                )}
                <p className="text-[13px] text-ms-slate dark:text-[#B3B8A9]">{result.disclaimer} {result.stats ? `Evaluated ${result.stats.combinationsEvaluated} combinations from ${result.stats.restaurantsConsidered} restaurants in ${result.tookMs} ms.` : ''}</p>
              </>
            ) : (
              <p className="text-sm text-ms-slate">No plan yet. <button className="font-bold text-leaf underline dark:text-sage" onClick={() => set({ step: 1 })}>Set preferences</button></p>
            )}
          </>
        )}
        {st.step === 3 && activePlan && (
          <>
            <div className="rounded-[28px] bg-ms-paper p-5 sm:p-7">
              <label className="block text-[13px] font-bold text-ms-slate" htmlFor="gp-name">Group name</label>
              <input id="gp-name" className="input mt-1 w-full" maxLength={60} value={st.groupName} onChange={(e) => set({ groupName: e.target.value })} />
              <p className="mt-2 text-sm">
                {activePlan.items.length} dishes · <b>{inr(activePlan.evaluation.chosen.totalPaise)}</b> for {st.size} people
              </p>
            </div>
            <SplitBill plan={activePlan} members={st.members} size={st.size} onSplitChange={setSplit} paid={paid} onTogglePaid={(i) => setPaid((p) => { const n = [...p]; n[i] = !n[i]; return n; })} />
            <ShareMealPlan text={planSummaryText({ groupName: st.groupName, size: st.size, plan: activePlan, members: st.members, amounts: split?.amounts })} />
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                onClick={() => {
                  setFinalized(false);
                  requestAnimationFrame(() => setFinalized(true));
                }}
                disabled={!activePlan.valid || (split && !split.balanced)}
                className="ms-tap flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-[#163D2B] text-[15px] font-bold text-white disabled:opacity-50 dark:bg-[#DCE7D5] dark:text-[#163D2B]"
              >
                {finalized ? <Check className="h-5 w-5" aria-hidden /> : <PartyPopper className="h-5 w-5" aria-hidden />} {finalized ? 'Meal plan finalised' : 'Finalise meal plan'}
              </button>
              <button onClick={createGroup} disabled={creating} className="ms-tap flex min-h-[52px] items-center justify-center gap-2 rounded-full border-2 border-[#1E5B3C] text-[15px] font-bold text-[#1E5B3C] disabled:opacity-60 dark:text-[#BFD4BC]">
                <UserPlus className="h-5 w-5" aria-hidden /> {user ? (creating ? 'Creating group…' : 'Invite friends to vote') : 'Sign in to invite friends'}
              </button>
            </div>
            {finalized && <p className="text-center text-sm font-semibold text-[#1F6B41] dark:text-[#86EFAC]" role="status">Plan finalised. Share it, then place the orders yourself on each platform.</p>}
            {!activePlan.valid && <p className="text-[13px] font-semibold text-red-600">This edited plan breaks a hard constraint. Fix it on the previous step before finalising.</p>}
            {error && <p className="text-[13px] font-semibold text-red-600" role="alert">{error}</p>}
            <p className="text-center text-[13px] text-ms-slate">Have an invite code? <Link to="/group/join" className="font-bold text-[#1E5B3C] underline dark:text-[#BFD4BC]">Join a group</Link></p>
          </>
        )}
      </div>

      {st.step < 2 && (
        <div className="mt-5 flex gap-2">
          {st.step === 0 && (
            <button onClick={() => set({ step: 1 })} className="ms-tap flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-full bg-brand text-base font-semibold text-[#191919]">
              Next: food preferences <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Progress({ step, onStep, canGoTo }) {
  return (
    <nav aria-label="Planner steps" className="mt-4">
      <div className="relative h-1.5 overflow-hidden rounded-full bg-[#E6EDDF] dark:bg-white/10" aria-hidden>
        <div className="ms-vote-bar absolute inset-y-0 left-0 w-full rounded-full bg-forest dark:bg-sage" style={{ transform: `scaleX(${(step + 1) / STEPS.length})` }} />
      </div>
      <ol className="mt-2 grid grid-cols-4 gap-1">
        {STEPS.map((s, i) => {
          const on = i === step;
          const done = i < step;
          return (
            <li key={s}>
              <button onClick={() => onStep(i)} disabled={!canGoTo(i)} aria-current={on ? 'step' : undefined} className="flex w-full flex-col items-center gap-1 text-center disabled:opacity-50">
                <span className={`grid h-7 w-7 place-items-center rounded-full text-[13px] font-bold transition-colors ${on ? 'bg-[#1E5B3C] text-white' : done ? 'bg-[#9DBF9F] text-white' : 'bg-white text-[#1E5B3C] ring-1 ring-[#E3DFCF] dark:bg-white/10 dark:text-[#BFD4BC] dark:ring-white/10'}`}>
                  {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : i + 1}
                </span>
                <span className={`text-[13px] font-bold leading-tight min-[390px]:text-[13px] ${on ? 'text-[#163D2B] dark:text-[#D5E0CE]' : 'text-ms-slate dark:text-[#B3B8A9]'}`}>
                  <span className="sr-only">Step {i + 1}: </span>
                  {s}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Card({ children, className = '', ...p }) {
  return (
    <section className={`rounded-[28px] bg-ms-paper p-5 sm:p-7 ${className}`} {...p}>
      {children}
    </section>
  );
}
function Stepper({ value, onDec, onInc, decDisabled, incDisabled, label, big }) {
  const btn = `ms-tap grid place-items-center rounded-full bg-[#E6EDDF] text-[#1E5B3C] disabled:opacity-35 dark:bg-[#1E5B3C]/25 dark:text-[#D5E0CE] ${big ? 'h-12 w-12' : 'h-10 w-10'}`;
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <button className={btn} onClick={onDec} disabled={decDisabled} aria-label={`Fewer ${label}`}><Minus className={big ? 'h-5 w-5' : 'h-4 w-4'} aria-hidden /></button>
      <span className={`min-w-[2.2ch] text-center font-bold tabular-nums ${big ? 'text-3xl' : 'text-lg'}`} aria-live="polite">{value}</span>
      <button className={btn} onClick={onInc} disabled={incDisabled} aria-label={`More ${label}`}><Plus className={big ? 'h-5 w-5' : 'h-4 w-4'} aria-hidden /></button>
    </div>
  );
}

function StepGroup({ st, set, diets }) {
  const resize = (n) =>
    set((s) => {
      const size = Math.max(2, Math.min(30, n));
      let members = s.members.slice(0, size);
      while (members.length < size) members.push(newMember(members.length));
      return { size, members };
    });
  const bump = (diet, delta) =>
    set((s) => {
      const members = s.members.map((m) => ({ ...m }));
      if (delta > 0) {
        const i = members.map((m) => m.diet).lastIndexOf('none');
        if (i >= 0) members[i].diet = diet;
      } else {
        const i = members.map((m) => m.diet).lastIndexOf(diet);
        if (i >= 0) members[i].diet = 'none';
      }
      return { members };
    });
  const pp = Math.floor((st.budget * 100) / st.size);
  const [draft, setDraft] = useState(String(st.budget));
  useEffect(() => { setDraft(String(st.budget)); }, [st.budget]);
  const commit = (v) => {
    const n = Math.round((Number(v) || 0) / 50) * 50;
    set({ budget: Math.max(100, Math.min(20000, n || 100)) });
  };
  const pct = ((st.budget - 100) / (20000 - 100)) * 100;
  return (
    <>
      <Card aria-labelledby="gp-size-h">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="gp-size-h" className="flex items-center gap-1.5 text-2xl font-bold"><Users className="h-4 w-4 text-leaf dark:text-sage" aria-hidden /> How many people?</h2>
            <p className="text-[13px] text-ms-slate dark:text-[#B3B8A9]">2 to 30 people</p>
          </div>
          <Stepper big label="people" value={st.size} onDec={() => resize(st.size - 1)} onInc={() => resize(st.size + 1)} decDisabled={st.size <= 2} incDisabled={st.size >= 30} />
        </div>
        <div className="mt-3"><PeopleRow members={st.members} /></div>
      </Card>

      <Card aria-labelledby="gp-diet-h">
        <h2 id="gp-diet-h" className="text-2xl font-bold">Dietary needs</h2>
        <p className="text-[13px] text-ms-slate dark:text-[#B3B8A9]">Strict rules: MealScout never serves someone a dish outside their diet.</p>
        <ul className="mt-2 divide-y divide-[#EFF1E6] dark:divide-white/10">
          {DIETS.map(([d, label]) => (
            <li key={d} className="flex items-center justify-between gap-2 py-2">
              <span className="flex items-center gap-2 text-[14px] font-semibold">
                <span className="h-3 w-3 rounded-full" style={{ background: DIET_SWATCH[d] }} aria-hidden /> {label}
              </span>
              {d === 'none' ? (
                <span className="pr-3 text-lg font-bold tabular-nums" aria-label={`${diets.none} with no restriction`}>{diets.none}</span>
              ) : (
                <Stepper label={`${label.toLowerCase()} members`} value={diets[d]} onDec={() => bump(d, -1)} onInc={() => bump(d, 1)} decDisabled={!diets[d]} incDisabled={!diets.none} />
              )}
            </li>
          ))}
        </ul>
        <p className="mt-1 text-[13px] text-ms-slate dark:text-[#B3B8A9]">Total {Object.values(diets).reduce((a, b) => a + b, 0)} of {st.size}. Vegan and Jain diets need dishes verified as such. MealScout’s data has none yet, so it will tell you rather than guess.</p>
      </Card>

      <Card aria-labelledby="gp-budget-h">
        <h2 id="gp-budget-h" className="flex items-center gap-1.5 text-2xl font-bold"><Wallet className="h-4 w-4 text-leaf dark:text-sage" aria-hidden /> Total group budget</h2>
        <div className="mt-3 flex items-center gap-4">
          <BudgetRing pct={pct} tone="violet" label={<AnimatedRupees paise={pp} />} sub="per person" size={108} />
          <div className="min-w-0 flex-1">
            <label htmlFor="gp-budget-in" className="text-[13px] font-semibold text-ms-slate dark:text-[#B3B8A9]">Budget (₹)</label>
            <div className="mt-1 flex items-center rounded-2xl border border-[#E3DFCF] bg-white px-3 focus-within:ring-2 focus-within:ring-[#1E5B3C]/40 dark:border-white/10 dark:bg-white/5">
              <span className="text-lg font-bold text-leaf dark:text-sage">₹</span>
              <input id="gp-budget-in" inputMode="numeric" className="h-11 w-full min-w-0 bg-transparent px-1 text-xl font-bold outline-none" value={draft} onChange={(e) => setDraft(e.target.value.replace(/\D/g, '').slice(0, 5))} onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && commit(e.currentTarget.value)} />
            </div>
            <p className="mt-1 text-[13px] text-ms-slate dark:text-[#B3B8A9]">
              {inr(st.budget * 100)} ÷ {st.size} = <b className="text-[#191919] dark:text-white"><AnimatedRupees paise={pp} /></b> each
            </p>
          </div>
        </div>
        <label htmlFor="gp-budget" className="sr-only">Group budget slider</label>
        <input id="gp-budget" type="range" min={100} max={20000} step={50} value={st.budget} onChange={(e) => set({ budget: Number(e.target.value) })} className="ms-range ms-range-violet mt-3" style={{ '--ms-pct': `${pct}%` }} aria-valuetext={`₹${st.budget}`} />
        <div className="flex justify-between text-[13px] font-semibold text-ms-slate"><span>₹100</span><span>₹20,000</span></div>
        <p className="mt-1 text-[13px] text-ms-slate dark:text-[#B3B8A9]">The budget is a hard limit on the final payable amount, including all fees, taxes and coupons.</p>
      </Card>
    </>
  );
}

function Chip({ on, onClick, children, ...p }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={`ms-chip min-h-[44px] rounded-full border px-3.5 text-[13px] font-semibold ${on ? 'border-[#1E5B3C] bg-[#1E5B3C] text-white' : 'border-[#E3DFCF] bg-white text-[#45433B] hover:border-[#9DBF9F] dark:border-white/10 dark:bg-transparent dark:text-gray-200'}`} {...p}>
      {children}
    </button>
  );
}

function StepFood({ st, set, onGenerate, loading, hasLocation, onPickLocation }) {
  const toggleCard = (id) => set((s) => ({ cards: s.cards.includes(id) ? s.cards.filter((c) => c !== id) : [...s.cards, id] }));
  const [aiRef, aiPaused] = usePauseOffscreen();
  return (
    <>
      <Card aria-labelledby="gp-food-h">
        <h2 id="gp-food-h" className="text-2xl font-bold">What’s the group in the mood for?</h2>
        <p className="text-[13px] text-ms-slate dark:text-[#B3B8A9]">Pick any. Each maps to real dish categories in MealScout.</p>
        <div className="mt-3 grid grid-cols-3 gap-2 min-[390px]:gap-2.5 sm:grid-cols-4">
          {CARDS.map(([id, label, art]) => {
            const on = st.cards.includes(id);
            return (
              <button key={id} onClick={() => toggleCard(id)} aria-pressed={on} className={`ms-chip relative flex flex-col items-center gap-1 rounded-2xl border-2 p-2 pb-2.5 text-center ${on ? 'border-[#1E5B3C] bg-sage dark:bg-white/10' : 'border-transparent bg-ms-ivory dark:bg-white/5'}`}>
                {on && <span className="ms-a-gp-pop absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-[#1E5B3C] text-white"><Check className="h-3 w-3" aria-hidden /></span>}
                <FoodArt name={art} sizes="96px" className="ms-cut-sm h-16 w-16 sm:h-24 sm:w-24" />
                <span className="text-[13px] font-bold leading-tight text-[#191919] dark:text-gray-100">{label}</span>
              </button>
            );
          })}
        </div>
      </Card>

      <Card aria-labelledby="gp-eta-h">
        <h2 id="gp-eta-h" className="text-2xl font-bold">Maximum delivery time</h2>
        <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-labelledby="gp-eta-h">
          {ETAS.map(([v, l]) => <Chip key={l} role="radio" aria-checked={st.maxEta === v} on={st.maxEta === v} onClick={() => set({ maxEta: v })}>{v ? `Within ${l}` : l}</Chip>)}
        </div>
        <p className="mt-2 text-[13px] text-ms-slate dark:text-[#B3B8A9]">Delivery times are MealScout estimates from distance and prep time, not live platform times.</p>
        <h3 className="mt-4 text-[14px] font-bold" id="gp-goal-h">Optimise for</h3>
        <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-labelledby="gp-goal-h">
          {GOALS.map(([v, l]) => <Chip key={v} role="radio" aria-checked={st.optimizeFor === v} on={st.optimizeFor === v} onClick={() => set({ optimizeFor: v })}>{l}</Chip>)}
        </div>
        <div className="mt-4 space-y-2">
          <Toggle checked={st.singlePlatformOnly} onChange={(v) => set({ singlePlatformOnly: v })} label="Single platform only" hint="Simpler: one app, one payment" />
          <Toggle checked={st.includeDrinks} onChange={(v) => set({ includeDrinks: v })} label="Add a drink for everyone" hint="Only if it fits the budget" />
        </div>
      </Card>

      <Card aria-labelledby="gp-ind-h">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="gp-ind-h" className="text-2xl font-bold">Individual preferences</h2>
            <p className="text-[13px] text-ms-slate dark:text-[#B3B8A9]">Optional. Skip it for a quick group plan.</p>
          </div>
          <Toggle compact checked={st.individual} onChange={(v) => set({ individual: v })} label="Set individual preferences" />
        </div>
        {st.individual && (
          <ul className="mt-3 space-y-2">
            {st.members.map((m, i) => <MemberCard key={i} i={i} m={m} set={set} />)}
          </ul>
        )}
      </Card>

      <section ref={aiRef} data-ms-paused={aiPaused ? 'true' : 'false'} className="ms-gp-ai relative overflow-hidden rounded-[32px] p-6 text-ivory sm:p-10" aria-labelledby="gp-ai-h">
        <h2 id="gp-ai-h" className="text-3xl leading-tight sm:text-5xl">Different cravings? One smart solution.</h2>
        <p className="mt-3 text-[#E6EDDF] sm:text-lg">Let MealScout find a meal combination that works for everyone.</p>
        <ul className="mt-5 grid gap-x-6 gap-y-1.5 text-[15px] text-[#E6EDDF] sm:grid-cols-2">
          <li className="flex items-center gap-2"><Check className="h-4 w-4 shrink-0 text-sage" aria-hidden /> {st.size} people, {inr(st.budget * 100)} in all</li>
          <li className="flex items-center gap-2"><Check className="h-4 w-4 shrink-0 text-sage" aria-hidden /> Diets treated as strict rules</li>
          <li className="flex items-center gap-2"><Check className="h-4 w-4 shrink-0 text-sage" aria-hidden /> Full bills from all 5 apps</li>
          <li className="flex items-center gap-2"><Check className="h-4 w-4 shrink-0 text-sage" aria-hidden /> Coupons, fees and delivery time</li>
        </ul>
        {!hasLocation && (
          <button onClick={onPickLocation} className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl bg-white/15 px-3 text-sm font-semibold ring-1 ring-white/30">
            <MapPin className="h-4 w-4" aria-hidden /> Set your delivery location first
          </button>
        )}
        <button onClick={onGenerate} disabled={loading} className="ms-tap mt-4 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-brand text-base font-semibold text-[#191919] disabled:opacity-70">
          <Wand2 className="h-5 w-5" aria-hidden /> {loading ? 'Negotiating…' : 'Generate meal plan'}
        </button>
      </section>
      <p className="flex items-start gap-1.5 text-[13px] text-ms-slate dark:text-[#B3B8A9]"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> Prices, fees and offers are estimates from MealScout’s data; check the app before ordering.</p>
    </>
  );
}

function Toggle({ checked, onChange, label, hint, compact }) {
  return (
    <label className={`flex cursor-pointer items-center justify-between gap-3 ${compact ? '' : 'rounded-2xl bg-[#FAF8F2] px-3 py-2.5 dark:bg-white/5'}`}>
      <span className={compact ? 'sr-only' : ''}>
        <span className="block text-[14px] font-semibold">{label}</span>
        {hint && <span className="block text-[13px] text-ms-slate dark:text-[#B3B8A9]">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="relative h-7 w-12 shrink-0 rounded-full bg-gray-300 transition-colors after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-[#1E5B3C] peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-[#1E5B3C] peer-focus-visible:ring-offset-2 dark:bg-white/20" aria-hidden />
    </label>
  );
}

function MemberCard({ i, m, set }) {
  const [open, setOpen] = useState(i === 0);
  const upd = (patch) => set((s) => ({ members: s.members.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const summary = [m.preferredFood && `wants ${m.preferredFood}`, m.diet !== 'none' && DIETS.find(([d]) => d === m.diet)[1].toLowerCase(), m.spice === 'spicy' && 'likes spicy'].filter(Boolean).join(' · ');
  const id = `gp-m${i}`;
  return (
    <li className="rounded-2xl border border-[#E8EDE0] dark:border-white/10">
      <button className="flex min-h-[52px] w-full items-center gap-3 px-3 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={id}>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-bold text-white" style={{ background: DIET_SWATCH[m.diet] }} aria-hidden>{(m.name || '?').slice(0, 1).toUpperCase()}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-bold">{m.name || `Member ${i + 1}`}</span>
          <span className="block truncate text-[13px] text-ms-slate dark:text-[#B3B8A9]">{summary || 'No specific preference'}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && (
        <div id={id} className="grid gap-2 border-t border-[#EFF1E6] p-3 text-sm sm:grid-cols-2 dark:border-white/10">
          <Field label="Name or nickname"><input className="input w-full" maxLength={40} value={m.name} onChange={(e) => upd({ name: e.target.value })} /></Field>
          <Field label="Diet (strict)">
            <select className="input w-full" value={m.diet} onChange={(e) => upd({ diet: e.target.value })}>
              {DIETS.map(([d, l]) => <option key={d} value={d}>{l}</option>)}
            </select>
          </Field>
          <Field label="Preferred food"><input className="input w-full" maxLength={80} placeholder="e.g. chicken biryani" value={m.preferredFood} onChange={(e) => upd({ preferredFood: e.target.value })} /></Field>
          <Field label="Preferred cuisine"><input className="input w-full" maxLength={40} placeholder="e.g. Italian" value={m.cuisine} onChange={(e) => upd({ cuisine: e.target.value })} /></Field>
          <Field label="Spice preference">
            <select className="input w-full" value={m.spice} onChange={(e) => upd({ spice: e.target.value })}>
              <option value="any">Any</option>
              <option value="mild">Mild</option>
              <option value="medium">Medium</option>
              <option value="spicy">Spicy</option>
            </select>
          </Field>
          <Field label="Max contribution (₹, optional)"><input className="input w-full" inputMode="numeric" value={m.maxContribution} onChange={(e) => upd({ maxContribution: e.target.value.replace(/\D/g, '').slice(0, 6) })} /></Field>
          <Field label="Foods to avoid"><input className="input w-full" maxLength={120} placeholder="e.g. mushroom, egg" value={m.avoid} onChange={(e) => upd({ avoid: e.target.value })} /></Field>
          <Field label="Allergies (optional)"><input className="input w-full" maxLength={120} placeholder="e.g. peanuts, dairy" value={m.allergies} onChange={(e) => upd({ allergies: e.target.value })} /></Field>
          {m.allergies && <p className="text-[13px] text-amber-700 sm:col-span-2 dark:text-amber-300">MealScout excludes dishes whose listed ingredients mention these words, but it has no verified allergen data. Always confirm with the restaurant.</p>}
          <p className="text-[13px] text-ms-slate sm:col-span-2">Changing a diet here also updates the group’s diet counts.</p>
        </div>
      )}
    </li>
  );
}
function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] font-bold text-ms-slate dark:text-[#B3B8A9]">{label}</span>
      {children}
    </label>
  );
}
