// UI-Helfer: hyperscript-artiges h(), deutsche Formatierung, Modal, Toast.

/** Erzeugt ein Element. h('div', {class:'x', onclick: fn}, 'Text', kindElement) */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key === 'value') el.value = value;
    else if (key === 'checked') el.checked = Boolean(value);
    else if (key === 'disabled') el.disabled = Boolean(value);
    else el.setAttribute(key, value);
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

// ---------- Formatierung (deutsch, metrisch, [U3]) ----------

const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

/** 'YYYY-MM-DD' → 'TT.MM.JJJJ' */
export function fmtDate(day) {
  const [y, m, d] = day.split('-');
  return `${d}.${m}.${y}`;
}

/** 'YYYY-MM-DD' → 'Mittwoch, 15. Januar 2026' */
export function fmtDateLong(day) {
  const [y, m, d] = day.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday}, ${d}. ${MONTHS[m - 1]} ${y}`;
}

/** 'YYYY-MM-DD' → 'Mi, 15.01.' */
export function fmtDateShort(day) {
  const [y, m, d] = day.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()].slice(0, 2);
  return `${weekday}, ${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.`;
}

/** kcal mit Vorzeichen und Tausenderpunkt: −1.234 / +560 */
export function fmtKcal(value, { sign = false } = {}) {
  const rounded = Math.round(value);
  const abs = Math.abs(rounded).toLocaleString('de-DE');
  if (rounded < 0) return `−${abs}`;
  return sign && rounded > 0 ? `+${abs}` : abs;
}

/** kg mit einer Nachkommastelle und Komma: 79,6 */
export function fmtKg(value) {
  return Number(value).toFixed(1).replace('.', ',');
}

/** Dezimalzahl deutsch: 1,25 */
export function fmtDecimal(value, digits = 2) {
  return Number(value).toFixed(digits).replace('.', ',');
}

export function fmtPercent(value) {
  return `${Math.round(value * 100)} %`;
}

// ---------- Modal ----------

let modalCloseHandler = null;

/** Öffnet ein Modal mit Inhalt; Rückgabe: close()-Funktion. */
export function openModal(title, contentEl, { onClose } = {}) {
  const root = document.getElementById('modal-root');
  clear(root);
  const close = () => {
    clear(root);
    modalCloseHandler = null;
    onClose?.();
  };
  modalCloseHandler = close;
  const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
    h('h2', {}, title),
    contentEl,
    h('div', { class: 'btn-row' }, h('button', { onclick: close }, 'Schließen')),
  );
  root.append(box);
  root.onclick = (e) => {
    if (e.target === root) close();
  };
  return close;
}

export function closeModal() {
  modalCloseHandler?.();
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});

/** Bestätigungsdialog; löst onConfirm aus. */
export function confirmDialog(title, message, onConfirm, { confirmLabel = 'Bestätigen', danger = false } = {}) {
  const content = h('div', {},
    h('p', {}, message),
    h('div', { class: 'btn-row' },
      h('button', { class: danger ? 'danger' : 'primary', onclick: () => { closeModal(); onConfirm(); } }, confirmLabel),
    ),
  );
  openModal(title, content);
}

// ---------- Toast ----------

export function toast(message, { error = false, duration = 3500 } = {}) {
  const root = document.getElementById('toast-root');
  const el = h('div', { class: `toast${error ? ' error' : ''}` }, message);
  root.append(el);
  setTimeout(() => el.remove(), duration);
}

/** Übersetzt Fehler-Codes der Domain-/Store-Schicht in deutsche Texte; hängt err.detail als Diagnose an. */
export function errorText(err) {
  const code = err?.message ?? String(err);
  const texts = {
    NAME_INVALID: 'Name fehlt oder ist zu lang (max. 60 Zeichen).',
    KCAL_INVALID: 'kcal müssen eine ganze Zahl zwischen 1 und 5000 sein.',
    KG_INVALID: 'Bitte ein gültiges Gewicht eingeben.',
    KG_OUT_OF_RANGE: 'Gewicht muss nach dem Runden zwischen 30,0 und 300,0 kg liegen.',
    DATE_BEFORE_START: 'Datum liegt vor dem Starttag.',
    DATE_IN_FUTURE: 'Datum liegt in der Zukunft.',
    START_MEASUREMENT_LOCKED: 'Die Startmessung kann nicht gelöscht werden.',
    HEIGHT_INVALID: 'Größe muss zwischen 120 und 230 cm liegen.',
    BIRTHYEAR_INVALID: 'Geburtsjahr ungültig (Alter 14–100 Jahre).',
    SEX_INVALID: 'Bitte Geschlecht wählen.',
    TYPE_BLOCKED: 'Dieser Aktivitätstyp hat keinen MET-Wert und ist gesperrt.',
    DURATION_INVALID: 'Dauer muss eine ganze Zahl ≥ 0 Minuten sein.',
    MET_INVALID: 'MET-Wert muss zwischen 1,0 und 20,0 liegen.',
    KCAL_PER_LITER_INVALID: 'kcal pro Liter müssen eine ganze Zahl zwischen 1 und 9000 sein.',
    NO_PERIOD: 'Keine Einstellungsperiode vorhanden.',
    NO_PROFILE: 'Kein Profil vorhanden.',
    NOT_FOUND: 'Eintrag nicht gefunden.',
    NO_KEY: 'Kein API-Key konfiguriert (Einstellungen → Foto-KI).',
    RATE_LIMITED: 'Rate-Limit erreicht. Bitte später erneut versuchen.',
    NETWORK: 'Netzwerkfehler. Bitte Verbindung prüfen.',
    INVALID_RESPONSE: 'Die Antwort des Dienstes war nicht auswertbar.',
    UNAVAILABLE: 'Der Dienst ist gerade nicht erreichbar.',
    IMAGE_INVALID: 'Das Bild konnte nicht gelesen werden.',
    IMPORT_INVALID_JSON: 'Die Datei ist kein gültiges JSON.',
    IMPORT_UNKNOWN_FORMAT: 'Unbekanntes Dateiformat.',
    IMPORT_UNSUPPORTED_VERSION: 'Die Schema-Version der Datei wird nicht unterstützt.',
    IMPORT_INVALID_STRUCTURE: 'Die Dateistruktur ist ungültig.',
    CAMERA_DENIED: 'Kamera-Zugriff wurde verweigert. Bitte in den Browser-Einstellungen erlauben oder die EAN manuell eingeben.',
    NO_CAMERA: 'Keine Kamera gefunden. Bitte die EAN manuell eingeben.',
    CAMERA_ERROR: 'Die Kamera konnte nicht gestartet werden.',
    CAMERA_UNSUPPORTED: 'Dieser Browser unterstützt keinen Kamera-Zugriff. Bitte die EAN manuell eingeben.',
    SCANNER_UNAVAILABLE: 'Die Scanner-Bibliothek konnte nicht geladen werden. Bitte die EAN manuell eingeben.',
    UNKNOWN_PROVIDER: 'Unbekannter KI-Anbieter.',
  };
  return (texts[code] ?? `Fehler: ${code}`) + (err?.detail ? ` Details: ${err.detail}` : '');
}

/** Löst einen Datei-Download aus. */
export function download(filename, content, mime = 'application/octet-stream') {
  const blob = content instanceof Uint8Array ? new Blob([content], { type: mime }) : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Liest eine Datei als Text. */
export function readFileText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('NETWORK'));
    reader.readAsText(file);
  });
}
