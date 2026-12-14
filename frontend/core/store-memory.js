export function createMemoryStore() {
  let meta = null;
  let days = new Map();
  const flags = new Set(), cache = new Map();
  let bills = [];
  const labels = new Map();
  const key = (ward, day) => `${day}|${ward}`;
  const clone = o => JSON.parse(JSON.stringify(o));
  return {
    async getMeta() { return meta ? { ...meta } : null; },
    async putMeta(m) { meta = { ...m }; },
    async replaceDays(items) { days = new Map(items.map(i => [key(i.ward, i.day), clone(i)])); bills = []; },
    async getDays() { return [...days.values()]; },
    async incrementDay(ward, day, syndromes, rxSyndromes = [], pairs = []) {
      const k = key(ward, day);
      const it = days.get(k) || { ward, day, total: 0, c: {}, r: {} };
      it.total = (it.total || 0) + 1;
      it.r = it.r || {};
      for (const s of syndromes) it.c[s] = (it.c[s] || 0) + 1;
      for (const s of rxSyndromes) it.r[s] = (it.r[s] || 0) + 1;
      it.p = it.p || {};
      for (const k of pairs) it.p[k] = (it.p[k] || 0) + 1;
      days.set(k, it);
    },
    async putBill(b) { bills.unshift(clone(b)); if (bills.length > 200) bills.length = 200; },
    async recentBills(n) { return bills.slice(0, n); },
    async putLabel(l) { labels.set(`${l.runId}|${l.ward}|${l.syndrome}|${l.onset}`, { ...l }); },
    async getLabels(runId) { return [...labels.values()].filter(l => l.runId === runId); },
    async hasFlag(k) { return flags.has(k); },
    async setFlag(k) { flags.add(k); },
    async claimFlag(k) { if (flags.has(k)) return false; flags.add(k); return true; },
    async getCache(k) { return cache.has(k) ? cache.get(k) : null; },
    async putCache(k, v) { cache.set(k, v); }
  };
}
