// Screens „Einstellungen“ und „Onboarding“.
// Fachregeln aus dgi-ct/kilocoach (MIT, (c) 2026 dgi-ct):
// [E3]/D-55 Basisfaktor-Raster, [E6] Defizit-Slider mit dynamischem Maximum,
// [E7] 6-Monats-Schätzung, [E8]/D-73 Zielgewicht (BMI ≥ 18,5), D-8 Einstellungsperioden,
// D-57 Portionsfaktoren, [N1]/D-79 Abend-Erinnerung, D-1/D-2/D-4 Daten & Export/Import.

import * as D from './domain.js';
import * as store from './store.js';
import { ctx, navigate, currentTrendKg, currentPeriod } from './ctx.js';
import { h, clear, fmtKcal, fmtKg, fmtDecimal, fmtDate, openModal, closeModal, confirmDialog, toast, errorText, download, readFileText } from './ui.js';
import { AI_PROVIDER_LIST } from './ai.js';

// ---------- Onboarding ----------

export function renderOnboardingScreen(screen) {
  const today = ctx.today;
  const year = Number(today.slice(0, 4));

  const heightInput = h('input', { type: 'number', min: '120', max: '230', placeholder: 'z. B. 180' });
  const birthYearInput = h('input', { type: 'number', min: String(year - D.AGE_MAX), max: String(year - D.AGE_MIN), placeholder: `z. B. ${year - 30}` });
  const sexM = h('input', { type: 'radio', name: 'sex', value: 'm' });
  const sexW = h('input', { type: 'radio', name: 'sex', value: 'w' });
  const weightInput = h('input', { type: 'number', step: '0.1', min: '30', max: '300', placeholder: 'z. B. 85,0' });

  const content = h('div', { class: 'card' },
    h('h2', {}, 'Willkommen bei Kilocoach'),
    h('p', { class: 'muted' },
      'Vier Angaben genügen: Größe, Geburtsjahr, Geschlecht und dein aktuelles Gewicht. ',
      'Das Gewicht wird als erste Messung (Startgewicht) gespeichert.',
    ),
    h('div', { class: 'form-grid' },
      h('label', { class: 'field' }, h('span', {}, 'Größe in cm'), heightInput),
      h('label', { class: 'field' }, h('span', {}, 'Geburtsjahr'), birthYearInput),
    ),
    h('div', { class: 'field' },
      h('span', { class: 'muted small' }, 'Geschlecht'),
      h('label', { style: 'display:flex;gap:16px;font-size:14px' },
        h('span', {}, sexM, ' männlich'),
        h('span', {}, sexW, ' weiblich'),
      ),
    ),
    h('label', { class: 'field' }, h('span', {}, 'Aktuelles Gewicht in kg'), weightInput),
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: () => {
        try {
          store.completeOnboarding({
            heightCm: Number(heightInput.value),
            birthYear: Number(birthYearInput.value),
            sex: sexM.checked ? 'm' : sexW.checked ? 'w' : null,
            weightKg: Number(weightInput.value.replace(',', '.')),
          });
          toast('Einrichtung abgeschlossen.');
          navigate('#/');
        } catch (err) {
          toast(errorText(err), { error: true });
        }
      } }, 'Loslegen'),
    ),
    h('p', { class: 'muted small' },
      'Der Basisfaktor (Standard 1,20) und das Ziel-Defizit (Standard 300 kcal) kannst du danach in den Einstellungen anpassen.',
    ),
  );

  screen.append(content);
}

// ---------- Einstellungen ----------

export function renderSettingsScreen(screen) {
  const s = ctx.state;
  const today = ctx.today;
  const trendKg = currentTrendKg();
  const period = currentPeriod();

  screen.append(
    profileSection(s, trendKg, today),
    targetSection(s, period, trendKg, today),
    portionSection(s),
    reminderSection(s),
    aiSection(s),
    drinksSection(s),
    dataSection(s, today),
  );
}

// ---------- Profil ----------

function profileSection(s, trendKg, today) {
  const p = s.profile;
  const heightInput = h('input', { type: 'number', value: String(p.heightCm), min: '120', max: '230' });
  const birthYearInput = h('input', { type: 'number', value: String(p.birthYear) });
  const sexSelect = h('select', {},
    h('option', { value: 'm', selected: p.sex === 'm' }, 'männlich'),
    h('option', { value: 'w', selected: p.sex === 'w' }, 'weiblich'),
  );

  const bmrValue = trendKg != null ? D.bmr(p.sex, trendKg, p.heightCm, D.ageAt(p.birthYear, today)) : null;
  const bmiValue = trendKg != null ? D.bmi(trendKg, p.heightCm) : null;

  return h('div', { class: 'card' },
    h('h2', {}, 'Profil'),
    h('div', { class: 'form-grid' },
      h('label', { class: 'field' }, h('span', {}, 'Größe in cm'), heightInput),
      h('label', { class: 'field' }, h('span', {}, 'Geburtsjahr'), birthYearInput),
    ),
    h('label', { class: 'field' }, h('span', {}, 'Geschlecht'), sexSelect),
    bmrValue != null
      ? h('div', {},
          h('div', { class: 'row' }, h('span', { class: 'label' }, 'Grundumsatz (mit Trendgewicht)'), h('span', { class: 'value' }, `${fmtKcal(bmrValue)} kcal`)),
          h('div', { class: 'row' }, h('span', { class: 'label' }, 'BMI'), h('span', { class: 'value' }, fmtDecimal(bmiValue, 1))),
        )
      : null,
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: () => {
        try {
          store.updateProfile({
            heightCm: Number(heightInput.value),
            birthYear: Number(birthYearInput.value),
            sex: sexSelect.value,
          });
          toast('Profil gespeichert.');
        } catch (err) {
          toast(errorText(err), { error: true });
        }
      } }, 'Profil speichern'),
    ),
    h('p', { class: 'muted small' }, 'Das Gewicht änderst du über neue Messungen (Gewicht-Screen), nicht hier.'),
  );
}

// ---------- Zielmarke ----------

function targetSection(s, period, trendKg, today) {
  if (!period) {
    return h('div', { class: 'card' }, h('h2', {}, 'Zielmarke'), h('p', { class: 'muted' }, 'Keine Einstellungsperiode.'));
  }

  // Dynamisches Slider-Maximum [E6]: ⌀TDEE der letzten 14 Tage − Mindestzufuhr
  const avgTdee = D.avgTdeeLastDays(ctx.days, today);
  const bmrValue = trendKg != null ? D.bmr(s.profile.sex, trendKg, s.profile.heightCm, D.ageAt(s.profile.birthYear, today)) : 0;
  const maxInfo = D.maxDeficit(avgTdee, bmrValue, period.baseFactor);
  const steps = D.deficitSteps(maxInfo.valueKcal);

  const factorSelect = h('select', {},
    D.baseFactorValues().map((v) => h('option', { value: String(v), selected: v === period.baseFactor }, fmtDecimal(v, 2))),
  );

  let deficitInput;
  let deficitHint = null;
  if (maxInfo.locked) {
    deficitInput = h('p', { class: 'muted' }, `Der Regler ist gesperrt: Das mögliche Maximum (${maxInfo.valueKcal} kcal) liegt unter 100 kcal. Grund: Ø-Gesamtumsatz abzüglich Mindestzufuhr ist zu klein.`);
    deficitHint = null;
  } else {
    deficitInput = h('input', {
      type: 'range',
      min: String(D.DEFICIT_MIN),
      max: String(maxInfo.valueKcal),
      step: String(D.DEFICIT_STEP),
      value: String(Math.min(period.targetDeficitKcal, maxInfo.valueKcal)),
    });
    deficitHint = h('div', { class: 'muted small' },
      `Maximum ${maxInfo.valueKcal} kcal (Ø-Gesamtumsatz der letzten 14 Tage ${avgTdee != null ? fmtKcal(avgTdee) : 'ohne Historie: Grundumsatz × Faktor'} − Mindestzufuhr ${fmtKcal(D.minIntake(bmrValue))}).`,
    );
  }
  const deficitValue = h('span', { class: 'value' }, `${fmtKcal(period.targetDeficitKcal)} kcal`);
  if (deficitInput.tagName === 'INPUT') {
    deficitInput.addEventListener('input', () => {
      deficitValue.textContent = `${fmtKcal(Number(deficitInput.value))} kcal`;
    });
  }

  const lossInfo = h('div', { class: 'row' },
    h('span', { class: 'label' }, 'Erwarteter Verlust in 6 Monaten'),
    h('span', { class: 'value' }, `≈ ${fmtKg(D.sixMonthLossKg(period.targetDeficitKcal))} kg`),
  );

  // Zielgewicht [E8]/D-73: Untergrenze BMI 18,5
  const minTarget = D.targetWeightMinKg(s.profile.heightCm);
  const targetInput = h('input', {
    type: 'number',
    step: '0.1',
    min: String(minTarget),
    value: s.settings.targetWeightKg != null ? String(s.settings.targetWeightKg) : '',
    placeholder: `mind. ${fmtKg(minTarget)}`,
  });

  function savePeriod() {
    try {
      const baseFactor = Number(factorSelect.value);
      const targetDeficitKcal = deficitInput.tagName === 'INPUT' ? Number(deficitInput.value) : period.targetDeficitKcal;
      store.updatePeriod({ baseFactor, targetDeficitKcal });
      toast('Zielmarke gespeichert (gültig ab heute).');
    } catch (err) {
      toast(errorText(err), { error: true });
    }
  }

  return h('div', { class: 'card' },
    h('h2', {}, 'Zielmarke'),
    h('label', { class: 'field' }, h('span', {}, 'Basisfaktor (Alltag ohne Sport, 1,00–1,60)'), factorSelect),
    h('div', { class: 'field' },
      h('span', { class: 'muted small' }, 'Tägliches Ziel-Defizit'),
      deficitInput,
      h('div', { class: 'row' }, h('span', { class: 'label' }, 'Aktuell'), deficitValue),
    ),
    deficitHint,
    lossInfo,
    h('div', { class: 'estimate-hint' }, 'Schätzung: 7700 kcal ≈ 1 kg Körpergewicht.'),
    h('label', { class: 'field' },
      h('span', {}, `Zielgewicht in kg (optional, mind. ${fmtKg(minTarget)} kg = BMI 18,5)`),
      targetInput,
    ),
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: savePeriod }, 'Faktor & Defizit speichern'),
      h('button', { onclick: () => {
        const value = targetInput.value.trim();
        if (value === '') {
          store.updateSettings({ targetWeightKg: null });
          toast('Zielgewicht entfernt.');
          return;
        }
        const kg = Number(value.replace(',', '.'));
        if (!Number.isFinite(kg) || kg < minTarget) {
          toast(`Zielgewicht muss mindestens ${fmtKg(minTarget)} kg sein (BMI 18,5).`, { error: true });
          return;
        }
        store.updateSettings({ targetWeightKg: Math.round(kg * 10) / 10 });
        toast('Zielgewicht gespeichert.');
      } }, 'Zielgewicht speichern'),
    ),
    h('p', { class: 'muted small' },
      'Änderungen an Faktor und Defizit gelten ab heute; vergangene Tage behalten ihre Werte (Einstellungsperioden).',
    ),
  );
}

// ---------- Portionsfaktoren ----------

function portionSection(s) {
  const smallInput = h('input', { type: 'number', step: '0.05', min: '0.5', max: '0.95', value: String(s.settings.portionFactorSmall) });
  const largeInput = h('input', { type: 'number', step: '0.05', min: '1.05', max: '2', value: String(s.settings.portionFactorLarge) });
  return h('div', { class: 'card' },
    h('h2', {}, 'Portionsregler (Foto-KI)'),
    h('div', { class: 'form-grid' },
      h('label', { class: 'field' }, h('span', {}, 'Faktor „klein“ (0,50–0,95)'), smallInput),
      h('label', { class: 'field' }, h('span', {}, 'Faktor „groß“ (1,05–2,00)'), largeInput),
    ),
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: () => {
        const small = D.portionSnap(Number(smallInput.value.replace(',', '.')));
        const large = D.portionSnap(Number(largeInput.value.replace(',', '.')));
        if (!D.portionFactorsValid(small, large)) {
          toast('Ungültige Faktoren: klein 0,50–0,95, groß 1,05–2,00.', { error: true });
          return;
        }
        store.updateSettings({ portionFactorSmall: small, portionFactorLarge: large });
        toast('Portionsfaktoren gespeichert.');
      } }, 'Speichern'),
    ),
  );
}

// ---------- Abend-Erinnerung ----------

function reminderSection(s) {
  const enabledInput = h('input', { type: 'checkbox', checked: s.settings.eveningReminderEnabled });
  const timeInput = h('input', { type: 'time', value: s.settings.eveningReminderTime, min: D.EVENING_TIME_MIN, max: D.EVENING_TIME_MAX });
  const permissionButton = h('button', {
    onclick: async () => {
      if (!('Notification' in window)) {
        toast('Dieser Browser unterstützt keine Benachrichtigungen.', { error: true });
        return;
      }
      const permission = await Notification.requestPermission();
      toast(permission === 'granted' ? 'Benachrichtigungen erlaubt.' : 'Benachrichtigungen nicht erlaubt.', { error: permission !== 'granted' });
    },
  }, 'Benachrichtigungen erlauben');

  return h('div', { class: 'card' },
    h('h2', {}, 'Abend-Erinnerung'),
    h('label', { class: 'field' }, enabledInput, ' Erinnerung aktivieren'),
    h('label', { class: 'field' }, h('span', {}, `Uhrzeit (${D.EVENING_TIME_MIN}–${D.EVENING_TIME_MAX}, Standard 22:00)`), timeInput),
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: () => {
        if (!D.eveningTimeAllowed(timeInput.value)) {
          toast(`Uhrzeit muss zwischen ${D.EVENING_TIME_MIN} und ${D.EVENING_TIME_MAX} liegen.`, { error: true });
          return;
        }
        store.updateSettings({ eveningReminderEnabled: enabledInput.checked, eveningReminderTime: timeInput.value });
        toast('Erinnerung gespeichert.');
      } }, 'Speichern'),
      permissionButton,
    ),
    h('p', { class: 'muted small' },
      'Die Erinnerung erscheint als Browser-Benachrichtigung zur eingestellten Zeit – solange die App geöffnet ist. Sie erinnert nur („Hast du heute alles eingetragen?“), ohne Statusprüfung.',
    ),
  );
}

// ---------- Foto-KI (Provider: OpenRouter, Gemini, Mistral, DeepSeek) ----------

function aiSection(s) {
  const fields = {
    openrouter: { key: 'openrouterKey', model: 'openrouterModel' },
    gemini: { key: 'geminiKey', model: 'geminiModel' },
    mistral: { key: 'mistralKey', model: 'mistralModel' },
    deepseek: { key: 'deepseekKey', model: 'deepseekModel' },
  };
  const inputs = {};
  const providerRadios = AI_PROVIDER_LIST.map((prov) => {
    const radio = h('input', {
      type: 'radio',
      name: 'ai-provider',
      value: prov.id,
      checked: (s.settings.aiProvider ?? 'openrouter') === prov.id,
    });
    const keyInput = h('input', { type: 'password', value: s.settings[fields[prov.id].key] ?? '', placeholder: 'API-Key', autocomplete: 'off' });
    const modelInput = h('input', { type: 'text', value: s.settings[fields[prov.id].model] ?? '', placeholder: prov.defaultModel });
    inputs[prov.id] = { keyInput, modelInput };
    return h('div', { style: 'border:1px solid var(--border);border-radius:10px;padding:10px;margin:8px 0' },
      h('label', { style: 'display:flex;gap:8px;align-items:center;font-weight:600;font-size:14px' },
        radio, prov.name,
        (s.settings[fields[prov.id].key] ?? '').trim() ? h('span', { class: 'chip chip-closed' }, 'Key hinterlegt') : null,
      ),
      h('div', { class: 'form-grid' },
        h('label', { class: 'field' }, h('span', {}, 'API-Key (nur lokal)'), keyInput),
        h('label', { class: 'field' }, h('span', {}, `Modell (Standard: ${prov.defaultModel})`), modelInput),
      ),
      h('p', { class: 'muted small', style: 'margin:4px 0 0' }, prov.keyHint, h('br'), prov.freeHint),
    );
  });

  return h('div', { class: 'card' },
    h('h2', {}, 'Foto-KI'),
    h('p', { class: 'muted small' },
      'Anbieter wählen und Key hinterlegen. Der aktive Anbieter wird im Foto-Tab verwendet. ',
      'Keys liegen nur im lokalen Browser-Speicher und werden nie exportiert; das Foto wird bei der Schätzung an den gewählten Anbieter übertragen (vorher auf max. 1024 px verkleinert).',
    ),
    providerRadios,
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: () => {
        const selected = document.querySelector('input[name="ai-provider"]:checked')?.value ?? 'openrouter';
        const patch = { aiProvider: selected };
        for (const prov of AI_PROVIDER_LIST) {
          patch[fields[prov.id].key] = inputs[prov.id].keyInput.value.trim();
          patch[fields[prov.id].model] = inputs[prov.id].modelInput.value.trim() || prov.defaultModel;
        }
        store.updateSettings(patch);
        toast('KI-Einstellungen gespeichert.');
      } }, 'Speichern'),
    ),
  );
}

// ---------- Getränke ----------

function drinksSection(s) {
  const list = h('ul', { class: 'list' }, s.drinkTypes.map((t) => h('li', {},
    h('div', { class: 'item-main' },
      h('div', { class: 'item-name' }, t.favorite ? '★ ' : '', t.name),
      h('div', { class: 'item-sub' }, `${t.kcalPerLiter} kcal/l · Schnellmengen: ${t.amountsMl.map((ml) => D.formatLiters(ml / 1000)).join(', ')} l`),
    ),
    h('div', { class: 'item-actions' },
      h('button', { class: 'small-btn', onclick: () => editDrinkDialog(t) }, 'Edit'),
      h('button', { class: 'small-btn danger', onclick: () => confirmDialog('Getränk löschen', `„${t.name}“ wirklich löschen?`, () => {
        store.deleteDrinkType(t.id);
        toast('Getränk gelöscht.');
      }, { confirmLabel: 'Löschen', danger: true }) }, 'Del'),
    ),
  )));

  return h('div', { class: 'card' },
    h('h2', {}, 'Getränke'),
    list,
    h('div', { class: 'btn-row' },
      h('button', { onclick: () => editDrinkDialog(null) }, 'Neues Getränk'),
    ),
    h('p', { class: 'muted small' }, 'Favoriten (★) erscheinen immer im Tagescheck, andere nur mit Eintrag des Tages.'),
  );
}

function editDrinkDialog(type) {
  const nameInput = h('input', { value: type?.name ?? '', maxlength: '60' });
  const kcalInput = h('input', { type: 'number', value: type ? String(type.kcalPerLiter) : '400', min: '1', max: '9000' });
  const favoriteInput = h('input', { type: 'checkbox', checked: type?.favorite ?? false });
  const amountChecks = D.DRINK_ALLOWED_ML.map((ml) => ({
    ml,
    input: h('input', { type: 'checkbox', checked: (type?.amountsMl ?? D.DRINK_DEFAULT_ML).includes(ml) }),
  }));
  const content = h('div', {},
    h('label', { class: 'field' }, h('span', {}, 'Name'), nameInput),
    h('label', { class: 'field' }, h('span', {}, 'kcal pro Liter (1–9000)'), kcalInput),
    h('label', { class: 'field' }, favoriteInput, ' Favorit (immer im Tagescheck)'),
    h('div', { class: 'field' },
      h('span', { class: 'muted small' }, 'Schnellmengen'),
      h('div', { style: 'display:flex;flex-wrap:wrap;gap:10px;font-size:14px' },
        amountChecks.map(({ ml, input }) => h('label', {}, input, ` ${D.formatLiters(ml / 1000)} l`)),
      ),
    ),
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: () => {
        try {
          store.saveDrinkType({
            id: type?.id,
            name: nameInput.value,
            kcalPerLiter: Number(kcalInput.value),
            favorite: favoriteInput.checked,
            amountsMl: amountChecks.filter((a) => a.input.checked).map((a) => a.ml),
          });
          closeModal();
          toast('Getränk gespeichert.');
        } catch (err) {
          toast(errorText(err), { error: true });
        }
      } }, 'Speichern'),
    ),
  );
  openModal(type ? 'Getränk bearbeiten' : 'Neues Getränk', content);
}

// ---------- Daten: Export / Import / Reset ----------

function dataSection(s, today) {
  const importFile = h('input', { type: 'file', accept: 'application/json,.json' });
  const importPreview = h('div', {});
  let pendingImport = null;

  // Status des letzten Backups für die Anzeige
  const lastExport = store.lastExportAt();
  const lastExportText = lastExport == null
    ? 'Noch kein Backup heruntergeladen.'
    : `Letztes Backup: ${backupAgeText(lastExport)}.`;

  importFile.addEventListener('change', async () => {
    const file = importFile.files?.[0];
    if (!file) return;
    clear(importPreview);
    pendingImport = null;
    try {
      const text = await readFileText(file);
      const { data, preview } = store.validateImport(text);
      pendingImport = data;
      renderImportPreview(importPreview, preview, (mode) => {
        try {
          store.applyImport(pendingImport, mode);
          toast('Import abgeschlossen. Vorher wurde ein Sicherheits-Backup angelegt.');
          navigate('#/');
        } catch (err) {
          toast(errorText(err), { error: true });
        }
      });
    } catch (err) {
      toast(errorText(err), { error: true });
    }
  });

  const backups = store.listSafetyBackups();

  return h('div', { class: 'card' },
    h('h2', {}, 'Daten'),
    h('h3', {}, 'Export'),
    h('p', { class: 'muted small' }, lastExportText),
    h('div', { class: 'btn-row' },
      h('button', { onclick: () => {
        store.markExportDone();
        download(`kilocoach-backup-${today}.json`, store.exportJson(), 'application/json');
        toast('JSON-Backup heruntergeladen (ohne API-Keys).');
      } }, 'JSON-Backup'),
      h('button', { onclick: () => {
        store.markExportDone();
        const files = store.exportCsvFiles(today);
        download(`kilocoach-csv-${today}.zip`, store.buildZip(files), 'application/zip');
        toast('CSV-Export (ZIP) heruntergeladen.');
      } }, 'CSV-Export (ZIP)'),
    ),
    h('h3', {}, 'Import'),
    h('p', { class: 'muted small' },
      'JSON-Backup mit Vorschau importieren. Vor jedem Import wird automatisch ein Sicherheits-Backup angelegt (die letzten 5 bleiben erhalten).',
    ),
    h('label', { class: 'field' }, h('span', {}, 'Backup-Datei'), importFile),
    importPreview,
    backups.length > 0
      ? h('div', {},
          h('h3', {}, 'Sicherheits-Backups'),
          h('ul', { class: 'list' }, backups.map((b, i) => h('li', {},
            h('span', { class: 'item-main' }, new Date(b.at).toLocaleString('de-DE')),
            h('button', { class: 'small-btn', onclick: () => {
              store.markExportDone();
              download(`kilocoach-safety-${b.at.slice(0, 10)}.json`, JSON.stringify(b.data, null, 2), 'application/json');
            } }, 'Download'),
          ))),
        )
      : null,
    h('h3', {}, 'Zurücksetzen'),
    h('div', { class: 'btn-row' },
      h('button', { class: 'danger', onclick: () => confirmDialog(
        'Alle Daten löschen',
        'Wirklich alle lokalen Daten löschen? Das kann nicht rückgängig gemacht werden. Exportiere vorher ein Backup.',
        () => {
          store.resetAll();
          toast('Alle Daten gelöscht.');
          navigate('#/onboarding');
        },
        { confirmLabel: 'Alles löschen', danger: true },
      ) }, 'Alle Daten löschen'),
    ),
  );
}

/** Altersangabe für ein Backup: „heute“, „gestern“, „vor X Tagen“. */
function backupAgeText(timestampMs, now = Date.now()) {
  const days = Math.max(0, Math.floor((now - timestampMs) / 86400000));
  if (days === 0) return 'heute';
  if (days === 1) return 'gestern';
  return `vor ${days} Tagen`;
}

function renderImportPreview(container, preview, onApply) {
  clear(container);
  const labels = {
    profile: 'Profil', settings: 'Einstellungen', periods: 'Einstellungsperioden',
    dishes: 'Gerichte', activityTypes: 'Aktivitätstypen', drinkTypes: 'Getränkearten',
    intakeEntries: 'Zufuhr-Einträge', activityEntries: 'Aktivitäts-Einträge', weights: 'Gewichtsmessungen',
  };
  const rows = Object.entries(preview.counts)
    .filter(([, count]) => count > 0)
    .map(([key, count]) => h('div', { class: 'row' },
      h('span', { class: 'label' }, labels[key] ?? key),
      h('span', { class: 'value' }, String(count)),
    ));
  if (rows.length === 0) rows.push(h('p', { class: 'muted' }, 'Die Datei enthält keine Daten.'));

  let mode = 'merge';
  const modeMerge = h('input', { type: 'radio', name: 'import-mode', checked: true, onchange: () => { mode = 'merge'; } });
  const modeReplace = h('input', { type: 'radio', name: 'import-mode', onchange: () => { mode = 'replace'; } });

  container.append(
    h('div', { class: 'hint neutral' },
      h('strong', {}, 'Vorschau: '), `Schema-Version ${preview.schemaVersion}`,
      rows,
      preview.hasApiKey ? h('p', { class: 'small' }, 'Hinweis: Die Datei enthält einen API-Key – er wird nicht übernommen.') : null,
    ),
    h('div', { class: 'field' },
      h('span', { class: 'muted small' }, 'Modus'),
      h('label', { style: 'display:block;font-size:14px' }, modeMerge, ' Zusammenführen (neuere Datensätze gewinnen, Namenabgleich bei Stammdaten)'),
      h('label', { style: 'display:block;font-size:14px' }, modeReplace, ' Ersetzen (alle bestehenden Daten werden gelöscht)'),
    ),
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: () => onApply(mode) }, 'Importieren'),
    ),
  );
}
