# Entscheidungen der Webapp

**Herkunft:** Dieses Repository wandelt das GitHub-Projekt
[dgi-ct/kilocoach](https://github.com/dgi-ct/kilocoach) (Android, Kotlin, MIT) in eine
statische Webapp um. Es ist kein eigenständiges Neuprojekt: Die Fachlogik stammt aus
dessen `core-domain`-Modul, Prompt/Seeds/Formate/Daten aus dem Original-Repo. Neu sind
nur die Web-Oberfläche und die unten dokumentierten Browser-Adaptionen.

Dieses Dokument hält die Adaptionen fest, die der Web-Port gegenüber der Android-App
[dgi-ct/kilocoach](https://github.com/dgi-ct/kilocoach) macht. Die D-Nummern verweisen auf
dessen `docs/DECISIONS.md`. Fachlich maßgeblich ist der dort implementierte Stand
(PROJECT.md / Code), nicht der ursprüngliche Planungs-Prompt (`docs/PROMPT.md`).

## W-1 Maßgabe: implementierter Stand statt Planungs-Prompt

Der Planungs-Prompt des Originals describes einen früheren Stand (manueller Tagesabschluss,
Mindestzufuhr = Grundumsatz, Basisfaktor 1,2/1,3/1,4, Aktivitäten über Körpergewicht,
Radfahren über km, Hallensport über kcal/h, Abweichungshinweis, Kalibrierungsvorschlag).
Das Original hat all das später ersetzt. Der Web-Port folgt dem Code:

- Tagesstatus abgeleitet, nie gespeichert, kein manueller Abschluss (D-81).
- Mindestzufuhr = Grundumsatz − 200 (D-16).
- Basisfaktor-Raster 1,00–1,60 in 0,05er-Schritten (D-55).
- Aktivitäts-kcal = (MET − 1) × Grundumsatz/24 × Dauer (D-54/D-113); nur noch MET-Typen.
- Zielgewicht nur mit Untergrenze BMI 18,5 (D-73).
- Linie „erwartet laut Bilanz“ und Kalibrierungsvorschlag entfallen (D-83); ebenso der
  Abweichungshinweis (D-73).
- Ist-Prognose mit Standardfehler-Band, mind. 7 abgeschlossene Tage im 28-Tage-Fenster (D-21).

## W-2 Speicherung: localStorage statt Room/DataStore

Browser haben keine Room-Datenbank und keinen Android-Keystore. Alle Daten liegen als
ein JSON-Dokument im localStorage (`kilocoach-web-v1`). Der OpenRouter-API-Key liegt dort
ebenfalls – im Browser ist keine hardwaregestützte Verschlüsselung möglich; er wird
dafür konsequent aus jedem Export entfernt (D-1) und nie in Logs oder Fehlermeldungen
aufgenommen. Sicherheits-Backups vor Import liegen unter `kilocoach-web-safety-backups`
(max. 5, D-11) und können als Download gesichert werden.

## W-3 Nicht portierte Android-Funktionen

- **Health Connect** (D-45/D-96): gibt es im Browser nicht. Aktivitäten werden manuell
  erfasst; das Datenmodell (Quelle je Eintrag, `excluded`-Flag) ist vorbereitet.
- **Gemini Nano on-device** (D-94): nicht verfügbar. Foto-KI läuft ausschließlich über
  OpenRouter mit dem Original-Prompt und -Parser.
- **Barcode-Scanner über die Kamera**: umgesetzt (W-3a, siehe unten). Vorherige
  Einschränkung (nur manuelle EAN-Eingabe) ist damit aufgehoben.
- **Homescreen-Widget/Schnellkachel** ([U4]): entfallen.
- **Abend-Push als System-Alarm** ([N1]/D-79): ersetzt durch eine Browser-Notification
  zur eingestellten Uhrzeit (12:00–23:59, Standard 22:00). Einschränkung: Sie erscheint
  nur, solange die App im Browser geöffnet ist (auf GitHub Pages gibt es keinen
  serverseitigen Push). Inhalt und Regel (reine Erinnerung ohne Statusprüfung, D-81)
  entsprechen dem Original.

## W-3a Kamera-Barcode-Scanner (nachgerüstet)

Der Scanner in `js/scanner.js` nutzt zweistufig:

1. **Native `BarcodeDetector`-API**, wenn der Browser sie anbietet (z. B. Chrome auf
   Android) – keine Zusatzabhängigkeit, Formate EAN-13/EAN-8/UPC-A/UPC-E/CODE-128.
2. **ZXing-Fallback** (`js/vendor/zxing.min.js`, @zxing/library 0.21.3, Apache-2.0,
   lokal im Repo statt CDN): wird erst lazy nachgeladen, wenn kein nativer Detector
   vorhanden ist (z. B. Desktop-Chrome unter Linux/Windows, Firefox).

Beide Pfade öffnen die Rückkamera (`facingMode: environment`) im Modal, scannen
kontinuierlich (~4 Frames/s) und liefern bei einem Treffer die EAN ins Eingabefeld,
wonach der Open-Food-Facts-Lookup automatisch startet (API v2, gleiche Felder und
kcal-Umrechnung wie `OpenFoodFactsLookup.kt`, D-60). Die manuelle EAN-Eingabe bleibt
als Rückfallebene bestehen; Kamera-Fehler (verweigert, nicht vorhanden) werden mit
verständnisvollen Hinweisen abgefangen. Kamera-Zugriff erfordert HTTPS (auf GitHub
Pages gegeben) oder localhost.

Verifiziert: Unit-Tests dekodieren programmatisch erzeugte EAN-13-Barcodes mit der
mitgelieferten ZXing-Bibliothek; ein Headless-Chrome-End-to-End-Test mit
Fake-Kamera-Video (Y4M mit EAN-13-Barcode) scannt den Code reproduzierbar ins
Eingabefeld (`4004170250056`) und startet den Lookup – ohne Konsolenfehler.

## W-4 Foto-Verarbeitung und Provider

Wie im Original (D-52/D-84) wird das Foto vor dem Senden verkleinert (max. 1024 px
Kantenlänge, JPEG) – im Browser per Canvas. Metadaten gehen durch die Neukodierung
verloren. Der Bestandteil-Prompt (`MealPrompt.kt`) und der Antwortparser
(`EstimateJsonParser.kt` inkl. Grenzen 1–2000 g, 0–900 kcal/100 g, max. 15 Bestandteile,
Summe ≤ 3000 g, 1–5000 kcal) sind 1:1 portiert. Portionsregler und Bestandtteile-Bearbeitung
folgen D-57/D-58; die kcal/100 g kommen von der KI (der BLS-Abgleich aus D-59 ist als
Katalogsuche in der manuellen Erfassung umgesetzt, nicht als automatischer Abgleich).

**Provider (W-4a, nachgerüstet):** Statt nur OpenRouter sind vier Anbieter wählbar
(Einstellungen → Foto-KI, aktiver Anbieter mit Radio-Buttons, Key und Modell je Anbieter):

- **OpenRouter** (bisheriger Provider, OpenAI-kompatibel, Standard `google/gemma-4-31b-it:free`)
- **Gemini API** – 1:1-Port von `GeminiEstimator.kt`/`GeminiDtos.kt`: Endpunkt
  `generativelanguage.googleapis.com/v1beta/models/{id}:generateContent`, Key nur im
  Header `x-goog-api-key`, `inline_data` mit Base64, `generationConfig` mit
  `responseMimeType: application/json`, Fehler-Mapping inkl. 400 + `API_KEY_INVALID` → NO_KEY.
  Standardmodell `gemini-3.5-flash-lite` wie im Original (D-111); Free Tier ohne Kreditkarte.
- **Mistral** – OpenAI-kompatibel gegen `api.mistral.ai/v1/chat/completions`
  (Standard `mistral-small-latest`, vision-fähig); kostenloser „Experiment“-Plan.
- **DeepSeek** – OpenAI-kompatibel gegen `api.deepseek.com/v1/chat/completions`;
  Bildverstehen seit 2026 über `deepseek-flash`/`deepseek-chat` mit `image_url`-Blöcken.

Alle Keys liegen nur im localStorage und werden aus Export, Import (beide Modi) und
Sicherheits-Backups konsequent herausgefiltert (D-1, durch Tests abgesichert). Die
Provider werden direkt aus dem Browser aufgerufen; ein CORS-Block zeigt sich als
Netzwerkfehler mit verständlichem Hinweis. Gemini Nano (on-device, D-94) bleibt
plattformbedingt außen vor – die Gemini-**API** deckt den Anwendungsfall aber ab.

**Fehler-Diagnose (W-4b):** Fehler der KI-Schätzung tragen ein `detail`-Feld mit
HTTP-Status und einem Auszug der Dienst-Antwort bzw. Modell-Antwort (max. 400 Zeichen);
die UI hängt ihn an den deutschen Fehlertext an und zeigt ihn länger an (12 s).
Damit lassen sich Probleme (ungültiger Key, Rate-Limit, falsche Modell-ID,
nicht auswertbares Antwortformat) ohne Zugriff auf den Key eingrenzen.

## W-5 CSV-Export als ZIP ohne Bibliothek

Das Original schreibt ein ZIP mit `tage.csv`, `mahlzeiten.csv`, `aktivitaeten.csv`,
`gewichte.csv` (D-27/D-79). Der Web-Port enthält einen minimalen ZIP-Writer
(Store-Methode, CRC32) in `js/store.js`; Format und Spalten entsprechen `CsvFormat.kt`/
`CsvExporter.kt` (Trennzeichen `;`, CRLF, BOM, `dd.MM.yyyy`, Dezimalkomma). Validiert
mit Python `zipfile`.

## W-6 Import

Validierung, Vorschau und die Modi „Ersetzen“/„Zusammenführen“ folgen D-4/D-11
(neuere `updatedAt` gewinnt; Stammdaten zusätzlich über den Namen abgeglichen;
SettingsPeriods pro `validFrom`; Sicherheits-Backup vor jedem Import). "Ersetzen"
übernimmt nie einen API-Key aus der Datei (D-1). Schemaversionen: aktuell nur 1;
Migrationen sind als Kette in `store.migrate` vorbereitet (Vorbild `MigrationChain.kt`).

## W-7 Oberfläche

Flache Navigation mit Bottom-Bar (Heute / Erfassen / Aktivität / Gewicht / Mehr) nach
[U1]/[U3]: deutsch, metrisch, wenige Eingaben. Der Tagescheck zeigt eine Statuszeile
statt des Abschluss-Knopfes (D-81). Das Dashboard bündelt die Karten des Originals:
Heute, Gewicht (mit Erinnerungs-Hinweis [G1]), Serie, „Diese Woche“ (D-83),
kumulierte Bilanz [T8] und offene Vortage [N4].

## W-9 Export-Erinnerung (nachgerüstet)

Da alle Daten nur im localStorage des jeweiligen Browsers liegen (W-2), erinnert die App
dezent an Backups: Ein Dashboard-Hinweis „Daten sichern“ erscheint, sobald seit
`EXPORT_REMINDER_DAYS = 30` Tagen kein Backup heruntergeladen wurde – oder noch nie eins
(Referenz dann: Anlagedatum des Profils). Der Zeitpunkt des letzten Exports liegt als
Metadatum unter `kilocoach-web-last-export` (bewusst nicht Teil des State/Exports) und wird
bei JSON-Export, CSV-Export und dem Download eines Sicherheits-Backups gesetzt. Der
Daten-Abschnitt in den Einstellungen zeigt den Status („Letztes Backup: vor X Tagen“).
Bewusst dezent und ohne Push – passend zu [U5] („dezent, ohne Druck“).

## W-8 Tests

`node --test tests/`: 50 Unit-Tests. Domain-Tests portieren die Pflichtfälle des
Originals (u. a. LogicalDayTest, EnergyCalculatorTest, WeightTrendTest, DayEvaluatorTest,
WeekAggregatorTest inkl. Kontrollbeispiel [T9], CumulativeBalanceTest, ForecastTest,
AchievementRulesTest, DeficitLimitsTest, DrinksTest). Store-Tests decken den
Export/Import-Roundtrip (D-4), die Merge-Regel (D-11), das CSV-Format und die
ZIP-Struktur ab. Zusätzlich lief ein Headless-Chrome-Smoke-Test über die Hauptflows
(Onboarding, Erfassen, Tagescheck, Getränke-Zähler, Aktivität, Gewicht, Woche,
Einstellungen, BLS-Suche, Persistenz) ohne Konsolenfehler.
