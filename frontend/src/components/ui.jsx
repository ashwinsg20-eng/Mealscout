import { AlertTriangle, Inbox, Loader2, Star, X, Info } from 'lucide-react';
import { useEffect } from 'react';
import { PLATFORMS, DIET_DOT, DATA_TYPE_LABEL, BADGE_LABEL } from '../utils/format.js';

export const Spinner = ({ label = 'Loading…', className = '' }) => (
  <div role="status" className={`flex items-center justify-center gap-2 py-10 text-muted ${className}`}>
    <Loader2 className="h-5 w-5 animate-spin text-brand" aria-hidden /> <span className="text-sm">{label}</span>
  </div>
);

export const Skeleton = ({ className = 'h-24' }) => <div className={`animate-pulse rounded-2xl bg-gray-200/70 dark:bg-gray-800 ${className}`} />;

export const EmptyState = ({ title = 'Nothing here yet', children, icon: Icon = Inbox }) => (
  <div className="card flex flex-col items-center gap-2 p-10 text-center">
    <Icon className="h-10 w-10 text-gray-300" aria-hidden />
    <p className="font-semibold">{title}</p>
    {children && <div className="muted max-w-md text-sm">{children}</div>}
  </div>
);

export const ErrorState = ({ message, onRetry }) => (
  <div role="alert" className="card flex flex-col items-center gap-3 border border-red-200 p-8 text-center dark:border-red-900">
    <AlertTriangle className="h-8 w-8 text-red-500" aria-hidden />
    <p className="text-sm text-red-700 dark:text-red-300">{message}</p>
    {onRetry && (
      <button className="btn-outline" onClick={onRetry}>
        Try again
      </button>
    )}
  </div>
);

export const Notice = ({ children, tone = 'info' }) => {
  const tones = { info: 'bg-sky-50 text-sky-900 border-sky-200 dark:bg-sky-950 dark:text-sky-100 dark:border-sky-900', warn: 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950 dark:text-amber-100 dark:border-amber-900', ok: 'bg-save-50 text-save-700 border-green-200 dark:bg-green-950 dark:text-green-100 dark:border-green-900', error: 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950 dark:text-red-100' };
  return (
    <div className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-sm ${tones[tone]}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
};

export const PlatformBadge = ({ id, size = 'sm' }) => {
  const p = PLATFORMS[id] || PLATFORMS.other;
  return (
    <span className={`chip ${p.bg} ${size === 'lg' ? 'px-3 py-1.5 text-sm' : ''}`}>
      <span className="h-2 w-2 rounded-full" style={{ background: p.color }} aria-hidden />
      {p.name}
    </span>
  );
};

export const Stars = ({ value, reviews }) =>
  value == null ? (
    <span className="muted text-xs">No rating</span>
  ) : (
    <span className="inline-flex items-center gap-1 text-sm font-semibold" aria-label={`Rated ${value} out of 5`}>
      <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden /> {value.toFixed(1)}
      {reviews != null && <span className="muted text-xs font-normal">({reviews.toLocaleString('en-IN')})</span>}
    </span>
  );

export const DietDot = ({ type }) =>
  type ? (
    <span title={type} aria-label={type} className={`relative inline-block h-4 w-4 shrink-0 rounded-sm border-2 after:absolute after:left-1/2 after:top-1/2 after:h-1.5 after:w-1.5 after:-translate-x-1/2 after:-translate-y-1/2 after:rounded-full ${DIET_DOT[type] || 'border-gray-400 after:bg-gray-400'}`} />
  ) : null;

export const DataBadge = ({ type }) => (
  <span className={`chip ${type === 'simulated' ? 'border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200' : 'border-gray-200 bg-gray-50 text-gray-700'}`} title="Data source type">
    {DATA_TYPE_LABEL[type] || type}
  </span>
);

export const RankBadge = ({ badge }) => {
  const c = { cheapest: 'bg-save text-white', fastest: 'bg-sky-600 text-white', highest_rated: 'bg-amber-500 text-white', best_overall: 'bg-brand text-white' };
  return <span className={`chip border-transparent ${c[badge] || 'bg-gray-200'}`}>{BADGE_LABEL[badge] || badge}</span>;
};

export function Modal({ open, onClose, title, children, wide }) {
  useEffect(() => {
    if (!open) return;
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className={`card max-h-[90vh] w-full overflow-y-auto rounded-b-none p-5 sm:rounded-2xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="h2">{title}</h2>
          <button className="btn-ghost p-2" onClick={onClose} aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const Field = ({ label, error, children, hint, id }) => (
  <div>
    {label && (
      <label className="label" htmlFor={id}>
        {label}
      </label>
    )}
    {children}
    {hint && !error && <p className="muted mt-1 text-xs">{hint}</p>}
    {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
  </div>
);

export const Section = ({ title, action, children, className = '' }) => (
  <section className={`space-y-3 ${className}`}>
    <div className="flex items-end justify-between gap-2">
      <h2 className="h2">{title}</h2>
      {action}
    </div>
    {children}
  </section>
);
