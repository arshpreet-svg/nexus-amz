import { timingSafeEqual } from 'node:crypto';
import { createPlatform } from '../core/platform.mjs';
import { loadDatasets } from '../load-datasets.mjs';
import { route } from '../core/router.mjs';
import { createDynamoStore } from '../aws/store-dynamo.mjs';
import { createTextractOcr } from '../aws/ocr-textract.mjs';
import { createBedrockAi } from '../aws/ai-bedrock.mjs';
import { createSnsNotify, createResidentNotify, createChemistNotify } from '../aws/notify-sns.mjs';

let platform;
export function getPlatform() {
  if (!platform) {
    const ocr = createTextractOcr();
    const ai = process.env.AI_ENABLED === 'false' ? null : createBedrockAi();
    const notify = process.env.TOPIC_ARN ? createSnsNotify(process.env.TOPIC_ARN) : null;
    const notifyResidents = process.env.RESIDENT_DELIVERY === 'on' && process.env.RESIDENT_TOPIC_PREFIX ? createResidentNotify(process.env.RESIDENT_TOPIC_PREFIX) : null;
    const chemistNotify = process.env.STOCK_REMINDERS === 'on' && process.env.CHEMIST_TOPIC_PREFIX ? createChemistNotify(process.env.CHEMIST_TOPIC_PREFIX) : null;
    platform = createPlatform({
      storeFor: ns => createDynamoStore(process.env.TABLE_NAME, undefined, { ns }),
      datasets: loadDatasets(),
      ocr, ai, notify, notifyResidents, chemistNotify, helpline: process.env.HELPLINE || null, mode: 'aws',
      authSecret: process.env.AUTH_SECRET || null
    });
  }
  return platform;
}

export const handler = async event => {
  const method = event.requestContext?.http?.method || event.httpMethod || 'GET';
  const path = event.rawPath || event.path || '/';
  let body = {};
  if (event.body) {
    try {
      const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
      body = JSON.parse(raw);
    } catch {
      return respond(400, { error: 'Request body must be JSON' });
    }
  }
  const res = await route(getPlatform(), method, path, event.queryStringParameters || {}, body, { token: bearer(event.headers), workspace: (event.headers || {})['x-workspace'] || null, simAllowed: simAllowed(event.headers), chemistTrusted: chemistTrusted(event.headers) });
  return respond(res.status, res.body);
};

function respond(statusCode, body) {
  return {
    statusCode,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    body: JSON.stringify(body)
  };
}

export function bearer(headers = {}) {
  const h = String(headers.authorization || headers.Authorization || '');
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? m[1].trim() : null;
}

export function simAllowed(headers = {}) {
  const expected = process.env.DEMO_KEY || '';
  if (!expected) return true;
  const given = String(headers['x-demo-key'] || '');
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function chemistTrusted(headers = {}) {
  const codes = (process.env.CHEMIST_CODES || '').split(',').map(c => c.trim()).filter(Boolean);
  if (!codes.length) return true;
  const given = Buffer.from(String(headers['x-chemist-code'] || ''));
  let ok = false;
  for (const c of codes) {
    const b = Buffer.from(c);
    if (b.length === given.length && timingSafeEqual(b, given)) ok = true;
  }
  return ok;
}
