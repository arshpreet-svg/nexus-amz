import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchMedicine, classifyLines } from '../src/core/medicines.mjs';

const OTHER = ['Apollo Pharmacy', 'Total 120', 'GST 12%', 'Vitamin C 500 mg', 'Bandage roll', 'Dettol antiseptic', 'Betadine ointment', 'Sanitizer 100 ml', 'Cotton roll', 'Thermometer digital', 'Glucose D 200 g', 'Soap bar', 'Baby powder', 'Moov spray', 'Volini gel', 'Metrogel 30 g', 'Zincovit tablet', 'Saridon', 'Revital H', 'Becosules capsule', 'Pantoprazole 40', 'Shelcal 500', 'Thyronorm 50', 'Glycomet 500', 'Amlodipine 5', 'Atorvastatin 10', 'Telma 40', 'Ecosprin 75', 'Liv 52', 'Himalaya Septilin', 'Patient name', 'Bill no 4521', 'Cash memo', 'Thank you visit again', 'Whisper ultra', 'Dolly toy', 'Calcium sandoz', 'Pudin hara', 'Hajmola', 'Digene gel'];

test('small reading errors still reach the right medicine', () => {
  assert.equal(matchMedicine('Electrl Powder')?.generic, 'Oral rehydration salts');
  assert.equal(matchMedicine('Paracetamo1 500')?.syndrome, 'fever');
  assert.equal(matchMedicine('Doxycycl1ne 100 cap')?.syndrome, 'lepto');
  assert.equal(matchMedicine('Zinconla 20')?.syndrome, 'gastro');
  assert.equal(matchMedicine('Azithrol tab')?.generic, 'Azithromycin');
  assert.equal(matchMedicine('Xyzithral tab'), null);
  assert.equal(matchMedicine('Lumerax 80 tab')?.fuzzy, undefined);
  assert.equal(matchMedicine('Electrl Powder')?.fuzzy, true);
});

test('fuzzy matching can be switched off and never touches unrelated lines', () => {
  assert.equal(matchMedicine('Electrl Powder', { fuzzy: false }), null);
  for (const line of OTHER) assert.equal(matchMedicine(line), null, line);
});

test('fuzzy matches are marked in classifyLines', () => {
  const r = classifyLines(['Electrl Powder', 'Dolo 650', 'Apollo Pharmacy']);
  assert.deepEqual(r.items.map(i => i.source), ['dictionary-fuzzy', 'dictionary']);
  assert.deepEqual(r.unmatched, ['Apollo Pharmacy']);
});
