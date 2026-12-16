import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { Spinner, ErrorState, PlatformBadge, DataBadge, EmptyState } from '../components/ui.jsx';
import { AlertButton } from '../components/ActionButtons.jsx';
import PriceHistoryChart from '../components/PriceHistoryChart.jsx';
import { inr, dateIN } from '../utils/format.js';

const DEAL = { excellent: ['Excellent price', 'bg-save text-white'], good: ['Good price', 'bg-save-100 text-save-700'], average: ['Average price', 'bg-gray-100 text-gray-700'], higher_than_usual: ['Higher than usual', 'bg-red-100 text-red-700'], insufficient_data: ['Not enough history', 'bg-gray-100 text-gray-600'] };

export default function PriceHistory() {
  const { listingId } = useParams();
  const [days, setDays] = useState('90');
  const { data, loading, error, reload } = useApi(() => api.get('/prices/history', { params: { listingId, days } }).then((r) => r.data), [listingId, days]);
  if (loading && !data) return <Spinner />;
  if (error) return <div className="container-page py-6"><ErrorState message={error} onRetry={reload} /></div>;
  const l = data.listing;
  const [label, cls] = DEAL[data.deal.label] || [data.deal.label, ''];
  return (
    <div className="container-wide max-w-6xl space-y-8 pb-20 pt-6 sm:pt-10">
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <h1 className="text-[2.6rem] leading-[1.02] text-ms-ink sm:text-6xl">{l.dishName}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-2"><PlatformBadge id={l.platformId} /> <DataBadge type={l.dataType} /></div>
        </div>
        <AlertButton listingId={l.id} label={l.dishName} currentPaise={l.currentPricePaise} />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-6 md:grid-cols-[auto_1fr]">
        <div>
          <p className="text-ms-slate">Menu price now</p>
          <p className="text-6xl font-bold tabular-nums tracking-tight text-ms-ink">{inr(l.currentPricePaise)}</p>
          <span className={`chip mt-3 border-transparent px-4 py-1.5 text-sm ${cls}`}>{label}</span>
        </div>
        <div className="self-end">
          <dl className="grid grid-cols-3 gap-4">
            {[['Lowest', data.stats?.min], ['Average', data.stats?.mean], ['Highest', data.stats?.max]].map(([k, v]) => <div key={k}><dt className="text-ms-slate">{k}</dt><dd className="text-xl font-bold tabular-nums text-ms-ink sm:text-2xl">{inr(v)}</dd></div>)}
          </dl>
          <p className="mt-4 max-w-xl text-ms-slate">{data.deal.explanation}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Period">
        {['7', '30', '90', 'all'].map((d) => <button key={d} role="tab" aria-selected={days === d} className={`tab-pill ${days === d ? 'bg-forest text-ivory dark:bg-sage dark:text-forest' : 'bg-ms-paper text-ms-ink hover:bg-sage dark:hover:bg-white/10'}`} onClick={() => setDays(d)}>{d === 'all' ? 'All' : `${d} days`}</button>)}
      </div>
      <div className="card p-4 pt-6 sm:p-8">{data.observations.length ? <PriceHistoryChart observations={data.observations} /> : <EmptyState title="No observations in this range" />}</div>
      {data.changes.length > 0 && (
        <div>
          <h2 className="mb-3 text-3xl text-ms-ink">Price changes</h2>
          <ul className="max-w-xl divide-y divide-ms-border text-[15px] text-ms-ink">{data.changes.slice(-10).reverse().map((c, i) => <li key={i} className="flex justify-between gap-4 py-2.5"><span className="text-ms-slate">{dateIN(c.at)}</span><span className="tabular-nums">{inr(c.fromPaise)} to <strong className={c.toPaise < c.fromPaise ? 'text-[#287A4D] dark:text-sage' : 'text-red-700 dark:text-red-300'}>{inr(c.toPaise)}</strong></span></li>)}</ul>
        </div>
      )}
      <p className="text-[13px] leading-relaxed text-ms-slate">{data.note} {l.dataType === 'simulated' && 'This history is simulated development data.'}</p>
    </div>
  );
}
