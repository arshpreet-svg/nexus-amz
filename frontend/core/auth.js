// Accounts, password hashing and signed sessions.
// Uses only the Web Crypto API, so the same code runs in Lambda, the local server and the browser.

export const ROLES = {
  admin: { label: 'Super admin', can: ['dashboard', 'history', 'bills', 'hospital', 'label', 'sim', 'users', 'audit', 'edit', 'advisory'] },
  gov: { label: 'Government health officer', can: ['dashboard', 'history', 'label', 'advisory'] },
  chemist: { label: 'Chemist', can: ['bills'] },
  hospital: { label: 'Hospital', can: ['hospital'] }
};
export const ROLE_IDS = Object.keys(ROLES);
export const can = (user, perm) => !!(user && ROLES[user.role] && ROLES[user.role].can.includes(perm));

// Demo accounts created on first start. Passwords can be changed by the super admin.
// Nashik accounts can open live data and the Nashik simulation; Mumbai has a simulation only.
export const DEMO_USERS = [
  { username: 'admin', password: 'Admin@2026', name: 'Platform administrator', role: 'admin' },
  { username: 'nmc.health', password: 'Health@2026', name: 'NMC Health Department', role: 'gov', city: 'nashik' },
  { username: 'chemist.panchavati', password: 'Chemist@2026', name: 'Shree Medical, Panchavati', role: 'chemist', ward: 'PV', city: 'nashik' },
  { username: 'hospital.panchavati', password: 'Hospital@2026', name: 'Partner hospital, Peth Road', role: 'hospital', ward: 'PV', city: 'nashik' },
  { username: 'bmc.health', password: 'Health@2026', name: 'BMC Epidemiology Cell', role: 'gov', city: 'mumbai' }
];

// Which workspaces (data sets) an account may open, in display order.
export function workspacesFor(user, workspaces) {
  if (!user) return [];
  if (user.role === 'admin') return workspaces;
  return workspaces.filter(w => !user.city || w.city === user.city);
}

const SESSION_HOURS = 12;
const ITERATIONS = 60_000;
const enc = new TextEncoder();
const subtle = () => {
  const s = globalThis.crypto && globalThis.crypto.subtle;
  if (!s) throw new Error('Secure crypto is not available in this environment');
  return s;
};

function b64u(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64u(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4));
  return Uint8Array.from(s, c => c.charCodeAt(0));
}
const hex = bytes => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
const unhex = str => Uint8Array.from(str.match(/../g) || [], h => parseInt(h, 16));
export const randomHex = (n = 16) => hex(globalThis.crypto.getRandomValues(new Uint8Array(n)));

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

export async function hashPassword(password, salt = randomHex(16), iterations = ITERATIONS) {
  const key = await subtle().importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(salt), iterations }, key, 256);
  return `pbkdf2$${iterations}$${salt}$${hex(new Uint8Array(bits))}`;
}

export async function verifyPassword(password, stored) {
  const [kind, it, salt, want] = String(stored || '').split('$');
  if (kind !== 'pbkdf2' || !salt || !want) return false;
  const got = (await hashPassword(password, salt, Number(it))).split('$')[3];
  return sameBytes(unhex(got), unhex(want));
}

async function hmacKey(secret) {
  return subtle().importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signToken(payload, secret) {
  const body = b64u(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await subtle().sign('HMAC', await hmacKey(secret), enc.encode(body)));
  return `${body}.${b64u(sig)}`;
}

export async function verifyToken(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || token.length > 4096) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  let ok = false;
  try { ok = await subtle().verify('HMAC', await hmacKey(secret), fromB64u(sig), enc.encode(body)); } catch { return null; }
  if (!ok) return null;
  let p;
  try { p = JSON.parse(new TextDecoder().decode(fromB64u(body))); } catch { return null; }
  if (!p || typeof p.exp !== 'number' || p.exp < now) return null;
  return p;
}

export const publicUser = u => u && ({ username: u.username, name: u.name, role: u.role, roleLabel: ROLES[u.role]?.label, ward: u.ward || null, city: u.city || null, createdAt: u.createdAt || null });

export function validateNewUser({ username, password, name, role, ward }, wardExists) {
  if (typeof username !== 'string' || !/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) return 'Username must be 3 to 32 characters: lower-case letters, numbers, dot, dash or underscore.';
  if (typeof name !== 'string' || !name.trim() || name.length > 80) return 'Enter a display name (up to 80 characters).';
  if (!ROLE_IDS.includes(role)) return 'Choose a valid role.';
  if ((role === 'chemist' || role === 'hospital') && !wardExists(ward)) return 'Chemist and hospital accounts need a ward.';
  const pw = passwordProblem(password);
  return pw;
}

export function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) return 'Password must be 8 to 128 characters.';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'Password needs at least one letter and one number.';
  return null;
}

export function createAuth({ store, secret: fixedSecret = null, now = () => Date.now() }) {
  let secretP = null;
  let seeded = null;

  function secret() {
    if (fixedSecret) return Promise.resolve(fixedSecret);
    if (!secretP) secretP = store.getSecret(randomHex(32)).catch(err => { secretP = null; throw err; });
    return secretP;
  }

  function seed() {
    if (!seeded) {
      seeded = (async () => {
        if ((await store.listUsers()).length) return;
        for (const u of DEMO_USERS) {
          const { password, ...rest } = u;
          await store.putUser({ ...rest, hash: await hashPassword(password), createdAt: new Date(now()).toISOString(), demo: true }, { onlyIfNew: true });
        }
      })().catch(err => { seeded = null; throw err; });
    }
    return seeded;
  }

  async function login(username, password) {
    await seed();
    const u = typeof username === 'string' ? await store.getUser(username.trim().toLowerCase()) : null;
    // Hash even for unknown users, so response time does not reveal which usernames exist.
    const good = await verifyPassword(String(password || ''), u ? u.hash : 'pbkdf2$60000$00$00');
    if (!u || !good) return null;
    const exp = now() + SESSION_HOURS * 3600_000;
    const token = await signToken({ sub: u.username, role: u.role, ward: u.ward || null, name: u.name, exp }, await secret());
    return { token, expiresAt: new Date(exp).toISOString(), user: publicUser(u) };
  }

  async function authenticate(token) {
    if (!token) return null;
    const p = await verifyToken(token, await secret(), now());
    if (!p) return null;
    // Re-read the account so deleted users and changed roles take effect at once.
    const u = await store.getUser(p.sub);
    if (!u || u.role !== p.role) return null;
    return publicUser(u);
  }

  return { seed, login, authenticate, secret };
}
