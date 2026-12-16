import { getPlatform } from './api.mjs';

// Runs the outbreak check for every workspace and sends any new alerts.
export const handler = async () => {
  const out = {};
  for (const [id, svc] of Object.entries(getPlatform().services)) {
    const meta = await svc.getMeta();
    const notified = await svc.notifyNew(meta.currentDay);
    out[id] = { day: meta.currentDay, notified: notified.length };
  }
  console.log(JSON.stringify(out));
  return out;
};
