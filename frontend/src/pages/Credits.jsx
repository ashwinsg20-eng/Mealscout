import { LICENCES, PHOTO_CREDITS } from '../data/photoCredits.js';
import { PHOTOS } from '../data/foodPhotos.js';

/** Photo sources. CC BY and CC BY-SA require the author, the source, the licence and a note of changes. */
export default function Credits() {
  return (
    <div className="container-page max-w-4xl py-10 sm:py-16">
      <h1 className="h1 text-ms-ink">Photo credits</h1>
      <p className="mt-4 max-w-2xl leading-relaxed text-ms-slate">
        The food photos in MealScout are illustrations of a kind of dish. They are not photos of any restaurant’s own plate. They come from Wikimedia Commons and other open photo libraries under free licences. The background was removed and the photo was cropped, resized and lightly retouched; those edited versions carry the same licence as the original.
      </p>
      <ul className="mt-8 divide-y divide-ms-border border-y border-ms-border">
        {PHOTO_CREDITS.map((c) => (
          <li key={c.photo} className="flex items-center gap-4 py-3">
            <img src={`/img/food/${c.photo}-${PHOTOS[c.photo] ? 320 : 200}.webp`} alt="" width="56" height="56" loading="lazy" decoding="async" className="h-14 w-14 shrink-0 object-contain" />
            <div className="min-w-0 text-sm">
              <a href={c.page} target="_blank" rel="noopener noreferrer" className="inline-block min-h-[28px] break-words py-0.5 font-semibold text-ms-ink underline underline-offset-4">{c.title}</a>
              <p className="mt-0.5 break-words text-ms-slate">
                {c.by === 'Unknown' ? 'Author not named' : c.by}, <a href={LICENCES[c.licence]} target="_blank" rel="noopener noreferrer license" className="underline underline-offset-2">{c.licence}</a>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
