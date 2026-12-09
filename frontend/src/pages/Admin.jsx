import { useState } from 'react';
import { Upload, Trash2, Plus, Zap } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { api, errMsg } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { Spinner, ErrorState, Notice, PlatformBadge, DataBadge } from '../components/ui.jsx';
import { inr, dateIN, timeAgo, PLATFORMS, rupeesToPaise } from '../utils/format.js';

const TABS = ['analytics', 'dataset', 'import', 'coupons', 'menu', 'users', 'logs', 'integrations'];

export default function Admin() {
  const [tab, setTab] = useState('analytics');
  return (
    <div className="container-page space-y-5 py-6">
      <h1 className="h1">Admin</h1>
      <div className="flex gap-1 overflow-x-auto border-b border-gray-200 dark:border-gray-800" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium capitalize ${tab === t ? 'border-brand text-brand-700' : 'border-transparent text-gray-600 dark:text-gray-400'}`}>{t}</button>
        ))}
      </div>
      {tab === 'analytics' && <Analytics />}
      {tab === 'dataset' && <Dataset />}
      {tab === 'import' && <Import />}
      {tab === 'coupons' && <Coupons />}
      {tab === 'menu' && <Menu />}
      {tab === 'users' && <Users />}
      {tab === 'logs' && <Logs />}
      {tab === 'integrations' && <Integrations />}
    </div>
  );
}

function Analytics() {
  const { data, loading, error, reload } = useApi(() => api.get('/admin/analytics').then((r) => r.data), []);
  if (loading) return <Spinner />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const byPlat = Object.values(data.coverage.byPlatform.reduce((m, x) => ((m[x._id.platformId] ??= { platform: x._id.platformId, listings: 0 }).listings += x.listings, m), {}));
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {Object.entries(data.counts).map(([k, v]) => <div key={k} className="card p-3"><p className="muted text-xs">{k}</p><p className="text-xl font-black">{v}</p></div>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <p className="mb-2 font-semibold">Listings per platform</p>
          <div className="h-56"><ResponsiveContainer><BarChart data={byPlat}><XAxis dataKey="platform" /><YAxis /><Tooltip /><Bar dataKey="listings" fill="#F97316" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div>
        </div>
        <div className="card p-4">
          <p className="mb-2 font-semibold">Popular searches (7 days)</p>
          <ul className="space-y-1 text-sm">{data.popularSearches.map((p) => <li key={p._id} className="flex justify-between"><span>{p._id}</span><span>{p.count}</span></li>)}{!data.popularSearches.length && <li className="muted">No searches yet.</li>}</ul>
        </div>
        <div className="card p-4">
          <p className="mb-2 font-semibold">Outlets by locality</p>
          <ul className="grid grid-cols-2 gap-1 text-sm">{data.coverage.byLocality.map((l) => <li key={l._id} className="flex justify-between pr-4"><span>{l._id}</span><span>{l.outlets}</span></li>)}</ul>
        </div>
        <div className="card p-4 text-sm">
          <p className="mb-2 font-semibold">AI service</p>
          <p>{data.ai.ok ? `Up · model ${data.ai.model} · catalogue ${data.ai.catalogSize} · LLM ${data.ai.llm ? 'on' : 'off'}` : 'Down · deterministic fallback in use'}</p>
          <p className="mb-2 mt-4 font-semibold">Recent feedback</p>
          <ul className="space-y-1">{data.feedback.map((f) => <li key={f._id}><span className="chip border-gray-200">{f.kind}</span> {f.message}</li>)}</ul>
        </div>
      </div>
      <p className="muted text-xs">{data.scope}</p>
    </div>
  );
}

// ---------- India dataset: quality dashboard (numbers counted live from the DB), dish review, export ----------
const n = (x) => (x ?? 0).toLocaleString('en-IN');
const Breakdown = ({ title, data, limit = 12 }) => (
  <div className="card p-4">
    <p className="mb-2 font-semibold">{title}</p>
    <ul className="space-y-1 text-sm">
      {Object.entries(data || {}).slice(0, limit).map(([k, v]) => <li key={k} className="flex justify-between gap-3"><span className="truncate">{k}</span><span className="tabular-nums">{n(v)}</span></li>)}
      {!Object.keys(data || {}).length && <li className="muted">None</li>}
    </ul>
  </div>
);

function Dataset() {
  const { data, loading, error, reload } = useApi(() => api.get('/admin/dataset/stats').then((r) => r.data), []);
  const [err, setErr] = useState('');
  const download = async (collection, format) => {
    setErr('');
    try {
      const r = await api.get('/admin/dataset/export', { params: { collection, format }, responseType: 'blob', timeout: 120000 });
      const url = URL.createObjectURL(r.data);
      const a = Object.assign(document.createElement('a'), { href: url, download: `mealscout-${collection}.${format === 'json' ? 'jsonl' : 'csv'}` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      setErr(errMsg(e));
    }
  };
  if (loading) return <Spinner />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const i = data.integrity;
  const issues = i.listingsWithUnknownDish + i.listingsWithUnknownRestaurant + i.duplicateListingKeys + i.duplicateDishNames.length;
  return (
    <div className="space-y-4">
      <Notice tone="info">{data.note}</Notice>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {Object.entries(data.counts).map(([k, v]) => <div key={k} className="card p-3"><p className="muted text-xs">{k}</p><p className="text-xl font-black tabular-nums">{n(v)}</p></div>)}
        <div className="card p-3"><p className="muted text-xs">cities / states with outlets</p><p className="text-xl font-black tabular-nums">{n(data.restaurants.citiesCovered)} / {n(data.restaurants.statesCovered)}</p></div>
        <div className="card p-3"><p className="muted text-xs">cuisines · dishes listed in menus</p><p className="text-xl font-black tabular-nums">{n(data.dishes.cuisines)} · {n(data.dishes.listedInMenus)}</p></div>
      </div>
      <div className="card p-4 text-sm">
        <p className="mb-2 font-semibold">Integrity checks {issues === 0 ? <span className="text-save">· all passed</span> : <span className="text-red-600">· {issues} issue(s)</span>}</p>
        <ul className="grid gap-1 sm:grid-cols-2">
          <li>Listings pointing at unknown dishes: {n(i.listingsWithUnknownDish)}</li>
          <li>Listings pointing at unknown outlets: {n(i.listingsWithUnknownRestaurant)}</li>
          <li>Duplicate listing keys (dish × outlet × platform): {n(i.duplicateListingKeys)}</li>
          <li>Duplicate dish names: {i.duplicateDishNames.length ? i.duplicateDishNames.map((d) => `${d.name} (${d.dishIds.join(', ')})`).join('; ') : 0}</li>
          <li>Disabled dishes / outlets: {n(i.disabledDishes)} / {n(i.disabledRestaurants)}</li>
          <li>Veg dishes with unknown Jain status: {n(data.dishes.vegWithUnknownJainStatus)}</li>
        </ul>
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Breakdown title="Dishes by origin" data={data.dishes.byOrigin} />
        <Breakdown title="Dishes by confidence" data={data.dishes.byConfidence} />
        <Breakdown title="Aliases by language" data={data.dishes.aliasesByLanguage} limit={20} />
        <Breakdown title="Outlets by data type" data={data.restaurants.byDataType} />
        <Breakdown title="Outlets by city tier" data={data.restaurants.byTier} />
        <Breakdown title="Menu listings by platform" data={data.listings.byPlatform} />
        <Breakdown title="Outlets by state (top 12)" data={data.restaurants.byState} />
        <Breakdown title="Locality coordinate quality" data={data.localities.byCoordinateQuality} />
        <Breakdown title="Nutrition basis" data={data.dishes.nutritionBasis} />
      </div>
      <div className="card p-4 text-sm">
        <p className="mb-2 font-semibold">Export</p>
        <div className="flex flex-wrap gap-2">
          {['dishes', 'restaurants', 'menulistings', 'cities'].map((c) => (
            <span key={c} className="flex gap-1">
              <button className="btn-outline px-3 py-1 text-xs" onClick={() => download(c, 'csv')}>{c}.csv</button>
              <button className="btn-ghost px-2 py-1 text-xs" onClick={() => download(c, 'json')}>jsonl</button>
            </span>
          ))}
        </div>
        {err && <div className="mt-2"><Notice tone="warn">{err}</Notice></div>}
      </div>
      <DatasetDishes />
      <div className="card p-4 text-sm">
        <p className="mb-2 font-semibold">Recent dataset imports</p>
        <ul className="space-y-1">
          {data.imports.map((x) => <li key={x._id} className="flex flex-wrap justify-between gap-2"><span>{x.step} <span className="muted">({x.mode})</span></span><span className="muted">{x.status} · {n(x.counts?.upserted)} new · {n(x.counts?.modified)} updated{x.counts?.skipped ? ' · skipped (unchanged checksum)' : ''}{x.counts?.seconds != null ? ` · ${x.counts.seconds}s` : ''} · {x.startedAt ? timeAgo(x.startedAt) : ''}</span></li>)}
          {!data.imports.length && <li className="muted">No imports logged.</li>}
        </ul>
        <p className="muted mt-2 text-xs">Computed from the database in {data.computedInMs} ms. Run the pipeline with <code>node scripts/dataset/seed_india.mjs</code> (see DATASET_IMPORT_GUIDE.md).</p>
      </div>
    </div>
  );
}

function DatasetDishes() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [onlyDisabled, setOnlyDisabled] = useState(false);
  const [err, setErr] = useState('');
  const list = useApi(() => api.get('/admin/dataset/dishes', { params: { q: q || undefined, page, disabled: onlyDisabled ? 'true' : undefined } }).then((r) => r.data), [q, page, onlyDisabled]);
  const act = async (dishId, body) => {
    setErr('');
    try {
      await api.patch(`/admin/dataset/dishes/${encodeURIComponent(dishId)}`, body);
      list.reload();
    } catch (e) {
      setErr(errMsg(e));
    }
  };
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.limit)) : 1;
  return (
    <div className="card space-y-3 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold">Dish master</p>
        <input className="input max-w-xs" placeholder="Search dish name" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} maxLength={60} aria-label="Search dishes" />
        <label className="flex items-center gap-1"><input type="checkbox" checked={onlyDisabled} onChange={(e) => { setOnlyDisabled(e.target.checked); setPage(1); }} /> disabled only</label>
        {list.data && <span className="muted ml-auto">{n(list.data.total)} dishes</span>}
      </div>
      {err && <Notice tone="warn">{err}</Notice>}
      {list.loading ? <Spinner /> : list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="muted text-xs"><tr><th className="py-1 pr-2">ID</th><th className="pr-2">Name</th><th className="pr-2">Cuisine · section</th><th className="pr-2">Diet</th><th className="pr-2">Aliases</th><th className="pr-2">Origin · confidence</th><th /></tr></thead>
            <tbody className="divide-y dark:divide-gray-800">
              {list.data.items.map((d) => (
                <tr key={d.dishId} className={d.disabled ? 'opacity-50' : ''}>
                  <td className="py-1 pr-2 font-mono text-xs">{d.dishId}</td>
                  <td className="pr-2">{d.canonicalName}</td>
                  <td className="pr-2">{d.cuisine}{d.section ? ` · ${d.section}` : ''}</td>
                  <td className="pr-2">{d.foodType}{d.isVegan ? ' · vegan' : ''}{d.isJain ? ' · jain' : ''}</td>
                  <td className="max-w-[14rem] truncate pr-2" title={(d.aliases || []).map((a) => a.text).join(', ')}>{(d.aliases || []).length}</td>
                  <td className="pr-2">{d.origin || '—'} · {d.confidence || '—'}</td>
                  <td className="whitespace-nowrap">
                    {d.confidence !== 'admin-verified' && <button className="btn-ghost px-2 py-0.5 text-xs" onClick={() => act(d.dishId, { verified: true })}>Verify</button>}
                    <button className="btn-ghost px-2 py-0.5 text-xs" onClick={() => act(d.dishId, { disabled: !d.disabled })}>{d.disabled ? 'Enable' : 'Disable'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex items-center gap-2">
        <button className="btn-ghost px-2 py-1 text-xs" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
        <span className="muted text-xs">Page {page} / {pages}</span>
        <button className="btn-ghost px-2 py-1 text-xs" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</button>
      </div>
    </div>
  );
}

function Import() {
  const [file, setFile] = useState(null);
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  const logs = useApi(() => api.get('/admin/import-logs').then((r) => r.data.logs), []);
  const send = async (dryRun) => {
    if (!file) return;
    if (!dryRun && !window.confirm('Import these rows into the live database?')) return;
    const fd = new FormData();
    fd.append('file', file);
    setErr('');
    try {
      const { data } = await api.post(`/admin/import?dryRun=${dryRun}`, fd);
      setRes(data);
      logs.reload();
    } catch (e) {
      setErr(errMsg(e));
    }
  };
  return (
    <div className="space-y-4">
      <div className="card space-y-3 p-5 text-sm">
        <p className="font-semibold">Import listings (CSV or JSON in the MealScout template)</p>
        <p className="muted">Template: <code>datasets/metadata/listings_template.csv</code>. Required: Record_ID, Platform, Restaurant_ID, Restaurant_Name, Dish_Name, Food_Type, Base_Price, City, Locality, Latitude, Longitude, Data_Type, Collected_At. Leave unknown charges empty (never 0). Every imported price is stored as a new price observation.</p>
        <input type="file" accept=".csv,.json" onChange={(e) => setFile(e.target.files?.[0] || null)} aria-label="Dataset file" />
        <div className="flex gap-2">
          <button className="btn-outline" disabled={!file} onClick={() => send(true)}>Preview & validate</button>
          <button className="btn-primary" disabled={!file} onClick={() => send(false)}><Upload className="h-4 w-4" /> Import</button>
        </div>
        {err && <Notice tone="error">{err}</Notice>}
        {res && (
          <div className="space-y-2">
            <Notice tone={res.rejected ? 'warn' : 'ok'}>{res.dryRun ? 'Preview' : 'Imported'}: {res.accepted} accepted · {res.rejected} rejected · {res.duplicates} duplicates {res.created?.restaurants ? `· ${res.created.menuListingsUpserted} listings upserted` : ''}</Notice>
            {res.rejects?.length > 0 && <ul className="max-h-48 overflow-y-auto rounded-xl border p-2 text-xs dark:border-gray-800">{res.rejects.map((r) => <li key={r.line}>Line {r.line} ({r.record}): {r.reason}</li>)}</ul>}
          </div>
        )}
      </div>
      <div className="card p-4 text-sm">
        <p className="mb-2 font-semibold">Import history</p>
        <ul className="space-y-1">{logs.data?.map((l) => <li key={l._id}>{dateIN(l.createdAt)} · {l.fileName} · {l.dryRun ? 'preview' : 'import'} · {l.accepted}/{l.totalRows} accepted</li>)}</ul>
      </div>
    </div>
  );
}

function Coupons() {
  const { data, loading, reload } = useApi(() => api.get('/admin/coupons').then((r) => r.data.coupons), []);
  const blank = { code: '', platformId: 'swiggy', discountType: 'flat', value: '', minOrder: '', maxDiscount: '', description: '', expiresAt: '', firstOrderOnly: false, membershipRequired: false, verificationStatus: 'unverified', dataType: 'curated' };
  const [f, setF] = useState(blank);
  const [msg, setMsg] = useState(null);
  const create = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/coupons', {
        code: f.code, platformId: f.platformId, discountType: f.discountType, value: f.discountType === 'percentage' ? Number(f.value) : rupeesToPaise(f.value) || 0,
        minOrderPaise: rupeesToPaise(f.minOrder) || 0, maxDiscountPaise: f.maxDiscount ? rupeesToPaise(f.maxDiscount) : null, description: f.description, expiresAt: f.expiresAt,
        firstOrderOnly: f.firstOrderOnly, membershipRequired: f.membershipRequired, verificationStatus: f.verificationStatus, dataType: f.dataType,
      });
      setF(blank);
      setMsg({ tone: 'ok', text: 'Coupon created.' });
      reload();
    } catch (err) {
      setMsg({ tone: 'error', text: errMsg(err) });
    }
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <div className="space-y-4">
      <form onSubmit={create} className="card grid gap-3 p-4 text-sm sm:grid-cols-4">
        <input className="input" placeholder="CODE" value={f.code} onChange={set('code')} required aria-label="Code" />
        <select className="input" value={f.platformId} onChange={set('platformId')} aria-label="Platform">{Object.keys(PLATFORMS).filter((p) => p !== 'other').map((p) => <option key={p}>{p}</option>)}</select>
        <select className="input" value={f.discountType} onChange={set('discountType')} aria-label="Type"><option value="flat">Flat ₹</option><option value="percentage">Percentage %</option><option value="free_delivery">Free delivery</option></select>
        <input className="input" type="number" min="0" placeholder={f.discountType === 'percentage' ? '%' : '₹ value'} value={f.value} onChange={set('value')} aria-label="Value" />
        <input className="input" type="number" min="0" placeholder="Min order ₹" value={f.minOrder} onChange={set('minOrder')} aria-label="Minimum order" />
        <input className="input" type="number" min="0" placeholder="Max discount ₹" value={f.maxDiscount} onChange={set('maxDiscount')} aria-label="Maximum discount" />
        <input className="input" type="date" required value={f.expiresAt} onChange={set('expiresAt')} aria-label="Expires" />
        <select className="input" value={f.verificationStatus} onChange={set('verificationStatus')} aria-label="Verification"><option>unverified</option><option>verified</option><option>simulated</option></select>
        <input className="input sm:col-span-2" placeholder="Description / conditions" value={f.description} onChange={set('description')} aria-label="Description" />
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.firstOrderOnly} onChange={set('firstOrderOnly')} /> First order only</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.membershipRequired} onChange={set('membershipRequired')} /> Membership</label>
        {msg && <div className="sm:col-span-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
        <button className="btn-primary sm:col-span-4"><Plus className="h-4 w-4" /> Add coupon</button>
      </form>
      {loading ? <Spinner /> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-muted dark:bg-gray-950"><tr><th className="p-2">Code</th><th>Platform</th><th>Type</th><th>Value</th><th>Min</th><th>Expires</th><th>Status</th><th>Data</th><th></th></tr></thead>
            <tbody>
              {data.map((c) => (
                <tr key={c._id} className="border-t border-gray-100 dark:border-gray-800">
                  <td className="p-2 font-mono font-bold">{c.code}</td>
                  <td><PlatformBadge id={c.platformId} /></td>
                  <td>{c.discountType}</td>
                  <td>{c.discountType === 'percentage' ? `${c.value}%` : inr(c.value)}</td>
                  <td>{inr(c.minOrderPaise)}</td>
                  <td className={new Date(c.expiresAt) < new Date() ? 'text-red-600' : ''}>{dateIN(c.expiresAt)}</td>
                  <td>{c.status}</td>
                  <td><DataBadge type={c.dataType} /></td>
                  <td><button className="btn-ghost p-1.5 text-red-600" onClick={() => window.confirm(`Delete ${c.code}?`) && api.delete(`/admin/coupons/${c._id}?confirm=yes`).then(reload)} aria-label={`Delete ${c.code}`}><Trash2 className="h-4 w-4" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Menu() {
  const [rid, setRid] = useState('R0001');
  const { data, loading, error, reload } = useApi(() => api.get('/admin/menu', { params: { restaurantId: rid, limit: 100 } }).then((r) => r.data), [rid]);
  const [msg, setMsg] = useState(null);
  const update = async (l, patch) => {
    try {
      await api.put(`/admin/menu/${l._id}`, patch);
      reload();
    } catch (e) {
      setMsg({ tone: 'error', text: errMsg(e) });
    }
  };
  const simulate = async (l) => {
    try {
      const { data: r } = await api.post('/admin/observations/simulate', { listingId: l._id, changePct: -15 });
      setMsg({ tone: 'ok', text: `New simulated observation: ${inr(r.newPricePaise)} · alerts triggered: ${r.alerts.triggered}` });
      reload();
    } catch (e) {
      setMsg({ tone: 'error', text: errMsg(e) });
    }
  };
  return (
    <div className="space-y-3">
      <div className="flex items-end gap-2">
        <label><span className="label">Restaurant ID</span><input className="input w-40" value={rid} onChange={(e) => setRid(e.target.value.trim())} /></label>
        <span className="muted text-sm">{data && `${data.total} listings`}</span>
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {loading ? <Spinner /> : error ? <ErrorState message={error} /> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-muted dark:bg-gray-950"><tr><th className="p-2">Platform</th><th>Dish (as listed)</th><th>Price</th><th>Packaging</th><th>Available</th><th>Updated</th><th></th></tr></thead>
            <tbody>
              {data.listings.map((l) => (
                <tr key={l._id} className="border-t border-gray-100 dark:border-gray-800">
                  <td className="p-2"><PlatformBadge id={l.platformId} /></td>
                  <td>{l.externalName}</td>
                  <td><input className="input w-24" type="number" defaultValue={l.pricePaise / 100} onBlur={(e) => Number(e.target.value) * 100 !== l.pricePaise && update(l, { pricePaise: Math.round(Number(e.target.value) * 100) })} aria-label="Price ₹" /></td>
                  <td>{l.packagingPaise == null ? <span className="text-amber-700">unknown</span> : inr(l.packagingPaise)}</td>
                  <td><input type="checkbox" checked={l.available} onChange={(e) => update(l, { available: e.target.checked })} aria-label="Available" /></td>
                  <td className="muted text-xs">{timeAgo(l.collectedAt)}</td>
                  <td><button className="btn-ghost text-xs" title="Demo: record a simulated -15% observation to test alerts" onClick={() => simulate(l)}><Zap className="h-3.5 w-3.5" /> Simulate drop</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Users() {
  const { data, loading, reload } = useApi(() => api.get('/admin/users').then((r) => r.data), []);
  if (loading) return <Spinner />;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-gray-50 text-xs uppercase text-muted dark:bg-gray-950"><tr><th className="p-2">Name</th><th>Email</th><th>Role</th><th>2FA</th><th>Status</th><th>Joined</th><th></th></tr></thead>
        <tbody>
          {data.users.map((u) => (
            <tr key={u.id} className="border-t border-gray-100 dark:border-gray-800">
              <td className="p-2">{u.name}</td><td>{u.email}</td><td>{u.role}</td><td>{u.twoFactorEnabled ? 'on' : 'off'}</td><td>{u.status}</td><td>{dateIN(u.createdAt)}</td>
              <td>{u.role !== 'admin' && <button className="text-xs underline" onClick={() => window.confirm(`${u.status === 'active' ? 'Suspend' : 'Reactivate'} ${u.email}?`) && api.put(`/admin/users/${u.id}/status`, { status: u.status === 'active' ? 'suspended' : 'active' }).then(reload)}>{u.status === 'active' ? 'Suspend' : 'Reactivate'}</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Logs() {
  const [cat, setCat] = useState('');
  const { data, loading } = useApi(() => api.get('/admin/security-logs', { params: cat ? { category: cat } : {} }).then((r) => r.data.logs), [cat]);
  return (
    <div className="space-y-3">
      <select className="input w-48" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="">All categories</option>{['auth', 'security', 'admin', 'data', 'integration'].map((c) => <option key={c}>{c}</option>)}</select>
      {loading ? <Spinner /> : (
        <ul className="card divide-y divide-gray-100 text-sm dark:divide-gray-800">
          {data.map((l) => <li key={l._id} className="flex flex-wrap gap-2 p-2"><span className="muted w-40">{new Date(l.createdAt).toLocaleString('en-IN')}</span><span className="chip border-gray-200">{l.category}</span><code>{l.action}</code><span className="muted">{l.target}</span><span className="muted ml-auto">{l.ip}</span></li>)}
        </ul>
      )}
    </div>
  );
}

function Integrations() {
  const { data, loading } = useApi(() => api.get('/admin/integration-status').then((r) => r.data), []);
  const ds = useApi(() => api.get('/admin/data-status').then((r) => r.data), []);
  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {data.adapters.map((a) => {
          const s = data.stats.find((x) => x.platformId === a.platformId) || {};
          return (
            <div key={a.platformId} className="card space-y-1 p-4 text-sm">
              <div className="flex items-center gap-2"><PlatformBadge id={a.platformId} size="lg" /><span className="chip border-gray-200">mode: {a.mode}</span></div>
              <p>{a.notes}</p>
              {a.partnerProgram && <p className="muted text-xs">Partner route: {a.partnerProgram} – {a.partnerStatus}</p>}
              <p className="muted text-xs">calls {s.calls} · failures {s.failures} · avg {s.avgMs ?? '–'} ms {s.lastError ? `· last error: ${s.lastError}` : ''}</p>
            </div>
          );
        })}
      </div>
      {ds.data && (
        <div className="card p-4 text-sm">
          <p className="mb-2 font-semibold">Data status</p>
          <ul>{ds.data.byDataType.map((d) => <li key={d._id}><DataBadge type={d._id} /> {d.count} listings · {dateIN(d.oldest)} → {dateIN(d.newest)}</li>)}</ul>
          <p className="muted mt-2">Unknown packaging: {ds.data.quality.listingsWithUnknownPackaging} · unavailable: {ds.data.quality.unavailableListings} · expired coupons: {ds.data.quality.expiredCoupons}</p>
        </div>
      )}
    </div>
  );
}
