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
    <div className="container-wide space-y-12 pb-20 pt-6 sm:pt-10">
      <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
        <div className="basis-full sm:flex-1 sm:basis-auto">
          <h1 className="text-[2.9rem] leading-none text-ms-ink sm:text-7xl">Meal Lens</h1>
          <p className="mt-3 max-w-xl text-ms-slate sm:text-lg">Your food spending, from expenses you add or import. MealScout never reads your delivery-app accounts.</p>
        </div>
        <select className="input min-h-[46px] w-auto" value={months} onChange={(e) => setMonths(Number(e.target.value))} aria-label="Period">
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
      <section className="space-y-4">
        <h2 className="text-3xl text-ms-ink sm:text-5xl">Orders</h2>
        {ex.loading ? <Spinner /> : !ex.data?.length ? <EmptyState title="No expenses yet">Add your first order above or import a CSV.</EmptyState> : (
          <ul className="divide-y divide-ms-border">
            {ex.data.map((e) => (
              <li key={e._id} className="flex flex-wrap items-center gap-3 py-3 text-[15px]">
                <span className="w-24 text-ms-slate">{dateIN(e.orderedAt)}</span>
                <PlatformBadge id={e.platformId} />
                <span className="min-w-0 flex-1">{e.restaurantName} {e.items?.length ? <span className="text-ms-slate">{e.items.map((i) => i.name).join(', ')}</span> : null}</span>
                {e.discountPaise > 0 && <span className="text-save">−{inr(e.discountPaise)}</span>}
                <strong>{inr(e.totalPaise)}</strong>
                <button className="flex h-11 w-11 items-center justify-center rounded-full text-ms-slate hover:bg-ms-paper hover:text-red-700" onClick={() => api.delete(`/expenses/${e._id}`).then(reload)} aria-label="Delete expense"><Trash2 className="h-4 w-4" /></button>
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
  const plat = a.byPlatform.map((p) => ({ name: platformName(p._id), value: p.total / 100, color: PLATFORMS[p._id]?.color || '#9C978A' }));
  return (
    <div className="space-y-4">
      {a.budget?.warning && <Notice tone="warn">You’ve used {a.budget.pct}% of your monthly budget ({inr(a.budget.spentPaise)} of {inr(a.budget.limitPaise)}).</Notice>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 rounded-[32px] bg-forest p-7 text-ivory sm:p-10 lg:grid-cols-[1fr_1.5fr]">
        <div>
          <p className="text-lg text-sage">Total spent</p>
          <p className="text-6xl font-bold tabular-nums tracking-tight sm:text-7xl">{inr(t.totalPaise)}</p>
          <p className="mt-2 text-sage">{t.orders === 0 ? 'No orders in this period' : `over ${t.orders} ${t.orders === 1 ? 'order' : 'orders'}`}</p>
        </div>
        <dl className="grid grid-cols-2 gap-x-8 gap-y-6 self-end">
          {[
            ['Average order', inr(t.avgOrderPaise)],
            ['Paid in fees', inr(t.feesPaise)],
            ['Savings you confirmed', inr(t.confirmedSavingsPaise)],
            ['Savings you could have had', inr(a.potentialSavings.totalPaise)],
          ].map(([k, v]) => <div key={k}><dt className="text-[15px] leading-snug text-sage">{k}</dt><dd className="text-2xl font-bold tabular-nums sm:text-3xl">{v}</dd></div>)}
        </dl>
      </div>
      {t.orders === 0 ? null : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="card p-5 sm:p-7 lg:col-span-2">
            <h2 className="mb-4 text-2xl text-ms-ink">Monthly spending</h2>
            <div className="h-64" role="img" aria-label="Monthly spending bar chart">
              <ResponsiveContainer>
                <BarChart data={monthly}>
                  <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.12} />
                  <XAxis dataKey="month" tick={{ fontSize: 13, fill: 'currentColor' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 13, fill: 'currentColor' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${v}`} />
                  <Tooltip formatter={(v) => `₹${v}`} />
                  <Bar dataKey="total" fill="#FF641E" radius={[8, 8, 0, 0]} maxBarSize={56} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="card p-5 sm:p-7">
            <h2 className="mb-4 text-2xl text-ms-ink">By platform</h2>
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
          <div className="card p-5 sm:p-7">
            <h2 className="mb-4 text-2xl text-ms-ink">Top restaurants</h2>
            <ul className="space-y-2 text-[15px] text-ms-ink">{a.byRestaurant.map((r) => <li key={r._id} className="flex justify-between"><span>{r._id || '—'}</span><span className="tabular-nums">{inr(r.total)} in {r.orders} {r.orders === 1 ? 'order' : 'orders'}</span></li>)}</ul>
          </div>
          <div className="card p-5 sm:p-7">
            <h2 className="mb-4 text-2xl text-ms-ink">Frequent dishes</h2>
            <ul className="space-y-2 text-[15px] capitalize text-ms-ink">{a.frequentDishes.map((d) => <li key={d._id} className="flex justify-between"><span>{d._id}</span><span>{d.count}×</span></li>)}</ul>
          </div>
        </div>
      )}
      <p className="text-[13px] leading-relaxed text-ms-slate">{a.note} {a.potentialSavings.note}</p>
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
    <form onSubmit={submit} className="card grid grid-cols-2 gap-4 p-5 sm:p-8">
      <h2 className="col-span-2 text-3xl text-ms-ink">Add an order</h2>
      <label><span className="label">Date</span><input type="date" className="input" value={f.orderedAt} onChange={set('orderedAt')} required /></label>
      <label><span className="label">Platform</span><select className="input" value={f.platformId} onChange={set('platformId')}>{Object.keys(PLATFORMS).map((p) => <option key={p} value={p}>{platformName(p)}</option>)}</select></label>
      <label className="col-span-2"><span className="label">Restaurant</span><input className="input" value={f.restaurantName} onChange={set('restaurantName')} maxLength={120} /></label>
      <label className="col-span-2"><span className="label">Items (comma separated)</span><input className="input" value={f.items} onChange={set('items')} placeholder="Chicken Biryani, Gulab Jamun" /></label>
      {[['itemTotal', 'Item total ₹'], ['fees', 'Fees ₹'], ['tax', 'Tax ₹'], ['discount', 'Discount ₹']].map(([k, l]) => <label key={k}><span className="label">{l}</span><input type="number" min="0" step="0.01" className="input" value={f[k]} onChange={set(k)} /></label>)}
      <label className="col-span-2"><span className="label">Total paid ₹ *</span><input type="number" min="0" step="0.01" className="input" value={f.total} onChange={set('total')} required /></label>
      {msg && <div className="col-span-2"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <button className="btn-primary col-span-2 min-h-[50px]"><Plus className="h-4 w-4" /> Add expense</button>
      <p className="col-span-2 text-[13px] text-ms-slate">Tip: copy totals from your order receipt. Don’t paste card numbers or personal addresses.</p>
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
    <div className="card space-y-3 p-5 text-[15px] sm:p-8">
      <h2 className="text-3xl text-ms-ink">Monthly budget</h2>
      <p className="muted text-sm">{data?.monthlyLimitPaise ? `${inr(data.monthlyLimitPaise)} a month` : 'No budget set'}, with a warning at {data?.warnAtPct ?? 80}%</p>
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
    <div className="card space-y-3 p-5 text-[15px] sm:p-8">
      <h2 className="text-3xl text-ms-ink">Import or export</h2>
      <p className="text-[13px] leading-relaxed text-ms-slate">CSV columns: Date, Platform, Restaurant, Items (; separated), Item_Total, Fees, Tax, Discount, Total</p>
      <div className="flex flex-wrap gap-2">
        <label className="btn-outline cursor-pointer"><Upload className="h-4 w-4" /> Import CSV<input type="file" accept=".csv" className="sr-only" onChange={upload} /></label>
        <a className="btn-outline" href={(import.meta.env.VITE_API_URL || '') + '/api/expenses/export'}><Download className="h-4 w-4" /> Export CSV</a>
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </div>
  );
}
