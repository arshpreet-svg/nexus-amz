import { createPlatform } from './core/platform.js';
import { createMemoryStore, createSharedMemory } from './core/store-memory.js';
import { route } from './core/router.js';

const BASE = (typeof window !== 'undefined' && window.AUSHADH_API_BASE) || '';
let offline = null;
export let mode = 'checking';

const TOKEN_KEY = 'aushadhToken';
function readToken() {
  try { return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}
let token = readToken();
export function setToken(t, remember = false) {
  token = t || '';
  try {
    sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY);
    if (t) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t);
  } catch {}
}
export const hasToken = () => !!token;

const WS_KEY = 'aushadhWorkspace';
let workspace = (() => { try { return sessionStorage.getItem(WS_KEY) || localStorage.getItem(WS_KEY) || ''; } catch { return ''; } })();
export const getWorkspace = () => workspace;
export function setWorkspace(id) {
  workspace = id || '';
  try { sessionStorage.setItem(WS_KEY, workspace); localStorage.setItem(WS_KEY, workspace); } catch {}
}

async function fetchDatasets() {
  const get = async f => { try { const r = await fetch('data/nashik/' + f, { cache: 'no-cache' }); return r.ok ? r.text() : ''; } catch { return ''; } };
  const [chemistCsv, hospitalCsv, metaText] = await Promise.all([get('chemist_daily.csv'), get('hospital_cases.csv'), get('dataset.json')]);
  let meta = {};
  try { meta = JSON.parse(metaText || '{}'); } catch {}
  return chemistCsv || hospitalCsv ? { nashik: { chemistCsv, hospitalCsv, meta } } : {};
}

function demoKey() {
  try {
    const m = /[#&]key=([^&]+)/.exec(location.hash);
    if (m) { sessionStorage.setItem('aushadhKey', decodeURIComponent(m[1])); history.replaceState(null, '', location.pathname + location.search); }
    return sessionStorage.getItem('aushadhKey') || '';
  } catch { return ''; }
}
const KEY = demoKey();
function chemistCode() { try { return sessionStorage.getItem('aushadhChemist') || ''; } catch { return ''; } }

async function health() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch(BASE + '/api/health', { cache: 'no-store', signal: ctrl.signal, headers: KEY ? { 'x-demo-key': KEY } : undefined });
    if (!r.ok) throw new Error('health ' + r.status);
    const j = await r.json();
    if (!j || j.ok !== true) throw new Error('bad health');
    return j;
  } finally { clearTimeout(timer); }
}

export async function init() {
  try {
    let j;
    try { j = await health(); } catch { j = await health(); }
    mode = 'online';
    return j;
  } catch {
    mode = 'offline';
    const shared = createSharedMemory();
    offline = createPlatform({ storeFor: () => createMemoryStore(shared), datasets: await fetchDatasets(), mode: 'browser', log: { error() {} } });
    return { ok: true, ocr: false, ai: false, notify: false };
  }
}

function expired(status, path) {
  if (status === 401 && path !== '/api/auth/login') {
    setToken('');
    dispatchEvent(new CustomEvent('auth:expired'));
  }
}

export async function api(method, path, { query, body } = {}) {
  if (mode === 'offline') {
    const res = await route(offline, method, path, query || {}, body || {}, { token, workspace: workspace || null });
    if (res.status >= 400) { expired(res.status, path); throw new Error(res.body.error || 'Request failed'); }
    return res.body;
  }
  const qs = query ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null)) : '';
  let r;
  try {
    r = await fetch(BASE + path + qs, {
      method, cache: 'no-store',
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(workspace ? { 'x-workspace': workspace } : {}),
        ...(KEY ? { 'x-demo-key': KEY } : {}),
        ...(chemistCode() ? { 'x-chemist-code': chemistCode() } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  let data;
  try { data = await r.json(); } catch { data = { error: r.status === 413 ? 'That photo is too large.' : 'Unexpected response from the server.' }; }
  if (!r.ok) { expired(r.status, path); throw new Error(data.error || 'Request failed (' + r.status + ')'); }
  return data;
}
