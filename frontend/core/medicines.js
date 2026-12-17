
export const SYNDROMES = [
  { id: 'gastro', label: 'Diarrhoea / gastro', short: 'Gastro', hint: 'ORS, zinc, anti-diarrhoeals' },
  { id: 'dengue', label: 'Dengue-like fever', short: 'Dengue', hint: 'Papaya-leaf tablets bought for platelets' },
  { id: 'lepto', label: 'Leptospirosis risk', short: 'Lepto', hint: 'Doxycycline after flood exposure' },
  { id: 'malaria', label: 'Malaria', short: 'Malaria', hint: 'Antimalarials' },
  { id: 'fever', label: 'General fever', short: 'Fever', hint: 'Paracetamol' },
  { id: 'respiratory', label: 'Cough / respiratory', short: 'Respiratory', hint: 'Cough syrups, antihistamines' }
];
export const SYNDROME_IDS = SYNDROMES.map(s => s.id);
export const DICT_VERSION = '2026-12-17.2';
export const syndromeById = id => SYNDROMES.find(s => s.id === id) || null;

const RX_ONLY = new Set(['Doxycycline', 'Artemether + lumefantrine', 'Chloroquine', 'Primaquine', 'Azithromycin', 'Amoxicillin + clavulanate', 'Ofloxacin + ornidazole', 'Norfloxacin + tinidazole', 'Metronidazole', 'Ondansetron']);

const TABLE = [
  ['Oral rehydration salts', 'gastro', 'ors', 'electral', 'oral rehydration', 'orsl', 'walyte', 'prolyte', 'relyte'],
  ['Zinc sulphate', 'gastro', 'zinc', 'zinconia', 'z&d', 'zinc sulphate', 'zinc sulfate', 'baczinc'],
  ['Racecadotril', 'gastro', 'racecadotril', 'redotil', 'enuff'],
  ['Ofloxacin + ornidazole', 'gastro', 'o2', 'oflox oz', 'ofloxacin ornidazole', 'zanocin oz', 'oflomac oz'],
  ['Norfloxacin + tinidazole', 'gastro', 'norflox tz', 'norfloxacin', 'norflox'],
  ['Metronidazole', 'gastro', 'metronidazole', 'flagyl', 'metrogyl'],
  ['Loperamide', 'gastro', 'loperamide', 'eldoper', 'imodium', 'lopamide'],
  ['Probiotic', 'gastro', 'econorm', 'enterogermina', 'vizylac', 'sporlac', 'bifilac', 'darolac'],
  ['Ondansetron', 'gastro', 'ondansetron', 'emeset', 'ondem', 'vomikind'],
  ['Papaya leaf extract', 'dengue', 'caripill', 'carica papaya', 'papaya leaf', 'caripill tablet', 'platelet'],
  ['Doxycycline', 'lepto', 'doxycycline', 'doxy 1', 'doxy1', 'doxt sl', 'doxt', 'doxy'],
  ['Artemether + lumefantrine', 'malaria', 'artemether', 'lumefantrine', 'lumerax', 'coartem', 'falcigo', 'artesunate'],
  ['Chloroquine', 'malaria', 'chloroquine', 'lariago', 'resochin'],
  ['Primaquine', 'malaria', 'primaquine'],
  ['Paracetamol', 'fever', 'paracetamol', 'dolo', 'crocin', 'calpol', 'pacimol', 'p 650', 'p650', 'metacin', 'fepanil'],
  ['Cough syrup', 'respiratory', 'benadryl', 'ascoril', 'grilinctus', 'cofsils', 'alex', 'tossex', 'chericof', 'cough syrup'],
  ['Cetirizine', 'respiratory', 'cetirizine', 'okacet', 'cetzine', 'alerid', 'zyrtec'],
  ['Levocetirizine + montelukast', 'respiratory', 'levocetirizine', 'levocet', 'montelukast', 'montair', 'montek', 'telekast'],
  ['Cold tablet', 'respiratory', 'sinarest', 'vicks action', 'cheston cold', 'coldact', 'd cold'],
  ['Azithromycin', 'respiratory', 'azithromycin', 'azithral', 'azee', 'zathrin'],
  ['Amoxicillin + clavulanate', 'respiratory', 'amoxicillin', 'augmentin', 'moxikind', 'clavam', 'mox']
];

export const RX_SHARE = Object.fromEntries(SYNDROME_IDS.map(id => {
  const rows = TABLE.filter(r => r[1] === id);
  return [id, rows.length ? +(rows.filter(r => RX_ONLY.has(r[0])).length / rows.length).toFixed(3) : 0];
}));

export function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9&]+/g, ' ')
    .replace(/\b\d+(\.\d+)?\s*(mg|ml|mcg|g|gm|iu)\b/g, ' ')
    .replace(/\b(tab|tabs|tablet|tablets|cap|caps|capsule|capsules|syp|syrup|susp|suspension|strip|strips|sachet|sachets|inj|drops|pack|nos|qty|x)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ENTRIES = TABLE.map(([generic, syndrome, ...aliases]) => ({
  generic, syndrome, aliases: aliases.map(a => normalize(a)).filter(Boolean)
}));

function matches(text, alias) {
  if (alias.length <= 4) return new RegExp('(^| )' + alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($| )').test(text);
  return (' ' + text + ' ').includes(' ' + alias) || text.includes(alias);
}

function exactMatch(text) {
  let best = null;
  for (const e of ENTRIES) {
    for (const a of e.aliases) {
      if (matches(text, a) && (!best || a.length > best.alias.length)) best = { generic: e.generic, syndrome: e.syndrome, alias: a };
    }
  }
  return best;
}

const LOOKALIKES = new Set(['metrogel', 'zincovit', 'zincofer', 'electrol', 'calpoll']);
const FUZZY_MIN_LEN = 6;

function editDistance(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > limit) return limit + 1;
    prev = cur;
  }
  return prev[b.length];
}

function fuzzyMatch(text) {
  const words = text.split(' ');
  let best = null, tie = false;
  for (const e of ENTRIES) {
    for (const a of e.aliases) {
      if (a.replace(/ /g, '').length < FUZZY_MIN_LEN) continue;
      const k = a.split(' ').length;
      const limit = a.length >= 10 ? 2 : 1;
      for (let i = 0; i + k <= words.length; i++) {
        const w = words.slice(i, i + k).join(' ');
        if (w[0] !== a[0] || LOOKALIKES.has(w)) continue;
        const d = editDistance(w, a, limit);
        if (d > limit) continue;
        if (!best || d < best.dist || (d === best.dist && a.length > best.alias.length)) { best = { generic: e.generic, syndrome: e.syndrome, alias: a, dist: d, fuzzy: true }; tie = false; }
        else if (d === best.dist && e.generic !== best.generic && a.length === best.alias.length) tie = true;
      }
    }
  }
  return tie ? null : best;
}

export function matchMedicine(line, { fuzzy = true } = {}) {
  const text = normalize(line);
  if (!text) return null;
  return exactMatch(text) || (fuzzy ? fuzzyMatch(text) : null);
}

export function classifyLines(lines, { fuzzy = true } = {}) {
  const items = [], unmatched = [];
  for (const raw of lines) {
    const line = String(raw || '').trim();
    if (!line) continue;
    const m = matchMedicine(line, { fuzzy });
    if (m) items.push({ line, generic: m.generic, syndrome: m.syndrome, source: m.fuzzy ? 'dictionary-fuzzy' : 'dictionary', rx: RX_ONLY.has(m.generic) });
    else unmatched.push(line);
  }
  return { items, unmatched };
}

export function medicineAliases() {
  return ENTRIES.flatMap(e => e.aliases.map(alias => ({ alias, generic: e.generic, syndrome: e.syndrome })));
}
