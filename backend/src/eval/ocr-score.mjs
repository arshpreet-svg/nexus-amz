import { parseCsv } from '../core/dataset.mjs';
import { matchMedicine } from '../core/medicines.mjs';

export function wilson(k, n, z = 1.96) {
  if (!n) return [0, 0];
  const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), r = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [Math.max(0, (c - r) / d), Math.min(1, (c + r) / d)];
}

const plain = s => String(s || '').toLowerCase().replace(/[^a-z0-9+ ]+/g, ' ').replace(/\s+/g, ' ').trim();
export const canon = name => { const m = matchMedicine(name); return m ? m.generic.toLowerCase() : plain(name); };

export function scoreOcr(truthRows, extractedRows) {
  const bills = new Map();
  const bill = id => { if (!bills.has(id)) bills.set(id, { truth: [], got: [] }); return bills.get(id); };
  for (const r of truthRows) if (r.bill_id && r.medicine) bill(r.bill_id).truth.push({ key: canon(r.medicine), group: (r.group || '').trim(), name: r.medicine });
  for (const r of extractedRows) if (r.bill_id && r.medicine) bill(r.bill_id).got.push({ key: canon(r.medicine), group: (r.group || '').trim(), name: r.medicine });
  let truthTotal = 0, gotTotal = 0, matched = 0, groupKnown = 0, groupRight = 0;
  const misses = new Map(), extras = new Map();
  for (const [, b] of bills) {
    truthTotal += b.truth.length; gotTotal += b.got.length;
    const pool = b.got.map(g => ({ ...g, used: false }));
    for (const t of b.truth) {
      const hit = pool.find(g => !g.used && g.key === t.key);
      if (hit) {
        hit.used = true; matched++;
        if (t.group) { groupKnown++; if (hit.group === t.group) groupRight++; }
      } else misses.set(t.name, (misses.get(t.name) || 0) + 1);
    }
    for (const g of pool) if (!g.used) extras.set(g.name, (extras.get(g.name) || 0) + 1);
  }
  const rate = (k, n) => ({ k, n, value: n ? k / n : null, interval: wilson(k, n) });
  const top = m => [...m.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 10);
  return {
    bills: bills.size,
    recall: rate(matched, truthTotal),
    precision: rate(matched, gotTotal),
    groupAccuracy: rate(groupRight, groupKnown),
    commonMisses: top(misses), commonExtras: top(extras)
  };
}

export const readCsv = text => parseCsv(text);
