// Smart Group Meal Planner: 4 steps (Group Details → Food Preferences → Smart Meal Plan → Split & Share).
// State persists in sessionStorage so moving between steps (or reloading) never loses selections.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Minus, Plus, Users, Wallet, ChevronDown, Sparkles, MapPin, Wand2, Check, UserPlus, PartyPopper, Info } from 'lucide-react';
import { api, locParams } from '../services/api.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import FoodArt from '../components/home/FoodArt.jsx';
import { GroupFeastArt, PeopleRow, BudgetRing, AnimatedRupees, GenerateLoader, Confetti, DIET_SWATCH } from '../components/group/GroupArt.jsx';
import PlanResults, { Conflicts } from '../components/group/PlanResults.jsx';
import SplitBill, { ShareMealPlan, planSummaryText } from '../components/group/SplitBill.jsx';
import { usePauseOffscreen } from '../hooks/useMotion.js';
import { inr } from '../utils/format.js';

const KEY = 'ms_group_planner_v1';
const STEPS = ['Group Details', 'Food Preferences', 'Smart Meal Plan', 'Split & Share'];
export const DIETS = [
  ['veg', 'Vegetarian'],
  ['nonveg', 'Non-vegetarian'],
  ['vegan', 'Vegan'],
  ['jain', 'Jain'],
  ['none', 'No restriction'],
];
export const CARDS = [
  ['pizza_party', 'Pizza Party', 'pizza', '#FFE8A9'],
  ['indian_meals', 'Indian Meals', 'north indian', '#FFE4C7'],
  ['fast_food', 'Fast Food', 'burgers', '#FFDDCE'],
  ['chinese', 'Chinese Food', 'chinese', '#FDE2E4'],
  ['biryani_party', 'Biryani Party', 'biryani', '#FFE4C7'],
  ['south_indian', 'South Indian', 'south indian', '#E4EDCF'],
  ['party_snacks', 'Party Snacks', 'snacks', '#FFF1C9'],
  ['healthy', 'Healthy Options', 'healthy food', '#DCFCE7'],
  ['desserts', 'Desserts', 'desserts', '#FCE7F3'],
  ['mixed', 'Mixed Cuisine', 'thali', '#EDE9FE'],
  ['surprise', 'Surprise Us', 'momos', '#E0F2FE'],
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
  ['satisfaction', 'Max. preference satisfaction'],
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
    <div className="mx-auto max-w-3xl px-4 pb-10 pt-3 sm:px-6">
      <Confetti show={finalized} />
      <div className="flex items-center gap-2">
        <button onClick={back} className="ms-tap grid h-11 w-11 place-items-center rounded-full bg-white shadow-sm ring-1 ring-[#E9E2FB] dark:bg-white/10 dark:ring-white/10" aria-label={st.step > 0 ? `Back to ${STEPS[st.step - 1]}` : 'Back'}>
          <ArrowLeft className="h-5 w-5" aria-hidden />
        </button>
        <div className="min-w-0">
          <p className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[#6D28D9] dark:text-[#C4B5FD]">Smart group planner</p>
          <h1 className="truncate text-[22px] font-extrabold leading-tight tracking-[-0.5px] text-[#19251E] dark:text-white">Plan your group meal</h1>
        </div>
      </div>

      {st.step < 2 && (
        <div ref={artRef} data-ms-paused={artPaused ? 'true' : 'false'} className="ms-gp-card mt-3 flex items-center justify-center rounded-[20px] px-4 py-2">
          <GroupFeastArt className="w-[230px] sm:w-[280px]" title="Friends sharing pizza, biryani, burgers and desserts" />
        </div>
      )}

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
                  <div className="rounded-2xl bg-white p-5 text-center dark:bg-[#161A24]">
                    <p className="font-bold">No valid meal plan for these settings.</p>
                    <p className="mt-1 text-sm text-[#64748B]">MealScout never breaks a diet or the budget to show a result. Adjust the settings above and try again.</p>
                    <div className="mt-3 flex justify-center gap-2">
                      <button className="ms-tap min-h-[44px] rounded-xl border border-[#E9E2FB] px-4 text-sm font-bold" onClick={() => set({ step: 0 })}>Edit group & budget</button>
                      <button className="ms-tap min-h-[44px] rounded-xl bg-[#6D28D9] px-4 text-sm font-bold text-white" onClick={() => set({ step: 1 })}>Edit preferences</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <PlanResults result={result} size={st.size} budgetPaise={budgetPaise} members={st.members} onEvaluate={evaluate} onRegenerate={generate} regenerating={loading} onActivePlan={setActivePlan} />
                    <button onClick={() => set({ step: 3 })} disabled={!activePlan?.evaluation?.chosen} className="ms-tap flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#6D28D9] text-[15px] font-bold text-white shadow-[0_10px_24px_-12px_rgba(109,40,217,0.8)] disabled:opacity-50">
                      Split & share this plan <ArrowRight className="h-4 w-4" aria-hidden />
                    </button>
                  </>
                )}
                <p className="text-[11px] text-[#64748B] dark:text-gray-400">{result.disclaimer} {result.stats ? `Evaluated ${result.stats.combinationsEvaluated} combinations from ${result.stats.restaurantsConsidered} restaurants in ${result.tookMs} ms.` : ''}</p>
              </>
            ) : (
              <p className="text-sm text-[#64748B]">No plan yet. <button className="font-bold text-[#6D28D9] underline" onClick={() => set({ step: 1 })}>Set preferences</button></p>
            )}
          </>
        )}
        {st.step === 3 && activePlan && (
          <>
            <div className="rounded-[20px] border border-[#E9E2FB] bg-white p-4 dark:border-white/10 dark:bg-[#161A24]">
              <label className="block text-xs font-bold text-[#64748B]" htmlFor="gp-name">Group name</label>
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
                className="ms-tap flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-[#183F32] text-[15px] font-bold text-white disabled:opacity-50 dark:bg-[#D9F99D] dark:text-[#163D2B]"
              >
                {finalized ? <Check className="h-5 w-5" aria-hidden /> : <PartyPopper className="h-5 w-5" aria-hidden />} {finalized ? 'Meal plan finalised' : 'Finalise meal plan'}
              </button>
              <button onClick={createGroup} disabled={creating} className="ms-tap flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border-2 border-[#6D28D9] text-[15px] font-bold text-[#6D28D9] disabled:opacity-60 dark:text-[#C4B5FD]">
                <UserPlus className="h-5 w-5" aria-hidden /> {user ? (creating ? 'Creating group…' : 'Invite friends to vote') : 'Sign in to invite friends'}
              </button>
            </div>
            {finalized && <p className="text-center text-sm font-semibold text-[#15803D] dark:text-[#86EFAC]" role="status">Plan finalised. Share it, then place the orders yourself on each platform.</p>}
            {!activePlan.valid && <p className="text-xs font-semibold text-red-600">This edited plan breaks a hard constraint. Fix it on the previous step before finalising.</p>}
            {error && <p className="text-xs font-semibold text-red-600" role="alert">{error}</p>}
            <p className="text-center text-xs text-[#64748B]">Have an invite code? <Link to="/group/join" className="font-bold text-[#6D28D9] underline dark:text-[#C4B5FD]">Join a group</Link></p>
          </>
        )}
      </div>

      {st.step < 2 && (
        <div className="mt-5 flex gap-2">
          {st.step === 0 && (
            <button onClick={() => set({ step: 1 })} className="ms-tap flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#6D28D9] text-[15px] font-bold text-white shadow-[0_10px_24px_-12px_rgba(109,40,217,0.8)]">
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
      <div className="relative h-1.5 overflow-hidden rounded-full bg-[#EDE9FE] dark:bg-white/10" aria-hidden>
        <div className="ms-vote-bar absolute inset-y-0 left-0 w-full rounded-full bg-gradient-to-r from-[#A78BFA] to-[#6D28D9]" style={{ transform: `scaleX(${(step + 1) / STEPS.length})` }} />
      </div>
      <ol className="mt-2 grid grid-cols-4 gap-1">
        {STEPS.map((s, i) => {
          const on = i === step;
          const done = i < step;
          return (
            <li key={s}>
              <button onClick={() => onStep(i)} disabled={!canGoTo(i)} aria-current={on ? 'step' : undefined} className="flex w-full flex-col items-center gap-1 text-center disabled:opacity-50">
                <span className={`grid h-7 w-7 place-items-center rounded-full text-xs font-extrabold transition-colors ${on ? 'bg-[#6D28D9] text-white' : done ? 'bg-[#A78BFA] text-white' : 'bg-white text-[#6D28D9] ring-1 ring-[#E9E2FB] dark:bg-white/10 dark:text-[#C4B5FD] dark:ring-white/10'}`}>
                  {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : i + 1}
                </span>
                <span className={`text-[10.5px] font-bold leading-tight min-[390px]:text-[11px] ${on ? 'text-[#5B21B6] dark:text-[#DDD6FE]' : 'text-[#64748B] dark:text-gray-400'}`}>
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
    <section className={`rounded-[20px] border border-[#EFE7FB] bg-white p-4 shadow-[0_6px_20px_-14px_rgba(109,40,217,0.35)] dark:border-white/10 dark:bg-[#161A24] ${className}`} {...p}>
      {children}
    </section>
  );
}
function Stepper({ value, onDec, onInc, decDisabled, incDisabled, label, big }) {
  const btn = `ms-tap grid place-items-center rounded-full bg-[#EDE9FE] text-[#6D28D9] disabled:opacity-35 dark:bg-[#6D28D9]/25 dark:text-[#DDD6FE] ${big ? 'h-12 w-12' : 'h-10 w-10'}`;
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <button className={btn} onClick={onDec} disabled={decDisabled} aria-label={`Fewer ${label}`}><Minus className={big ? 'h-5 w-5' : 'h-4 w-4'} aria-hidden /></button>
      <span className={`min-w-[2.2ch] text-center font-extrabold tabular-nums ${big ? 'text-3xl' : 'text-lg'}`} aria-live="polite">{value}</span>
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
            <h2 id="gp-size-h" className="flex items-center gap-1.5 text-[16px] font-extrabold"><Users className="h-4 w-4 text-[#6D28D9]" aria-hidden /> How many people?</h2>
            <p className="text-xs text-[#64748B] dark:text-gray-400">2 to 30 people</p>
          </div>
          <Stepper big label="people" value={st.size} onDec={() => resize(st.size - 1)} onInc={() => resize(st.size + 1)} decDisabled={st.size <= 2} incDisabled={st.size >= 30} />
        </div>
        <div className="mt-3"><PeopleRow members={st.members} /></div>
      </Card>

      <Card aria-labelledby="gp-diet-h">
        <h2 id="gp-diet-h" className="text-[16px] font-extrabold">Dietary needs</h2>
        <p className="text-xs text-[#64748B] dark:text-gray-400">Strict rules: MealScout never serves someone a dish outside their diet.</p>
        <ul className="mt-2 divide-y divide-[#F3EEFC] dark:divide-white/10">
          {DIETS.map(([d, label]) => (
            <li key={d} className="flex items-center justify-between gap-2 py-2">
              <span className="flex items-center gap-2 text-[14px] font-semibold">
                <span className="h-3 w-3 rounded-full" style={{ background: DIET_SWATCH[d] }} aria-hidden /> {label}
              </span>
              {d === 'none' ? (
                <span className="pr-3 text-lg font-extrabold tabular-nums" aria-label={`${diets.none} with no restriction`}>{diets.none}</span>
              ) : (
                <Stepper label={`${label.toLowerCase()} members`} value={diets[d]} onDec={() => bump(d, -1)} onInc={() => bump(d, 1)} decDisabled={!diets[d]} incDisabled={!diets.none} />
              )}
            </li>
          ))}
        </ul>
        <p className="mt-1 text-[11.5px] text-[#64748B] dark:text-gray-400">Total {Object.values(diets).reduce((a, b) => a + b, 0)} of {st.size} ✓ · Vegan and Jain diets need dishes verified as such. MealScout’s data has none yet, so it will tell you rather than guess.</p>
      </Card>

      <Card aria-labelledby="gp-budget-h">
        <h2 id="gp-budget-h" className="flex items-center gap-1.5 text-[16px] font-extrabold"><Wallet className="h-4 w-4 text-[#6D28D9]" aria-hidden /> Total group budget</h2>
        <div className="mt-3 flex items-center gap-4">
          <BudgetRing pct={pct} tone="violet" label={<AnimatedRupees paise={pp} />} sub="per person" size={108} />
          <div className="min-w-0 flex-1">
            <label htmlFor="gp-budget-in" className="text-xs font-semibold text-[#64748B] dark:text-gray-400">Budget (₹)</label>
            <div className="mt-1 flex items-center rounded-xl border border-[#E9E2FB] bg-white px-3 focus-within:ring-2 focus-within:ring-[#6D28D9]/40 dark:border-white/10 dark:bg-white/5">
              <span className="text-lg font-extrabold text-[#6D28D9]">₹</span>
              <input id="gp-budget-in" inputMode="numeric" className="h-11 w-full min-w-0 bg-transparent px-1 text-xl font-extrabold outline-none" value={draft} onChange={(e) => setDraft(e.target.value.replace(/\D/g, '').slice(0, 5))} onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && commit(e.currentTarget.value)} />
            </div>
            <p className="mt-1 text-[12px] text-[#64748B] dark:text-gray-400">
              {inr(st.budget * 100)} ÷ {st.size} = <b className="text-[#19251E] dark:text-white"><AnimatedRupees paise={pp} /></b> each
            </p>
          </div>
        </div>
        <label htmlFor="gp-budget" className="sr-only">Group budget slider</label>
        <input id="gp-budget" type="range" min={100} max={20000} step={50} value={st.budget} onChange={(e) => set({ budget: Number(e.target.value) })} className="ms-range ms-range-violet mt-3" style={{ '--ms-pct': `${pct}%` }} aria-valuetext={`₹${st.budget}`} />
        <div className="flex justify-between text-[11px] font-semibold text-[#64748B]"><span>₹100</span><span>₹20,000</span></div>
        <p className="mt-1 text-[11.5px] text-[#64748B] dark:text-gray-400">The budget is a hard limit on the final payable amount, including all fees, taxes and coupons.</p>
      </Card>
    </>
  );
}

function Chip({ on, onClick, children, ...p }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={`ms-chip min-h-[40px] rounded-full border px-3.5 text-[13px] font-semibold ${on ? 'border-[#6D28D9] bg-[#6D28D9] text-white' : 'border-[#E9E2FB] bg-white text-[#334155] hover:border-[#A78BFA] dark:border-white/10 dark:bg-transparent dark:text-gray-200'}`} {...p}>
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
        <h2 id="gp-food-h" className="text-[16px] font-extrabold">What’s the group in the mood for?</h2>
        <p className="text-xs text-[#64748B] dark:text-gray-400">Pick any. Each maps to real dish categories in MealScout.</p>
        <div className="mt-3 grid grid-cols-3 gap-2 min-[390px]:gap-2.5 sm:grid-cols-4">
          {CARDS.map(([id, label, art, bg]) => {
            const on = st.cards.includes(id);
            return (
              <button key={id} onClick={() => toggleCard(id)} aria-pressed={on} className={`ms-chip relative flex flex-col items-center gap-1 rounded-2xl border-2 p-2 pb-2.5 text-center ${on ? 'border-[#6D28D9] shadow-[0_8px_18px_-10px_rgba(109,40,217,0.7)]' : 'border-transparent'}`} style={{ background: `color-mix(in srgb, ${bg} var(--ms-pastel-mix, 100%), transparent)` }}>
                {on && <span className="ms-a-gp-pop absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-[#6D28D9] text-white"><Check className="h-3 w-3" aria-hidden /></span>}
                <FoodArt name={art} className="h-11 w-11" />
                <span className="text-[12px] font-bold leading-tight text-[#19251E] dark:text-gray-100">{label}</span>
              </button>
            );
          })}
        </div>
      </Card>

      <Card aria-labelledby="gp-eta-h">
        <h2 id="gp-eta-h" className="text-[16px] font-extrabold">Maximum delivery time</h2>
        <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-labelledby="gp-eta-h">
          {ETAS.map(([v, l]) => <Chip key={l} role="radio" aria-checked={st.maxEta === v} on={st.maxEta === v} onClick={() => set({ maxEta: v })}>{v ? `Within ${l}` : l}</Chip>)}
        </div>
        <p className="mt-2 text-[11.5px] text-[#64748B] dark:text-gray-400">Delivery times are MealScout estimates from distance and prep time, not live platform times.</p>
        <h3 className="mt-4 text-[14px] font-extrabold" id="gp-goal-h">Optimise for</h3>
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
            <h2 id="gp-ind-h" className="text-[16px] font-extrabold">Individual preferences</h2>
            <p className="text-xs text-[#64748B] dark:text-gray-400">Optional. Skip it for a quick group plan.</p>
          </div>
          <Toggle compact checked={st.individual} onChange={(v) => set({ individual: v })} label="Set individual preferences" />
        </div>
        {st.individual && (
          <ul className="mt-3 space-y-2">
            {st.members.map((m, i) => <MemberCard key={i} i={i} m={m} set={set} />)}
          </ul>
        )}
      </Card>

      <section ref={aiRef} data-ms-paused={aiPaused ? 'true' : 'false'} className="ms-gp-ai relative overflow-hidden rounded-[22px] p-5 text-white shadow-[0_16px_36px_-18px_rgba(76,29,149,0.9)]" aria-labelledby="gp-ai-h">
        <svg viewBox="0 0 120 60" className="pointer-events-none absolute right-2 top-2 h-16 w-32 opacity-90" aria-hidden>
          {[[18, 16, 1, '0s'], [60, 8, 1.4, '.7s'], [96, 22, 0.9, '1.3s'], [80, 46, 0.7, '1.9s']].map(([x, y, s, d]) => (
            <path key={x} className="ms-a-sparkle" style={{ animationDelay: d, transformBox: 'fill-box', transformOrigin: 'center' }} transform={`translate(${x} ${y}) scale(${s})`} d="M0 -7l1.7 5.3L7 0l-5.3 1.7L0 7l-1.7-5.3L-7 0l5.3-1.7z" fill="#FFF" />
          ))}
        </svg>
        <p className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[#DDD6FE]"><Sparkles className="h-3.5 w-3.5" aria-hidden /> AI Group Negotiator</p>
        <h2 id="gp-ai-h" className="mt-1 text-[20px] font-extrabold leading-tight">Different cravings? One smart solution.</h2>
        <p className="mt-1 text-[13px] text-[#EDE9FE]">Let MealScout find a meal combination that works for everyone.</p>
        <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-[12px] text-[#EDE9FE]">
          <li>✓ {st.size} people · {inr(st.budget * 100)}</li>
          <li>✓ Diets as strict rules</li>
          <li>✓ All 5 platforms’ full bills</li>
          <li>✓ Coupons, fees, delivery time</li>
        </ul>
        {!hasLocation && (
          <button onClick={onPickLocation} className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white/15 px-3 text-sm font-semibold ring-1 ring-white/30">
            <MapPin className="h-4 w-4" aria-hidden /> Set your delivery location first
          </button>
        )}
        <button onClick={onGenerate} disabled={loading} className="ms-tap mt-4 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#D9F99D] text-[15px] font-extrabold text-[#163D2B] disabled:opacity-70">
          <Wand2 className="h-5 w-5" aria-hidden /> {loading ? 'Negotiating…' : 'Generate meal plan'}
        </button>
      </section>
      <p className="flex items-start gap-1.5 text-[11px] text-[#64748B] dark:text-gray-400"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> Prices, fees and offers are estimates from MealScout’s data; check the app before ordering.</p>
    </>
  );
}

function Toggle({ checked, onChange, label, hint, compact }) {
  return (
    <label className={`flex cursor-pointer items-center justify-between gap-3 ${compact ? '' : 'rounded-2xl bg-[#FAF7FF] px-3 py-2.5 dark:bg-white/5'}`}>
      <span className={compact ? 'sr-only' : ''}>
        <span className="block text-[14px] font-semibold">{label}</span>
        {hint && <span className="block text-[11.5px] text-[#64748B] dark:text-gray-400">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="relative h-7 w-12 shrink-0 rounded-full bg-gray-300 transition-colors after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-[#6D28D9] peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-[#6D28D9] peer-focus-visible:ring-offset-2 dark:bg-white/20" aria-hidden />
    </label>
  );
}

function MemberCard({ i, m, set }) {
  const [open, setOpen] = useState(i === 0);
  const upd = (patch) => set((s) => ({ members: s.members.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const summary = [m.preferredFood && `wants ${m.preferredFood}`, m.diet !== 'none' && DIETS.find(([d]) => d === m.diet)[1].toLowerCase(), m.spice === 'spicy' && 'likes spicy'].filter(Boolean).join(' · ');
  const id = `gp-m${i}`;
  return (
    <li className="rounded-2xl border border-[#EFE7FB] dark:border-white/10">
      <button className="flex min-h-[52px] w-full items-center gap-3 px-3 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={id}>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-extrabold text-white" style={{ background: DIET_SWATCH[m.diet] }} aria-hidden>{(m.name || '?').slice(0, 1).toUpperCase()}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-bold">{m.name || `Member ${i + 1}`}</span>
          <span className="block truncate text-[11.5px] text-[#64748B] dark:text-gray-400">{summary || 'No specific preference'}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && (
        <div id={id} className="grid gap-2 border-t border-[#F3EEFC] p-3 text-sm sm:grid-cols-2 dark:border-white/10">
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
          {m.allergies && <p className="text-[11.5px] text-amber-700 sm:col-span-2 dark:text-amber-300">MealScout excludes dishes whose listed ingredients mention these words, but it has no verified allergen data. Always confirm with the restaurant.</p>}
          <p className="text-[11px] text-[#64748B] sm:col-span-2">Changing a diet here also updates the group’s diet counts.</p>
        </div>
      )}
    </li>
  );
}
function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11.5px] font-bold text-[#64748B] dark:text-gray-400">{label}</span>
      {children}
    </label>
  );
}
