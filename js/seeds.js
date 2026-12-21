// Startdaten (Seeds) — 1:1 aus core-domain des Originals dgi-ct/kilocoach
// (ActivityTypeSeeds.kt, DrinkTypeSeeds.kt; MET-Werte aus dem Compendium of Physical Activities).
// Feste IDs wie im Original, damit Import/Zusammenführen keine Dubletten erzeugt (D-11).

export const ACTIVITY_TYPE_SEEDS = [
  // Compendium 17190, MET 3.8
  { id: '6f1a0c1e-0001-4a14-9b00-000000000001', name: 'Gehen', met: 3.8 },
  // Compendium 12020, MET 7.5
  { id: '6f1a0c1e-0002-4a14-9b00-000000000002', name: 'Joggen', met: 7.5 },
  // Compendium 01030 (ca. 19–22 km/h), MET 8.0
  { id: '6f1a0c1e-0003-4a14-9b00-000000000003', name: 'Radfahren 20 km/h', met: 8.0 },
];

export const DRINK_TYPE_SEEDS = [
  { id: '6f1a0c1e-0101-4a14-9b00-000000000101', name: 'Cola', kcalPerLiter: 420, amountsMl: [330, 500, 1000], favorite: true },
  { id: '6f1a0c1e-0102-4a14-9b00-000000000102', name: 'Saft', kcalPerLiter: 450, amountsMl: [200, 330], favorite: true },
  { id: '6f1a0c1e-0103-4a14-9b00-000000000103', name: 'Bier', kcalPerLiter: 430, amountsMl: [330, 500], favorite: true },
];

// Standard-Modell der Foto-KI (D-86, kostenloses Vision-Modell laut OpenRouter, Stand des Originals).
export const DEFAULT_OPENROUTER_MODEL = 'google/gemma-4-31b-it:free';
