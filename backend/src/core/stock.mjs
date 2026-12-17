import { syndromeById } from './medicines.mjs';

export const STOCK_ITEMS = {
  gastro: ['ORS', 'zinc'],
  dengue: ['paracetamol', 'ORS'],
  lepto: ['doxycycline'],
  malaria: ['paracetamol'],
  fever: ['paracetamol'],
  respiratory: ['cough syrup', 'antihistamines']
};

const FORBIDDEN = /\b(shortage|scarc\w*|run out|out of stock|stock ?out|price\w*|cost\w*|profit|hoard\w*|competit\w*|rival\w*|panic|sold out)\b/i;

export function stockMessage(wardName, syndrome) {
  const items = STOCK_ITEMS[syndrome];
  if (!items || !syndromeById(syndrome)) return null;
  const list = items.length === 1 ? items[0] : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
  const text = `Demand for ${list} is rising in your area (${wardName}). Please check your stock.`;
  return FORBIDDEN.test(text) || /\d/.test(text.replace(wardName, '')) ? null : text;
}

export function parseContact(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) && s.length <= 120) return { kind: 'email', value: s.toLowerCase() };
  const digits = s.replace(/[\s-]/g, '');
  const m = digits.match(/^(?:\+91|91|0)?([6-9]\d{9})$/);
  return m ? { kind: 'sms', value: `+91${m[1]}` } : null;
}
