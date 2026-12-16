import { inr } from '../utils/format.js';

/** Itemised final bill. Unknown charges are shown as "unknown", never as ₹0. */
export default function BillBreakdown({ bill, compact = false }) {
  if (!bill) return null;
  const row = (label, v, opts = {}) => (
    <div className={`flex justify-between gap-3 ${opts.strong ? 'font-bold' : ''} ${opts.green ? 'text-[#287A4D] dark:text-sage' : ''}`}>
      <dt>{label}</dt>
      <dd>{v === null || v === undefined ? <span className="text-amber-800 dark:text-amber-300" title="Not known for this listing">unknown</span> : opts.neg ? `−${inr(v)}` : inr(v)}</dd>
    </div>
  );
  return (
    <dl className={`space-y-1.5 tabular-nums ${compact ? 'text-[13px]' : 'text-[15px]'}`}>
      {row('Item total', bill.subtotalPaise)}
      {row('Delivery fee', bill.deliveryPaise)}
      {row('Platform fee', bill.platformFeePaise)}
      {row('Packaging', bill.packagingPaise)}
      {row('Taxes (GST on food)', bill.taxPaise)}
      {bill.smallOrderFeePaise !== 0 && row('Small-order fee', bill.smallOrderFeePaise)}
      {bill.otherChargesPaise ? row('Other charges', bill.otherChargesPaise) : null}
      {bill.discountPaise > 0 && row(`Coupon ${bill.couponCode || ''}`, bill.discountPaise, { neg: true, green: true })}
      <div className="my-1 border-t border-ms-border" />
      {row(bill.complete ? 'Final payable' : 'Estimated payable', bill.finalPaise, { strong: true })}
      {!bill.complete && <p className="text-[13px] text-amber-800 dark:text-amber-300">Estimated: {bill.missing.join(', ')} unknown.</p>}
    </dl>
  );
}
