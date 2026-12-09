import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { ShoppingBasket, ArrowRight, PencilLine, ShieldCheck, RotateCcw, ChevronDown, MapPin } from 'lucide-react';
import { api, errMsg, locParams, ensureCsrf } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { usePauseOffscreen } from '../hooks/useMotion.js';
import BillArt from '../components/bill/BillArt.jsx';
import UploadPanel from '../components/bill/UploadPanel.jsx';
import ScanProgress from '../components/bill/ScanProgress.jsx';
import BillReview from '../components/bill/BillReview.jsx';
import BillAnalysis from '../components/bill/BillAnalysis.jsx';
import RecentScans from '../components/bill/RecentScans.jsx';
import { emptyForm, formFromParse, formFromScan, guestScans, scanSummary } from '../utils/bill.js';

const CHARGE_NAMES = { deliveryPaise: 'delivery', platformFeePaise: 'platform fee', packagingPaise: 'packaging', taxPaise: 'taxes', otherPaise: 'other charges', discountPaise: 'discount' };
const isCancel = (e) => axios.isCancel(e) || e?.name === 'CanceledError' || e?.code === 'ERR_CANCELED';

/**
 * Smart Bill Scanner (/cart): upload a food-delivery bill → local OCR → editable review → user confirms →
 * whole-basket comparison across five platforms with the existing bill engine. The original smart cart lives at /cart/items.
 */
export default function BillScanner() {
  const { user } = useAuth();
  const { count } = useCart();
  const { location, setPickerOpen } = useLocationCtx();
  const [phase, setPhase] = useState('start'); // start | scanning | review | comparing | result
  const [stages, setStages] = useState([]);
  const [startedAt, setStartedAt] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [meta, setMeta] = useState(null);
  const [result, setResult] = useState(null);
  const [bill, setBill] = useState(null);
  const [saveState, setSaveState] = useState(null);
  const [scans, setScans] = useState([]);
  const [scansLoading, setScansLoading] = useState(true);
  const ctrl = useRef(null);
  const lastBlob = useRef(null);
  const lastBill = useRef(null);
  const topRef = useRef(null);
  const [heroRef, paused] = usePauseOffscreen();

  useEffect(() => () => ctrl.current?.abort(), []);

  const loadScans = useCallback(async () => {
    setScansLoading(true);
    try {
      if (user) setScans((await api.get('/bills/history')).data.scans);
      else setScans(guestScans.list());
    } catch {
      setScans([]);
    } finally {
      setScansLoading(false);
    }
  }, [user]);
  useEffect(() => {
    loadScans();
  }, [loadScans]);

  const mark = (id, status, detail) => setStages((st) => st.map((s) => (s.id === id ? { ...s, status, detail: detail ?? s.detail } : s)));
  const failActive = (msg) => {
    setStages((st) => st.map((s) => (s.status === 'active' ? { ...s, status: 'error' } : s)));
    setError(msg);
  };
  const scrollTop = () => requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }));

  /* ---- 1. OCR + parse ---- */
  const scan = async (blob) => {
    lastBlob.current = blob;
    ctrl.current?.abort();
    const c = (ctrl.current = new AbortController());
    setError('');
    setResult(null);
    setPhase('scanning');
    setStartedAt(Date.now());
    setStages([{ id: 'read', status: 'active' }, { id: 'items', status: 'pending' }, { id: 'charges', status: 'pending' }, { id: 'totals', status: 'pending' }]);
    try {
      await ensureCsrf().catch(() => {});
      const fd = new FormData();
      fd.append('image', blob, blob.type === 'image/png' ? 'bill.png' : 'bill.jpg');
      const { data: o } = await api.post('/bills/ocr', fd, { signal: c.signal, timeout: 90000 });
      if (!o.rows?.length) {
        mark('read', 'error', 'No readable text found');
        setError('We couldn’t find any text in this image. Make sure the bill is in focus and not cropped too tightly, or enter the bill manually.');
        return;
      }
      mark('read', 'done', `${o.ocr.lineCount} lines read in ${(o.ocr.ms / 1000).toFixed(1)}s on MealScout’s server${o.ocr.preprocessing?.length ? ` (${o.ocr.preprocessing.join(', ')})` : ''}`);
      setStages((st) => st.map((s) => (['items', 'charges', 'totals'].includes(s.id) ? { ...s, status: 'active' } : s)));
      const { data: p } = await api.post('/bills/parse', { rows: o.rows }, { signal: c.signal });
      const b = p.bill;
      mark('items', b.items.length ? 'done' : 'warn', b.items.length ? `${b.items.length} item${b.items.length > 1 ? 's' : ''} found${b.restaurant?.value ? ` from ${b.restaurant.value}` : ''}${b.platform ? ` on ${b.platform.name}` : ''}` : 'No food items recognised: add them in the next step');
      const found = Object.keys(CHARGE_NAMES).filter((k) => b.charges[k]?.value != null).map((k) => CHARGE_NAMES[k]);
      mark('charges', found.length ? 'done' : 'warn', found.length ? `Found ${found.join(', ')}` : 'No charges recognised');
      const rec = p.reconciliation;
      const bad = rec.checks.some((x) => x.ok === false);
      const unknownTotal = b.charges.finalPaise?.value == null;
      mark('totals', bad || unknownTotal ? 'warn' : 'done', unknownTotal ? 'Final amount not found: please enter it' : bad ? 'Totals don’t fully add up: please review' : 'Items, charges and final amount add up');
      setForm(formFromParse(p));
      setMeta({ ...o.ocr, notes: [...b.notes, ...(b.ignoredPersonalRows ? [`${b.ignoredPersonalRows} line${b.ignoredPersonalRows > 1 ? 's' : ''} with personal details (address, phone, order ID) ${b.ignoredPersonalRows > 1 ? 'were' : 'was'} ignored.`] : [])] });
      lastBlob.current = null; // the image is no longer needed
      setPhase('review');
    } catch (e) {
      if (isCancel(e)) {
        setStages([]);
        setPhase('start');
        return;
      }
      failActive(errMsg(e, 'Scanning failed.'));
    }
  };
  const cancel = () => ctrl.current?.abort();
  const retryScan = () => (lastBlob.current ? scan(lastBlob.current) : setPhase('start'));

  /* ---- 2. compare confirmed bill ---- */
  const compare = async (confirmedBill) => {
    if (!location) return setPickerOpen(true);
    lastBill.current = confirmedBill;
    ctrl.current?.abort();
    const c = (ctrl.current = new AbortController());
    setError('');
    setSaveState(null);
    setPhase('comparing');
    setStartedAt(Date.now());
    setStages([{ id: 'search', status: 'active' }, { id: 'analysis', status: 'pending' }]);
    scrollTop();
    try {
      await ensureCsrf().catch(() => {});
      const { data } = await api.post('/bills/compare', { bill: confirmedBill, confirmed: true, location: locParams(location) }, { signal: c.signal, timeout: 60000 });
      mark('search', 'done', `${data.optionsTotal} platform option${data.optionsTotal === 1 ? '' : 's'} at ${data.restaurantsCovering} restaurant${data.restaurantsCovering === 1 ? '' : 's'} near ${data.location?.label || 'you'}`);
      mark('analysis', 'done');
      setBill(confirmedBill);
      setResult(data);
      setPhase('result');
      scrollTop();
    } catch (e) {
      if (isCancel(e)) {
        setStages([]);
        setPhase('review');
        return;
      }
      failActive(errMsg(e, 'The comparison failed.'));
    }
  };

  /* ---- history ---- */
  const save = async () => {
    setSaveState('saving');
    const summary = scanSummary(form?.source || 'manual', bill, result);
    try {
      if (user) {
        await ensureCsrf().catch(() => {});
        await api.post('/bills/history', summary);
      } else guestScans.save(summary);
      setSaveState('saved');
      loadScans();
    } catch (e) {
      setSaveState('error:' + errMsg(e, 'Could not save.'));
    }
  };
  const removeScan = async (id) => {
    try {
      if (user) await api.delete(`/bills/history/${id}`);
      else guestScans.remove(id);
    } finally {
      loadScans();
    }
  };
  const clearScans = async () => {
    try {
      if (user) await api.delete('/bills/history');
      else guestScans.clear();
    } finally {
      loadScans();
    }
  };
  const reopen = (s) => {
    setForm(formFromScan(s));
    setMeta(null);
    setResult(null);
    setPhase('review');
    scrollTop();
  };

  const manual = () => {
    setForm(emptyForm());
    setMeta(null);
    setError('');
    setPhase('review');
    scrollTop();
  };
  const reset = () => {
    ctrl.current?.abort();
    setForm(null);
    setMeta(null);
    setResult(null);
    setStages([]);
    setError('');
    setPhase('start');
    scrollTop();
  };

  return (
    <div className="ms-bs-page min-h-full pb-10">
      <div ref={topRef} className="container-page scroll-mt-20 space-y-4 pt-4 sm:pt-6">
        {/* hero */}
        <section ref={heroRef} data-ms-paused={paused} className="ms-bs-hero relative overflow-hidden rounded-[26px] px-5 pb-5 pt-5 text-white sm:px-8 sm:py-7" aria-labelledby="bs-h">
          <div className="pointer-events-none absolute -bottom-16 -left-10 h-48 w-48 rounded-full bg-[#A78BFA]/20 blur-2xl" aria-hidden />
          <div className="relative grid grid-cols-[minmax(0,1fr)_88px] items-center gap-2 min-[360px]:grid-cols-[minmax(0,1fr)_112px] sm:grid-cols-[1fr_200px] sm:gap-6">
            <div className="min-w-0">
              <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/12 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#D9F99D] ring-1 ring-white/15">AI Smart Bill Scanner</p>
              <h1 id="bs-h" className="text-[23px] font-black leading-[1.05] min-[360px]:text-[28px] sm:text-5xl">
                Don’t pay more.
                <span className="block text-[#D9F99D]">Scan before you order.</span>
              </h1>
              <p className="mt-2 max-w-md text-sm text-white/80 sm:text-base">Upload your food bill. Let MealScout find a better deal.</p>
            </div>
            <BillArt className="h-auto w-full drop-shadow-xl" scanning={phase === 'start' || phase === 'scanning'} />
          </div>
        </section>

        {/* secondary: original smart cart */}
        <Link to="/cart/items" className="ms-bs-card flex items-center gap-3 px-4 py-3 text-sm transition hover:border-[#A78BFA]">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#FFF4EC] text-[#FF8A3D] dark:bg-orange-500/10"><ShoppingBasket className="h-5 w-5" aria-hidden /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Smart cart{count ? ` · ${count} item${count > 1 ? 's' : ''}` : ''}</span>
            <span className="block truncate text-xs text-slate-500 dark:text-slate-400">Building a basket in MealScout? Compare it across platforms.</span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-[#7C3AED]" aria-hidden />
        </Link>

        {/* location (needed for nearby alternatives) */}
        <p className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
          <MapPin className="h-3.5 w-3.5 text-[#7C3AED]" aria-hidden />
          {location ? <>Comparing near <strong>{location.label || location.locality || location.pin}</strong></> : 'No delivery area set'}
          <button type="button" className="font-semibold text-[#7C3AED] underline dark:text-violet-300" onClick={() => setPickerOpen(true)}>{location ? 'Change' : 'Set area'}</button>
        </p>

        {/* upload */}
        {(phase === 'start' || phase === 'scanning') && (
          <section className="ms-bs-card p-4 sm:p-5" aria-label="Upload bill">
            <UploadPanel onScan={scan} busy={phase === 'scanning' && !error} scanning={phase === 'scanning' && !error} />
            {phase === 'start' && (
              <button type="button" className="mt-4 flex w-full items-center justify-center gap-2 text-sm font-semibold text-[#5B21B6] hover:underline dark:text-violet-300" onClick={manual}>
                <PencilLine className="h-4 w-4" aria-hidden /> No screenshot? Enter your bill manually
              </button>
            )}
          </section>
        )}

        {(phase === 'scanning' || phase === 'comparing') && stages.length > 0 && (
          <>
            <ScanProgress stages={stages} startedAt={startedAt} onCancel={cancel} onRetry={phase === 'comparing' ? () => compare(lastBill.current) : retryScan} error={error} title={phase === 'comparing' ? 'Comparing your order' : 'Scanning your bill'} />
            {error && phase === 'scanning' && (
              <button type="button" className="ms-bs-ghost flex h-10 items-center gap-1.5 px-4 text-sm" onClick={manual}>
                <PencilLine className="h-4 w-4" aria-hidden /> Enter the bill manually instead
              </button>
            )}
            {error && phase === 'comparing' && (
              <button type="button" className="ms-bs-ghost flex h-10 items-center gap-1.5 px-4 text-sm" onClick={() => setPhase('review')}>Back to review</button>
            )}
          </>
        )}
        {phase === 'comparing' && !error && <div className="space-y-3" aria-hidden><div className="ms-skel h-40 rounded-[22px]" /><div className="grid gap-3 lg:grid-cols-2"><div className="ms-skel h-56 rounded-[20px]" /><div className="ms-skel h-56 rounded-[20px]" /></div></div>}

        {phase === 'review' && form && (
          <>
            <BillReview form={form} setForm={setForm} onCompare={compare} busy={false} meta={meta} hasLocation={!!location} onSetLocation={() => setPickerOpen(true)} />
            <button type="button" className="ms-bs-ghost flex h-10 items-center gap-1.5 px-4 text-sm" onClick={reset}><RotateCcw className="h-4 w-4" aria-hidden /> Start over</button>
          </>
        )}

        {phase === 'result' && result && bill && (
          <>
            <BillAnalysis result={result} bill={bill} onSave={save} saveState={saveState} signedIn={!!user} />
            <div className="flex flex-wrap gap-2">
              <button type="button" className="ms-bs-ghost flex h-11 items-center gap-1.5 px-4 text-sm" onClick={() => (setPhase('review'), scrollTop())}><PencilLine className="h-4 w-4" aria-hidden /> Edit bill</button>
              <button type="button" className="ms-bs-btn flex h-11 items-center gap-1.5 px-4 text-sm" onClick={reset}><RotateCcw className="h-4 w-4" aria-hidden /> Scan another bill</button>
            </div>
          </>
        )}

        {(phase === 'start' || phase === 'result') && <RecentScans scans={scans} loading={scansLoading} signedIn={!!user} onRemove={removeScan} onClear={clearScans} onReopen={reopen} />}

        <Privacy />
      </div>
    </div>
  );
}

function Privacy() {
  return (
    <details className="ms-bs-card group p-4 text-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold">
        <ShieldCheck className="h-5 w-5 text-[#183F32] dark:text-[#D9F99D]" aria-hidden /> How your bill is handled
        <ChevronDown className="ml-auto h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-slate-600 dark:text-slate-300">
        <li>Crop out your name, address or phone number before scanning. Photo location (EXIF) data is removed in your browser.</li>
        <li>Text is read by an OCR engine running on MealScout’s own server. No third-party OCR service or API key is involved.</li>
        <li>The image is held in memory only while it’s read, then discarded. It is never saved to disk or made public.</li>
        <li>Lines that look like addresses, phone numbers, emails, UPI IDs, card numbers or order IDs are ignored and never become part of your bill.</li>
        <li>Raw bill text is not logged. Only the details you confirm are used for the comparison.</li>
        <li>Recent Scans are saved only if you tap “Save scan”, contain only the structured summary, and can be deleted any time.</li>
        <li>Uploads are size-checked (10 MB), type-checked and rate-limited.</li>
      </ul>
      <p className="mt-2 text-[11px] text-slate-500">Alternative prices come from MealScout’s simulated demo dataset; your uploaded bill is real. Savings are estimates, not guarantees.</p>
    </details>
  );
}

