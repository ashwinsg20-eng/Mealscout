import { Link, useSearchParams } from 'react-router-dom';
import { Link2 } from 'lucide-react';
import { api } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { Spinner, ErrorState, PlatformBadge, Notice } from '../components/ui.jsx';
import SearchBar from '../components/SearchBar.jsx';

export default function LinkResolve() {
  const [sp] = useSearchParams();
  const url = sp.get('url') || (sp.get('text') || '').match(/https?:\/\/\S+/)?.[0] || '';
  const { data, loading, error } = useApi(() => api.post('/foods/resolve-url', { url }).then((r) => r.data), [url], { enabled: Boolean(url) });
  return (
    <div className="container-page max-w-3xl space-y-4 py-6">
      <h1 className="h1 flex items-center gap-2"><Link2 className="h-6 w-6 text-brand" /> Compare from a link</h1>
      <p className="muted break-all text-sm">{url || 'No link provided.'}</p>
      {loading && <Spinner label="Reading the link…" />}
      {error && <ErrorState message={error} />}
      {data && (
        <div className="card space-y-3 p-5">
          <div className="flex items-center gap-2"><span className="text-sm">Detected platform:</span> <PlatformBadge id={data.platformId} size="lg" /></div>
          {data.restaurant && <p className="text-sm">Restaurant guess: <strong>{data.restaurant}</strong></p>}
          {data.dishes.length ? (
            <div className="space-y-2">
              <p className="text-sm font-semibold">Is it one of these dishes?</p>
              {data.dishes.map((d) => <Link key={d.dishId} to={`/compare/${d.dishId}`} className="btn-outline mr-2">{d.name}</Link>)}
            </div>
          ) : (
            <Notice tone="warn">We couldn’t identify the dish from this link. Search for it below.</Notice>
          )}
          <p className="muted text-xs">{data.note}</p>
        </div>
      )}
      <SearchBar initial={data?.query || ''} />
    </div>
  );
}
