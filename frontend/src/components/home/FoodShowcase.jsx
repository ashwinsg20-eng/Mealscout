import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { FoodPhoto, Ingredient } from './FoodArt.jsx';
import { usePauseOffscreen, prefersReducedMotion } from '../../hooks/useMotion.js';

// ink: text colour on `bg`; wordColor: the poster word behind the plate (decorative).
const SLIDES = [
  { id: 'biryani', tab: 'Biryani', cta: 'biryani', word: 'Biryani', photo: 'biryani', bg: '#F0A63A', ink: '#2A1503', wordColor: '#FBD08A', line: 'Long-grain rice, slow spice, one lifted lid.', bits: ['anise', 'cardamom', 'chilli'] },
  { id: 'pizza', tab: 'Pizza', cta: 'pizza', word: 'Pizza', photo: 'pizza', bg: '#B9321A', ink: '#FFF6EA', wordColor: '#DB5A3A', line: 'Blistered crust, and a slice for everybody.', bits: ['basil', 'onion', 'garlic'] },
  { id: 'burgers', tab: 'Burgers', cta: 'burgers', word: 'Burger', photo: 'veg-burger', bg: '#F6C445', ink: '#2A1503', wordColor: '#FFE295', line: 'Stacked high. Best eaten with both hands.', bits: ['onion', 'garlic', 'basil'] },
  { id: 'south indian', tab: 'South Indian', cta: 'South Indian', word: 'Dosa', photo: 'masala-dosa', bg: '#1F5B3B', ink: '#FAF8F2', wordColor: '#3A7D57', line: 'Crisp at the edge, soft in the fold.', bits: ['chilli', 'turmeric', 'garlic'] },
  { id: 'chinese', tab: 'Chinese', cta: 'Chinese', word: 'Noodles', photo: 'noodles', bg: '#8B1E1E', ink: '#FFF0E0', wordColor: '#B33D35', line: 'High flame, quick wok, deep bowl.', bits: ['chilli', 'garlic', 'anise'] },
  { id: 'healthy food', tab: 'Healthy', cta: 'healthy meals', word: 'Fresh', photo: 'chicken-salad', bg: '#BFD59B', ink: '#1B2F16', wordColor: '#DFECC6', line: 'Light, bright and still a proper dinner.', bits: ['lime-half', 'basil', 'onion'] },
  { id: 'desserts', tab: 'Desserts', cta: 'desserts', word: 'Sweet', photo: 'gulab', bg: '#F5C6C0', ink: '#3B1420', wordColor: '#FFE3DF', line: 'There is always room for gulab jamun.', bits: ['cardamom', 'cinnamon', 'anise'] },
];
const N = SLIDES.length;
const BITS = [
  'left-[4%] top-[17%] w-[19%] sm:left-[17%] sm:top-[17%] sm:w-[10%]',
  'right-[2%] top-[30%] w-[16%] sm:right-[17%] sm:top-[21%] sm:w-[9%]',
  'right-[7%] top-[62%] w-[16%] sm:right-[23%] sm:top-[63%] sm:w-[8%]',
];
const wordSize = (w) => (w.length > 6 ? 'min(27vw, 25rem)' : w.length > 5 ? 'min(30vw, 27rem)' : 'min(36vw, 30rem)');

/** Food showcase: one colour world per cuisine. Plate, word, colours, line and ingredients change together. */
export default function FoodShowcase() {
  const [i, setI] = useState(0);
  const [near, setNear] = useState(false); // plates other than the first load only when the section is close
  const [ref, paused] = usePauseOffscreen();
  const drag = useRef(null);
  const tabs = useRef(null);
  const s = SLIDES[i];
  const go = (d) => setI((x) => (x + d + N) % N);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return undefined;
    }
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setNear(true), io.disconnect()), { rootMargin: '600px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [ref]);
  // keep the active name in view in the phone's scrolling row (without moving the page)
  useEffect(() => {
    const row = tabs.current;
    const el = row?.children[i];
    if (el) row.scrollTo({ left: el.offsetLeft - (row.clientWidth - el.clientWidth) / 2, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [i]);

  const onDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onUp = (e) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(e.clientY - d.y) * 1.3) go(dx < 0 ? 1 : -1);
  };
  const arrow = 'ms-tap grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full border-2 border-current';

  return (
    <section
      ref={ref}
      data-ms-paused={paused ? 'true' : 'false'}
      aria-roledescription="carousel"
      aria-label="Food by cuisine"
      className="ms-show relative select-none overflow-hidden"
      style={{ backgroundColor: s.bg, color: s.ink }}
      onKeyDown={(e) => (e.key === 'ArrowLeft' ? go(-1) : e.key === 'ArrowRight' ? go(1) : undefined)}
    >
      <div className="relative mx-auto h-[640px] max-w-[1800px] touch-pan-y sm:h-[700px] lg:h-[min(860px,max(660px,calc(100svh-5rem)))]" onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => (drag.current = null)}>
        <p key={s.word} className="ms-poster ms-a-word pointer-events-none absolute inset-x-0 top-[86px] text-center sm:top-[13%]" style={{ color: s.wordColor, fontSize: wordSize(s.word) }} aria-hidden>
          {s.word}
        </p>

        <div ref={tabs} className="ms-scroll-x relative z-20 flex gap-1 px-4 pt-5 sm:justify-center sm:pt-8">
          {SLIDES.map((x, k) => (
            <button key={x.id} type="button" aria-pressed={k === i} onClick={() => setI(k)} className="min-h-[44px] shrink-0 rounded-full px-4 text-[15px] font-semibold transition-colors duration-300" style={k === i ? { backgroundColor: s.ink, color: s.bg } : undefined}>
              {x.tab}
            </button>
          ))}
        </div>

        <div className="pointer-events-none absolute inset-x-0 top-[140px] h-[330px] sm:bottom-[14%] sm:top-[17%] sm:h-auto" aria-hidden>
          {SLIDES.map((x, k) => {
            let rel = (k - i + N) % N;
            if (rel > N / 2) rel -= N;
            if (k > 0 && !near) return null;
            return (
              <div key={x.id} data-at={Math.max(-2, Math.min(2, rel))} className="ms-slide absolute inset-0 grid place-items-center">
                <FoodPhoto photo={x.photo} sizes="(min-width:640px) 620px, 88vw" className="ms-cut max-h-[330px] w-auto max-w-[86vw] sm:max-h-[min(580px,62vh)] sm:max-w-[min(50vw,700px)]" />
              </div>
            );
          })}
        </div>
        {near && s.bits.map((b, k) => <Ingredient key={s.id + b} name={b} className={`z-10 ${BITS[k]}`} r={k * 40 - 30} t={8 + k} delay={k} sx={k ? '-120px' : '120px'} sy="60px" />)}

        <div className="absolute inset-x-0 bottom-0 z-20 grid gap-4 px-5 pb-7 sm:grid-cols-[1fr_auto] sm:items-end sm:px-10 sm:pb-10 lg:px-14">
          <div className="max-w-[19rem] sm:max-w-[22rem]" aria-live="polite">
            <p key={s.id} className="ms-a-fade-up font-display text-[26px] leading-[1.12] sm:text-[34px]"><span className="sr-only">{s.tab}: </span>{s.line}</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => go(-1)} aria-label="Previous cuisine" className={arrow}><ArrowLeft className="h-5 w-5" aria-hidden /></button>
            <Link to={`/search?category=${encodeURIComponent(s.id)}`} draggable={false} className="ms-tap inline-flex h-[52px] flex-1 items-center justify-center whitespace-nowrap rounded-full px-5 text-[15px] font-semibold sm:flex-none sm:px-7" style={{ backgroundColor: s.ink, color: s.bg }}>
              Compare {s.cta}
            </Link>
            <button type="button" onClick={() => go(1)} aria-label="Next cuisine" className={arrow}><ArrowRight className="h-5 w-5" aria-hidden /></button>
          </div>
        </div>
      </div>
    </section>
  );
}
