import cron from 'node-cron';
import { env } from '../config/env.js';
import { evaluateAlerts } from '../services/alertService.js';
import { runMaintenance } from '../services/datasetMaintenance.js';

/** Scheduled jobs. Alerts are evaluated against NEW observations every 15 minutes; dataset maintenance (expire
 *  coupons, switch off stale real prices) runs daily at 02:30 server time. */
export function startJobs() {
  const job = cron.schedule('*/15 * * * *', async () => {
    try {
      const r = await evaluateAlerts();
      if (r.triggered) console.log(`[jobs] alerts triggered: ${r.triggered}`);
    } catch (e) {
      console.error('[jobs] alert evaluation failed', e.message);
    }
  });
  const maintenance = cron.schedule('30 2 * * *', async () => {
    try {
      const r = await runMaintenance({ maxAgeDays: env.DATASET_STALE_DAYS });
      if (r.expired || r.deactivated) console.log(`[jobs] dataset maintenance: ${r.expired} coupons expired, ${r.deactivated} stale listings switched off`);
    } catch (e) {
      console.error('[jobs] dataset maintenance failed', e.message);
    }
  });
  return () => {
    job.stop();
    maintenance.stop();
  };
}
