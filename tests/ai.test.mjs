// Tests für die Foto-KI-Provider (js/ai.js): Anfrageformate je Provider,
// Auth-Header, Antwort-Parsing, Fehler-Mapping und der EstimateJsonParser-Port.
// fetch wird gemockt; es gehen keine echten Netzwerkaufrufe raus.
// Aufruf: node --test tests/

import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_PROVIDERS, AI_PROVIDER_LIST, estimateMeal, parseEstimate, componentsTotalKcal, MEAL_PROMPT } from '../js/ai.js';

const DATA_URL = 'data:image/jpeg;base64,QUJD'; // "ABC" base64
const VALID_ESTIMATE = JSON.stringify({
  name: 'Spaghetti Bolognese',
  components: [{ name: 'Spaghetti, gekocht', grams: 250, kcalPer100g: 150 }],
});

/** Mockpt fetch und protokolliert den Aufruf. */
function mockFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return handler(url, options);
  };
  return calls;
}

function jsonResponse(status, body) {
  return {
    status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

test('Provider-Registry enthält alle vier Anbieter mit Standardmodellen', () => {
  assert.deepEqual(AI_PROVIDER_LIST.map((p) => p.id).sort(), ['deepseek', 'gemini', 'mistral', 'openrouter']);
  assert.equal(AI_PROVIDERS.openrouter.defaultModel, 'google/gemma-4-31b-it:free');
  assert.equal(AI_PROVIDERS.gemini.defaultModel, 'gemini-3.5-flash-lite'); // aus dem Original (D-111)
  assert.equal(AI_PROVIDERS.mistral.defaultModel, 'mistral-small-latest');
  assert.equal(AI_PROVIDERS.deepseek.defaultModel, 'deepseek-flash');
});

test('OpenRouter/Mistral/DeepSeek: OpenAI-kompatible Anfrage mit Bearer-Header', async () => {
  for (const [id, baseUrl] of [
    ['openrouter', 'https://openrouter.ai/api/v1'],
    ['mistral', 'https://api.mistral.ai/v1'],
    ['deepseek', 'https://api.deepseek.com/v1'],
  ]) {
    const calls = mockFetch(() => jsonResponse(200, {
      choices: [{ message: { content: VALID_ESTIMATE } }],
    }));
    const result = await estimateMeal(DATA_URL, { provider: id, apiKey: 'test-key', model: 'modell-x' });
    assert.equal(result.name, 'Spaghetti Bolognese');
    assert.equal(calls.length, 1);
    const { url, options } = calls[0];
    assert.equal(url, `${baseUrl}/chat/completions`);
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bearer test-key');
    const body = JSON.parse(options.body);
    assert.equal(body.model, 'modell-x');
    assert.equal(body.temperature, 0.2);
    const content = body.messages[0].content;
    assert.equal(content[0].type, 'text');
    assert.equal(content[0].text, MEAL_PROMPT);
    assert.deepEqual(content[1], { type: 'image_url', image_url: { url: DATA_URL } });
  }
});

test('Gemini: generateContent-Anfrage mit x-goog-api-key und inline_data (Original-Port)', async () => {
  const calls = mockFetch(() => jsonResponse(200, {
    candidates: [{ content: { parts: [{ text: VALID_ESTIMATE }] } }],
  }));
  const result = await estimateMeal(DATA_URL, { provider: 'gemini', apiKey: 'gem-key', model: 'gemini-3.5-flash-lite' });
  assert.equal(result.name, 'Spaghetti Bolognese');
  const { url, options } = calls[0];
  assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
  assert.equal(options.headers['x-goog-api-key'], 'gem-key');
  assert.equal(options.headers.Authorization, undefined); // Key nur im Header, nie in URL
  assert.ok(!url.includes('gem-key'));
  const body = JSON.parse(options.body);
  assert.equal(body.contents[0].parts[0].text, MEAL_PROMPT);
  assert.deepEqual(body.contents[0].parts[1].inline_data, { mime_type: 'image/jpeg', data: 'QUJD' });
  assert.deepEqual(body.generationConfig, { temperature: 0.2, responseMimeType: 'application/json' });
});

test('Gemini: Modell-ID mit Doppelpunkt bleibt wörtlich im Pfad', async () => {
  const calls = mockFetch(() => jsonResponse(200, { candidates: [{ content: { parts: [{ text: VALID_ESTIMATE }] } }] }));
  await estimateMeal(DATA_URL, { provider: 'gemini', apiKey: 'k', model: 'gemini-x:free' });
  assert.ok(calls[0].url.includes('/models/gemini-x:free:generateContent'));
  assert.ok(!calls[0].url.includes('%3A'));
});

test('Fehler-Mapping: 401/403 → NO_KEY, 429 → RATE_LIMITED, Netz → NETWORK', async () => {
  mockFetch(() => jsonResponse(401, '{}'));
  await assert.rejects(estimateMeal(DATA_URL, { provider: 'openrouter', apiKey: 'k', model: 'm' }), /NO_KEY/);
  mockFetch(() => jsonResponse(403, '{}'));
  await assert.rejects(estimateMeal(DATA_URL, { provider: 'mistral', apiKey: 'k', model: 'm' }), /NO_KEY/);
  mockFetch(() => jsonResponse(429, '{}'));
  await assert.rejects(estimateMeal(DATA_URL, { provider: 'deepseek', apiKey: 'k', model: 'm' }), /RATE_LIMITED/);
  mockFetch(() => { throw new Error('offline'); });
  await assert.rejects(estimateMeal(DATA_URL, { provider: 'openrouter', apiKey: 'k', model: 'm' }), /NETWORK/);
});

test('Gemini: 400 mit API_KEY_INVALID → NO_KEY (Original-Verhalten)', async () => {
  mockFetch(() => jsonResponse(400, JSON.stringify({ error: { message: 'API_KEY_INVALID' } })));
  await assert.rejects(estimateMeal(DATA_URL, { provider: 'gemini', apiKey: 'k', model: 'm' }), /NO_KEY/);
  mockFetch(() => jsonResponse(400, JSON.stringify({ error: { message: 'anderer Fehler' } })));
  await assert.rejects(estimateMeal(DATA_URL, { provider: 'gemini', apiKey: 'k', model: 'm' }), /UNAVAILABLE/);
});

test('Weitere Fehlerfälle: kein Key, unbekannter Provider, unparsebare Antwort', async () => {
  await assert.rejects(estimateMeal(DATA_URL, { provider: 'openrouter', apiKey: '', model: 'm' }), /NO_KEY/);
  await assert.rejects(estimateMeal(DATA_URL, { provider: 'gibtsnicht', apiKey: 'k', model: 'm' }), /UNKNOWN_PROVIDER/);
  mockFetch(() => jsonResponse(200, 'kein json'));
  await assert.rejects(estimateMeal(DATA_URL, { provider: 'openrouter', apiKey: 'k', model: 'm' }), /INVALID_RESPONSE/);
  mockFetch(() => jsonResponse(200, { choices: [{ message: { content: 'keine schätzung hier' } }] }));
  await assert.rejects(estimateMeal(DATA_URL, { provider: 'openrouter', apiKey: 'k', model: 'm' }), /INVALID_RESPONSE/);
  mockFetch(() => jsonResponse(500, '{}'));
  await assert.rejects(estimateMeal(DATA_URL, { provider: 'openrouter', apiKey: 'k', model: 'm' }), /UNAVAILABLE/);
});

test('Standardmodell wird genutzt, wenn kein Modell angegeben', async () => {
  const calls = mockFetch(() => jsonResponse(200, { choices: [{ message: { content: VALID_ESTIMATE } }] }));
  await estimateMeal(DATA_URL, { provider: 'mistral', apiKey: 'k', model: '' });
  assert.equal(JSON.parse(calls[0].options.body).model, 'mistral-small-latest');
});

// ---------- Parser (EstimateJsonParser.kt) ----------

test('Parser: JSON in Markdown-Zäunen und mit Umtext', () => {
  const text = 'Hier ist die Schätzung:\n```json\n' + VALID_ESTIMATE + '\n```\nHoffe das hilft!';
  const result = parseEstimate(text);
  assert.equal(result.name, 'Spaghetti Bolognese');
  assert.equal(result.components.length, 1);
  assert.equal(result.totalKcal, Math.round((250 * 150) / 100));
});

test('Parser: einfache {name, kcal}-Form (D-56)', () => {
  const result = parseEstimate('{"name": "Quesadilla", "kcal": 700}');
  assert.deepEqual(result, { name: 'Quesadilla', components: [], totalKcal: 700 });
});

test('Parser: Zahlen mit Einheiten und Komma', () => {
  const result = parseEstimate('{"name": "Brot", "components": [{"name": "Brot", "grams": "250 g", "kcalPer100g": "250 kcal"}]}');
  assert.equal(result.components[0].grams, 250);
  assert.equal(result.components[0].kcalPer100g, 250);
  const comma = parseEstimate('{"name": "X", "kcal": "1,5"}');
  assert.equal(comma.totalKcal, 2); // gerundet
});

test('Parser: Grenzen aus MealLimits/EstimateJsonParser', () => {
  // Gramm außerhalb 1..2000 → Bestandteil verworfen → keine Komponenten → kcal-Form fehlt → null
  assert.equal(parseEstimate('{"name": "X", "components": [{"name": "Y", "grams": 5000, "kcalPer100g": 100}]}'), null);
  // kcal/100g über 900 → verworfen
  assert.equal(parseEstimate('{"name": "X", "components": [{"name": "Y", "grams": 100, "kcalPer100g": 1000}]}'), null);
  // mehr als 15 Bestandteile → gekappt
  const many = { name: 'X', components: Array.from({ length: 20 }, (_, i) => ({ name: 'Z' + i, grams: 10, kcalPer100g: 100 })) };
  assert.equal(parseEstimate(JSON.stringify(many)).components.length, 15);
  // Gesamt über 3000 g → null
  const heavy = { name: 'X', components: [{ name: 'Y', grams: 2000, kcalPer100g: 100 }, { name: 'Z', grams: 2000, kcalPer100g: 100 }] };
  assert.equal(parseEstimate(JSON.stringify(heavy)), null);
  // Gesamt-kcal außerhalb 1..5000 → null
  assert.equal(parseEstimate('{"name": "X", "kcal": 6000}'), null);
  assert.equal(parseEstimate('{"name": "X", "kcal": 0}'), null);
  // leerer Name → null
  assert.equal(parseEstimate('{"name": "", "kcal": 100}'), null);
  // kein JSON → null
  assert.equal(parseEstimate('hallo welt'), null);
});

test('componentsTotalKcal rundet die Summe', () => {
  assert.equal(componentsTotalKcal([{ grams: 250, kcalPer100g: 150 }, { grams: 100, kcalPer100g: 200 }]), 575);
});

// ---------- Diagnose-Details (err.detail) ----------

test('Fehler tragen Diagnose-Details (HTTP-Status, Antwort-Auszug)', async () => {
  mockFetch(() => jsonResponse(401, '{"error":"unauthorized"}'));
  await assert.rejects(
    estimateMeal(DATA_URL, { provider: 'openrouter', apiKey: 'k', model: 'm' }),
    (err) => err.message === 'NO_KEY' && err.detail.includes('HTTP 401'),
  );
  mockFetch(() => jsonResponse(429, '{}'));
  await assert.rejects(
    estimateMeal(DATA_URL, { provider: 'gemini', apiKey: 'k', model: 'm' }),
    (err) => err.message === 'RATE_LIMITED' && err.detail.includes('HTTP 429'),
  );
  mockFetch(() => jsonResponse(404, '{"error":{"message":"Model not found"}}'));
  await assert.rejects(
    estimateMeal(DATA_URL, { provider: 'gemini', apiKey: 'k', model: 'falsches-modell' }),
    (err) => err.message === 'UNAVAILABLE' && err.detail.includes('HTTP 404') && err.detail.includes('Modell-ID'),
  );
});

test('INVALID_RESPONSE enthält den Rohausschnitt der Modell-Antwort', async () => {
  mockFetch(() => jsonResponse(200, { choices: [{ message: { content: 'Ich kann das Bild nicht analysieren.' } }] }));
  await assert.rejects(
    estimateMeal(DATA_URL, { provider: 'openrouter', apiKey: 'k', model: 'm' }),
    (err) => err.message === 'INVALID_RESPONSE' && err.detail.includes('Ich kann das Bild nicht analysieren'),
  );
  mockFetch(() => jsonResponse(200, 'kein json'));
  await assert.rejects(
    estimateMeal(DATA_URL, { provider: 'openrouter', apiKey: 'k', model: 'm' }),
    (err) => err.message === 'INVALID_RESPONSE' && err.detail.includes('kein JSON'),
  );
});

test('NETWORK-Fehler enthält die Fetch-Fehlermeldung', async () => {
  mockFetch(() => { throw new Error('Failed to fetch'); });
  await assert.rejects(
    estimateMeal(DATA_URL, { provider: 'mistral', apiKey: 'k', model: 'm' }),
    (err) => err.message === 'NETWORK' && err.detail.includes('Failed to fetch'),
  );
});

test('Details werden auf 400 Zeichen gekappt', async () => {
  mockFetch(() => jsonResponse(500, 'x'.repeat(1000)));
  await assert.rejects(
    estimateMeal(DATA_URL, { provider: 'openrouter', apiKey: 'k', model: 'm' }),
    (err) => err.message === 'UNAVAILABLE' && err.detail.length <= 400,
  );
});

test('INVALID_RESPONSE enthält finishReason (Gemini: candidates, OpenAI: choices)', async () => {
  mockFetch(() => jsonResponse(200, { candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }] }));
  await assert.rejects(
    estimateMeal(DATA_URL, { provider: 'gemini', apiKey: 'k', model: 'm' }),
    (err) => err.message === 'INVALID_RESPONSE' && err.detail.includes('finishReason: SAFETY'),
  );
  mockFetch(() => jsonResponse(200, { choices: [{ finish_reason: 'length', message: { content: '{"name": "X", "comp' } }] }));
  await assert.rejects(
    estimateMeal(DATA_URL, { provider: 'openrouter', apiKey: 'k', model: 'm' }),
    (err) => err.message === 'INVALID_RESPONSE' && err.detail.includes('finish_reason: length'),
  );
});
