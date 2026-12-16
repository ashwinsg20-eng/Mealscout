import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Heart, Play, Search } from 'lucide-react';
import FoodArt from '../home/FoodArt.jsx';
import { DietDot } from '../ui.jsx';
import { api } from '../../services/api.js';

const DIET_LABEL = { veg: 'Vegetarian', 'non-veg': 'Non-vegetarian', egg: 'Contains egg', vegan: 'Vegan' };

/**
 * A dish in the cookbook. With a full recipe the card opens its page and the video is a separate link;
 * without one the card opens the dish's YouTube tutorial or, when no video is verified, a YouTube search.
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
  const thumb = isVideo && !recipe.hasRecipe && video.thumbnailUrl && imgOk;
  const meta = [recipe.cuisine, recipe.difficulty].filter(Boolean).join(', ');
  const toVideo = { href: video?.url, target: '_blank', rel: 'noopener noreferrer', onClick, onPointerEnter: resolve, onFocus: resolve, onTouchStart: resolve };
  const VideoIcon = isVideo ? Play : Search;

  return (
    <article className="ms-ck-card group relative flex h-full flex-col" style={style}>
      <div className="relative aspect-square w-full overflow-hidden rounded-[26px] bg-ms-paper">
        {thumb ? (
          <img src={video.thumbnailUrl} alt="" loading="lazy" decoding="async" onError={() => setImgOk(false)} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
        ) : (
          <FoodArt name={recipe.art} dish={recipe.name} diet={recipe.diet} sizes="(min-width:1024px) 300px, 45vw" className="ms-cut-sm absolute inset-0 h-full w-full p-[8%] transition-transform duration-500 ease-out group-hover:rotate-[5deg] group-hover:scale-[1.06]" />
        )}
        <span className="absolute left-3 top-3 flex h-7 items-center gap-1.5 rounded-full bg-white px-1.5 text-xs font-medium text-[#191919]">
          <DietDot type={recipe.diet} />
          <span className="sr-only">{DIET_LABEL[recipe.diet]}</span>
          {recipe.vegan && <span className="pr-1">Vegan</span>}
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
        className="ms-tap absolute right-1 top-1 z-[2] flex h-11 w-11 items-center justify-center"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white">
          <Heart className={`h-[18px] w-[18px] ${pop ? 'ms-a-heart' : ''} ${saved ? 'fill-[#D92B2B] text-[#D92B2B]' : 'text-[#191919]'}`} aria-hidden />
        </span>
      </button>
      <div className="flex flex-1 flex-col pt-3">
        <h3 className="line-clamp-2 font-display text-[19px] leading-[1.15] text-ms-ink sm:text-[23px]">
          {recipe.hasRecipe ? (
            <Link to={`/recipes/${recipe.key}`} className="after:absolute after:inset-0 after:z-[1] after:rounded-[26px]">{recipe.name}</Link>
          ) : (
            <a {...toVideo} className="after:absolute after:inset-0 after:z-[1] after:rounded-[26px]">{recipe.name}<span className="sr-only">: {isVideo ? 'watch the recipe video on YouTube' : 'find a recipe video on YouTube'} (opens in a new tab)</span></a>
          )}
        </h3>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[13px] text-ms-slate">
          {recipe.time ? <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden /> {recipe.time} min</span> : null}
          {meta && <span>{meta}</span>}
        </p>
        <div className="mt-auto flex flex-wrap gap-x-4 pt-1.5 text-sm font-semibold">
          {recipe.hasRecipe && <span className="inline-flex min-h-[40px] items-center text-leaf dark:text-sage" aria-hidden>Recipe</span>}
          {recipe.hasRecipe ? (
            <a {...toVideo} aria-label={`${recipe.name}: ${isVideo ? 'watch the recipe video on YouTube' : 'find a recipe video on YouTube'} (opens in a new tab)`} className="relative z-[2] inline-flex min-h-[40px] items-center gap-1.5 text-[#C21818] dark:text-[#FF8A8A]">
              <VideoIcon className={`h-3.5 w-3.5 ${isVideo ? 'fill-current' : ''}`} aria-hidden /> {isVideo ? 'Watch' : 'Find video'}
            </a>
          ) : (
            <span className="inline-flex min-h-[40px] items-center gap-1.5 text-[#C21818] dark:text-[#FF8A8A]" aria-hidden><VideoIcon className={`h-3.5 w-3.5 ${isVideo ? 'fill-current' : ''}`} /> {isVideo ? 'Watch' : 'Find video'}</span>
          )}
        </div>
      </div>
    </article>
  );
}

export function RecipeCardSkeleton() {
  return (
    <div aria-hidden>
      <div className="ms-skel aspect-square w-full rounded-[26px]" />
      <div className="ms-skel mt-3 h-5 w-4/5 rounded-full" />
      <div className="ms-skel mt-2 h-3 w-3/5 rounded-full" />
    </div>
  );
}
