import cron from 'node-cron';
import { evaluateAlerts } from '../services/alertService.js';

/** Scheduled jobs. Alerts are evaluated against NEW observations every 15 minutes. */
export function startJobs() {
  const job = cron.schedule('*/15 * * * *', async () => {
    try {
      const r = await evaluateAlerts();
      if (r.triggered) console.log(`[jobs] alerts triggered: ${r.triggered}`);
    } catch (e) {
      console.error('[jobs] alert evaluation failed', e.message);
    }
  });
  return () => job.stop();
}
