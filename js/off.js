// Open-Food-Facts-Lookup für die Barcode-Eingabe.
// Port von OpenFoodFactsLookup.kt aus dem Original dgi-ct/kilocoach (D-60).
// Adaption: keine Kamera-Scanner-Bibliothek — die EAN wird manuell eingegeben.
// Gesendet werden nur die Barcode-Nummer, die Feldliste und der User-Agent.

const BASE_URL = 'https://world.openfoodfacts.org/api/v2/product/';
const FIELDS = 'product_name,product_name_de,nutriments,serving_quantity,product_quantity';
const KJ_PER_KCAL = 4.184;
const BARCODE_PATTERN = /^\d{8,14}$/;

/**
 * Schlägt ein Produkt anhand der EAN nach.
 * @returns {Promise<{status:'found', name, kcalPer100g, servingGrams, packageGrams}
 *   |{status:'notFound'}|{status:'noKcal', name}>}
 * @throws Error mit Code NETWORK oder UNAVAILABLE
 */
export async function lookupBarcode(barcode) {
  const code = String(barcode ?? '').trim();
  if (!BARCODE_PATTERN.test(code)) return { status: 'notFound' };
  let response;
  try {
    response = await fetch(`${BASE_URL}${code}?fields=${FIELDS}`, {
      headers: { 'User-Agent': 'Kilocoach-Web/1.0' },
    });
  } catch {
    throw new Error('NETWORK');
  }
  if (response.status === 404) return { status: 'notFound' };
  if (response.status !== 200) throw new Error('UNAVAILABLE');
  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error('UNAVAILABLE');
  }
  if (String(body?.status ?? '').trim() === '0') return { status: 'notFound' };
  const product = body?.product;
  if (!product) return { status: 'notFound' };
  const name = (product.product_name_de || product.product_name || '').trim();
  const nutriments = product.nutriments ?? {};
  let kcal = toPositiveNumber(nutriments['energy-kcal_100g']);
  if (kcal == null) {
    const kj = toPositiveNumber(nutriments['energy_100g']);
    if (kj != null) kcal = kj / KJ_PER_KCAL;
  }
  if (kcal == null) return { status: 'noKcal', name };
  return {
    status: 'found',
    name,
    kcalPer100g: kcal,
    servingGrams: toPositiveGrams(product.serving_quantity),
    packageGrams: toPositiveGrams(product.product_quantity),
  };
}

function toPositiveNumber(value) {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function toPositiveGrams(value) {
  const n = toPositiveNumber(value);
  if (n == null || n <= 0) return null;
  return Math.round(n);
}
