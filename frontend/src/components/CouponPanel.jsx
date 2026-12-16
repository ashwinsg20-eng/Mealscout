import { useState } from 'react';
import { Copy, Check, Ticket } from 'lucide-react';
import { inr } from '../utils/format.js';

export default function CouponPanel({ coupons = [], best }) {
  const [copied, setCopied] = useState(null);
  const copy = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* clipboard blocked */
    }
  };
  if (!coupons.length) return <p className="muted text-sm">No coupons found for this platform.</p>;
  const sorted = [...coupons].sort((a, b) => Number(b.eligible) - Number(a.eligible) || (b.savingsPaise || 0) - (a.savingsPaise || 0));
  return (
    <ul className="space-y-2">
      {sorted.map((c) => (
        <li key={c.code} className={`flex items-start gap-3 rounded-3xl p-4 text-sm ${c.code === best?.code ? 'bg-sage text-forest dark:bg-[#24382C] dark:text-ivory' : 'bg-ms-paper text-ms-ink'} ${c.eligible ? '' : 'opacity-70'}`}>
          <Ticket className={`mt-0.5 h-4 w-4 shrink-0 ${c.eligible ? 'text-save' : 'text-gray-400'}`} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <code className="break-all font-sans text-[15px] font-bold">{c.code}</code>
              {c.code === best?.code && <span className="chip border-transparent bg-save text-white">Best</span>}
              {c.conditional && <span className="chip border-amber-300 text-amber-800">Conditional</span>}
              <span className="chip border-gray-200 text-gray-600">{c.verificationStatus}</span>
            </div>
            <p className="mt-1 leading-snug opacity-85">{c.description}</p>
            {!c.eligible ? (
              <p className="mt-1 text-[13px] opacity-85">Not applicable: {c.reasons.join('; ')}</p>
            ) : c.cashbackPaise > 0 ? (
              <p className="mt-1 font-semibold">
                {inr(c.cashbackPaise)} cashback credited later, and you still pay {inr(c.finalPaise)}
                {!c.stackable && <span className="block text-[13px] font-normal opacity-85">Instead of another coupon (one offer per order)</span>}
              </p>
            ) : (
              <p className="mt-1 font-semibold">Saves {inr(c.savingsPaise)}, so you pay {inr(c.finalPaise)}</p>
            )}
          </div>
          <button className="-mr-1 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10" onClick={() => copy(c.code)} aria-label={`Copy code ${c.code}`}>
            {copied === c.code ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          </button>
        </li>
      ))}
      <li className="px-1 pt-1 text-[13px] leading-snug text-ms-slate">Coupons are conditional and not guaranteed. Copy the code and check it at checkout; MealScout never applies coupons or places orders for you.</li>
    </ul>
  );
}
