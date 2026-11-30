import { createService } from './core/service.js';
import { createMemoryStore } from './core/store-memory.js';
import { route } from './core/router.js';

const BASE = (typeof window !== 'undefined' && window.AUSHADH_API_BASE) || '';
let offline = null;
export let mode = 'checking';

export async function init() {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    const r = await fetch(BASE + '/api/health', { cache: 'no-store', signal: ctrl.signal });
    clearTimeout(timer);
    if (!r.ok) throw new Error('health ' + r.status);
    const j = await r.json();
    if (!j || j.ok !== true) throw new Error('bad health');
    mode = 'online';
    return j;
  } catch {
    mode = 'offline';
    offline = createService({ store: createMemoryStore(), mode: 'browser', log: { error() {} } });
    return { ok: true, ocr: false, ai: false, notify: false };
  }
}

export async function api(method, path, { query, body } = {}) {
  if (mode === 'offline') {
    const res = await route(offline, method, path, query || {}, body || {});
    if (res.status >= 400) throw new Error(res.body.error || 'Request failed');
    return res.body;
  }
  const qs = query ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null)) : '';
  let r;
  try {
    r = await fetch(BASE + path + qs, {
      method, cache: 'no-store',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  let data;
  try { data = await r.json(); } catch { data = { error: r.status === 413 ? 'That photo is too large.' : 'Unexpected response from the server.' }; }
  if (!r.ok) throw new Error(data.error || 'Request failed (' + r.status + ')');
  return data;
}
