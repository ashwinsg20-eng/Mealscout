import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Loader2 } from 'lucide-react';
import { FoodPhoto } from './FoodArt.jsx';
import { api, locParams, isServerDown, errMsg } from '../../services/api.js';

const BUDGET_MIN = 50;
const BUDGET_MAX = 1000;
const BUDGET_START = 250;
const budgetFraction = (v) => (v - BUDGET_MIN) / (BUDGET_MAX - BUDGET_MIN);
const budgetLabel = (v) => `₹${v.toLocaleString('en-IN')}`;

// Slider performance: while dragging, the value, the lime fill (--ms-p) and the ₹ readout are
// written straight to the DOM from the native input event: no React render per move, so the
// thumb tracks the pointer every frame. React state (`budget`) is committed once, on release
// (or 350 ms after the last key press), and only that commit triggers the meal-count request.
export default function BudgetFinder({ location, onNeedLocation }) {
  const [budget, setBudget] = useState(BUDGET_START); // committed value
  const live = useRef(BUDGET_START);
  const inputRef = useRef(null);
  const outRef = useRef(null);
  const nav = useNavigate();
  const [count, setCount] = useState({ state: 'idle' });
  const [attempt, setAttempt] = useState(0); // bump to re-run the meal-count check (Retry / server back up)
  useEffect(() => {
    const again = () => setAttempt((a) => a + 1);
    window.addEventListener('ms:server-up', again);
    return () => window.removeEventListener('ms:server-up', again);
  }, []);

  useEffect(() => {
    const el = inputRef.current;
    let keyTimer = 0;
    let viaKeys = false;
    const paint = () => {
      const v = Number(el.value);
      live.current = v;
      el.style.setProperty('--ms-p', String(budgetFraction(v)));
      el.setAttribute('aria-valuetext', `${budgetLabel(v)} final bill`);
      if (outRef.current) outRef.current.textContent = budgetLabel(v);
    };
    const commit = () => {
      clearTimeout(keyTimer);
      setBudget(live.current); // no-op render if unchanged
    };
    const endDrag = () => {
      el.classList.remove('is-dragging');
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      commit();
    };
    const onDown = () => {
      viaKeys = false;
      el.classList.add('is-dragging');
      window.addEventListener('pointerup', endDrag);
      window.addEventListener('pointercancel', endDrag);
    };
    const onKey = () => {
      viaKeys = true;
    };
    // 'change' = the browser's commit (pointer release, or each key press): keys are debounced
    const onChange = () => {
      if (!viaKeys) return commit();
      clearTimeout(keyTimer);
      keyTimer = setTimeout(commit, 350);
    };
    paint();
    el.addEventListener('input', paint);
    el.addEventListener('change', onChange);
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(keyTimer);
      el.removeEventListener('input', paint);
      el.removeEventListener('change', onChange);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, []);

  // Live count of meals whose FINAL payable bill (fees, taxes, best eligible coupon) fits the budget.
  useEffect(() => {
    if (!location) {
      setCount({ state: 'idle' });
      return undefined;
    }
    let alive = true;
    setCount((c) => ({ ...c, state: 'loading' }));
    api
      .get('/deals', { params: { ...locParams(location), budget, limit: 60 } })
      .then((r) => alive && setCount({ state: 'ok', n: r.data.deals.length }))
      .catch((e) => alive && setCount({ state: 'error', down: isServerDown(e), msg: errMsg(e, 'Could not check meals right now') }));
    return () => {
      alive = false;
    };
  }, [budget, location, attempt]);

  const status =
    !location ? 'Set a delivery location to check meals near you.'
    : count.state === 'loading' ? `Checking meals near ${location.label}…`
    : count.state === 'error' ? (count.down ? 'MealScout server is not running. Start the backend; this re-checks automatically.' : `${count.msg.replace(/[.!?]*$/, '')}.`)
    : count.state === 'ok' ? (count.n ? `${count.n >= 60 ? '60+' : count.n} meal${count.n === 1 ? '' : 's'} near ${location.label} fit, after fees & coupons` : `No meals fit ₹${budget} near ${location.label} yet. Try a higher budget.`)
    : '';

  const go = () => {
    if (!location) return onNeedLocation();
    const v = live.current; // the value on screen, even if not yet committed
    setBudget(v);
    nav(`/deals?budget=${v}`);
  };

  return (
    <section aria-labelledby="budget-h" className="relative overflow-hidden rounded-[32px] bg-forest text-ivory sm:rounded-[44px]">
      <div className="grid lg:grid-cols-[1.15fr_1fr]">
        <div className="relative z-10 p-6 sm:p-12 lg:py-16 lg:pl-16 lg:pr-4">
          <h2 id="budget-h" className="text-[2.1rem] leading-[1.05] sm:text-5xl lg:text-6xl">What’s your budget tonight?</h2>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-ivory/80 sm:text-base">Set the most you want to pay. MealScout counts delivery, fees and tax, so the number you pick is the number at checkout.</p>
          <div className="mt-8 flex items-end justify-between gap-3 sm:mt-10">
            <label htmlFor="ms-budget" className="pb-1.5 text-sm text-ivory/80">Total, with everything</label>
            {/* fixed width (fits ₹1,000) + tabular digits: no layout shift as the amount changes */}
            <output ref={outRef} htmlFor="ms-budget" className="inline-block min-w-[6ch] text-right text-5xl font-semibold leading-none tracking-tight tabular-nums sm:text-6xl">
              {budgetLabel(BUDGET_START)}
            </output>
          </div>
          <input
            ref={inputRef}
            id="ms-budget"
            type="range"
            min={BUDGET_MIN}
            max={BUDGET_MAX}
            step={1}
            defaultValue={BUDGET_START}
            className="ms-range ms-range-budget mt-4"
            style={{ '--ms-p': budgetFraction(BUDGET_START) }}
            aria-valuetext={`${budgetLabel(BUDGET_START)} final bill`}
          />
          <div className="flex justify-between text-xs font-medium text-ivory/70" aria-hidden>
            <span>₹{BUDGET_MIN}</span>
            <span>₹1,000</span>
          </div>
          <p className="mt-4 flex min-h-[40px] items-center gap-2 text-sm text-ivory/90 sm:min-h-[24px]" aria-live="polite">
            {count.state === 'loading' && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden />}
            <span>{status}</span>
            {count.state === 'error' && (
              <button type="button" onClick={() => setAttempt((a) => a + 1)} className="ms-tap min-h-[40px] font-semibold text-sage underline underline-offset-4">
                Retry
              </button>
            )}
          </p>
          <button onClick={go} className="btn mt-3 min-h-[54px] w-full bg-brand px-8 text-base text-[#191919] hover:bg-[#FF7A3D] sm:w-auto">
            Find meals for me <ArrowRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="relative -mb-[30%] -mt-2 h-[78vw] max-h-[460px] sm:-mb-28 lg:m-0 lg:h-auto lg:max-h-none" aria-hidden>
          <div className="absolute left-1/2 top-0 w-[88%] max-w-[480px] -translate-x-1/2 lg:left-auto lg:right-[-9%] lg:top-1/2 lg:w-[104%] lg:max-w-[640px] lg:-translate-y-1/2 lg:translate-x-0">
            <div className="ms-roll" style={{ '--from': '90px', '--turn': '40deg' }}>
              <FoodPhoto photo="thali" sizes="(min-width:1024px) 640px, 88vw" className="ms-cut h-auto w-full" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
