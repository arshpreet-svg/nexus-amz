// shared: pass the same object to several stores so they share accounts, the audit log and the signing secret.
export function createSharedMemory() { return { users: new Map(), audit: [], secret: null }; }

export function createMemoryStore(shared = createSharedMemory()) {
  let meta = null;
  let days = new Map();
  const flags = new Set(), cache = new Map();
  let bills = [];
  const coverage = new Map();
  const advisories = new Map();
  const stockOpt = new Map();
  const labels = new Map();
  const users = shared.users, hospital = new Map();
  const key = (ward, day) => `${day}|${ward}`;
  const clone = o => JSON.parse(JSON.stringify(o));
  return {
    async getMeta() { return meta ? { ...meta } : null; },
    async putMeta(m) { meta = { ...m }; },
    async replaceDays(items) { days = new Map(items.map(i => [key(i.ward, i.day), clone(i)])); bills = []; coverage.clear(); },
    async getDays() { return [...days.values()]; },
    async incrementDay(ward, day, syndromes, rxSyndromes = [], pairs = [], quality = null) {
      const k = key(ward, day);
      const it = days.get(k) || { ward, day, total: 0, c: {}, r: {} };
      it.total = (it.total || 0) + 1;
      it.r = it.r || {};
      for (const s of syndromes) it.c[s] = (it.c[s] || 0) + 1;
      for (const s of rxSyndromes) it.r[s] = (it.r[s] || 0) + 1;
      it.p = it.p || {};
      for (const k of pairs) it.p[k] = (it.p[k] || 0) + 1;
      if (quality) it.q = { l: ((it.q && it.q.l) || 0) + quality.l, u: ((it.q && it.q.u) || 0) + quality.u };
      days.set(k, it);
    },
    async adjustDay(ward, day, field, delta) {
      const k = key(ward, day);
      const it = days.get(k) || { ward, day, total: 0, c: {}, r: {} };
      if (field === 'total') it.total = (it.total || 0) + delta;
      else it.c[field] = (it.c[field] || 0) + delta;
      days.set(k, it);
    },
    async putStockOptIn(o) { stockOpt.set(o.username, clone(o)); },
    async getStockOptIn(username) { const o = stockOpt.get(username); return o ? clone(o) : null; },
    async deleteStockOptIn(username) { stockOpt.delete(username); },
    async listStockOptIns(ward) { return [...stockOpt.values()].filter(o => o.ward === ward).map(clone); },
    async putAdvisory(a) { advisories.set(`${a.runId}|${a.ward}|${a.syndrome}|${a.onset}`, clone(a)); },
    async getAdvisory(runId, ward, syndrome, onset) { const a = advisories.get(`${runId}|${ward}|${syndrome}|${onset}`); return a ? clone(a) : null; },
    async touchChemist(ward, day, by) { const k = key(ward, day); if (!coverage.has(k)) coverage.set(k, new Set()); coverage.get(k).add(by); },
    async getCoverage() { return [...coverage.entries()].map(([k, set]) => { const [day, ward] = k.split('|'); return { ward, day: Number(day), n: set.size }; }); },
    async putBill(b) { bills.unshift(clone(b)); if (bills.length > 5000) bills.length = 5000; },
    async billsFor(ward, day) { return bills.filter(b => b.ward === ward && b.day === day).map(clone); },
    async billsBetween(ward, from, to) { return bills.filter(b => b.ward === ward && b.day >= from && b.day <= to).map(clone); },
    async recentBills(n) { return bills.slice(0, n); },
    async putLabel(l) { labels.set(`${l.runId}|${l.ward}|${l.syndrome}|${l.onset}`, { ...l }); },
    async getLabels(runId) { return [...labels.values()].filter(l => l.runId === runId); },
    async hasFlag(k) { return flags.has(k); },
    async setFlag(k) { flags.add(k); },
    async claimFlag(k) { if (flags.has(k)) return false; flags.add(k); return true; },
    async getCache(k) { return cache.has(k) ? cache.get(k) : null; },
    async putCache(k, v) { cache.set(k, v); },
    async getUser(u) { return users.has(u) ? clone(users.get(u)) : null; },
    async putUser(u, { onlyIfNew = false } = {}) { if (onlyIfNew && users.has(u.username)) return false; users.set(u.username, clone(u)); return true; },
    async deleteUser(u) { users.delete(u); },
    async listUsers() { return [...users.values()].map(clone); },
    async putHospital(r) { hospital.set(`${r.runId}|${r.ward}|${r.syndrome}|${r.day}|${r.by}`, clone(r)); },
    async getHospital(runId) { return [...hospital.values()].filter(r => r.runId === runId).map(clone); },
    async putAudit(e) { shared.audit.unshift(clone(e)); if (shared.audit.length > 500) shared.audit.length = 500; },
    async listAudit(n) { return shared.audit.slice(0, n).map(clone); },
    async getSecret(fresh) { if (!shared.secret) shared.secret = fresh; return shared.secret; }
  };
}
