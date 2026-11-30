import { getService } from './api.mjs';

export const handler = async () => {
  const svc = getService();
  const meta = await svc.getMeta();
  const notified = await svc.notifyNew(meta.currentDay);
  console.log(JSON.stringify({ day: meta.currentDay, notified: notified.length }));
  return { day: meta.currentDay, notified };
};
