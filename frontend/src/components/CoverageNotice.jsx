import { MapPinOff } from 'lucide-react';
import { useLocationCtx } from '../context/LocationContext.jsx';

// Shown when the API reports no outlets within the delivery radius. MealScout never silently substitutes a
// distant city: it only says where the nearest covered area is and lets the user change location or radius.
export default function CoverageNotice({ coverage }) {
  const { setPickerOpen } = useLocationCtx();
  if (!coverage || coverage.available !== false) return null;
  return (
    <div role="status" className="card flex flex-col gap-3 border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-950/40 sm:flex-row sm:items-center">
      <MapPinOff className="h-6 w-6 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Coverage unavailable here</p>
        <p className="muted">
          {coverage.message}
          {coverage.nearestCoveredCity && ` The nearest area with demo outlets is ${coverage.nearestCoveredCity}${coverage.nearestCoveredState ? `, ${coverage.nearestCoveredState}` : ''} (about ${coverage.nearestDistanceKm} km away).`}
        </p>
      </div>
      <button type="button" className="btn-outline shrink-0" onClick={() => setPickerOpen(true)}>Change location</button>
    </div>
  );
}
