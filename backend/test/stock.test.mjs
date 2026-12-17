import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../src/core/service.mjs';
import { createMemoryStore } from '../src/core/store-memory.mjs';
import { route } from '../src/core/router.mjs';
import { stockMessage, parseContact, STOCK_ITEMS } from '../src/core/stock.mjs';
import { createChemistNotify } from '../src/aws/notify-sns.mjs';
import { WARDS } from '../src/core/wards.mjs';
import { SYNDROME_IDS } from '../src/core/medicines.mjs';

const quiet = { error() {}, warn() {}, info() {} };
const chemist = (ward, n = 'chem1') => ({ username: n, role: 'chemist', ward });

test('stock wording is neutral for every ward and group: no counts, prices or shortage talk', () => {
  for (const w of WARDS) for (const s of SYNDROME_IDS) {
    const t = stockMessage(w.name, s);
    assert.ok(t, `${w.name} ${s}`);
    assert.ok(t.startsWith('Demand for '));
    assert.ok(!/\d/.test(t.replace(w.name, '')));
    assert.ok(!/shortage|price|cost|scarc|run out|competit|panic/i.test(t));
  }
  assert.match(stockMessage('Malad', 'gastro'), /ORS and zinc/);
  assert.match(stockMessage('Malad', 'lepto'), /doxycycline/);
  assert.equal(stockMessage('Malad', 'unknown'), null);
  assert.deepEqual(Object.keys(STOCK_ITEMS).sort(), [...SYNDROME_IDS].sort());
});

test('contacts are checked: emails and 10-digit mobiles only', () => {
  assert.deepEqual(parseContact('Shop@Example.com'), { kind: 'email', value: 'shop@example.com' });
  assert.deepEqual(parseContact('98765 43210'), { kind: 'sms', value: '+919876543210' });
  assert.deepEqual(parseContact('+91-9876543210'), { kind: 'sms', value: '+919876543210' });
  assert.equal(parseContact('12345'), null);
  assert.equal(parseContact('not an email'), null);
  assert.equal(parseContact(''), null);
});

test('opt-in is for chemists in their own ward, double opt-in through the topic, and can be withdrawn', async () => {
  const subs = [];
  const svc = createService({ store: createMemoryStore(), log: quiet, mode: 'aws', chemistNotify: { publish: async () => {}, subscribe: async (w, k, v) => { subs.push([w, k, v]); } } });
  const r = await route(svc, 'POST', '/api/stock/optin', {}, { contact: 'shop@example.com' }, { user: chemist('M/E') });
  assert.equal(r.status, 200);
  assert.equal(r.body.optedIn, true);
  assert.deepEqual(subs, [['M/E', 'email', 'shop@example.com']]);
  assert.equal((await route(svc, 'POST', '/api/stock/optin', {}, { contact: 'bad' }, { user: chemist('M/E', 'c2') })).status, 400);
  assert.equal((await route(svc, 'POST', '/api/stock/optin', {}, { contact: 'a@b.co' }, { user: { username: 'g', role: 'gov', ward: null } })).status, 403);
  assert.equal((await route(svc, 'POST', '/api/stock/optin', {}, { contact: 'a@b.co' }, { user: { username: 'h', role: 'hospital', ward: 'M/E' } })).status, 403);
  const out = await route(svc, 'POST', '/api/stock/optin', {}, { optIn: false }, { user: chemist('M/E') });
  assert.equal(out.body.optedIn, false);
  const preview = await route(svc, 'GET', '/api/stock/preview', { ward: 'M/E', syndrome: 'gastro' }, {}, { user: { username: 'g', role: 'gov' } });
  assert.equal(preview.body.optedIn, 0);
  assert.equal((await route(svc, 'GET', '/api/stock/preview', { ward: 'M/E', syndrome: 'gastro' }, {}, { user: chemist('M/E') })).status, 403);
});

test('a new alert sends one neutral reminder to its own ward only, once, and only if someone opted in', async () => {
  const published = [];
  const mk = () => createService({ store: createMemoryStore(), log: quiet, mode: 'aws', chemistNotify: { publish: async (w, s, m) => { published.push({ w, s, m }); }, subscribe: async () => {} } });
  const none = mk();
  await none.setDay(36);
  assert.equal(published.length, 0);
  const svc = mk();
  await svc.setDay(20);
  await route(svc, 'POST', '/api/stock/optin', {}, { contact: 'a@b.co' }, { user: chemist('M/E') });
  await route(svc, 'POST', '/api/stock/optin', {}, { contact: 'c@d.co' }, { user: chemist('K/E', 'chem9') });
  const before = published.length;
  await svc.setDay(30);
  const afterFirst = published.length;
  await svc.setDay(30);
  assert.equal(published.length, afterFirst);
  const mine = published.slice(before);
  assert.ok(mine.length >= 1);
  for (const p of mine) {
    assert.ok(['M/E', 'K/E'].includes(p.w));
    assert.match(p.m, /^Demand for .* is rising in your area \(.*\)\. Please check your stock\.$/);
    assert.ok(!/\d/.test(p.m.replace(/\(.*\)/, '')));
  }
  assert.ok(!mine.some(p => p.w === 'P/N'));
});

test('the SNS helper creates the ward topic before subscribing and publishes to that ward only', async () => {
  const calls = [];
  const client = { async send(cmd) { calls.push([cmd.constructor.name, cmd.input]); return { TopicArn: 'arn:aws:sns:ap-south-1:1:aushadh-chemist-m-e' }; } };
  const n = createChemistNotify('arn:aws:sns:ap-south-1:1:aushadh-chemist-', client);
  await n.subscribe('M/E', 'email', 'a@b.co');
  await n.publish('M/E', 'Stock reminder', 'Demand for ORS is rising.');
  assert.deepEqual(calls.map(c => c[0]), ['CreateTopicCommand', 'SubscribeCommand', 'PublishCommand']);
  assert.equal(calls[0][1].Name, 'aushadh-chemist-m-e');
  assert.equal(calls[1][1].Protocol, 'email');
  assert.equal(calls[2][1].TopicArn, 'arn:aws:sns:ap-south-1:1:aushadh-chemist-m-e');
});
