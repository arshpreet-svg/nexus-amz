import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../src/core/service.mjs';
import { createMemoryStore } from '../src/core/store-memory.mjs';
import { route } from '../src/core/router.mjs';
import { draftAdvisory, checkAdvisoryTexts, checkAdvisoryText, LANGS, MAX_LEN } from '../src/core/advisories.mjs';
import { WARDS } from '../src/core/wards.mjs';
import { NASHIK_WARDS } from '../src/core/regions.mjs';
import { SYNDROME_IDS } from '../src/core/medicines.mjs';

const quiet = { error() {}, warn() {}, info() {} };
const officer = { username: 'officer1', role: 'gov', ward: null };

async function setup(extra = {}) {
  const sent = [];
  const svc = createService({ store: createMemoryStore(), log: quiet, mode: 'aws', helpline: '1916', notifyResidents: async (w, s, m) => { sent.push({ w, s, m }); }, ...extra });
  await svc.setDay(52);
  const st = await svc.state(52, { privileged: false });
  const ev = st.events.find(e => e.ward === 'M/E' && e.syndrome === 'gastro');
  return { svc, sent, a: { ward: ev.ward, syndrome: ev.syndrome, onset: ev.onset } };
}

test('every ward and group has a valid three-language draft within the length limit and no counts', () => {
  for (const w of [...WARDS, ...NASHIK_WARDS]) for (const s of SYNDROME_IDS) {
    const d = draftAdvisory({ wardName: w.name, syndrome: s, helpline: '1916 or 104' });
    assert.deepEqual(Object.keys(d), LANGS.map(l => l.id));
    assert.deepEqual(checkAdvisoryTexts(d, '1916 or 104'), [], `${w.name} ${s}`);
    for (const v of Object.values(d)) assert.ok([...v].length <= MAX_LEN);
  }
});

test('text with numbers, or too long, or missing is refused, but the helpline number is allowed', () => {
  assert.match(checkAdvisoryText('Health notice: 3 people in the ward are ill, drink boiled water.', null), /must not contain numbers/);
  assert.match(checkAdvisoryText('स्वास्थ्य सूचना: ३ लोग बीमार हैं, पानी उबालकर पिएँ।', null), /must not contain numbers/);
  assert.match(checkAdvisoryText('x'.repeat(MAX_LEN + 1), null), /too long/);
  assert.match(checkAdvisoryText('short', null), /too short/);
  assert.match(checkAdvisoryText(undefined, null), /missing/);
  assert.match(checkAdvisoryText('Health notice: several patients in the ward are ill, drink boiled water.', null), /number of people/);
  assert.equal(checkAdvisoryText('Health notice: drink boiled water and wash hands. See a doctor if fever lasts over two days. Helpline: 1916', '1916'), null);
  assert.match(checkAdvisoryText('Health notice: drink boiled water. Call 5551234 or 1916', '1916'), /must not contain numbers/);
});

test('nothing is sent without approval, and approval needs the language confirmation', async () => {
  const { svc, sent, a } = await setup();
  const view = await svc.getAdvisory(a.ward, a.syndrome, a.onset);
  assert.equal(view.status, 'draft');
  assert.match(view.note, /native speaker/);
  await assert.rejects(() => svc.sendAdvisory(a, officer), /approve the text first/);
  await assert.rejects(() => svc.approveAdvisory({ ...a, texts: view.draft }, officer), e => e.status === 428);
  await assert.rejects(() => svc.approveAdvisory({ ...a, texts: { ...view.draft, en: 'Three people are ill in the ward, drink boiled water now.' }, confirmLanguages: true }, officer), e => e.status === 400 && /number of people/.test(e.message));
  await assert.rejects(() => svc.approveAdvisory({ ...a, texts: { ...view.draft, en: 'We found 4 sick people in the ward, drink boiled water.' }, confirmLanguages: true }, officer), /must not contain numbers/);
  assert.equal(sent.length, 0);
});

test('an approved advisory records the approver and is delivered exactly once', async () => {
  const { svc, sent, a } = await setup();
  const view = await svc.getAdvisory(a.ward, a.syndrome, a.onset);
  const ok = await svc.approveAdvisory({ ...a, texts: view.draft, confirmLanguages: true }, officer);
  assert.equal(ok.status, 'approved');
  assert.equal(ok.approvedBy, 'officer1');
  assert.ok(ok.approvedAt);
  assert.equal(sent.length, 0);
  const r = await svc.sendAdvisory(a, officer);
  assert.equal(r.sent, true);
  assert.equal(r.advisory.status, 'sent');
  assert.equal(sent.length, 1);
  for (const l of LANGS) assert.ok(sent[0].m.includes(view.draft[l.id]));
  assert.ok(!/[0-9०-९]/.test(sent[0].m.replace(/1916/g, '')));
  await assert.rejects(() => svc.sendAdvisory(a, officer), /already been sent/);
  await assert.rejects(() => svc.approveAdvisory({ ...a, texts: view.draft, confirmLanguages: true }, officer), /already been sent/);
  assert.equal(sent.length, 1);
});

test('without resident delivery configured, sending shows a preview and sends nothing', async () => {
  const { svc, a } = await setup({ notifyResidents: null });
  const view = await svc.getAdvisory(a.ward, a.syndrome, a.onset);
  assert.equal(view.deliveryConfigured, false);
  await svc.approveAdvisory({ ...a, texts: view.draft, confirmLanguages: true }, officer);
  const r = await svc.sendAdvisory(a, officer);
  assert.equal(r.sent, false);
  assert.equal(r.preview, true);
  assert.equal((await svc.getAdvisory(a.ward, a.syndrome, a.onset)).status, 'approved');
});

test('a failed delivery keeps the advisory approved and a retry can succeed', async () => {
  let fail = true;
  const sent = [];
  const { svc, a } = await setup({ notifyResidents: async (w, s, m) => { if (fail) throw new Error('boom'); sent.push(m); } });
  const view = await svc.getAdvisory(a.ward, a.syndrome, a.onset);
  await svc.approveAdvisory({ ...a, texts: view.draft, confirmLanguages: true }, officer);
  await assert.rejects(() => svc.sendAdvisory(a, officer), e => e.status === 502);
  assert.equal((await svc.getAdvisory(a.ward, a.syndrome, a.onset)).status, 'approved');
  fail = false;
  const r = await svc.sendAdvisory(a, officer);
  assert.equal(r.sent, true);
  assert.equal(sent.length, 1);
});

test('only officers can use advisories, and unknown alerts are refused', async () => {
  const { svc, a } = await setup();
  const get = user => route(svc, 'GET', '/api/advisories', { ...a, onset: String(a.onset) }, {}, { user });
  assert.equal((await get(officer)).status, 200);
  assert.equal((await get({ username: 'c', role: 'chemist', ward: 'M/E' })).status, 403);
  assert.equal((await get({ username: 'h', role: 'hospital', ward: 'M/E' })).status, 403);
  const missing = await route(svc, 'GET', '/api/advisories', { ward: 'M/E', syndrome: 'gastro', onset: '3' }, {}, { user: officer });
  assert.equal(missing.status, 404);
  const bad = await route(svc, 'POST', '/api/advisories', {}, { ...a, action: 'nope' }, { user: officer });
  assert.equal(bad.status, 400);
});
