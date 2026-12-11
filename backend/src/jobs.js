import { today } from './modules/booking/calendar.js';
import { decideBooking, dueBookings } from './modules/booking/routes.js';
import { ensureBills, refreshBilling } from './modules/billing/routes.js';
import { refreshFavorites } from './modules/catalog/routes.js';
import { refreshComplaints } from './modules/complaints/routes.js';
import { remindReviews } from './modules/reviews/routes.js';

export async function runJobs(db, cfg) {
  const current = today(cfg.timeZone);
  const waiting = await dueBookings(db);
  for (const booking of waiting) await decideBooking(db, booking, current, ensureBills);
  await refreshBilling(db, cfg, current);
  await refreshComplaints(db, cfg);
  await refreshFavorites(db, current);
  await remindReviews(db, current);
}

export function startJobs(db, cfg) {
  let stopped = false;
  let timer;
  let running = Promise.resolve();
  async function tick() {
    try {
      await runJobs(db, cfg);
    } catch (error) {
      console.error('Simulasi gagal:', error.code ?? error.name);
    } finally {
      if (!stopped) timer = setTimeout(() => { running = tick(); }, cfg.poll * 1000);
    }
  }
  running = tick();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await running;
  };
}
