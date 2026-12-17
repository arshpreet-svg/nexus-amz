import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDynamoStore } from '../src/aws/store-dynamo.mjs';
import { createService } from '../src/core/service.mjs';
import { generateSeason, SEASON } from '../src/core/simulate.mjs';

function fakeDynamo() {
  const rows = new Map();
  const k = (pk, sk) => pk + '\u0000' + sk;
  let failOnce = true;
  const calls = { batch: 0 };
  return {
    rows, calls,
    async send(cmd) {
      const name = cmd.constructor.name, i = cmd.input;
      if (name === 'GetCommand') return { Item: rows.get(k(i.Key.pk, i.Key.sk)) };
      if (name === 'PutCommand') { rows.set(k(i.Item.pk, i.Item.sk), structuredClone(i.Item)); return {}; }
      if (name === 'BatchWriteCommand') {
        calls.batch++;
        const reqs = i.RequestItems[Object.keys(i.RequestItems)[0]];
        let unprocessed = [];
        if (failOnce && reqs.length > 1) { unprocessed = reqs.slice(-1); failOnce = false; }
        for (const r of reqs.slice(0, reqs.length - unprocessed.length)) rows.set(k(r.PutRequest.Item.pk, r.PutRequest.Item.sk), structuredClone(r.PutRequest.Item));
        return { UnprocessedItems: unprocessed.length ? { [Object.keys(i.RequestItems)[0]]: unprocessed } : {} };
      }
      if (name === 'QueryCommand') {
        const pk = i.ExpressionAttributeValues[':pk'];
        let all = [...rows.values()].filter(r => r.pk === pk).sort((a, b) => a.sk < b.sk ? -1 : 1);
        if (i.ScanIndexForward === false) all.reverse();
        const start = i.ExclusiveStartKey ? all.findIndex(r => r.sk === i.ExclusiveStartKey.sk) + 1 : 0;
        const page = all.slice(start, start + (i.Limit || 500));
        const more = start + page.length < all.length && !i.Limit;
        return { Items: page.map(r => structuredClone(r)), LastEvaluatedKey: more ? { pk, sk: page[page.length - 1].sk } : undefined };
      }
      if (name === 'UpdateCommand') {
        const key = k(i.Key.pk, i.Key.sk);
        const row = rows.get(key) || { pk: i.Key.pk, sk: i.Key.sk };
        if (/ADD #by :by$/.test(i.UpdateExpression)) {
          assert.equal(i.UpdateExpression, 'SET #w = :w, #d = :d ADD #by :by');
          assert.ok(i.ExpressionAttributeValues[':by'] instanceof Set);
          row.ward = i.ExpressionAttributeValues[':w']; row.day = i.ExpressionAttributeValues[':d'];
          row.by = new Set([...(row.by || []), ...i.ExpressionAttributeValues[':by']]);
          rows.set(key, row);
          return {};
        }
        assert.match(i.UpdateExpression, /^SET #w = :w, #d = :d ADD #t :one(, #[sxp]\d+ :one)*(, #ql :ql, #qu :qu)?$/);
        row.ward = i.ExpressionAttributeValues[':w']; row.day = i.ExpressionAttributeValues[':d'];
        for (const [alias, attr] of Object.entries(i.ExpressionAttributeNames)) {
          if (alias === '#t' || alias.startsWith('#s')) row[attr] = (row[attr] || 0) + 1;
        }
        if (i.ExpressionAttributeValues[':ql'] != null) {
          row.q_l = (row.q_l || 0) + i.ExpressionAttributeValues[':ql'];
          row.q_u = (row.q_u || 0) + i.ExpressionAttributeValues[':qu'];
        }
        rows.set(key, row);
        return {};
      }
      throw new Error('unexpected command ' + name);
    }
  };
}

test('DynamoDB store round-trips the season, retries unprocessed items and pages queries', async () => {
  const db = fakeDynamo();
  const store = createDynamoStore('T', db);
  const season = generateSeason();
  await store.replaceDays(season);
  const back = await store.getDays();
  assert.equal(back.length, season.length);
  const a = season.find(x => x.ward === 'K/E' && x.day === 40), b = back.find(x => x.ward === 'K/E' && x.day === 40);
  assert.deepEqual(b, a);
  await store.incrementDay('K/E', 40, ['dengue', 'fever']);
  const c = (await store.getDays()).find(x => x.ward === 'K/E' && x.day === 40);
  assert.equal(c.total, a.total + 1);
  assert.equal(c.c.dengue, a.c.dengue + 1);
  assert.equal(c.c.gastro, a.c.gastro);
});

test('full service runs on the DynamoDB store', async () => {
  const store = createDynamoStore('T', fakeDynamo());
  const svc = createService({ store, log: { error() {} } });
  const st = await svc.state();
  assert.equal(st.day, SEASON.firstPlayableDay);
  await svc.setDay(40);
  await svc.addBill({ ward: 'M/E', text: 'Electral\nO2 Tab' });
  const st2 = await svc.state(undefined, { privileged: true });
  assert.equal(st2.day, 40);
  assert.equal(st2.recentBills.length, 1);
  assert.deepEqual(st2.recentBills[0].syndromes, ['gastro']);
  assert.ok(st2.events.some(e => e.ward === 'M/E' && e.syndrome === 'gastro'));
  const adv1 = await svc.advice('M/E', 'gastro', 40), adv2 = await svc.advice('M/E', 'gastro', 40);
  assert.deepEqual(adv1, adv2);
});
