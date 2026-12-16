import { UtensilsCrossed } from 'lucide-react';
import { PHOTOS, photoFor } from '../../data/foodPhotos.js';

export const hasFoodArt = (name) => Boolean(photoFor({ category: name }));

/** One photo cut-out by key, e.g. <FoodPhoto photo="dosa" sizes="50vw" />. */
export function FoodPhoto({ photo, alt = '', className = '', sizes = '320px', eager = false, style }) {
  const [w, h, max = 640] = PHOTOS[photo];
  const at = (s) => `/img/food/${photo}-${s}.webp`;
  // srcset widths are the real pixel widths: files are limited by their longer side
  const px = (s) => Math.round(w * Math.min(1, s / Math.max(w, h)));
  const set = [320, 640, 1000].filter((s) => s <= max);
  return (
    <img
      src={at(640)}
      srcSet={set.map((s) => `${at(s)} ${px(s)}w`).join(', ')}
      sizes={sizes}
      width={w}
      height={h}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      fetchpriority={eager ? 'high' : undefined}
      draggable={false}
      className={`object-contain ${className}`}
      style={style}
    />
  );
}

/**
 * The illustration for a dish or category. Decorative unless `title` is given.
 * `dish` and `diet` pick a closer photo than the category alone.
 */
export default function FoodArt({ name, dish, diet, className = 'h-12 w-12', title, sizes = '160px', eager }) {
  const photo = photoFor({ dish, category: name, diet });
  if (!photo)
    return (
      <span className={`grid place-items-center text-leaf dark:text-sage ${className}`} aria-hidden>
        <UtensilsCrossed className="h-1/2 w-1/2" strokeWidth={1.3} />
      </span>
    );
  return <FoodPhoto photo={photo} alt={title || ''} className={className} sizes={sizes} eager={eager} />;
}

const ING = { anise: [385, 376], basil: [588, 576], cardamom: [576, 475], chilli: [605, 584], cinnamon: [768, 294], garlic: [802, 698], lime: [467, 451], 'lime-half': [481, 468], onion: [447, 445], turmeric: [238, 229] };

/** Decorative floating ingredient. `k` parallax strength (px), `r` resting angle, `sx`/`sy` where it flies in from. */
export function Ingredient({ name, className = '', r = 0, k = 0, t = 9, delay = 0, sx = '0px', sy = '0px' }) {
  const [w, h] = ING[name];
  return (
    <span className={`ms-par pointer-events-none absolute block ${className}`} style={{ '--k': k }} aria-hidden>
      <span className="ms-a-scatter block" style={{ '--sx': sx, '--sy': sy, '--d': `${0.35 + delay * 0.08}s` }}>
        <img src={`/img/food/${name}-200.webp`} alt="" width={w} height={h} decoding="async" draggable={false} className="ms-a-drift ms-cut-sm h-auto w-full" style={{ '--r': `${r}deg`, '--t': `${t}s`, '--d': `${-delay}s` }} />
      </span>
    </span>
  );
}
