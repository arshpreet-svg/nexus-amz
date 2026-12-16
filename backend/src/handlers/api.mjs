import { timingSafeEqual } from 'node:crypto';
import { createService } from '../core/service.mjs';
import { route } from '../core/router.mjs';
import { createDynamoStore } from '../aws/store-dynamo.mjs';
import { createTextractOcr } from '../aws/ocr-textract.mjs';
import { createBedrockAi } from '../aws/ai-bedrock.mjs';
import { createSnsNotify } from '../aws/notify-sns.mjs';

let service;
export function getService() {
  if (!service) {
    service = createService({
      store: createDynamoStore(process.env.TABLE_NAME),
      ocr: createTextractOcr(),
      ai: process.env.AI_ENABLED === 'false' ? null : createBedrockAi(),
      notify: process.env.TOPIC_ARN ? createSnsNotify(process.env.TOPIC_ARN) : null,
      mode: 'aws',
      authSecret: process.env.AUTH_SECRET || null
    });
  }
  return service;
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
  const res = await route(getService(), method, path, event.queryStringParameters || {}, body, { token: bearer(event.headers), simAllowed: simAllowed(event.headers), chemistTrusted: chemistTrusted(event.headers) });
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
