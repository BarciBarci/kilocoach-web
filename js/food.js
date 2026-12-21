// Lebensmittelsuche über den BLS-Katalog (data/bls.json).
// Port von FoodNameNormalizer.kt und FoodMatchRanker.kt aus dem Original dgi-ct/kilocoach (D-59).

/** Kleinschreibung, ä→ae, ö→oe, ü→ue, ß→ss, Satzzeichen zu Leerzeichen. */
export function normalizeName(text) {
  let out = '';
  for (const ch of String(text).toLowerCase()) {
    if (ch === 'ä') out += 'ae';
    else if (ch === 'ö') out += 'oe';
    else if (ch === 'ü') out += 'ue';
    else if (ch === 'ß') out += 'ss';
    else if (/[a-z0-9]/.test(ch)) out += ch;
    else out += ' ';
  }
  return out.trim().replace(/ +/g, ' ');
}

export function nameWords(text) {
  return normalizeName(text).split(' ').filter(Boolean);
}

const PREPARED_PREFIXES = ['gekocht', 'gegart', 'gebraten', 'zubereitet'];
const CONNECTORS = new Set(['mit', 'in', 'auf', 'und']);
const MAX_COMPOUND_REST = 6;

function isContentWord(word) {
  return word.length > 2 && !/^\d+$/.test(word);
}

/**
 * Ordnet Katalogkandidaten zu einem Suchtext (D-59).
 * Kandidat nur, wenn jedes Suchwort als Wortanfang vorkommt.
 * Rangfolge: ganze Wörter vor Wortanfängen, Treffer am Namensanfang, weniger Zusatzwörter,
 * zubereitet vor roh, kürzere Bezeichnung, BLS-Code.
 * items: [[code, name, kcal], …]
 */
export function rankMatches(query, items, { strict = false, limit = 50 } = {}) {
  const q = nameWords(query);
  if (q.length === 0) return [];
  const scored = [];
  for (const item of items) {
    const words = nameWords(item[1]);
    if (!q.every((qw) => words.some((w) => w.startsWith(qw)))) continue;
    if (strict && !isPlainMatch(q, item[1], words)) continue;
    const wholeWordHits = q.filter((qw) => words.includes(qw)).length;
    const firstHitIndex = words.findIndex((w) => q.some((qw) => w.startsWith(qw)));
    const extraWords = Math.max(0, words.filter(isContentWord).length - q.length);
    const prepared = words.some((w) => PREPARED_PREFIXES.some((p) => w.startsWith(p))) ? 0 : 1;
    scored.push({ item, wholeWordHits, firstHitIndex, extraWords, prepared, nameLen: normalizeName(item[1]).length, code: item[0] });
  }
  scored.sort((a, b) =>
    b.wholeWordHits - a.wholeWordHits ||
    a.firstHitIndex - b.firstHitIndex ||
    a.extraWords - b.extraWords ||
    a.prepared - b.prepared ||
    a.nameLen - b.nameLen ||
    a.code.localeCompare(b.code),
  );
  return scored.slice(0, limit).map((s) => ({ code: s.item[0], name: s.item[1], kcalPer100g: s.item[2] }));
}

function isPlainMatch(q, rawName, words) {
  const connector = words.findIndex((w) => CONNECTORS.has(w));
  if (connector >= 0 && q.every((qw) => words.findIndex((w) => w.startsWith(qw)) > connector)) return false;
  if (q.some((qw) => !words.some((w) => w === qw || (w.startsWith(qw) && w.length - qw.length < MAX_COMPOUND_REST)))) return false;
  for (const token of rawName.split(/[\s,;()/]+/)) {
    if (!token.includes('-')) continue;
    const parts = nameWords(token);
    const hits = parts.map((part) => q.some((qw) => part.startsWith(qw)));
    if (hits.some(Boolean) && !hits.every(Boolean)) return false;
  }
  return true;
}

// ---------- Katalog laden (lazy, einmalig) ----------

let catalogPromise = null;

export function loadCatalog() {
  if (!catalogPromise) {
    catalogPromise = fetch('data/bls.json')
      .then((r) => {
        if (!r.ok) throw new Error('Katalog nicht ladbar');
        return r.json();
      })
      .then((data) => data.items);
  }
  return catalogPromise;
}

/** Freitextsuche im BLS-Katalog. */
export async function searchFoods(query, limit = 50) {
  const items = await loadCatalog();
  return rankMatches(query, items, { limit });
}

/** Bestmatch für einen KI-Bestandteilsnamen (strenger Modus, D-59). */
export async function bestFoodMatch(name) {
  const items = await loadCatalog();
  const results = rankMatches(name, items, { strict: true, limit: 1 });
  return results[0] ?? null;
}
