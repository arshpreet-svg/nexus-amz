import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand, BatchWriteCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { SYNDROME_IDS } from '../core/medicines.mjs';

const pad = d => String(d).padStart(3, '0');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ttl = days => Math.floor(Date.now() / 1000) + days * 86400;

export function createDynamoStore(tableName, client = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true }
}), { ns = '' } = {}) {
  const T = tableName;
  // Workspace namespace: '' keeps the original keys (simulated Mumbai); accounts, audit and the secret are shared.
  const K = kind => (ns ? `${ns}#${kind}` : kind);
  const keepForever = ns.startsWith('LIVE');

  async function queryAll(pk, extra = {}) {
    const out = [];
    let ExclusiveStartKey;
    do {
      const r = await client.send(new QueryCommand({
        TableName: T, KeyConditionExpression: 'pk = :pk', ExpressionAttributeValues: { ':pk': pk }, ExclusiveStartKey, ...extra
      }));
      out.push(...(r.Items || []));
      ExclusiveStartKey = r.LastEvaluatedKey;
      if (extra.Limit) break;
    } while (ExclusiveStartKey);
    return out;
  }

  async function batchWrite(requests) {
    const chunks = [];
    for (let i = 0; i < requests.length; i += 25) chunks.push(requests.slice(i, i + 25));
    const writeChunk = async chunk => {
      let pending = chunk;
      for (let attempt = 0; pending.length && attempt < 8; attempt++) {
        if (attempt) await sleep(100 * 2 ** attempt);
        const r = await client.send(new BatchWriteCommand({ RequestItems: { [T]: pending } }));
        pending = (r.UnprocessedItems && r.UnprocessedItems[T]) || [];
      }
      if (pending.length) throw new Error(`DynamoDB did not accept ${pending.length} items`);
    };
    for (let i = 0; i < chunks.length; i += 6) await Promise.all(chunks.slice(i, i + 6).map(writeChunk));
  }

  const toItem = it => {
    const item = { pk: K('DAY'), sk: `${pad(it.day)}#${it.ward}`, ward: it.ward, day: it.day, total: it.total || 0 };
    for (const s of SYNDROME_IDS) { item['c_' + s] = (it.c && it.c[s]) || 0; item['r_' + s] = (it.r && it.r[s]) || 0; }
    return item;
  };
  const fromItem = item => {
    const c = {};
    const r = {};
    for (const s of SYNDROME_IDS) { c[s] = Number(item['c_' + s] || 0); r[s] = Number(item['r_' + s] || 0); }
    const q = item.q_l ? { l: Number(item.q_l), u: Number(item.q_u || 0) } : null;
    return { ward: item.ward, day: Number(item.day), total: Number(item.total || 0), c, r, ...(q ? { q } : {}) };
  };

  return {
    async getMeta() {
      const r = await client.send(new GetCommand({ TableName: T, Key: { pk: K('META'), sk: 'meta' } }));
      return r.Item ? { currentDay: Number(r.Item.currentDay), runId: r.Item.runId, seededAt: r.Item.seededAt, ...(r.Item.dictVersion ? { dictVersion: r.Item.dictVersion } : {}) } : null;
    },
    async putMeta(m) {
      await client.send(new PutCommand({ TableName: T, Item: { pk: K('META'), sk: 'meta', ...m } }));
    },
    async replaceDays(items) {
      await batchWrite(items.map(it => ({ PutRequest: { Item: toItem(it) } })));
    },
    async getDays() {
      return (await queryAll(K('DAY'))).map(fromItem);
    },
    async incrementDay(ward, day, syndromes, rxSyndromes = [], pairs = [], quality = null) {
      const names = { '#t': 'total', '#w': 'ward', '#d': 'day' };
      const values = { ':one': 1, ':w': ward, ':d': day };
      const adds = ['#t :one'];
      syndromes.forEach((s, i) => { names['#s' + i] = 'c_' + s; adds.push(`#s${i} :one`); });
      rxSyndromes.forEach((s, i) => { names['#x' + i] = 'r_' + s; adds.push(`#x${i} :one`); });
      pairs.forEach((k, i) => { names['#p' + i] = 'p_' + k; adds.push(`#p${i} :one`); });
      if (quality) { names['#ql'] = 'q_l'; names['#qu'] = 'q_u'; values[':ql'] = quality.l; values[':qu'] = quality.u; adds.push('#ql :ql', '#qu :qu'); }
      await client.send(new UpdateCommand({
        TableName: T, Key: { pk: K('DAY'), sk: `${pad(day)}#${ward}` },
        UpdateExpression: `SET #w = :w, #d = :d ADD ${adds.join(', ')}`,
        ExpressionAttributeNames: names, ExpressionAttributeValues: values
      }));
    },
    async adjustDay(ward, day, field, delta) {
      await client.send(new UpdateCommand({
        TableName: T, Key: { pk: K('DAY'), sk: `${pad(day)}#${ward}` },
        UpdateExpression: 'SET #w = :w, #d = :d ADD #f :delta',
        ExpressionAttributeNames: { '#w': 'ward', '#d': 'day', '#f': field === 'total' ? 'total' : 'c_' + field },
        ExpressionAttributeValues: { ':w': ward, ':d': day, ':delta': delta }
      }));
    },
    async putStockOptIn(o) {
      await client.send(new PutCommand({ TableName: T, Item: { pk: K('STOCK'), sk: o.username, ...o } }));
    },
    async getStockOptIn(username) {
      const r = await client.send(new GetCommand({ TableName: T, Key: { pk: K('STOCK'), sk: username } }));
      if (!r.Item) return null;
      const { pk, sk, ...rest } = r.Item;
      return rest;
    },
    async deleteStockOptIn(username) {
      await client.send(new DeleteCommand({ TableName: T, Key: { pk: K('STOCK'), sk: username } }));
    },
    async listStockOptIns(ward) {
      return (await queryAll(K('STOCK'))).filter(i => i.ward === ward).map(({ pk, sk, ...rest }) => rest);
    },
    async putAdvisory(a) {
      await client.send(new PutCommand({ TableName: T, Item: { pk: K('ADV'), sk: `${a.runId}#${a.ward}#${a.syndrome}#${a.onset}`, ...a, expiresAt: ttl(90) } }));
    },
    async getAdvisory(runId, ward, syndrome, onset) {
      const r = await client.send(new GetCommand({ TableName: T, Key: { pk: K('ADV'), sk: `${runId}#${ward}#${syndrome}#${onset}` } }));
      if (!r.Item) return null;
      const { pk, sk, expiresAt, ...rest } = r.Item;
      return { ...rest, onset: Number(rest.onset) };
    },
    async touchChemist(ward, day, by) {
      await client.send(new UpdateCommand({
        TableName: T, Key: { pk: K('COV'), sk: `${pad(day)}#${ward}` },
        UpdateExpression: 'SET #w = :w, #d = :d ADD #by :by',
        ExpressionAttributeNames: { '#w': 'ward', '#d': 'day', '#by': 'by' },
        ExpressionAttributeValues: { ':w': ward, ':d': day, ':by': new Set([by]) }
      }));
    },
    async getCoverage() {
      return (await queryAll(K('COV'))).map(i => ({ ward: i.ward, day: Number(i.day), n: i.by ? i.by.size : 0 }));
    },
    async putBill(b) {
      const sk = `${b.at}#${Math.random().toString(36).slice(2, 8)}`;
      await client.send(new PutCommand({ TableName: T, Item: { pk: K('BILL'), sk, ...b, expiresAt: ttl(30) } }));
    },
    async billsFor(ward, day) {
      const items = await queryAll(K('BILL'), { FilterExpression: '#w = :w AND #d = :d', ExpressionAttributeNames: { '#w': 'ward', '#d': 'day' }, ExpressionAttributeValues: { ':pk': K('BILL'), ':w': ward, ':d': day } });
      return items.map(({ pk, sk, expiresAt, ...rest }) => rest);
    },
    async billsBetween(ward, from, to) {
      const items = await queryAll(K('BILL'), { FilterExpression: '#w = :w AND #d BETWEEN :a AND :b', ExpressionAttributeNames: { '#w': 'ward', '#d': 'day' }, ExpressionAttributeValues: { ':pk': K('BILL'), ':w': ward, ':a': from, ':b': to } });
      return items.map(({ pk, sk, expiresAt, ...rest }) => rest);
    },
    async recentBills(n) {
      const items = await queryAll(K('BILL'), { ScanIndexForward: false, Limit: n });
      return items.map(({ pk, sk, expiresAt, ...rest }) => rest);
    },
    async putLabel(l) {
      await client.send(new PutCommand({ TableName: T, Item: { pk: K('LABEL'), sk: `${l.runId}#${l.ward}#${l.syndrome}#${l.onset}`, ...l, expiresAt: ttl(90) } }));
    },
    async getLabels(runId) {
      return (await queryAll(K('LABEL'))).filter(i => i.runId === runId).map(({ pk, sk, expiresAt, ...rest }) => rest);
    },
    async hasFlag(k) {
      const r = await client.send(new GetCommand({ TableName: T, Key: { pk: K('FLAG'), sk: k } }));
      return !!r.Item;
    },
    async setFlag(k) {
      await client.send(new PutCommand({ TableName: T, Item: { pk: K('FLAG'), sk: k, expiresAt: ttl(90) } }));
    },
    async claimFlag(k, days = 1) {
      try {
        await client.send(new PutCommand({ TableName: T, Item: { pk: K('FLAG'), sk: k, expiresAt: ttl(days) }, ConditionExpression: 'attribute_not_exists(pk)' }));
        return true;
      } catch (err) {
        if (err && err.name === 'ConditionalCheckFailedException') return false;
        throw err;
      }
    },
    async getCache(k) {
      const r = await client.send(new GetCommand({ TableName: T, Key: { pk: K('CACHE'), sk: k } }));
      return r.Item ? r.Item.value : null;
    },
    async putCache(k, v) {
      await client.send(new PutCommand({ TableName: T, Item: { pk: K('CACHE'), sk: k, value: v, expiresAt: ttl(90) } }));
    },
    async getUser(username) {
      const r = await client.send(new GetCommand({ TableName: T, Key: { pk: 'USER', sk: username } }));
      if (!r.Item) return null;
      const { pk, sk, ...rest } = r.Item;
      return rest;
    },
    async putUser(u, { onlyIfNew = false } = {}) {
      try {
        await client.send(new PutCommand({ TableName: T, Item: { pk: 'USER', sk: u.username, ...u }, ...(onlyIfNew ? { ConditionExpression: 'attribute_not_exists(pk)' } : {}) }));
        return true;
      } catch (err) {
        if (onlyIfNew && err && err.name === 'ConditionalCheckFailedException') return false;
        throw err;
      }
    },
    async deleteUser(username) {
      await client.send(new DeleteCommand({ TableName: T, Key: { pk: 'USER', sk: username } }));
    },
    async listUsers() {
      return (await queryAll('USER')).map(({ pk, sk, ...rest }) => rest);
    },
    async putHospital(r) {
      await client.send(new PutCommand({ TableName: T, Item: { pk: K('HOSP'), sk: `${r.runId}#${r.ward}#${r.syndrome}#${pad(r.day)}#${r.by}`, ...r, ...(keepForever ? {} : { expiresAt: ttl(120) }) } }));
    },
    async getHospital(runId) {
      const items = await queryAll(K('HOSP'), { KeyConditionExpression: 'pk = :pk AND begins_with(sk, :run)', ExpressionAttributeValues: { ':pk': K('HOSP'), ':run': `${runId}#` } });
      return items.map(({ pk, sk, expiresAt, ...rest }) => ({ ...rest, day: Number(rest.day), cases: Number(rest.cases) }));
    },
    async putAudit(e) {
      const sk = `${e.at}#${Math.random().toString(36).slice(2, 8)}`;
      await client.send(new PutCommand({ TableName: T, Item: { pk: 'AUDIT', sk, ...e, expiresAt: ttl(90) } }));
    },
    async listAudit(n) {
      const items = await queryAll('AUDIT', { ScanIndexForward: false, Limit: n });
      return items.map(({ pk, sk, expiresAt, ...rest }) => rest);
    },
    async getSecret(fresh) {
      const key = { pk: 'META', sk: 'auth-secret' };
      try {
        await client.send(new PutCommand({ TableName: T, Item: { ...key, value: fresh }, ConditionExpression: 'attribute_not_exists(pk)' }));
        return fresh;
      } catch (err) {
        if (!err || err.name !== 'ConditionalCheckFailedException') throw err;
      }
      const r = await client.send(new GetCommand({ TableName: T, Key: key, ConsistentRead: true }));
      return r.Item.value;
    }
  };
}
