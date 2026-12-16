import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { Spinner, ErrorState, PlatformBadge, Notice } from '../components/ui.jsx';
import SearchBar from '../components/SearchBar.jsx';

export default function LinkResolve() {
  const [sp] = useSearchParams();
  const url = sp.get('url') || (sp.get('text') || '').match(/https?:\/\/\S+/)?.[0] || '';
  const { data, loading, error } = useApi(() => api.post('/foods/resolve-url', { url }).then((r) => r.data), [url], { enabled: Boolean(url) });
  return (
    <div className="container-page max-w-3xl space-y-6 pb-24 pt-8 sm:pt-14">
      <h1 className="text-[2.7rem] leading-[1.02] text-ms-ink sm:text-6xl">Compare from a link</h1>
      <p className="break-all text-ms-slate">{url || 'No link provided.'}</p>
      {loading && <Spinner label="Reading the link…" />}
      {error && <ErrorState message={error} />}
      {data && (
        <div className="card space-y-4 p-6 sm:p-8 text-[15px] text-ms-ink">
          <div className="flex items-center gap-2"><span className="text-sm">Detected platform:</span> <PlatformBadge id={data.platformId} size="lg" /></div>
          {data.restaurant && <p className="text-sm">Restaurant guess: <strong>{data.restaurant}</strong></p>}
          {data.dishes.length ? (
            <div className="space-y-2">
              <p className="text-sm font-semibold">Is it one of these dishes?</p>
              {data.dishes.map((d) => <Link key={d.dishId} to={`/compare/${d.dishId}`} className="btn-outline mb-2 mr-2 min-h-[44px]">{d.name}</Link>)}
            </div>
          ) : (
            <Notice tone="warn">We couldn’t identify the dish from this link. Search for it below.</Notice>
          )}
          <p className="text-[13px] text-ms-slate">{data.note}</p>
        </div>
      )}
      <SearchBar initial={data?.query || ''} />
    </div>
  );
}
