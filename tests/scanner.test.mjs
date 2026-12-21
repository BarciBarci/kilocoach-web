// Test für den Kamera-Barcode-Scanner: Die mitgelieferte ZXing-Bibliothek
// (js/vendor/zxing.min.js, @zxing/library 0.21.3, Apache-2.0) muss EAN-13-Codes
// zuverlässig dekodieren. Die Test-Barcodes werden programmatisch erzeugt
// (EAN-13-Modulationsmuster inkl. Prüfziffer), damit der Test ohne Kamera auskommt.
// Aufruf: node --test tests/

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../js/vendor/zxing.min.js'); // UMD hängt sich an globalThis.ZXing
const ZXing = globalThis.ZXing;

// EAN-13-Kodetabellen (L/G/R-Codes und Parity-Muster je erster Ziffer)
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

function ean13Modules(digits) {
  const parity = PARITY[Number(digits[0])];
  let bits = '101';
  for (let i = 1; i <= 6; i++) bits += parity[i - 1] === 'L' ? L[Number(digits[i])] : G[Number(digits[i])];
  bits += '01010';
  for (let i = 7; i <= 12; i++) bits += R[Number(digits[i])];
  return bits + '101';
}

function ean13WithChecksum(base12) {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(base12[i]) * (i % 2 === 0 ? 1 : 3);
  return base12 + String((10 - (sum % 10)) % 10);
}

/** Rendert einen EAN-13 als RGB-Pixelarray (schwarz/weiß, mit Quiet Zone). */
function renderEan13(code, { scale = 4, quiet = 12, height = 120 } = {}) {
  const modules = ean13Modules(code);
  assert.equal(modules.length, 95);
  const width = (modules.length + 2 * quiet) * scale;
  const pixels = new Int32Array(width * height).fill(0xffffff);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const m = Math.floor(x / scale) - quiet;
      if (m >= 0 && m < modules.length && modules[m] === '1') pixels[y * width + x] = 0x000000;
    }
  }
  return { pixels, width, height };
}

function decodeEan13({ pixels, width, height }) {
  const bitmap = new ZXing.BinaryBitmap(
    new ZXing.HybridBinarizer(new ZXing.RGBLuminanceSource(pixels, width, height)),
  );
  const reader = new ZXing.MultiFormatReader();
  const hints = new Map();
  hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13]);
  reader.setHints(hints);
  return reader.decode(bitmap).getText();
}

test('ZXing-Bibliothek ist ladbar und stellt die erwarteten Klassen bereit', () => {
  assert.equal(typeof ZXing.RGBLuminanceSource, 'function');
  assert.equal(typeof ZXing.MultiFormatReader, 'function');
  assert.equal(typeof ZXing.BrowserMultiFormatReader, 'function'); // vom Scanner genutzt
  assert.equal(typeof ZXing.DecodeHintType.POSSIBLE_FORMATS, 'number');
});

test('EAN-13-Dekodierung: drei verschiedene Codes werden korrekt gelesen', () => {
  for (const base of ['400417025005', '401234567890', '762221000000']) {
    const code = ean13WithChecksum(base);
    const rendered = renderEan13(code);
    assert.equal(decodeEan13(rendered), code);
  }
});

test('EAN-13-Dekodierung funktioniert auch bei kleinerer Skalierung (2 px pro Modul)', () => {
  const code = ean13WithChecksum('400417025005');
  const rendered = renderEan13(code, { scale: 2, height: 80 });
  assert.equal(decodeEan13(rendered), code);
});

test('Prüfziffer-Berechnung: bekannte EANs bleiben gültig', () => {
  // 4006381333931 ist eine veröffentlichte Beispiel-EAN (Stabilo)
  assert.equal(ean13WithChecksum('400638133393'), '4006381333931');
  const rendered = renderEan13('4006381333931');
  assert.equal(decodeEan13(rendered), '4006381333931');
});
