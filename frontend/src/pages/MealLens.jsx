import { useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, PieChart, Pie, Cell, CartesianGrid } from 'recharts';
import { Upload, Download, Plus, Trash2 } from 'lucide-react';
import { api, errMsg } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { Spinner, ErrorState, EmptyState, Notice, PlatformBadge } from '../components/ui.jsx';
import { inr, PLATFORMS, platformName, dateIN, rupeesToPaise } from '../utils/format.js';

export default function MealLens() {
  const [months, setMonths] = useState(6);
  const an = useApi(() => api.get('/expenses/analytics', { params: { months } }).then((r) => r.data), [months]);
  const ex = useApi(() => api.get('/expenses').then((r) => r.data.expenses), []);
  const reload = () => (an.reload(), ex.reload());
  return (
    <div className="container-page space-y-6 py-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <h1 className="h1">Meal Lens</h1>
          <p className="muted text-sm">Your food spending, from expenses you add or import. MealScout never reads your delivery-app accounts.</p>
        </div>
        <select className="input w-auto" value={months} onChange={(e) => setMonths(Number(e.target.value))} aria-label="Period">
          {[1, 3, 6, 12].map((m) => <option key={m} value={m}>Last {m} month{m > 1 ? 's' : ''}</option>)}
        </select>
      </div>
      {an.loading ? <Spinner /> : an.error ? <ErrorState message={an.error} onRetry={an.reload} /> : <Analytics a={an.data} />}
      <div className="grid gap-6 lg:grid-cols-2">
        <AddExpense onDone={reload} />
        <div className="space-y-4">
          <Budget onDone={an.reload} />
          <ImportExport onDone={reload} />
        </div>
      </div>
      <section className="space-y-2">
        <h2 className="h2">Expenses</h2>
        {ex.loading ? <Spinner /> : !ex.data?.length ? <EmptyState title="No expenses yet">Add your first order above or import a CSV.</EmptyState> : (
          <ul className="card divide-y divide-gray-100 dark:divide-gray-800">
            {ex.data.map((e) => (
              <li key={e._id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                <span className="muted w-24">{dateIN(e.orderedAt)}</span>
                <PlatformBadge id={e.platformId} />
                <span className="flex-1">{e.restaurantName} {e.items?.length ? <span className="muted">· {e.items.map((i) => i.name).join(', ')}</span> : null}</span>
                {e.discountPaise > 0 && <span className="text-save">−{inr(e.discountPaise)}</span>}
                <strong>{inr(e.totalPaise)}</strong>
                <button className="btn-ghost p-1.5 text-red-600" onClick={() => api.delete(`/expenses/${e._id}`).then(reload)} aria-label="Delete expense"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Analytics({ a }) {
  const t = a.totals;
  const monthly = a.monthly.map((m) => ({ month: m._id, total: m.total / 100 }));
  const plat = a.byPlatform.map((p) => ({ name: platformName(p._id), value: p.total / 100, color: PLATFORMS[p._id]?.color || '#94A3B8' }));
  return (
    <div className="space-y-4">
      {a.budget?.warning && <Notice tone="warn">You’ve used {a.budget.pct}% of your monthly budget ({inr(a.budget.spentPaise)} of {inr(a.budget.limitPaise)}).</Notice>}
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ['Total spent', inr(t.totalPaise)],
          ['Orders', t.orders],
          ['Average order', inr(t.avgOrderPaise)],
          ['Fees paid', inr(t.feesPaise)],
          ['Confirmed savings', inr(t.confirmedSavingsPaise)],
          ['Potential savings found', inr(a.potentialSavings.totalPaise)],
        ].map(([k, v]) => (
          <div key={k} className="card p-3"><p className="muted text-xs">{k}</p><p className="text-lg font-black">{v}</p></div>
        ))}
      </div>
      {t.orders === 0 ? null : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="card p-4 lg:col-span-2">
            <p className="mb-2 font-semibold">Monthly spending</p>
            <div className="h-64" role="img" aria-label="Monthly spending bar chart">
              <ResponsiveContainer>
                <BarChart data={monthly}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${v}`} />
                  <Tooltip formatter={(v) => `₹${v}`} />
                  <Bar dataKey="total" fill="#F97316" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="card p-4">
            <p className="mb-2 font-semibold">By platform</p>
            <div className="h-64" role="img" aria-label="Spending by platform">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={plat} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} label={(d) => d.name}>
                    {plat.map((p) => <Cell key={p.name} fill={p.color} />)}
                  </Pie>
                  <Tooltip formatter={(v) => `₹${v}`} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="card p-4">
            <p className="mb-2 font-semibold">Top restaurants</p>
            <ul className="space-y-1 text-sm">{a.byRestaurant.map((r) => <li key={r._id} className="flex justify-between"><span>{r._id || '—'}</span><span>{inr(r.total)} · {r.orders}×</span></li>)}</ul>
          </div>
          <div className="card p-4">
            <p className="mb-2 font-semibold">Frequent dishes</p>
            <ul className="space-y-1 text-sm capitalize">{a.frequentDishes.map((d) => <li key={d._id} className="flex justify-between"><span>{d._id}</span><span>{d.count}×</span></li>)}</ul>
          </div>
        </div>
      )}
      <p className="muted text-xs">{a.note} {a.potentialSavings.note}</p>
    </div>
  );
}

function AddExpense({ onDone }) {
  const empty = { orderedAt: new Date().toISOString().slice(0, 10), platformId: 'swiggy', restaurantName: '', items: '', itemTotal: '', fees: '', tax: '', discount: '', total: '' };
  const [f, setF] = useState(empty);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/expenses', {
        orderedAt: f.orderedAt, platformId: f.platformId, restaurantName: f.restaurantName || undefined,
        items: f.items.split(',').map((s) => s.trim()).filter(Boolean).map((name) => ({ name, quantity: 1 })),
        itemTotalPaise: rupeesToPaise(f.itemTotal) || 0, feesPaise: rupeesToPaise(f.fees) || 0, taxPaise: rupeesToPaise(f.tax) || 0, discountPaise: rupeesToPaise(f.discount) || 0, totalPaise: rupeesToPaise(f.total),
      });
      setF(empty);
      setMsg({ tone: 'ok', text: 'Expense added.' });
      onDone();
    } catch (err) {
      setMsg({ tone: 'error', text: errMsg(err) });
    }
  };
  return (
    <form onSubmit={submit} className="card grid grid-cols-2 gap-3 p-4">
      <p className="col-span-2 font-semibold">Add an order</p>
      <label><span className="label">Date</span><input type="date" className="input" value={f.orderedAt} onChange={set('orderedAt')} required /></label>
      <label><span className="label">Platform</span><select className="input" value={f.platformId} onChange={set('platformId')}>{Object.keys(PLATFORMS).map((p) => <option key={p} value={p}>{platformName(p)}</option>)}</select></label>
      <label className="col-span-2"><span className="label">Restaurant</span><input className="input" value={f.restaurantName} onChange={set('restaurantName')} maxLength={120} /></label>
      <label className="col-span-2"><span className="label">Items (comma separated)</span><input className="input" value={f.items} onChange={set('items')} placeholder="Chicken Biryani, Gulab Jamun" /></label>
      {[['itemTotal', 'Item total ₹'], ['fees', 'Fees ₹'], ['tax', 'Tax ₹'], ['discount', 'Discount ₹']].map(([k, l]) => <label key={k}><span className="label">{l}</span><input type="number" min="0" step="0.01" className="input" value={f[k]} onChange={set(k)} /></label>)}
      <label className="col-span-2"><span className="label">Total paid ₹ *</span><input type="number" min="0" step="0.01" className="input" value={f.total} onChange={set('total')} required /></label>
      {msg && <div className="col-span-2"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <button className="btn-primary col-span-2"><Plus className="h-4 w-4" /> Add expense</button>
      <p className="muted col-span-2 text-xs">Tip: copy totals from your order receipt. Don’t paste card numbers or personal addresses.</p>
    </form>
  );
}

function Budget({ onDone }) {
  const { data, reload } = useApi(() => api.get('/budgets').then((r) => r.data.budget), []);
  const [v, setV] = useState('');
  const save = async () => {
    await api.put('/budgets', { monthlyLimitPaise: v === '' ? null : rupeesToPaise(v), warnAtPct: 80 });
    reload();
    onDone();
  };
  return (
    <div className="card space-y-2 p-4">
      <p className="font-semibold">Monthly budget</p>
      <p className="muted text-sm">Current: {data?.monthlyLimitPaise ? inr(data.monthlyLimitPaise) : 'not set'} · warning at {data?.warnAtPct ?? 80}%</p>
      <div className="flex gap-2">
        <input className="input" type="number" min="0" placeholder="e.g. 4000" value={v} onChange={(e) => setV(e.target.value)} aria-label="Monthly budget in rupees" />
        <button className="btn-primary" onClick={save}>Save</button>
      </div>
    </div>
  );
}

function ImportExport({ onDone }) {
  const [msg, setMsg] = useState(null);
  const upload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const { data } = await api.post('/expenses/import', fd);
      setMsg({ tone: data.rejected ? 'warn' : 'ok', text: `Imported ${data.imported}; rejected ${data.rejected}.` });
      onDone();
    } catch (err) {
      setMsg({ tone: 'error', text: errMsg(err) });
    }
    e.target.value = '';
  };
  return (
    <div className="card space-y-2 p-4">
      <p className="font-semibold">Import / export</p>
      <p className="muted text-xs">CSV columns: Date, Platform, Restaurant, Items (; separated), Item_Total, Fees, Tax, Discount, Total</p>
      <div className="flex flex-wrap gap-2">
        <label className="btn-outline cursor-pointer"><Upload className="h-4 w-4" /> Import CSV<input type="file" accept=".csv" className="sr-only" onChange={upload} /></label>
        <a className="btn-outline" href={(import.meta.env.VITE_API_URL || '') + '/api/expenses/export'}><Download className="h-4 w-4" /> Export CSV</a>
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </div>
  );
}
