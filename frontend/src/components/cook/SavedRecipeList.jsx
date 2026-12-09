import { Link } from 'react-router-dom';
import { Heart, Play } from 'lucide-react';
import FoodArt from '../home/FoodArt.jsx';

export default function SavedRecipeList({ saved, onNavigate }) {
  if (!saved.ready) return <div className="ms-skel h-20 rounded-2xl" aria-hidden />;
  if (!saved.items.length) return <p className="py-6 text-center text-sm text-ms-slate">No saved recipes yet. Tap the heart on a recipe card.</p>;
  return (
    <ul className="divide-y divide-ms-border">
      {saved.items.map((r) => (
        <li key={r.key} className="flex items-center gap-3 py-2.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFF1E6] dark:bg-white/5"><FoodArt name={r.art} className="h-8 w-8" /></span>
          <div className="min-w-0 flex-1">
            <Link to={`/recipes/${r.key}`} onClick={onNavigate} className="block truncate text-sm font-semibold text-ms-ink hover:underline">{r.name}</Link>
            {r.videoUrl && (
              <a href={r.videoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[28px] items-center gap-1 text-xs font-bold text-[#D40000] dark:text-[#FF8A8A]">
                <Play className="h-3 w-3 fill-current" aria-hidden /> {r.videoUrl.includes('/watch?') ? 'Watch Recipe' : 'Find on YouTube'}
              </a>
            )}
          </div>
          <button type="button" className="ms-tap flex h-10 w-10 items-center justify-center rounded-full text-[#FF0000]" onClick={() => saved.toggle(r)} aria-label={`Remove ${r.name} from saved recipes`}>
            <Heart className="h-5 w-5 fill-current" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}
