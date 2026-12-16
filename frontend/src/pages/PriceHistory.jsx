import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { Spinner, ErrorState, PlatformBadge, DataBadge, EmptyState, Notice } from '../components/ui.jsx';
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
    <div className="container-page max-w-4xl space-y-5 py-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1">
          <h1 className="h1">{l.dishName}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2"><PlatformBadge id={l.platformId} /> <DataBadge type={l.dataType} /></div>
        </div>
        <AlertButton listingId={l.id} label={l.dishName} currentPaise={l.currentPricePaise} />
      </div>
      <div className="grid gap-3 sm:grid-cols-5">
        {[['Current', l.currentPricePaise], ['Lowest', data.stats?.min], ['Highest', data.stats?.max], ['Average', data.stats?.mean]].map(([k, v]) => (
          <div key={k} className="card p-3"><p className="muted text-xs">{k}</p><p className="text-lg font-bold">{inr(v)}</p></div>
        ))}
        <div className="card p-3"><p className="muted text-xs">Deal Intelligence</p><span className={`chip mt-1 border-transparent ${cls}`}>{label}</span></div>
      </div>
      <p className="muted text-sm">{data.deal.explanation}</p>
      <div className="flex gap-2" role="tablist">
        {['7', '30', '90', 'all'].map((d) => <button key={d} role="tab" aria-selected={days === d} className={`chip ${days === d ? 'border-brand bg-brand text-white' : 'border-gray-300'}`} onClick={() => setDays(d)}>{d === 'all' ? 'All' : `${d} days`}</button>)}
      </div>
      <div className="card p-4">{data.observations.length ? <PriceHistoryChart observations={data.observations} /> : <EmptyState title="No observations in this range" />}</div>
      {data.changes.length > 0 && (
        <div className="card p-4">
          <p className="mb-2 font-semibold">Price changes</p>
          <ul className="space-y-1 text-sm">{data.changes.slice(-10).reverse().map((c, i) => <li key={i}>{dateIN(c.at)}: {inr(c.fromPaise)} → <strong className={c.toPaise < c.fromPaise ? 'text-save' : 'text-red-600'}>{inr(c.toPaise)}</strong></li>)}</ul>
        </div>
      )}
      <Notice>{data.note} {l.dataType === 'simulated' && 'This history is simulated development data.'}</Notice>
    </div>
  );
}
