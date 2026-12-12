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
        <li key={c.code} className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${c.code === best?.code ? 'border-save bg-save-50 dark:bg-green-950' : 'border-gray-200 dark:border-gray-800'} ${c.eligible ? '' : 'opacity-70'}`}>
          <Ticket className={`mt-0.5 h-4 w-4 shrink-0 ${c.eligible ? 'text-save' : 'text-gray-400'}`} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded bg-gray-100 px-1.5 py-0.5 font-bold dark:bg-gray-800">{c.code}</code>
              {c.code === best?.code && <span className="chip border-transparent bg-save text-white">Best</span>}
              {c.conditional && <span className="chip border-amber-300 text-amber-800">Conditional</span>}
              <span className="chip border-gray-200 text-gray-600">{c.verificationStatus}</span>
            </div>
            <p className="muted mt-1">{c.description}</p>
            {!c.eligible ? (
              <p className="mt-1 text-xs text-gray-500">Not applicable: {c.reasons.join('; ')}</p>
            ) : c.cashbackPaise > 0 ? (
              <p className="mt-1 font-semibold text-save">
                {inr(c.cashbackPaise)} cashback credited later · you still pay {inr(c.finalPaise)}
                {!c.stackable && <span className="block text-xs font-normal text-gray-500">Instead of another coupon (one offer per order)</span>}
              </p>
            ) : (
              <p className="mt-1 font-semibold text-save">Saves {inr(c.savingsPaise)} → pay {inr(c.finalPaise)}</p>
            )}
          </div>
          <button className="btn-ghost p-2" onClick={() => copy(c.code)} aria-label={`Copy code ${c.code}`}>
            {copied === c.code ? <Check className="h-4 w-4 text-save" /> : <Copy className="h-4 w-4" />}
          </button>
        </li>
      ))}
      <li className="muted text-xs">Coupons are conditional and not guaranteed. Copy the code and check it at checkout; MealScout never applies coupons or places orders for you.</li>
    </ul>
  );
}
