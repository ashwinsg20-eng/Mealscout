// Shared group meal session: invite, members, my preferences, food voting, AI plan from votes,
// finalise with a split, paid/pending tracking. Server enforces membership and owner-only actions.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Copy, Check, Link2, RefreshCw, Trash2, ThumbsUp, Crown, Wand2, Lock, LogOut, Search, Loader2, Users, Info } from 'lucide-react';
import { api } from '../services/api.js';
import FoodArt from '../components/home/FoodArt.jsx';
import { GroupFeastArt, GenerateLoader, Confetti, DIET_SWATCH } from '../components/group/GroupArt.jsx';
import PlanResults, { Conflicts } from '../components/group/PlanResults.jsx';
import SplitBill, { ShareMealPlan, planSummaryText } from '../components/group/SplitBill.jsx';
import { Spinner, ErrorState } from '../components/ui.jsx';
import { useDebounced } from '../hooks/useApi.js';
import { usePauseOffscreen } from '../hooks/useMotion.js';
import { inr } from '../utils/format.js';
import { DIETS } from './GroupPlanner.jsx';

const ART_WORDS = [
  [/pizza/i, 'pizza'], [/biryani/i, 'biryani'], [/burger/i, 'burgers'], [/momo/i, 'momos'], [/dosa|idli|medu/i, 'south indian'], [/roll/i, 'rolls'],
  [/sandwich|toast/i, 'sandwiches'], [/noodle|fried rice|manchurian|chilli chicken/i, 'chinese'], [/thali/i, 'thali'], [/samosa|vada pav|pav bhaji/i, 'snacks'],
  [/fries/i, 'fast food'], [/salad|bowl/i, 'healthy food'], [/jamun|brownie|cake/i, 'desserts'], [/coffee|chai|soda/i, 'beverages'], [/poha|upma/i, 'breakfast'],
  [/paneer|chicken|dal|naan|chole/i, 'north indian'],
];
const artFor = (name) => ART_WORDS.find(([re]) => re.test(name))?.[1] || 'thali';
const errMsg = (e, d) => e?.response?.data?.error?.message || e?.response?.data?.message || d;
const DIET_LABEL = Object.fromEntries(DIETS);

export default function GroupSession() {
  const { id } = useParams();
  const nav = useNavigate();
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [invite, setInvite] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(`ms_group_invite_${id}`));
    } catch {
      return null;
    }
  });
  const [result, setResult] = useState(null);
  const [planning, setPlanning] = useState(false);
  const [activePlan, setActivePlan] = useState(null);
  const [split, setSplit] = useState(null);
  const [confetti, setConfetti] = useState(false);
  const [busy, setBusy] = useState(false);
  const [artRef, artPaused] = usePauseOffscreen();

  const load = () =>
    api
      .get(`/groups/${id}`)
      .then((r) => (setS(r.data), setError('')))
      .catch((e) => setError(errMsg(e, 'Could not load this group.')));
  useEffect(() => {
    load();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (fn, ok) => {
    setBusy(true);
    setMsg('');
    try {
      const r = await fn();
      if (r?.data?.sessionId) setS(r.data);
      if (ok) setMsg(ok);
      return r;
    } catch (e) {
      setMsg(errMsg(e, 'Something went wrong.'));
    } finally {
      setBusy(false);
    }
  };

  const plan = async () => {
    setPlanning(true);
    setMsg('');
    try {
      const [r] = await Promise.all([api.post(`/groups/${id}/plan`), new Promise((res) => setTimeout(res, 600))]);
      setResult(r.data);
    } catch (e) {
      setMsg(errMsg(e, 'Could not generate a plan.'));
    } finally {
      setPlanning(false);
    }
  };
  const evaluate = async (items) => {
    const q = result.request;
    const loc = s.location?.lat != null ? { lat: s.location.lat, lng: s.location.lng } : s.location?.pin ? { pin: s.location.pin } : { locality: s.location?.locality };
    return (await api.post('/group/evaluate', { location: loc, size: q.size, diets: q.diets, budgetPaise: q.budgetPaise, maxEta: q.maxEta, optimizeFor: q.optimizeFor, singlePlatformOnly: q.singlePlatformOnly, includeDrinks: q.includeDrinks, cards: q.cards, items })).data.plan;
  };
  const finalize = async () => {
    if (!activePlan) return;
    const body = { items: activePlan.items.map((i) => ({ restaurantId: i.restaurantId, dishId: i.dishId, quantity: i.quantity })), split: { method: split?.method || 'equal', ...(split?.method === 'custom' ? { amounts: split.customAmounts } : {}), ...(split?.method === 'item' ? { lines: split.lines } : {}) } };
    const r = await act(() => api.post(`/groups/${id}/finalize`, body), 'Meal plan finalised. Everyone can now see their share.');
    if (r) {
      setResult(null);
      setConfetti(false);
      requestAnimationFrame(() => setConfetti(true));
    }
  };

  if (error)
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <ErrorState message={error} onRetry={load} />
        <p className="mt-3 text-center text-sm"><Link className="font-bold text-[#6D28D9] underline" to="/group-planner">Open the group planner</Link></p>
      </div>
    );
  if (!s) return <Spinner label="Loading group…" />;

  const members = s.members.map((m) => ({ name: m.name }));
  const closed = s.status === 'closed';
  const me = s.members.find((m) => m.self);
  const maxVotes = Math.max(1, ...s.suggestions.map((x) => x.votes));
  const shareText = s.finalPlan
    ? planSummaryText({ groupName: s.name, size: s.size, plan: { items: s.finalPlan.items, evaluation: { chosen: { ...s.finalPlan.chosen, orders: [], orderCount: 1 } } }, members, amounts: s.split?.allocations.map((a) => a.amountPaise), inviteUrl: !closed ? invite?.url : null })
    : null;

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 pb-10 pt-3 sm:px-6">
      <Confetti show={confetti} />
      <div className="flex items-center gap-2">
        <button onClick={() => nav('/group-planner')} className="ms-tap grid h-11 w-11 place-items-center rounded-full bg-white shadow-sm ring-1 ring-[#E9E2FB] dark:bg-white/10 dark:ring-white/10" aria-label="Back to the planner"><ArrowLeft className="h-5 w-5" aria-hidden /></button>
        <div className="min-w-0 flex-1">
          <p className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[#6D28D9] dark:text-[#C4B5FD]">Group session · {s.status}</p>
          <h1 className="truncate text-[22px] font-extrabold leading-tight text-[#19251E] dark:text-white">{s.name}</h1>
        </div>
      </div>

      <div ref={artRef} data-ms-paused={artPaused ? 'true' : 'false'} className="ms-gp-card flex items-center gap-3 rounded-[20px] p-4">
        <div className="min-w-0 flex-1 text-sm">
          <p><b>{s.members.length}</b> of {s.size} joined</p>
          <p>Budget <b>{inr(s.budgetPaise)}</b> · {inr(Math.floor(s.budgetPaise / s.size))} each</p>
          <p className="text-xs text-[#4B3B63] dark:text-[#E9E2FB]">{s.location?.label || s.location?.locality}</p>
        </div>
        <GroupFeastArt className="w-[120px]" />
      </div>

      {msg && <p className="rounded-xl bg-[#EDE9FE] px-3 py-2 text-sm font-semibold text-[#5B21B6] dark:bg-[#6D28D9]/20 dark:text-[#DDD6FE]" role="status">{msg}</p>}

      {s.isOwner && !closed && <InviteBox invite={invite} onRotate={async () => { const r = await act(() => api.post(`/groups/${id}/invite`), 'New invite created. Old links and codes no longer work.'); if (r?.data?.invite) { setInvite(r.data.invite); try { sessionStorage.setItem(`ms_group_invite_${id}`, JSON.stringify(r.data.invite)); } catch { /* ignore */ } } }} busy={busy} />}

      {/* Members */}
      <section className="rounded-[20px] border border-[#EFE7FB] bg-white p-4 dark:border-white/10 dark:bg-[#161A24]" aria-labelledby="gs-mem-h">
        <h2 id="gs-mem-h" className="flex items-center gap-1.5 text-[16px] font-extrabold"><Users className="h-4 w-4 text-[#6D28D9]" aria-hidden /> Members</h2>
        <ul className="mt-2 divide-y divide-[#F3EEFC] dark:divide-white/10">
          {s.members.map((m) => (
            <li key={m.memberId} className="flex items-center gap-3 py-2">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-extrabold text-white" style={{ background: DIET_SWATCH[m.diet] }} aria-hidden>{m.name.slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1 truncate text-[14px] font-bold">{m.name}{m.role === 'owner' && <Crown className="h-3.5 w-3.5 text-amber-500" aria-label="Creator" />}{m.self && <span className="text-xs font-semibold text-[#64748B]">(you)</span>}</p>
                <p className="truncate text-[11.5px] text-[#64748B] dark:text-gray-400">{DIET_LABEL[m.diet]}{m.preferredFood ? ` · wants ${m.preferredFood}` : ''}{m.spice === 'spicy' ? ' · likes spicy' : ''}{m.hasAllergies ? ' · has allergy info (private)' : ''}</p>
              </div>
              {s.isOwner && !m.self && !closed && (
                <button className="ms-tap grid h-10 w-10 place-items-center rounded-full text-red-600" aria-label={`Remove ${m.name}`} onClick={() => window.confirm(`Remove ${m.name} from the group?`) && act(() => api.delete(`/groups/${id}/members/${m.memberId}`), `${m.name} removed.`)}>
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {me && !closed && <MyPrefs me={me} onSave={(body) => act(() => api.patch(`/groups/${id}/me`, body), 'Your preferences are saved.')} busy={busy} />}
      {s.isOwner && !closed && <OwnerSettings s={s} onSave={(body) => act(() => api.patch(`/groups/${id}`, body), 'Group settings updated.')} busy={busy} />}

      {/* Voting */}
      <section className="rounded-[20px] border border-[#EFE7FB] bg-white p-4 dark:border-white/10 dark:bg-[#161A24]" aria-labelledby="gs-vote-h">
        <h2 id="gs-vote-h" className="text-[16px] font-extrabold">Food voting</h2>
        <p className="text-xs text-[#64748B] dark:text-gray-400">
          Suggest dishes and vote for up to {s.votingRules.maxVotesPerMember} ({s.votingRules.myVotes} used). Votes guide the AI Group Negotiator but never override a diet or the budget.
        </p>
        {s.status === 'open' && <SuggestBox onPick={(dishId) => act(() => api.post(`/groups/${id}/suggestions`, { dishId }), 'Suggestion added.')} busy={busy} />}
        <ul className="mt-3 space-y-2">
          {s.suggestions.map((x, k) => {
            const top = k === 0 && x.votes > 0;
            return (
              <li key={x.suggestionId} className={`ms-a-gp-in rounded-2xl border p-3 ${top ? 'border-[#6D28D9] bg-[#FAF7FF] dark:bg-[#6D28D9]/10' : 'border-[#F1E7DC] dark:border-white/10'}`}>
                <div className="flex items-center gap-3">
                  <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#FFF4E8] dark:bg-white/5" aria-hidden><FoodArt name={artFor(x.name)} className="h-9 w-9" /></div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-bold">{x.name}{top && <span className="ml-1.5 rounded-full bg-[#6D28D9] px-2 py-0.5 text-[10px] font-bold text-white">Most popular</span>}</p>
                    <p className="text-[11.5px] text-[#64748B] dark:text-gray-400">by {x.by} · {x.votes} vote{x.votes === 1 ? '' : 's'}</p>
                  </div>
                  <button disabled={busy || s.status !== 'open'} onClick={() => act(() => api.post(`/groups/${id}/suggestions/${x.suggestionId}/vote`))} aria-pressed={x.votedByMe} className={`ms-tap inline-flex min-h-[40px] items-center gap-1 rounded-xl px-3 text-xs font-bold disabled:opacity-50 ${x.votedByMe ? 'bg-[#6D28D9] text-white' : 'border border-[#E9E2FB] text-[#6D28D9] dark:border-white/10 dark:text-[#C4B5FD]'}`}>
                    <ThumbsUp className="h-3.5 w-3.5" aria-hidden /> {x.votedByMe ? 'Voted' : 'Vote'}
                  </button>
                  {(s.isOwner || x.mine) && s.status === 'open' && (
                    <button className="ms-tap grid h-10 w-10 place-items-center text-[#94A3B8]" aria-label={`Remove suggestion ${x.name}`} onClick={() => act(() => api.delete(`/groups/${id}/suggestions/${x.suggestionId}`))}><Trash2 className="h-4 w-4" aria-hidden /></button>
                  )}
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#EDE9FE] dark:bg-white/10" aria-hidden>
                  <div className="ms-vote-bar h-full w-full rounded-full bg-gradient-to-r from-[#A78BFA] to-[#6D28D9]" style={{ transform: `scaleX(${x.votes / maxVotes})` }} />
                </div>
              </li>
            );
          })}
          {!s.suggestions.length && <li className="text-sm text-[#64748B]">No suggestions yet. Add the first dish!</li>}
        </ul>
      </section>

      {/* Final plan */}
      {s.finalPlan && s.split && (
        <section className="space-y-3 rounded-[20px] border-2 border-[#16A34A] bg-white p-4 dark:bg-[#161A24]" aria-labelledby="gs-final-h">
          <h2 id="gs-final-h" className="text-[16px] font-extrabold text-[#15803D] dark:text-[#86EFAC]">Finalised meal plan {s.status === 'open' && <span className="text-xs font-semibold text-amber-600">(settings changed since, so regenerate to update)</span>}</h2>
          <ul className="text-sm">{s.finalPlan.items.map((i) => <li key={i.restaurantId + i.dishId}>{i.quantity} × {i.name} <span className="text-[#64748B]">· {i.restaurantName}</span></li>)}</ul>
          <p className="text-sm">Total <b>{inr(s.finalPlan.chosen.totalPaise)}</b> · {s.split.method} split · priced {new Date(s.finalPlan.pricedAt).toLocaleString('en-IN')}</p>
          <SplitBill plan={{ evaluation: { chosen: s.finalPlan.chosen } }} members={members} size={members.length} readOnlyAllocations={s.split.allocations.map((a) => ({ ...a, locked: !(s.isOwner || a.memberId === s.me.memberId) }))} onTogglePaid={closed ? undefined : (_, a) => (s.isOwner || a.memberId === s.me.memberId) && act(() => api.patch(`/groups/${id}/split/${a.memberId}`, { paid: !a.paid }))} />
          <ShareMealPlan text={shareText} />
        </section>
      )}

      {/* Plan generation */}
      {!closed && (
        <section className="space-y-3" aria-label="Generate group plan">
          <button onClick={plan} disabled={planning} className="ms-gp-ai ms-tap flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-extrabold text-white disabled:opacity-70">
            <Wand2 className="h-5 w-5" aria-hidden /> {planning ? 'Negotiating…' : result ? 'Regenerate with latest votes' : 'Generate plan from everyone’s preferences & votes'}
          </button>
          {planning && <GenerateLoader />}
          {result && !planning && (
            <>
              <Conflicts conflicts={result.conflicts} />
              {result.plans.length > 0 && (
                <>
                  <PlanResults result={result} size={result.request.size} budgetPaise={result.request.budgetPaise} members={members} onEvaluate={evaluate} onRegenerate={plan} regenerating={planning} onActivePlan={setActivePlan} />
                  {s.isOwner ? (
                    <div className="space-y-3 rounded-[20px] border border-[#EFE7FB] bg-white p-4 dark:border-white/10 dark:bg-[#161A24]">
                      {activePlan?.evaluation?.chosen && <SplitBill plan={activePlan} members={members} size={members.length} onSplitChange={setSplit} />}
                      {s.members.length < s.size && <p className="text-xs text-amber-700 dark:text-amber-300">Only {s.members.length} of {s.size} people have joined, so the bill is split among them.</p>}
                      <button onClick={finalize} disabled={busy || !activePlan?.valid || (split && !split.balanced)} className="ms-tap flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#183F32] text-[15px] font-bold text-white disabled:opacity-50 dark:bg-[#D9F99D] dark:text-[#163D2B]">
                        {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Check className="h-5 w-5" aria-hidden />} Finalise for the group
                      </button>
                      <p className="text-[11px] text-[#64748B]">The server re-prices the plan before saving it. Prices from your screen are never trusted.</p>
                    </div>
                  ) : (
                    <p className="flex items-center gap-1.5 text-xs text-[#64748B]"><Lock className="h-3.5 w-3.5" aria-hidden /> Only the group creator can finalise the plan.</p>
                  )}
                </>
              )}
              <p className="text-[11px] text-[#64748B] dark:text-gray-400">{result.disclaimer}</p>
            </>
          )}
        </section>
      )}

      <div className="flex flex-wrap gap-2 pt-2">
        {s.isOwner && !closed && (
          <button className="ms-tap inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-200 px-4 text-sm font-bold text-red-700 dark:border-red-500/30 dark:text-red-300" onClick={() => window.confirm('Close this group? Members can still view it but nothing can change.') && act(() => api.post(`/groups/${id}/close`), 'Group closed.')}>
            <Lock className="h-4 w-4" aria-hidden /> Close group
          </button>
        )}
        {!s.isOwner && (
          <button className="ms-tap inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E9E2FB] px-4 text-sm font-bold" onClick={() => window.confirm('Leave this group?') && api.post(`/groups/${id}/leave`).then(() => nav('/group-planner'))}>
            <LogOut className="h-4 w-4" aria-hidden /> Leave group
          </button>
        )}
      </div>
      <p className="flex items-start gap-1.5 text-[11px] text-[#64748B] dark:text-gray-400"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> Only members can open this page. Other members’ allergies and contribution limits stay private.</p>
    </div>
  );
}

function InviteBox({ invite, onRotate, busy }) {
  const [copied, setCopied] = useState('');
  const copy = async (text, what) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(''), 1600);
    } catch {
      /* ignore */
    }
  };
  return (
    <section className="rounded-[20px] border border-[#EFE7FB] bg-white p-4 dark:border-white/10 dark:bg-[#161A24]" aria-labelledby="gs-inv-h">
      <h2 id="gs-inv-h" className="flex items-center gap-1.5 text-[16px] font-extrabold"><Link2 className="h-4 w-4 text-[#6D28D9]" aria-hidden /> Invite friends</h2>
      {invite ? (
        <>
          <div className="mt-2 flex items-center gap-2">
            <input readOnly className="input min-w-0 flex-1 text-xs" value={invite.url} aria-label="Invite link" onFocus={(e) => e.target.select()} />
            <button className="ms-tap inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-[#6D28D9] px-3 text-sm font-bold text-white" onClick={() => copy(invite.url, 'link')}>{copied === 'link' ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} Copy</button>
          </div>
          <p className="mt-2 text-sm">
            Or share the join code <button className="ml-1 rounded-lg bg-[#EDE9FE] px-2 py-1 font-mono text-[15px] font-extrabold tracking-[0.18em] text-[#5B21B6] dark:bg-[#6D28D9]/25 dark:text-[#DDD6FE]" onClick={() => copy(invite.code, 'code')} aria-label={`Copy join code ${invite.code}`}>{invite.code}</button>
            {copied === 'code' && <span className="ml-2 text-xs text-[#15803D]">copied</span>}
          </p>
          <a className="ms-tap mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#15803D] px-4 text-sm font-bold text-white" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Join my MealScout group meal: ${invite.url} (code ${invite.code})`)}`}>Send on WhatsApp</a>
        </>
      ) : (
        <p className="mt-1 text-sm text-[#64748B]">Links are shown once for security. Create a new one to share it again.</p>
      )}
      <button disabled={busy} onClick={onRotate} className="ms-tap mt-2 inline-flex min-h-[40px] items-center gap-1.5 text-xs font-bold text-[#6D28D9] disabled:opacity-50 dark:text-[#C4B5FD]"><RefreshCw className="h-3.5 w-3.5" aria-hidden /> {invite ? 'Reset link & code' : 'Create a new invite link'}</button>
      <p className="text-[11px] text-[#64748B]">Joining needs a MealScout account. Links use random, unguessable tokens. Resetting turns off the old ones.</p>
    </section>
  );
}

function MyPrefs({ me, onSave, busy }) {
  const [f, setF] = useState({ name: me.name, diet: me.diet, preferredFood: me.preferredFood || '', cuisine: me.cuisine || '', spice: me.spice || 'any', avoid: me.avoid || '', allergies: me.allergies || '', maxContribution: me.maxContributionPaise != null ? String(me.maxContributionPaise / 100) : '' });
  const upd = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <details className="rounded-[20px] border border-[#EFE7FB] bg-white p-4 dark:border-white/10 dark:bg-[#161A24]">
      <summary className="cursor-pointer text-[16px] font-extrabold">My preferences</summary>
      <form
        className="mt-3 grid gap-2 text-sm sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ name: f.name.trim().slice(0, 40) || me.name, diet: f.diet, preferredFood: f.preferredFood, cuisine: f.cuisine, spice: f.spice, avoid: f.avoid, allergies: f.allergies, maxContributionPaise: f.maxContribution ? Math.round(Number(f.maxContribution) * 100) : null });
        }}
      >
        <L label="Name"><input className="input w-full" maxLength={40} value={f.name} onChange={upd('name')} /></L>
        <L label="Diet (strict)"><select className="input w-full" value={f.diet} onChange={upd('diet')}>{DIETS.map(([d, l]) => <option key={d} value={d}>{l}</option>)}</select></L>
        <L label="Preferred food"><input className="input w-full" maxLength={80} value={f.preferredFood} onChange={upd('preferredFood')} placeholder="e.g. paneer pizza" /></L>
        <L label="Preferred cuisine"><input className="input w-full" maxLength={40} value={f.cuisine} onChange={upd('cuisine')} /></L>
        <L label="Spice"><select className="input w-full" value={f.spice} onChange={upd('spice')}><option value="any">Any</option><option value="mild">Mild</option><option value="medium">Medium</option><option value="spicy">Spicy</option></select></L>
        <L label="Max contribution (₹, private)"><input className="input w-full" inputMode="numeric" value={f.maxContribution} onChange={(e) => setF((x) => ({ ...x, maxContribution: e.target.value.replace(/\D/g, '').slice(0, 6) }))} /></L>
        <L label="Foods to avoid"><input className="input w-full" maxLength={120} value={f.avoid} onChange={upd('avoid')} /></L>
        <L label="Allergies (private)"><input className="input w-full" maxLength={120} value={f.allergies} onChange={upd('allergies')} /></L>
        <button disabled={busy} className="ms-tap min-h-[44px] rounded-xl bg-[#6D28D9] px-4 font-bold text-white disabled:opacity-60 sm:col-span-2">Save my preferences</button>
      </form>
    </details>
  );
}

function OwnerSettings({ s, onSave, busy }) {
  const [budget, setBudget] = useState(String(s.budgetPaise / 100));
  const [size, setSize] = useState(s.size);
  const diets = s.prefs.diets;
  return (
    <details className="rounded-[20px] border border-[#EFE7FB] bg-white p-4 dark:border-white/10 dark:bg-[#161A24]">
      <summary className="cursor-pointer text-[16px] font-extrabold">Group settings (creator)</summary>
      <form
        className="mt-3 grid gap-2 text-sm sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const n = Math.max(s.members.length, Math.min(30, Number(size) || s.size));
          const fixed = { ...diets, none: Math.max(0, n - (diets.veg + diets.nonveg + diets.vegan + diets.jain)) };
          onSave({ budgetPaise: Math.max(10000, Math.min(2000000, Math.round(Number(budget) * 100) || s.budgetPaise)), size: n, prefs: { diets: fixed } });
        }}
      >
        <L label="Total budget (₹)"><input className="input w-full" inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value.replace(/\D/g, '').slice(0, 5))} /></L>
        <L label={`Group size (min ${s.members.length})`}><input className="input w-full" type="number" min={Math.max(2, s.members.length)} max={30} value={size} onChange={(e) => setSize(e.target.value)} /></L>
        <p className="text-[11.5px] text-[#64748B] sm:col-span-2">Diets: {DIETS.filter(([d]) => diets[d]).map(([d, l]) => `${diets[d]} ${l.toLowerCase()}`).join(', ')}. Joined members’ own diets are always respected.</p>
        <button disabled={busy} className="ms-tap min-h-[44px] rounded-xl border-2 border-[#6D28D9] px-4 font-bold text-[#6D28D9] disabled:opacity-60 sm:col-span-2 dark:text-[#C4B5FD]">Save settings</button>
      </form>
    </details>
  );
}
const L = ({ label, children }) => (
  <label className="block">
    <span className="mb-1 block text-[11.5px] font-bold text-[#64748B] dark:text-gray-400">{label}</span>
    {children}
  </label>
);

function SuggestBox({ onPick, busy }) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 200);
  const [opts, setOpts] = useState([]);
  useEffect(() => {
    if (dq.trim().length < 2) return setOpts([]);
    let alive = true;
    api.get('/foods/suggestions', { params: { q: dq } }).then((r) => alive && setOpts(r.data.suggestions.filter((x) => x.type === 'dish' && x.dishId).slice(0, 6))).catch(() => alive && setOpts([]));
    return () => {
      alive = false;
    };
  }, [dq]);
  return (
    <div className="relative mt-3">
      <label className="flex items-center gap-2 rounded-xl border border-[#E9E2FB] bg-white px-3 dark:border-white/10 dark:bg-white/5">
        <Search className="h-4 w-4 text-[#94A3B8]" aria-hidden />
        <span className="sr-only">Suggest a dish</span>
        <input className="h-11 w-full bg-transparent text-sm outline-none" placeholder="Suggest a dish, e.g. paneer pizza" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {opts.length > 0 && (
        <ul className="card absolute z-20 mt-1 w-full py-1" role="listbox">
          {opts.map((o) => (
            <li key={o.dishId}>
              <button type="button" disabled={busy} className="flex min-h-[44px] w-full items-center px-4 text-left text-sm hover:bg-[#FAF7FF] dark:hover:bg-white/5" onClick={() => (onPick(o.dishId), setQ(''), setOpts([]))}>{o.label}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** /group/join?t=TOKEN (invite link) or a manual join code. */
export function GroupJoin() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const token = sp.get('t');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const tried = useRef(false);
  const join = async (body) => {
    setBusy(true);
    setErr('');
    try {
      const r = await api.post('/groups/join', body);
      nav(`/group/${r.data.sessionId}`, { replace: true });
    } catch (e) {
      setErr(errMsg(e, 'Could not join this group.'));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (token && !tried.current) {
      tried.current = true;
      join({ token });
    }
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-6">
      <div className="ms-gp-card flex flex-col items-center rounded-[20px] p-5 text-center">
        <GroupFeastArt className="w-[200px]" />
        <h1 className="mt-2 text-[22px] font-extrabold">Join a group meal</h1>
        <p className="text-sm text-[#4B3B63] dark:text-[#E9E2FB]">Add your preferences, vote on dishes and see your share.</p>
      </div>
      {token && busy && <Spinner label="Joining…" />}
      <form className="space-y-2 rounded-[20px] border border-[#EFE7FB] bg-white p-4 dark:border-white/10 dark:bg-[#161A24]" onSubmit={(e) => (e.preventDefault(), code.trim() && join({ code: code.trim() }))}>
        <label htmlFor="gj-code" className="block text-sm font-bold">Join code</label>
        <input id="gj-code" className="input w-full font-mono text-lg uppercase tracking-[0.2em]" maxLength={12} autoCapitalize="characters" value={code} onChange={(e) => setCode(e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase())} placeholder="ABCD2345" />
        <button disabled={busy || code.length < 6} className="ms-tap min-h-[48px] w-full rounded-xl bg-[#6D28D9] font-bold text-white disabled:opacity-50">{busy ? 'Joining…' : 'Join group'}</button>
        {err && <p className="text-sm font-semibold text-red-600" role="alert">{err}</p>}
      </form>
    </div>
  );
}
