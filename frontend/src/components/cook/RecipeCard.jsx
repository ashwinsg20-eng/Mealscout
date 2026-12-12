import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Heart, Play, ShoppingBasket, Search } from 'lucide-react';
import FoodArt from '../home/FoodArt.jsx';
import { DietDot } from '../ui.jsx';
import { api } from '../../services/api.js';

const DIET_LABEL = { veg: 'Vegetarian', 'non-veg': 'Non-vegetarian', egg: 'Contains egg', vegan: 'Vegan' };
const ART_BG = ['#FFF1E6', '#EEF7E4', '#FDF2F8', '#EDE9FE', '#FEF9C3', '#E0F2FE'];
const bgFor = (key) => ART_BG[[...key].reduce((a, c) => a + c.charCodeAt(0), 0) % ART_BG.length];

/**
 * The whole card opens the dish's YouTube tutorial (a verified /watch?v= link) or, when no video
 * is verified, a YouTube search for the dish (labelled "Find recipe on YouTube").
 * Save and "Ingredients & cost" are separate controls stacked above the card link.
 * When the backend's YouTube API is available, a video is looked up on hover/focus/tap.
 */
export default function RecipeCard({ recipe, lang = 'any', apiAvailable = false, saved = false, onToggleSave, style }) {
  const [video, setVideo] = useState(recipe.video);
  const [imgOk, setImgOk] = useState(true);
  const [pop, setPop] = useState(false);
  const pending = useRef(null);
  const canResolve = apiAvailable && video?.status !== 'video';

  const resolve = () => {
    if (!canResolve) return null;
    pending.current ??= api
      .get(`/recipes/${recipe.key}/video`, { params: { lang }, timeout: 6000 })
      .then((r) => {
        if (r.data.video?.url) setVideo(r.data.video);
        return r.data.video;
      })
      .catch(() => null);
    return pending.current;
  };

  const onClick = (e) => {
    if (!canResolve || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    // Open the tab synchronously (keeps the user gesture), then point it at the verified video.
    e.preventDefault();
    const w = window.open('', '_blank');
    if (w) w.opener = null;
    const fallback = video.url;
    const go = (url) => (w ? (w.location.href = url) : window.open(url, '_blank', 'noopener,noreferrer'));
    Promise.race([resolve(), new Promise((r) => setTimeout(() => r(null), 3500))]).then((v) => go(v?.url || fallback));
  };

  const isVideo = video?.status === 'video';
  const label = isVideo ? 'Watch Recipe' : 'Find recipe on YouTube';
  const thumb = isVideo && video.thumbnailUrl && imgOk;
  const meta = [recipe.cuisine, recipe.time ? `${recipe.time} min` : null, recipe.difficulty].filter(Boolean);

  return (
    <article className="ms-ck-card group relative flex h-full flex-col overflow-hidden rounded-[18px] border border-ms-border bg-ms-card shadow-[0_6px_18px_-12px_rgba(24,63,50,0.35)]" style={style}>
      {/* stretched link: the whole card */}
      <a
        href={video?.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onClick}
        onPointerEnter={resolve}
        onFocus={resolve}
        onTouchStart={resolve}
        className="absolute inset-0 z-[1] rounded-[18px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF0000]"
        aria-label={`${recipe.name}: ${isVideo ? 'watch the recipe video on YouTube' : 'find a recipe video on YouTube'} (opens in a new tab)`}
      />
      <div className="relative aspect-[4/3] w-full overflow-hidden" style={{ background: bgFor(recipe.key) }}>
        {thumb ? (
          <img src={video.thumbnailUrl} alt="" loading="lazy" decoding="async" onError={() => setImgOk(false)} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <FoodArt name={recipe.art} className="h-[58%] w-[58%] drop-shadow-sm transition-transform duration-500 group-hover:scale-105" />
          </div>
        )}
        <span className="pointer-events-none absolute left-2 top-2 flex h-6 items-center gap-1 rounded-full bg-white/95 px-1.5 text-[10px] font-bold text-[#19251E] shadow-sm">
          <DietDot type={recipe.diet} />
          <span className="sr-only">{DIET_LABEL[recipe.diet]}</span>
          {recipe.vegan && <span aria-hidden>VEGAN</span>}
        </span>
        <span className={`ms-ck-play pointer-events-none absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-full shadow-md ${isVideo ? 'bg-[#FF0000] text-white' : 'bg-white/95 text-[#FF0000]'}`} aria-hidden>
          {isVideo ? <Play className="h-4 w-4 translate-x-[1px] fill-current" /> : <Search className="h-4 w-4" />}
        </span>
      </div>
      <button
        type="button"
        onClick={() => {
          setPop(true);
          onToggleSave?.({ ...recipe, video });
        }}
        onAnimationEnd={() => setPop(false)}
        aria-pressed={saved}
        aria-label={saved ? `Remove ${recipe.name} from saved recipes` : `Save ${recipe.name}`}
        className="ms-tap absolute right-1.5 top-1.5 z-[2] flex h-10 w-10 items-center justify-center"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/95 shadow-sm">
          <Heart className={`h-[17px] w-[17px] ${pop ? 'ms-a-heart' : ''} ${saved ? 'fill-[#FF0000] text-[#FF0000]' : 'text-[#19251E]'}`} aria-hidden />
        </span>
      </button>
      <div className="flex flex-1 flex-col gap-1 p-2.5 sm:p-3">
        <h3 className="line-clamp-2 min-h-[2.5em] text-[13.5px] font-bold leading-tight text-ms-ink sm:text-[15px]">{recipe.name}</h3>
        <p className="flex min-h-[1.2em] items-center gap-1 truncate text-[11px] text-ms-slate sm:text-xs">
          {recipe.time ? <Clock className="h-3 w-3 shrink-0" aria-hidden /> : null}
          <span className="truncate">{meta.join(' · ')}</span>
        </p>
        <div className="mt-auto flex flex-col gap-1.5 pt-1.5">
          <span className={`pointer-events-none flex h-8 items-center justify-center gap-1.5 rounded-full px-2 text-[11.5px] font-bold sm:text-xs ${isVideo ? 'bg-[#FF0000] text-white' : 'border border-[#FF0000]/40 text-[#D40000] dark:text-[#FF6B6B]'}`} aria-hidden>
            {isVideo ? <Play className="h-3.5 w-3.5 fill-current" /> : <Search className="h-3.5 w-3.5" />}
            <span className="truncate">{isVideo ? label : 'Find on YouTube'}</span>
          </span>
          {recipe.hasRecipe && (
            <Link to={`/recipes/${recipe.key}`} className="ms-tap relative z-[2] flex h-8 items-center justify-center gap-1 rounded-full bg-[#183F32]/[0.07] text-[11.5px] font-semibold text-[#183F32] hover:bg-[#183F32]/[0.12] dark:bg-[#D9F99D]/10 dark:text-[#D9F99D] sm:text-xs">
              <ShoppingBasket className="h-3.5 w-3.5" aria-hidden /> Ingredients &amp; cost
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

export function RecipeCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-[18px] border border-ms-border bg-ms-card" aria-hidden>
      <div className="ms-skel aspect-[4/3] w-full" />
      <div className="space-y-2 p-3">
        <div className="ms-skel h-3.5 w-4/5 rounded" />
        <div className="ms-skel h-3 w-3/5 rounded" />
        <div className="ms-skel h-8 w-full rounded-full" />
        <div className="ms-skel h-8 w-full rounded-full" />
      </div>
    </div>
  );
}
