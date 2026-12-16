// Price alerts: evaluated whenever NEW observations arrive (scheduled job or admin import).
import { Alert, Notification } from '../models/activity.js';
import { MenuListing, PriceObservation } from '../models/catalog.js';
import { User } from '../models/user.js';
import { mailer, sendMail } from './mailer.js';
import { formatINR } from '../algorithms/money.js';
import { env } from '../config/env.js';

let lastRunAt = new Date(0);

/** Check alerts whose listing has observations newer than `since`. Deduplicated per price. */
export async function evaluateAlerts({ since = lastRunAt } = {}) {
  const started = new Date();
  const fresh = await PriceObservation.aggregate([
    { $match: { createdAt: { $gt: since } } },
    { $sort: { observedAt: -1 } },
    { $group: { _id: '$menuListingId', price: { $first: '$basePricePaise' }, observedAt: { $first: '$observedAt' }, dataType: { $first: '$dataType' } } },
  ]);
  let triggered = 0;
  for (const obs of fresh) {
    if (!obs._id) continue;
    const alerts = await Alert.find({ menuListingId: obs._id, status: 'active', targetPricePaise: { $gte: obs.price } });
    for (const a of alerts) {
      if (a.lastNotifiedPricePaise === obs.price) continue; // dedupe
      const listing = await MenuListing.findById(obs._id).lean();
      const title = `Price drop: ${a.label || listing?.externalName}`;
      const body = `Now ${formatINR(obs.price)} on ${listing?.platformId} (your target ${formatINR(a.targetPricePaise)}). Observed ${new Date(obs.observedAt).toLocaleString('en-IN')} · data: ${obs.dataType}. Item price only; fees apply at checkout.`;
      const dedupeKey = `alert:${a._id}:${obs.price}`;
      await Notification.updateOne({ dedupeKey }, { $setOnInsert: { userId: a.userId, type: 'price_alert', title, body, link: `/history/${obs._id}`, dedupeKey } }, { upsert: true });
      if (a.channel === 'email') {
        const u = await User.findById(a.userId).lean();
        if (mailer.enabled && u?.emailVerified && u.preferences?.notifications?.email !== false) {
          // the in-app notification above is already saved, so a mail problem must not stop the other alerts
          await sendMail({ to: u.email, subject: `MealScout: ${title}`, lines: [body], action: { label: 'Open MealScout', url: `${env.APP_URL}/dashboard` } }).catch((e) => console.error('Alert email not sent:', e.code || e.message));
        }
      }
      a.lastNotifiedPricePaise = obs.price;
      a.lastTriggeredAt = new Date();
      await a.save();
      triggered++;
    }
  }
  lastRunAt = started;
  return { checkedListings: fresh.length, triggered, ranAt: started };
}
