// Kamera-Barcode-Scanner für die EAN-Eingabe.
// Nutzt die native BarcodeDetector-API, wenn der Browser sie anbietet (z. B. Chrome auf
// Android), sonst die lokal mitgelieferte ZXing-Bibliothek (js/vendor/zxing.min.js,
// Apache-2.0, @zxing/library 0.21.3) als Fallback. Ohne Build-Schritt, kein CDN.
// Die manuelle EAN-Eingabe bleibt als Rückfallebene bestehen.

const NATIVE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];
const ZXING_FORMATS = ['EAN_13', 'EAN_8', 'UPC_A', 'UPC_E', 'CODE_128'];
const SCAN_INTERVAL_MS = 250;

let zxingLoading = null;

/** True, wenn die native BarcodeDetector-API verfügbar ist. */
export function hasNativeDetector() {
  return typeof window !== 'undefined' && 'BarcodeDetector' in window;
}

/** Lädt die ZXing-Bibliothek lazy nach (nur wenn kein nativer Detector vorhanden). */
function loadZxing() {
  if (typeof window.ZXing !== 'undefined') return Promise.resolve(window.ZXing);
  if (!zxingLoading) {
    zxingLoading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'js/vendor/zxing.min.js';
      script.onload = () => resolve(window.ZXing);
      script.onerror = () => reject(new Error('SCANNER_UNAVAILABLE'));
      document.head.append(script);
    });
  }
  return zxingLoading;
}

function cameraError(err) {
  if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) return new Error('CAMERA_DENIED');
  if (err && (err.name === 'NotFoundError' || err.name === 'OverconstrainedError' || err.name === 'NotReadableError')) return new Error('NO_CAMERA');
  return new Error('CAMERA_ERROR');
}

/**
 * Startet die Kamera und scannt kontinuierlich nach Barcodes.
 * @param {HTMLVideoElement} videoEl
 * @param {{onResult: (text: string) => void, onError?: (err: Error) => void, onStatus?: (text: string) => void}} callbacks
 * @returns {Promise<{stop: () => void, mode: string}>}
 */
export async function startCameraScan(videoEl, { onResult, onError, onStatus }) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('CAMERA_UNSUPPORTED');
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
  } catch (err) {
    throw cameraError(err);
  }
  videoEl.srcObject = stream;
  videoEl.setAttribute('playsinline', '');
  await videoEl.play().catch(() => {});

  let stopped = false;
  let delivered = false;
  const deliver = (text) => {
    if (stopped || delivered || !text) return;
    delivered = true;
    navigator.vibrate?.(80);
    onResult(text);
  };

  if (hasNativeDetector()) {
    // Nativer Pfad: BarcodeDetector auf dem Video-Frame
    let detector;
    try {
      detector = new window.BarcodeDetector({ formats: NATIVE_FORMATS });
    } catch {
      detector = new window.BarcodeDetector();
    }
    onStatus?.('Kamera läuft – Barcode ins Bild halten …');
    const timer = setInterval(async () => {
      if (stopped || delivered) return;
      if (videoEl.readyState < 2) return;
      try {
        const codes = await detector.detect(videoEl);
        if (codes.length > 0 && codes[0].rawValue) deliver(String(codes[0].rawValue));
      } catch {
        // Einzelne Frame-Fehler ignorieren
      }
    }, SCAN_INTERVAL_MS);
    return {
      mode: 'native',
      stop: () => {
        stopped = true;
        clearInterval(timer);
        stream.getTracks().forEach((t) => t.stop());
        videoEl.srcObject = null;
      },
    };
  }

  // Fallback: ZXing (lazy geladen)
  onStatus?.('Scanner wird geladen …');
  let ZXing;
  try {
    ZXing = await loadZxing();
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    throw err;
  }
  if (stopped) {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error('CAMERA_ERROR');
  }
  const hints = new Map();
  hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, ZXING_FORMATS.map((f) => ZXing.BarcodeFormat[f]));
  const reader = new ZXing.BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: SCAN_INTERVAL_MS });
  onStatus?.('Kamera läuft – Barcode ins Bild halten …');
  const controls = await reader.decodeFromVideoDevice(undefined, videoEl, (result) => {
    if (result) deliver(result.getText());
  }).catch((err) => {
    onError?.(cameraError(err));
    return null;
  });
  return {
    mode: 'zxing',
    stop: () => {
      stopped = true;
      try {
        controls?.stop();
      } catch {
        // ignore
      }
      reader.reset();
      stream.getTracks().forEach((t) => t.stop());
      videoEl.srcObject = null;
    },
  };
}
