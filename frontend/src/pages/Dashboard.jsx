import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Trash2, Pause, Play, MapPin, Plus } from 'lucide-react';
import { api, errMsg } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { Modal, Spinner, ErrorState, EmptyState, PlatformBadge, Notice, DataBadge } from '../components/ui.jsx';
import { inr, timeAgo, dateIN } from '../utils/format.js';
import { useSavedRecipes } from '../hooks/useSavedRecipes.js';
import SavedRecipeList from '../components/cook/SavedRecipeList.jsx';

const TABS = ['overview', 'favorites', 'alerts', 'history', 'notifications', 'locations'];

export default function Dashboard() {
  const { user } = useAuth();
  const loc = useLocation();
  const [tab, setTab] = useState(() => (TABS.includes(loc.hash.slice(1)) ? loc.hash.slice(1) : 'overview'));
  useEffect(() => {
    if (TABS.includes(loc.hash.slice(1))) setTab(loc.hash.slice(1));
  }, [loc.hash]);
  // phones: the tab row scrolls sideways, so bring the chosen tab into view
  const row = useRef(null);
  const [emailOn, setEmailOn] = useState(false); // asking for verification makes sense only if this server can send email
  useEffect(() => {
    if (!user.emailVerified) api.get('/auth/config').then((r) => setEmailOn(r.data.emailEnabled)).catch(() => {});
  }, [user.emailVerified]);
  useEffect(() => {
    const el = row.current?.querySelector('[aria-selected="true"]');
    if (el) row.current.scrollLeft = el.offsetLeft - (row.current.clientWidth - el.offsetWidth) / 2;
  }, [tab]);
  return (
    <div className="container-wide space-y-8 pb-20 pt-6 sm:pt-10">
      <div>
        <h1 className="text-[2.9rem] leading-none text-ms-ink sm:text-7xl">Hello, {user.name.split(' ')[0]}</h1>
        {!user.emailVerified && emailOn && <div className="mt-2"><Notice tone="warn">Your email isn’t verified yet. <ResendLink /></Notice></div>}
      </div>
      <div ref={row} className="relative -mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0" role="tablist" aria-label="Dashboard">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`tab-pill capitalize ${tab === t ? 'bg-forest text-ivory dark:bg-sage dark:text-forest' : 'bg-ms-paper text-ms-ink hover:bg-sage dark:hover:bg-white/10'}`}>
            {t === 'favorites' ? 'favourites' : t}
          </button>
        ))}
      </div>
      {tab === 'overview' && <Overview />}
      {tab === 'favorites' && <Favorites />}
      {tab === 'alerts' && <Alerts />}
      {tab === 'history' && <History />}
      {tab === 'notifications' && <Notifications />}
      {tab === 'locations' && <Locations />}
    </div>
  );
}

function ResendLink() {
  const [note, setNote] = useState(null);
  return note ? <span>{note}</span> : <button className="underline" onClick={() => api.post('/auth/resend-verification', {}).then((r) => setNote(r.data.message)).catch((e) => setNote(errMsg(e)))}>Send the verification email</button>;
}

function Overview() {
  const { data } = useApi(() => Promise.all([api.get('/users/favorites'), api.get('/alerts'), api.get('/users/history'), api.get('/expenses/analytics?months=1')]).then(([f, a, h, e]) => ({ f: f.data.favorites, a: a.data.alerts, h: h.data.history, e: e.data })), []);
  if (!data) return <Spinner />;
  const potential = data.h.reduce((s, x) => s + (x.potentialSavingsPaise || 0), 0);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[1.2fr_1fr]">
      <section className="rounded-[32px] bg-forest p-7 text-ivory sm:p-10">
        <h2 className="text-3xl sm:text-4xl">Savings found for you</h2>
        <p className="mt-4 text-6xl font-bold tabular-nums tracking-tight sm:text-7xl">{inr(potential)}</p>
        <p className="mt-3 max-w-md text-sage">What you could have saved by choosing the cheapest app each time you compared.</p>
        <dl className="mt-8 grid grid-cols-2 gap-6">
          <div><dt className="text-sage">Spent this month</dt><dd className="text-2xl font-bold tabular-nums">{inr(data.e.totals.totalPaise)}</dd></div>
          <div><dt className="text-sage">Saved this month, confirmed</dt><dd className="text-2xl font-bold tabular-nums">{inr(data.e.totals.confirmedSavingsPaise)}</dd></div>
        </dl>
        <Link to="/meal-lens" className="btn mt-8 min-h-[46px] bg-ivory text-forest hover:bg-sage">Open Meal Lens</Link>
      </section>
      <ul className="grid gap-4">
        {[
          ['Favourites', data.f.length, '#favorites'],
          ['Active price alerts', data.a.filter((a) => a.status === 'active').length, '#alerts'],
          ['Comparisons made', data.h.filter((x) => x.kind === 'comparison').length, '#history'],
        ].map(([k, v, hash]) => (
          <li key={k}>
            <Link to={hash} className="flex h-full min-h-[96px] items-center justify-between gap-4 rounded-[28px] bg-ms-paper px-7 py-5 text-ms-ink hover:bg-sage dark:hover:bg-white/10">
              <span className="text-lg">{k}</span><span className="text-5xl font-bold tabular-nums">{v}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Favorites() {
  const [sub, setSub] = useState(() => (new URLSearchParams(window.location.search).get('saved') === 'recipes' ? 'recipes' : 'deals'));
  const saved = useSavedRecipes();
  const tabs = [['deals', 'Dishes and places'], ['recipes', `Recipes${saved.items.length ? ` (${saved.items.length})` : ''}`]];
  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Saved" className="inline-flex rounded-full bg-ms-paper p-1">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={sub === id} onClick={() => setSub(id)} className={`min-h-[44px] rounded-full px-5 text-[15px] font-medium transition-colors ${sub === id ? 'bg-forest text-ivory dark:bg-sage dark:text-forest' : 'text-ms-ink'}`}>
            {label}
          </button>
        ))}
      </div>
      {sub === 'deals' ? (
        <SavedDeals />
      ) : (
        <div className="card p-4">
          {saved.error && <p role="alert" className="mb-2 text-xs text-red-700">{saved.error}</p>}
          <SavedRecipeList saved={saved} />
          <Link to="/deals?tab=cook" className="mt-3 inline-flex min-h-[44px] items-center font-semibold text-ms-ink underline underline-offset-4">Find more recipes</Link>
        </div>
      )}
    </div>
  );
}

function SavedDeals() {
  const { data, loading, error, reload } = useApi(() => api.get('/users/favorites').then((r) => r.data.favorites.filter((f) => f.type !== 'recipe')), []);
  if (loading) return <Spinner />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data.length) return <EmptyState title="Nothing saved yet">Choose “Save” on a dish or restaurant and it will wait for you here.</EmptyState>;
  return (
    <ul className="divide-y divide-ms-border">
      {data.map((f) => (
        <li key={f._id} className="flex items-center gap-3 min-h-[64px] py-3">
          <span className="chip border-gray-200 capitalize">{f.type}</span>
          <Link className="flex-1 font-medium hover:underline" to={f.type === 'restaurant' ? `/restaurant/${f.refId}` : `/compare/${f.refId}`}>{f.label || f.refId}</Link>
          <span className="text-[13px] text-ms-slate">{timeAgo(f.createdAt)}</span>
          <button className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ms-slate hover:bg-ms-paper hover:text-red-700 dark:hover:text-red-300" onClick={() => api.delete(`/users/favorites/${f._id}`).then(reload)} aria-label="Remove favorite"><Trash2 className="h-4 w-4" /></button>
        </li>
      ))}
    </ul>
  );
}

function Alerts() {
  const { data, loading, error, reload } = useApi(() => api.get('/alerts').then((r) => r.data.alerts), []);
  if (loading) return <Spinner />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data.length) return <EmptyState title="No price alerts">Compare a dish, open “Coupons and more” for an app, then choose “Price alert”.</EmptyState>;
  return (
    <ul className="divide-y divide-ms-border">
      {data.map((a) => (
        <li key={a._id} className="flex flex-wrap items-center gap-3 min-h-[64px] py-3">
          {a.listing && <PlatformBadge id={a.listing.platformId} />}
          <div className="min-w-0 flex-1">
            <Link to={`/history/${a.menuListingId}`} className="font-medium hover:underline">{a.label}</Link>
            <p className="text-sm text-ms-slate">Tell me at {inr(a.targetPricePaise)} or less. Now {inr(a.listing?.currentPricePaise)}. {a.channel === 'email' ? 'By email' : 'In the app'}, {a.status}{a.lastTriggeredAt ? `, last sent ${timeAgo(a.lastTriggeredAt)}` : ''}.</p>
          </div>
          {a.listing && <DataBadge type={a.listing.dataType} />}
          <button className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ms-slate hover:bg-ms-paper hover:text-ms-ink" onClick={() => api.put(`/alerts/${a._id}`, { status: a.status === 'paused' ? 'active' : 'paused' }).then(reload)} aria-label={a.status === 'paused' ? 'Resume alert' : 'Pause alert'}>{a.status === 'paused' ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}</button>
          <button className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ms-slate hover:bg-ms-paper hover:text-red-700 dark:hover:text-red-300" onClick={() => api.delete(`/alerts/${a._id}`).then(reload)} aria-label="Delete alert"><Trash2 className="h-4 w-4" /></button>
        </li>
      ))}
    </ul>
  );
}

function History() {
  const { data, loading, error, reload } = useApi(() => api.get('/users/history').then((r) => r.data.history), []);
  const [ask, setAsk] = useState(false);
  if (loading) return <Spinner />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <div className="space-y-3">
      {data.length > 0 && <div className="flex justify-end"><button type="button" className="min-h-[44px] text-[15px] font-medium text-red-700 underline underline-offset-4 dark:text-red-300" onClick={() => setAsk(true)}>Clear history</button></div>}
      <Modal open={ask} onClose={() => setAsk(false)} title="Clear your history?">
        <p className="text-ms-slate">This removes all your searches and comparisons. It cannot be undone.</p>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn-outline min-h-[46px]" onClick={() => setAsk(false)}>Keep it</button>
          <button type="button" className="btn-danger min-h-[46px]" onClick={() => (setAsk(false), api.delete('/users/history').then(reload))}>Clear history</button>
        </div>
      </Modal>
      {!data.length ? <EmptyState title="No history yet">Your searches and comparisons will appear here.</EmptyState> : (
        <ul className="divide-y divide-ms-border">
          {data.map((h) => (
            <li key={h._id} className="flex min-h-[64px] flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm">
              <span className="hidden w-24 capitalize text-ms-slate sm:block">{h.kind}</span>
              {h.dishId ? <Link to={`/compare/${h.dishId}`} className="w-full text-base font-medium text-ms-ink hover:underline sm:w-auto sm:flex-1">{h.query}</Link> : <Link to={`/search?q=${encodeURIComponent(h.query || '')}`} className="w-full text-base font-medium text-ms-ink hover:underline sm:w-auto sm:flex-1">{h.query}</Link>}
              <span className="muted">{h.locality}</span>
              {h.potentialSavingsPaise > 0 && <span className="font-medium text-save">save {inr(h.potentialSavingsPaise)}</span>}
              <span className="text-[13px] text-ms-slate">{dateIN(h.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Notifications() {
  const { data, loading, error, reload } = useApi(() => api.get('/notifications').then((r) => r.data.notifications), []);
  if (loading) return <Spinner />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data.length) return <EmptyState title="No notifications">Price alerts and account messages will appear here.</EmptyState>;
  return (
    <ul className="divide-y divide-ms-border">
      {data.map((n) => (
        <li key={n._id} className={`min-h-[64px] py-3 ${n.readAt ? 'opacity-70' : ''}`}>
          <div className="flex items-center gap-2">
            {!n.readAt && <span className="h-2 w-2 rounded-full bg-brand" aria-label="unread" />}
            <p className="flex-1 font-medium">{n.title}</p>
            <span className="text-[13px] text-ms-slate">{timeAgo(n.createdAt)}</span>
            {!n.readAt && <button className="min-h-[40px] text-sm font-medium text-ms-ink underline" onClick={() => api.put(`/notifications/${n._id}/read`).then(reload)}>Mark read</button>}
          </div>
          <p className="muted text-sm">{n.body}</p>
          {n.link && <Link to={n.link} className="min-h-[40px] text-sm font-medium text-ms-ink underline">View</Link>}
        </li>
      ))}
    </ul>
  );
}

function Locations() {
  const { data, loading, reload } = useApi(() => api.get('/users/locations').then((r) => r.data.locations), []);
  const { location, setLocation } = useLocationCtx();
  const [label, setLabel] = useState('Home');
  const [msg, setMsg] = useState(null);
  const save = async () => {
    if (!location) return setMsg({ tone: 'warn', text: 'Set a delivery location first (top bar).' });
    let { lat, lng } = location;
    try {
      if (lat == null) {
        const g = await api.post('/location/geocode', { query: location.locality || location.pin });
        ({ lat, lng } = g.data.results[0]);
      }
      await api.post('/users/locations', { label, lat, lng, locality: location.locality, isDefault: !data?.length });
      setMsg({ tone: 'ok', text: 'Location saved.' });
      reload();
    } catch (e) {
      setMsg({ tone: 'error', text: errMsg(e) });
    }
  };
  if (loading) return <Spinner />;
  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-end gap-3 p-5 sm:p-7">
        <label className="flex-1">
          <span className="label">Save this location ({location?.label || 'none'}) as</span>
          <input className="input" value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <button className="btn-primary" onClick={save}><Plus className="h-4 w-4" /> Save</button>
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <ul className="divide-y divide-ms-border">
        {data.map((l) => (
          <li key={l._id} className="flex items-center gap-3 min-h-[64px] py-3">
            <MapPin className="h-5 w-5 text-ms-accent" strokeWidth={1.7} aria-hidden />
            <button className="min-h-[44px] flex-1 text-left font-medium" onClick={() => setLocation({ lat: l.location.coordinates[1], lng: l.location.coordinates[0], label: l.label })}>{l.label} {l.isDefault && <span className="ml-1 text-sm font-normal text-ms-slate">default</span>}</button>
            <span className="text-[13px] text-ms-slate">{l.locality}</span>
            <button className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ms-slate hover:bg-ms-paper hover:text-red-700 dark:hover:text-red-300" onClick={() => api.delete(`/users/locations/${l._id}`).then(reload)} aria-label="Delete location"><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}
