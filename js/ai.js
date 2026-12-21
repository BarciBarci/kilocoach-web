// Foto-KI-Schätzung über austauschbare Provider.
// Port von MealPrompt.kt, OpenRouterEstimator.kt, GeminiEstimator.kt und
// EstimateJsonParser.kt aus dem Original dgi-ct/kilocoach (MIT, (c) 2026 dgi-ct).
// Der Prompt ist wörtlich übernommen. Provider: OpenRouter, Gemini API, Mistral, DeepSeek.
// Adaption: Bild wird vor dem Senden per Canvas auf max. 1024 px verkleinert (D-84/D-52),
// API-Keys liegen nur im localStorage und werden nie exportiert (D-1).
// Alle Provider werden direkt aus dem Browser aufgerufen (CORS-fähig); Keys gehen
// ausschließlich in Headern, nie in URLs oder Logs.

import * as D from './domain.js';

/** Bestandteil-Prompt, wörtlich aus MealPrompt.kt (aus Spike 24 übernommen). */
export const MEAL_PROMPT = `Du siehst ein Foto einer Mahlzeit oder eines Getränks. Bestimme die Mahlzeit und zerlege sie in ihre Bestandteile. Schätze für jeden Bestandteil das Gewicht in Gramm und den Brennwert in kcal pro 100 g.
Regeln:
- Verwende einfache deutsche Bezeichnungen wie in einer Nährwerttabelle, mit Zubereitungszustand, z. B. "Spaghetti, gekocht" oder "Hähnchenbrust, gebraten".
- Nutze nach Möglichkeit die Bezeichnungen des Bundeslebensmittelschlüssels, z. B. "Teigwaren gekocht" (statt Spaghetti/Nudeln), "Hafer Flocken", "Speisequark Magerstufe", "Joghurt mild 3,5 % Fett", "Roggenvollkornbrot", "Tomatensoße".
- Führe versteckte Fette und Soßen als eigene Bestandteile auf, wenn sie wahrscheinlich enthalten sind, z. B. Öl, Butter, Dressing, Mayonnaise.
- Schätze die Menge anhand von Teller, Besteck, Glas oder Verpackung im Bild.
- Bei Getränken ist das Gewicht die Menge in ml (1 ml = 1 g).
- Nenne höchstens 15 Bestandteile.
- Ist keine Mahlzeit zu erkennen, gib "components" als leere Liste zurück.
Antworte ausschließlich mit JSON, ohne Erklärung und ohne Markdown, genau in dieser Form:
{"name": "Spaghetti Bolognese", "components": [{"name": "Spaghetti, gekocht", "grams": 250, "kcalPer100g": 150}]}`;

const TEMPERATURE = 0.2;
const MAX_IMAGE_PX = 1024;

// ---------- Provider-Registry ----------
//
// OpenAI-kompatible Provider (OpenRouter, Mistral, DeepSeek) teilen Anfrage- und
// Antwortform; Gemini hat ein eigenes Format (Port aus GeminiEstimator.kt).

function openAiCompatProvider({ id, name, baseUrl, defaultModel, keyHint, freeHint }) {
  return {
    id,
    name,
    defaultModel,
    keyHint,
    freeHint,
    buildRequest(dataUrl, model) {
      return {
        url: `${baseUrl}/chat/completions`,
        headers: { 'Content-Type': 'application/json' },
        body: {
          model,
          temperature: TEMPERATURE,
          messages: [{
            role: 'user',
            content: [
              { type: 'text', text: MEAL_PROMPT },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          }],
        },
      };
    },
    authHeader(key) {
      return { Authorization: `Bearer ${key}` };
    },
    extractText(body) {
      return body?.choices?.[0]?.message?.content ?? null;
    },
  };
}

export const AI_PROVIDERS = {
  openrouter: openAiCompatProvider({
    id: 'openrouter',
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemma-4-31b-it:free',
    keyHint: 'Key auf openrouter.ai/keys erstellen',
    freeHint: 'Kostenlose Modelle (endung :free) nutzbar; Key kostenlos registrierbar.',
  }),
  gemini: {
    id: 'gemini',
    name: 'Gemini API',
    defaultModel: 'gemini-3.5-flash-lite',
    keyHint: 'Key in Google AI Studio (aistudio.google.com) erstellen',
    freeHint: 'Free Tier ohne Kreditkarte (Flash-Lite-Modelle, Ratenlimits je Projekt).',
    buildRequest(dataUrl, model) {
      // Port aus GeminiEstimator.kt: Modell-ID als einzelnes Pfadsegment, ":" bleibt wörtlich.
      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model).replace('%3A', ':')}:generateContent`,
        headers: { 'Content-Type': 'application/json' },
        body: {
          contents: [{
            parts: [
              { text: MEAL_PROMPT },
              { inline_data: { mime_type: 'image/jpeg', data: dataUrl.split(',')[1] ?? '' } },
            ],
          }],
          generationConfig: { temperature: TEMPERATURE, responseMimeType: 'application/json' },
        },
      };
    },
    authHeader(key) {
      return { 'x-goog-api-key': key };
    },
    extractText(body) {
      const parts = body?.candidates?.[0]?.content?.parts ?? [];
      const text = parts.map((p) => p.text ?? '').join('');
      return text.trim() ? text : null;
    },
    // Gemini meldet ungültige Keys mit 400 + "API_KEY_INVALID" statt 401 (Original-Verhalten).
    mapStatus(status, bodyText) {
      if (status === 400 && bodyText.includes('API_KEY_INVALID')) return 'NO_KEY';
      return null;
    },
  },
  mistral: openAiCompatProvider({
    id: 'mistral',
    name: 'Mistral',
    baseUrl: 'https://api.mistral.ai/v1',
    defaultModel: 'mistral-small-latest',
    keyHint: 'Key auf console.mistral.ai erstellen',
    freeHint: 'Kostenloser „Experiment“-Plan (ratenlimitiert, Telefon-Verifizierung).',
  }),
  deepseek: openAiCompatProvider({
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-flash',
    keyHint: 'Key auf platform.deepseek.com erstellen',
    freeHint: 'Bildverstehen seit 2026 über deepseek-flash/deepseek-chat; Kontingent je nach Aktion, sonst sehr günstig.',
  }),
};

export const AI_PROVIDER_LIST = Object.values(AI_PROVIDERS);

// ---------- Bildvorbereitung ----------

/** Verkleinert ein Bild (File/Blob) auf max. 1024 px Kantenlänge und liefert ein JPEG-data-URL. */
export function prepareImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, MAX_IMAGE_PX / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('IMAGE_INVALID'));
    };
    img.src = url;
  });
}

// ---------- Schätzung ----------

/** Erzeugt einen Fehler mit Code und optionalem Detail (HTTP-Status, Antwort-Auszug) für die Diagnose. */
function fail(code, detail) {
  const err = new Error(code);
  if (detail) err.detail = String(detail).slice(0, 400);
  return err;
}

/**
 * Sendet Foto + Prompt an den gewählten Provider und wertet die Antwort aus.
 * @param {string} dataUrl JPEG-data-URL
 * @param {{provider: string, apiKey: string, model: string}} config
 * @returns {Promise<{name: string, components: Array, totalKcal: number}>}
 * @throws Error mit Code (NO_KEY, RATE_LIMITED, NETWORK, INVALID_RESPONSE, UNAVAILABLE,
 *   UNKNOWN_PROVIDER) und optionalem err.detail mit Diagnose-Informationen
 */
export async function estimateMeal(dataUrl, { provider, apiKey, model }) {
  const prov = AI_PROVIDERS[provider];
  if (!prov) throw fail('UNKNOWN_PROVIDER', `Anbieter: ${provider}`);
  const key = (apiKey ?? '').trim();
  if (!key) throw fail('NO_KEY');
  const modelId = (model ?? '').trim() || prov.defaultModel;

  const req = prov.buildRequest(dataUrl, modelId);
  let response;
  let bodyText = '';
  try {
    response = await fetch(req.url, {
      method: 'POST',
      headers: { ...req.headers, ...prov.authHeader(key) },
      body: JSON.stringify(req.body),
    });
    bodyText = await response.text();
  } catch (err) {
    throw fail('NETWORK', err?.message ?? 'Fetch fehlgeschlagen');
  }

  if (response.status === 401 || response.status === 403) {
    throw fail('NO_KEY', `HTTP ${response.status} – Key ungültig oder fehlt`);
  }
  if (response.status === 429) {
    throw fail('RATE_LIMITED', `HTTP 429 – Kontingent oder Ratenlimit erreicht${prov.freeHint ? ` (${prov.freeHint})` : ''}`);
  }
  const mapped = prov.mapStatus?.(response.status, bodyText);
  if (mapped) throw fail(mapped, `HTTP ${response.status}: ${bodyText.slice(0, 200)}`);
  if (response.status !== 200) {
    throw fail('UNAVAILABLE', `HTTP ${response.status} – Modell-ID prüfen: ${bodyText.slice(0, 200)}`);
  }

  let body;
  try {
    body = JSON.parse(bodyText);
  } catch {
    throw fail('INVALID_RESPONSE', `Antwort war kein JSON: ${bodyText.slice(0, 200)}`);
  }
  const content = prov.extractText(body);
  const estimate = typeof content === 'string' ? parseEstimate(content) : null;
  if (!estimate) {
    // finishReason verrät bei Gemini z. B. SAFETY (blockiert) oder MAX_TOKENS (abgeschnitten);
    // bei OpenAI-kompatiblen Providern heißt das Feld finish_reason.
    const finishCandidate = body?.candidates?.[0]?.finishReason;
    const finishChoice = body?.choices?.[0]?.finish_reason;
    const finishInfo = finishCandidate
      ? ` – finishReason: ${finishCandidate}`
      : finishChoice
        ? ` – finish_reason: ${finishChoice}`
        : '';
    throw fail('INVALID_RESPONSE', `Modell-Antwort nicht auswertbar: ${String(content ?? '(leer)').slice(0, 300)}${finishInfo}`);
  }
  return estimate;
}

// ---------- Antwortparser (EstimateJsonParser.kt) ----------

/** Liefert die Schätzung oder null, wenn der Text nichts Brauchbares enthält. */
export function parseEstimate(text) {
  const obj = firstObject(text);
  if (!obj) return null;
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) return null;

  const components = Array.isArray(obj.components) ? obj.components.map(parseComponent).filter(Boolean).slice(0, D.ESTIMATE_MAX_COMPONENTS) : [];
  if (components.length > 0) {
    const totalGrams = components.reduce((s, c) => s + c.grams, 0);
    const totalKcal = Math.round(components.reduce((s, c) => s + (c.grams * c.kcalPer100g) / 100, 0));
    if (totalGrams <= D.ESTIMATE_MAX_TOTAL_GRAMS && totalKcal >= D.ESTIMATE_MIN_TOTAL_KCAL && totalKcal <= D.ESTIMATE_MAX_TOTAL_KCAL) {
      return { name, components, totalKcal };
    }
    return null;
  }
  const kcal = toNumber(obj.kcal);
  if (kcal == null) return null;
  const rounded = Math.round(kcal);
  if (rounded < D.ESTIMATE_MIN_TOTAL_KCAL || rounded > D.ESTIMATE_MAX_TOTAL_KCAL) return null;
  return { name, components: [], totalKcal: rounded };
}

function parseComponent(element) {
  if (!element || typeof element !== 'object') return null;
  const name = typeof element.name === 'string' ? element.name.trim() : '';
  if (!name || name.length > 60) return null;
  const grams = toNumber(element.grams);
  const kcalPer100g = toNumber(element.kcalPer100g);
  if (grams == null || kcalPer100g == null) return null;
  const g = Math.round(grams);
  if (g < D.MEAL_MIN_GRAMS || g > D.MEAL_MAX_GRAMS) return null;
  if (kcalPer100g < 0 || kcalPer100g > D.MEAL_MAX_KCAL_PER_100G) return null;
  return { name, grams: g, kcalPer100g };
}

/** Zahl oder Zahl-String mit optionaler Einheit ("250", "250 g", "150 kcal", "1,5"). */
function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const match = value.match(/-?\d+(?:[.,]\d+)?/);
  if (!match) return null;
  const n = Number(match[0].replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Erstes parsebares JSON-Objekt im Text; unparsebare { werden übersprungen. */
function firstObject(text) {
  let start = text.indexOf('{');
  while (start >= 0) {
    const end = matchingBrace(text, start);
    if (end > 0) {
      try {
        const parsed = JSON.parse(text.slice(start, end + 1));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      } catch {
        // weitersuchen
      }
    }
    start = text.indexOf('{', start + 1);
  }
  return null;
}

/** Index der passenden } (Strings und Escapes beachtet) oder -1. */
function matchingBrace(text, start) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (escaped) escaped = false;
    else if (inString) {
      if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Gesamt-kcal einer Bestandteilliste (MealEstimate.totalKcal). */
export function componentsTotalKcal(components) {
  return Math.round(components.reduce((s, c) => s + (c.grams * c.kcalPer100g) / 100, 0));
}
