import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Trash2, Pause, Play, MapPin, Plus } from 'lucide-react';
import { api, errMsg } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { Spinner, ErrorState, EmptyState, PlatformBadge, Notice, DataBadge } from '../components/ui.jsx';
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
  return (
    <div className="container-page space-y-5 py-6">
      <div>
        <h1 className="h1">Hi, {user.name.split(' ')[0]}</h1>
        {!user.emailVerified && <div className="mt-2"><Notice tone="warn">Your email isn’t verified yet. <ResendLink /></Notice></div>}
      </div>
      <div className="flex gap-1 overflow-x-auto border-b border-gray-200 dark:border-gray-800" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium capitalize ${tab === t ? 'border-brand text-brand-700' : 'border-transparent text-gray-600 hover:text-charcoal dark:text-gray-400'}`}>
            {t}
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
  const [sent, setSent] = useState(false);
  return sent ? <span>Link sent, check your inbox.</span> : <button className="underline" onClick={() => api.post('/auth/resend-verification', {}).then(() => setSent(true))}>Resend verification email</button>;
}

function Overview() {
  const { data } = useApi(() => Promise.all([api.get('/users/favorites'), api.get('/alerts'), api.get('/users/history'), api.get('/expenses/analytics?months=1')]).then(([f, a, h, e]) => ({ f: f.data.favorites, a: a.data.alerts, h: h.data.history, e: e.data })), []);
  if (!data) return <Spinner />;
  const potential = data.h.reduce((s, x) => s + (x.potentialSavingsPaise || 0), 0);
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {[
        ['Favorites', data.f.length],
        ['Active alerts', data.a.filter((a) => a.status === 'active').length],
        ['Comparisons', data.h.filter((x) => x.kind === 'comparison').length],
        ['Potential savings found', inr(potential)],
        ['Spent this month', inr(data.e.totals.totalPaise)],
        ['Confirmed savings (this month)', inr(data.e.totals.confirmedSavingsPaise)],
      ].map(([k, v]) => (
        <div key={k} className="card p-4">
          <p className="muted text-xs">{k}</p>
          <p className="text-2xl font-black">{v}</p>
        </div>
      ))}
      <Link to="/meal-lens" className="card flex items-center justify-center p-4 font-semibold text-brand-700 hover:ring-2 hover:ring-brand/40">Open Meal Lens →</Link>
    </div>
  );
}

function Favorites() {
  const [sub, setSub] = useState(() => (new URLSearchParams(window.location.search).get("saved") === "recipes" ? 'recipes' : 'deals'));
  const saved = useSavedRecipes();
  const tabs = [['deals', 'Saved Food Deals'], ['recipes', `Saved Recipes${saved.items.length ? ` (${saved.items.length})` : ''}`]];
  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Saved" className="inline-flex rounded-2xl border border-gray-200 bg-white p-1 dark:border-gray-800 dark:bg-gray-900">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={sub === id} onClick={() => setSub(id)} className={`min-h-[40px] rounded-xl px-3.5 text-sm font-semibold transition-colors ${sub === id ? 'bg-[#183F32] text-white dark:bg-[#D9F99D] dark:text-[#183F32]' : 'text-muted hover:text-charcoal dark:hover:text-white'}`}>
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
          <Link to="/deals?tab=cook" className="mt-2 inline-block text-sm font-semibold text-brand-700">Find more recipes →</Link>
        </div>
      )}
    </div>
  );
}

function SavedDeals() {
  const { data, loading, error, reload } = useApi(() => api.get('/users/favorites').then((r) => r.data.favorites.filter((f) => f.type !== 'recipe')), []);
  if (loading) return <Spinner />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data.length) return <EmptyState title="No favorites yet">Tap “Save” on a dish or restaurant.</EmptyState>;
  return (
    <ul className="card divide-y divide-gray-100 dark:divide-gray-800">
      {data.map((f) => (
        <li key={f._id} className="flex items-center gap-3 p-3">
          <span className="chip border-gray-200 capitalize">{f.type}</span>
          <Link className="flex-1 font-medium hover:text-brand-700" to={f.type === 'restaurant' ? `/restaurant/${f.refId}` : `/compare/${f.refId}`}>{f.label || f.refId}</Link>
          <span className="muted text-xs">{timeAgo(f.createdAt)}</span>
          <button className="btn-ghost p-2 text-red-600" onClick={() => api.delete(`/users/favorites/${f._id}`).then(reload)} aria-label="Remove favorite"><Trash2 className="h-4 w-4" /></button>
        </li>
      ))}
    </ul>
  );
}

function Alerts() {
  const { data, loading, error, reload } = useApi(() => api.get('/alerts').then((r) => r.data.alerts), []);
  if (loading) return <Spinner />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data.length) return <EmptyState title="No price alerts">Open a comparison, expand a platform and click “Price alert”.</EmptyState>;
  return (
    <ul className="card divide-y divide-gray-100 dark:divide-gray-800">
      {data.map((a) => (
        <li key={a._id} className="flex flex-wrap items-center gap-3 p-3">
          {a.listing && <PlatformBadge id={a.listing.platformId} />}
          <div className="min-w-0 flex-1">
            <Link to={`/history/${a.menuListingId}`} className="font-medium hover:text-brand-700">{a.label}</Link>
            <p className="muted text-xs">Target ≤ {inr(a.targetPricePaise)} · now {inr(a.listing?.currentPricePaise)} · {a.channel} · {a.status}{a.lastTriggeredAt ? ` · last triggered ${timeAgo(a.lastTriggeredAt)}` : ''}</p>
          </div>
          {a.listing && <DataBadge type={a.listing.dataType} />}
          <button className="btn-ghost p-2" onClick={() => api.put(`/alerts/${a._id}`, { status: a.status === 'paused' ? 'active' : 'paused' }).then(reload)} aria-label={a.status === 'paused' ? 'Resume alert' : 'Pause alert'}>{a.status === 'paused' ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}</button>
          <button className="btn-ghost p-2 text-red-600" onClick={() => api.delete(`/alerts/${a._id}`).then(reload)} aria-label="Delete alert"><Trash2 className="h-4 w-4" /></button>
        </li>
      ))}
    </ul>
  );
}

function History() {
  const { data, loading, error, reload } = useApi(() => api.get('/users/history').then((r) => r.data.history), []);
  if (loading) return <Spinner />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <div className="space-y-3">
      <div className="flex justify-end"><button className="btn-outline text-red-600" onClick={() => window.confirm('Clear all search and comparison history?') && api.delete('/users/history').then(reload)}>Clear history</button></div>
      {!data.length ? <EmptyState title="No history" /> : (
        <ul className="card divide-y divide-gray-100 dark:divide-gray-800">
          {data.map((h) => (
            <li key={h._id} className="flex items-center gap-3 p-3 text-sm">
              <span className="chip border-gray-200">{h.kind}</span>
              {h.dishId ? <Link to={`/compare/${h.dishId}`} className="flex-1 hover:text-brand-700">{h.query}</Link> : <Link to={`/search?q=${encodeURIComponent(h.query || '')}`} className="flex-1 hover:text-brand-700">{h.query}</Link>}
              <span className="muted">{h.locality}</span>
              {h.potentialSavingsPaise > 0 && <span className="text-save">save {inr(h.potentialSavingsPaise)}</span>}
              <span className="muted text-xs">{dateIN(h.createdAt)}</span>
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
  if (!data.length) return <EmptyState title="No notifications" />;
  return (
    <ul className="card divide-y divide-gray-100 dark:divide-gray-800">
      {data.map((n) => (
        <li key={n._id} className={`p-3 ${n.readAt ? 'opacity-70' : ''}`}>
          <div className="flex items-center gap-2">
            {!n.readAt && <span className="h-2 w-2 rounded-full bg-brand" aria-label="unread" />}
            <p className="flex-1 font-medium">{n.title}</p>
            <span className="muted text-xs">{timeAgo(n.createdAt)}</span>
            {!n.readAt && <button className="text-xs text-brand-700 underline" onClick={() => api.put(`/notifications/${n._id}/read`).then(reload)}>Mark read</button>}
          </div>
          <p className="muted text-sm">{n.body}</p>
          {n.link && <Link to={n.link} className="text-xs text-brand-700 underline">View</Link>}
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
      <div className="card flex flex-wrap items-end gap-2 p-4">
        <label className="flex-1">
          <span className="label">Save current location ({location?.label || 'none'}) as</span>
          <input className="input" value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <button className="btn-primary" onClick={save}><Plus className="h-4 w-4" /> Save</button>
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <ul className="card divide-y divide-gray-100 dark:divide-gray-800">
        {data.map((l) => (
          <li key={l._id} className="flex items-center gap-3 p-3">
            <MapPin className="h-4 w-4 text-brand" />
            <button className="flex-1 text-left font-medium" onClick={() => setLocation({ lat: l.location.coordinates[1], lng: l.location.coordinates[0], label: l.label })}>{l.label} {l.isDefault && <span className="chip ml-1 border-brand text-brand-700">default</span>}</button>
            <span className="muted text-xs">{l.locality}</span>
            <button className="btn-ghost p-2 text-red-600" onClick={() => api.delete(`/users/locations/${l._id}`).then(reload)} aria-label="Delete location"><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}
