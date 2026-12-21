# Kilocoach Web

> **Herkunft:** Dieses Repository ist eine **Umwandlung des GitHub-Projekts
> [dgi-ct/kilocoach](https://github.com/dgi-ct/kilocoach) (Android-App, Kotlin) in eine
> Webapp** – kein eigenständiges Neuprojekt. Fachlogik, KI-Prompt, Seeds, CSV-Format und
> Lebensmitteldatenbank wurden aus dem Original übernommen bzw. 1:1 portiert; neu sind
> nur die Web-Oberfläche und die Browser-Adaptionen (dokumentiert in
> [docs/DECISIONS.md](docs/DECISIONS.md)). Original: MIT-Lizenz, Copyright (c) 2026 dgi-ct.

Private Kalorienbilanz im Browser – eine statische Webapp (Vanilla JavaScript, keine Build-Pipeline, keine Server-Abhängigkeit), die die Android-App [dgi-ct/kilocoach](https://github.com/dgi-ct/kilocoach) als Web-Version umsetzt.

Die gesamte Fachlogik ist ein **1:1-Port des `core-domain`-Moduls** des Originals (Mifflin-St-Jeor, Netto-Aktivitäts-kcal, logischer Tag ab 03:00, abgeleiteter Tagesstatus, EWMA-Gewichtstrend, Prognose, Wochen- und Kumuliertbilanz, Gamification-Regeln, Getränke-Klickzähler, Einstellungsperioden). Auch der KI-Prompt, die Seeds (Aktivitätstypen, Getränke), das CSV-Format und die BLS-Lebensmitteldatenbank stammen aus dem Original-Repo. Maßgeblich war jeweils der **implementierte Stand** (PROJECT.md / DECISIONS.md / Code), nicht der ursprüngliche Planungs-Prompt.

## Funktionen

- **Profil & Energie**: Größe, Geburtsjahr, Geschlecht, Startgewicht (erste Messung). Grundumsatz nach Mifflin-St-Jeor mit dem Trendgewicht des Tages, BMI, Gesamtumsatz = Grundumsatz × Basisfaktor (Raster 1,00–1,60, Standard 1,20) + Netto-Aktivitäts-kcal = (MET − 1) × Grundumsatz/24 × Dauer.
- **Logischer Tag** (03:00–03:00) mit **abgeleitetem Status** (offen / abgeschlossen / ungültig bei Zufuhr unter Mindestzufuhr = Grundumsatz − 200) – kein manueller Abschluss, wie im Original (D-81).
- **Erfassen** über vier Wege: Foto (KI-Schätzung mit editierbarem Vorschlag, Portionsregler klein/mittel/groß, Bestandteile bearbeitbar – wählbarer Anbieter: **OpenRouter, Gemini API, Mistral oder DeepSeek**, jeweils mit eigenem API-Key), **Barcode (Kamera-Scanner oder manuelle EAN-Eingabe**, Nährwerte von Open Food Facts), Gerichteliste (Favoriten, zuletzt genutzt oben) und manuell – inklusive Suche im **BLS-Lebensmittelkatalog** (7140 Lebensmittel, kcal/100 g).
- **Getränke** im Tagescheck mit Klickzählern und Schnellmengen (Liter bleiben maßgeblich für die kcal), editierbare kcal/l-Tabelle.
- **Aktivitäten**: editierbare MET-Typen (Seeds: Gehen 3,8 / Joggen 7,5 / Radfahren 20 km/h 8,0 aus dem Compendium of Physical Activities), mehrere Einträge pro Tag, Ausschließen einzelner Einträge.
- **Gewicht**: Messungen (30,0–300,0 kg, Startmessung gesperrt), EWMA-Trend (αₜ = 0,1, tagesabhängig), Wochenveränderung, Canvas-Diagramm (Rohpunkte + Trendlinie + Zielgewicht), Erinnerung ab 2 Tagen seit letzter Wägung.
- **Prognose** in zwei Ebenen, beide als Schätzung gekennzeichnet: Plan (aus Ziel-Defizit) und Ist (aus ⌀ Bilanz der abgeschlossenen Tage der letzten 28 Tage, mit Bandbreite über den Standardfehler).
- **Woche & Kumuliert**: ISO-Wochen mit Teilwoche ab Start, Auswertung ab 3 abgeschlossenen Tagen (⌀, Summe, „x von n“), kumulierte Bilanz seit Start (Soll/Ist/Differenz), Tageskategorien und Wochenplaketten (Serie mit Marken 3/7/14/30/50/100, „Woche gepflegt“, „Leicht im Minus“, Ziel-Tage) – keine Belohnung für extreme Defizite.
- **Zielmarke**: Defizit-Slider 100–500 kcal in 25er-Schritten mit dynamischem Maximum (⌀-TDEE der letzten 14 Tage − Mindestzufuhr), 6-Monats-Schätzung, Zielgewicht ab BMI 18,5. Änderungen laufen über **Einstellungsperioden** (vergangene Tage bleiben stabil, D-8/D-69).
- **Daten**: alles lokal im Browser (localStorage). JSON-Backup mit Schema-Version (ohne API-Key), CSV-Export als ZIP (tage/mahlzeiten/aktivitaeten/gewichte, deutsches Format: `;`, CRLF, BOM, Dezimalkomma), JSON-Import mit Validierung, Vorschau, Modus „Ersetzen“/„Zusammenführen“ (Konfliktregel D-11) und automatischem Sicherheits-Backup (letzte 5). **Export-Erinnerung**: Erscheint dezent im Dashboard, wenn seit 30 Tagen kein Backup heruntergeladen wurde (oder noch nie eins); der Daten-Abschnitt zeigt den Status des letzten Backups.
- **Abend-Erinnerung** zur eingestellten Zeit (Standard 22:00) als Browser-Benachrichtigung.

## Foto-KI: Anbieter und kostenlose Kontingente

Der Foto-Tab nutzt den in den Einstellungen aktiven Anbieter. Alle vier werden direkt aus dem Browser aufgerufen; der Key liegt nur lokal und wird nie exportiert (D-1). Das Foto wird vor dem Senden auf max. 1024 px verkleinert.

| Anbieter | Standardmodell | Kostenloses Kontingent (Stand Dez 2026) | Key bei |
|---|---|---|---|
| OpenRouter | `google/gemma-4-31b-it:free` | Free-Modelle (Endung `:free`), Key kostenlos | openrouter.ai/keys |
| Gemini API | `gemini-3.5-flash-lite` | Free Tier ohne Kreditkarte (Ratenlimits je Projekt) | Google AI Studio |
| Mistral | `mistral-small-latest` | „Experiment“-Plan, ratenlimitiert | console.mistral.ai |
| DeepSeek | `deepseek-flash` | Bildverstehen seit 2026; Kontingent je nach Aktion, sonst sehr günstig | platform.deepseek.com |

Der Bestandteil-Prompt und der Antwortparser stammen 1:1 aus dem Original; der Gemini-Provider ist ein Port von `GeminiEstimator.kt` (Endpunkt, `x-goog-api-key`-Header, `inline_data`, Fehler-Mapping inkl. `API_KEY_INVALID`). Modell-IDs sind je Anbieter frei editierbar.

## Starten

Die App besteht aus statischen Dateien und needs nur einen HTTP-Server (ES-Module funktionieren nicht über `file://`):

```bash
python3 -m http.server 8000
# oder: npx serve .
# dann http://localhost:8000 öffnen
```

Auf GitHub Pages läuft sie direkt aus dem Repo-Root (siehe *Deployment*).

## Tests

```bash
node --test tests/          # 72 Unit-Tests (Domain-Kern, Datenebene, Scanner, KI-Provider)
```

Die Tests decken u. a. ab: 03:00-Tageswechsel, ISO-Wochen/Teilwochen, Mifflin-St-Jeor, Netto-Aktivitäts-kcal, Defizit-Slider-Grenzen, EWMA-Trend (Einzelmessung, Sprung, unregelmäßige Abstände, Δ=0 durch Tagesmittel), abgeleiteter Tagesstatus, Wochenaggregation (inkl. Kontrollbeispiel [T9]), kumulierte Bilanz, beide Prognosen, Gamification-Regeln, Getränke-Klickzähler, Export/Import-Roundtrip, Merge-Konfliktregel (D-11), CSV-Format und ZIP-Struktur sowie die EAN-13-Dekodierung der Scanner-Bibliothek (programmatisch erzeugte Barcodes) und die KI-Provider (Anfrageformate, Auth-Header, Fehler-Mapping, Parser-Grenzen – mit gemocktem fetch, ohne echte Netzwerkaufrufe).

## Deployment (GitHub Pages)

1. Repo auf GitHub anlegen und pushen.
2. *Settings → Pages → Source: Deploy from a branch → `main` / `(root)`*.
3. Die App ist dann unter `https://<user>.github.io/<repo>/` erreichbar.

Es gibt keinen Build-Schritt; alles was im Repo liegt, wird 1:1 ausgeliefert.

## Projektstruktur

```
index.html            Einstieg (Shell, Bottom-Navigation)
css/style.css         Mobiles Layout
js/domain.js          Domain-Kern (1:1-Port aus core-domain des Originals)
js/store.js           Zustand, localStorage, Export/Import, CSV, ZIP
js/seeds.js           Start-Aktivitätstypen und Getränke (Original-Seeds)
js/ctx.js             App-Kontext (berechnete Tage, Navigation)
js/app.js             Router, Dashboard, Tagescheck, Abend-Erinnerung
js/screen-intake.js   Erfassen (Foto/Barcode/Gerichte/Manuell) + Aktivitäten
js/screen-weight.js   Gewicht, Chart, Prognose + Wochenauswertung
js/screen-settings.js Einstellungen + Onboarding
js/ai.js              MealPrompt (Original), OpenRouter, Antwortparser, Bildverkleinerung
js/off.js             Open-Food-Facts-Lookup
js/scanner.js         Kamera-Barcode-Scanner (natives BarcodeDetector + ZXing-Fallback)
js/food.js            BLS-Suche (Normalizer + Ranking aus dem Original)
js/chart.js           Canvas-Gewichtschart
js/ui.js              DOM-Helfer, deutsche Formatierung, Modal, Toast
js/vendor/zxing.min.js Barcode-Bibliothek (@zxing/library 0.21.3, Apache-2.0) als Scanner-Fallback
data/bls.json         BLS-4.0-Katalog (7140 Lebensmittel), konvertiert aus dem Original-TSV
tools/convert-bls.mjs Konverter TSV → JSON
tests/                Unit-Tests (node:test)
docs/DECISIONS.md     Webapp-Adaptionen mit Verweis auf die Original-Entscheidungen
```

## Datenschutz

Alle Daten bleiben im localStorage des Browsers. Netzwerkverkehr gibt es nur auf ausdrücklichen Wunsch: Foto-Schätzung an OpenRouter (mit eigenem API-Key, der nie exportiert wird) und Barcode-Abfrage an Open Food Facts (nur die EAN-Nummer). Fotos werden vor dem Senden auf max. 1024 px verkleinert. Kein Tracking, keine Analyse-Dienste.

## Herkunft und Lizenz

- Original-App und portierte Logik: [dgi-ct/kilocoach](https://github.com/dgi-ct/kilocoach), MIT-Lizenz, Copyright (c) 2026 dgi-ct.
- Webster App: MIT-Lizenz (siehe [LICENSE](LICENSE)).
- Lebensmitteldaten: Bundeslebensmittelschlüssel (BLS) 4.0, Max Rubner-Institut (über das TSV des Original-Repos, konvertiert mit `tools/convert-bls.mjs`).
- MET-Werte: Compendium of Physical Activities.
- Produktdaten: Open Food Facts (ODbL).

Bewusste Abweichungen des Web-Ports vom Original sind in [docs/DECISIONS.md](docs/DECISIONS.md) dokumentiert.
