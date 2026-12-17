
export const SYNDROMES = [
  { id: 'gastro', label: 'Diarrhoea / gastro', short: 'Gastro', hint: 'ORS, zinc, anti-diarrhoeals' },
  { id: 'dengue', label: 'Dengue-like fever', short: 'Dengue', hint: 'Papaya-leaf tablets bought for platelets' },
  { id: 'lepto', label: 'Leptospirosis risk', short: 'Lepto', hint: 'Doxycycline after flood exposure' },
  { id: 'malaria', label: 'Malaria', short: 'Malaria', hint: 'Antimalarials' },
  { id: 'fever', label: 'General fever', short: 'Fever', hint: 'Paracetamol' },
  { id: 'respiratory', label: 'Cough / respiratory', short: 'Respiratory', hint: 'Cough syrups, antihistamines' }
];
export const SYNDROME_IDS = SYNDROMES.map(s => s.id);
export const DICT_VERSION = '2026-12-17.1';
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

export function matchMedicine(line) {
  const text = normalize(line);
  if (!text) return null;
  let best = null;
  for (const e of ENTRIES) {
    for (const a of e.aliases) {
      if (matches(text, a) && (!best || a.length > best.alias.length)) best = { generic: e.generic, syndrome: e.syndrome, alias: a };
    }
  }
  return best;
}

export function classifyLines(lines) {
  const items = [], unmatched = [];
  for (const raw of lines) {
    const line = String(raw || '').trim();
    if (!line) continue;
    const m = matchMedicine(line);
    if (m) items.push({ line, generic: m.generic, syndrome: m.syndrome, source: 'dictionary', rx: RX_ONLY.has(m.generic) });
    else unmatched.push(line);
  }
  return { items, unmatched };
}

export function medicineAliases() {
  return ENTRIES.flatMap(e => e.aliases.map(alias => ({ alias, generic: e.generic, syndrome: e.syndrome })));
}
