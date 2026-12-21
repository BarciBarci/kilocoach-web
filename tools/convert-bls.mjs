// Konvertiert die BLS-TSV (code/name/kcal, aus core-data/src/main/assets/food/bls_4_0.tsv
// des Originals dgi-ct/kilocoach, erzeugt mit tools/bls/convert_bls.py aus BLS 4.0)
// in das kompakte JSON-Format der Webapp (data/bls.json).
// Aufruf: node tools/convert-bls.mjs <eingabe.tsv> <ausgabe.json>

import { readFileSync, writeFileSync } from 'node:fs';

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('Aufruf: node tools/convert-bls.mjs <eingabe.tsv> <ausgabe.json>');
  process.exit(1);
}

const lines = readFileSync(input, 'utf-8').split('\n');
const items = [];
for (const line of lines.slice(1)) {
  if (!line.trim()) continue;
  const [code, name, kcal] = line.split('\t');
  if (!code || !name || !kcal) continue;
  items.push([code.trim(), name.trim(), Number(kcal)]);
}

const json = JSON.stringify({ version: 1, source: 'BLS 4.0 (Bundeslebensmittelschlüssel)', items });
writeFileSync(output, json);
console.log(`${items.length} Lebensmittel nach ${output} geschrieben (${(json.length / 1024).toFixed(0)} KB)`);
