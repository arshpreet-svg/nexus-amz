// Reads live datasets from backend/data/<city>/ (bundled with the Lambda code).
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const ROOT = fileURLToPath(new URL('../data/', import.meta.url));

export function loadDatasets(root = ROOT) {
  const out = {};
  for (const city of ['nashik']) {
    const dir = join(root, city);
    if (!existsSync(join(dir, 'chemist_daily.csv')) && !existsSync(join(dir, 'hospital_cases.csv'))) continue;
    const read = f => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : '');
    let meta = {};
    try { meta = JSON.parse(read('dataset.json') || '{}'); } catch {}
    out[city] = { chemistCsv: read('chemist_daily.csv'), hospitalCsv: read('hospital_cases.csv'), meta };
  }
  return out;
}
