// Screens „Erfassen“ (Foto, Barcode, Gerichte, Manuell inkl. BLS-Katalogsuche)
// und „Aktivitäten“. Fachregeln aus dgi-ct/kilocoach (MIT, (c) 2026 dgi-ct):
// [I2] vier Eingabewege, [I3] Gerichteliste, [I4]/[I5] Foto-KI, [I8] Barcode,
// [A1]/[A4] Aktivitäten (nur MET, D-113), D-57 Portionsregler, D-58 Bestandteile.

import * as D from './domain.js';
import * as store from './store.js';
import { ctx, navigate, summaryOf, currentTrendKg } from './ctx.js';
import { h, clear, fmtDateLong, fmtKcal, fmtKg, fmtDecimal, openModal, closeModal, confirmDialog, toast, errorText } from './ui.js';
import { prepareImage, estimateMeal, componentsTotalKcal, AI_PROVIDERS } from './ai.js';
import { lookupBarcode } from './off.js';
import { searchFoods } from './food.js';
import { startCameraScan } from './scanner.js';

// ---------- Gemeinsame Tages-Navigation ----------

function dayNav(day, baseHash) {
  return h('div', { class: 'day-nav' },
    h('button', { onclick: () => navigate(`${baseHash}?day=${D.addDays(day, -1)}`) }, '‹'),
    h('div', { class: 'day-label' }, fmtDateLong(day), day === ctx.today ? h('div', { class: 'muted small' }, 'Heute') : null),
    h('button', { onclick: () => navigate(`${baseHash}?day=${D.addDays(day, 1)}`) }, '›'),
  );
}

function dayOfRoute(fallbackBase) {
  return ctx.route.params.day ?? ctx.today;
}

// ---------- Erfassen ----------

export function renderIntakeScreen(screen) {
  const day = dayOfRoute();
  const tab = ctx.route.params.tab ?? 'photo';
  const s = ctx.state;

  const tabs = h('div', { class: 'tabs' },
    [['photo', 'Foto'], ['barcode', 'Barcode'], ['dishes', 'Gerichte'], ['manual', 'Manuell']].map(([key, label]) =>
      h('button', {
        class: tab === key ? 'active' : '',
        onclick: () => navigate(`#/intake?day=${day}&tab=${key}`),
      }, label),
    ),
  );

  const body = h('div', {});
  if (tab === 'photo') renderPhotoTab(body, day);
  else if (tab === 'barcode') renderBarcodeTab(body, day);
  else if (tab === 'dishes') renderDishesTab(body, day);
  else renderManualTab(body, day);

  // Heutige Einträge des Tages zur Kontrolle
  const entries = s.intakeEntries.filter((e) => e.logicalDate === day);
  const todayList = h('div', { class: 'card' },
    h('h2', {}, `Einträge am ${fmtDateLong(day).split(',')[0]}`),
    entries.length === 0
      ? h('p', { class: 'muted' }, 'Noch keine Einträge an diesem Tag.')
      : h('ul', { class: 'list' }, entries.map((e) => h('li', {},
          h('span', { class: 'item-main' }, e.name),
          h('span', { class: 'item-kcal' }, `${fmtKcal(e.kcal)} kcal`),
        ))),
  );

  screen.append(dayNav(day, '#/intake'), tabs, body, todayList);
}

// ---------- Foto-Tab [I4]/[I5] ----------

function renderPhotoTab(container, day) {
  const s = ctx.state;
  const providerId = s.settings.aiProvider ?? 'openrouter';
  const prov = AI_PROVIDERS[providerId] ?? AI_PROVIDERS.openrouter;
  const apiKey = (s.settings[`${providerId}Key`] ?? '').trim();
  const model = (s.settings[`${providerId}Model`] ?? '').trim() || prov.defaultModel;
  const hasKey = Boolean(apiKey);
  // Welche Provider sind sonst noch konfiguriert?
  const configured = Object.values(AI_PROVIDERS)
    .filter((p) => p.id !== providerId && (s.settings[`${p.id}Key`] ?? '').trim())
    .map((p) => p.name);

  const fileInput = h('input', { type: 'file', accept: 'image/*', capture: 'environment' });
  const preview = h('div', {});
  const resultBox = h('div', {});
  let currentDataUrl = null;
  let currentEstimate = null;

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    clear(preview);
    clear(resultBox);
    currentEstimate = null;
    try {
      currentDataUrl = await prepareImage(file);
      preview.append(h('img', { class: 'img-preview', src: currentDataUrl, alt: 'Foto-Vorschau' }));
      estimateButton.disabled = false;
    } catch (err) {
      toast(errorText(err), { error: true });
    }
  });

  const estimateButton = h('button', {
    class: 'primary',
    disabled: true,
    onclick: async () => {
      if (!currentDataUrl) return;
      estimateButton.disabled = true;
      estimateButton.textContent = 'Schätze …';
      clear(resultBox);
      try {
        currentEstimate = await estimateMeal(currentDataUrl, {
          provider: providerId,
          apiKey,
          model,
        });
        renderEstimateSuggestion(resultBox, day, currentEstimate, currentDataUrl);
      } catch (err) {
        // Bei Diagnose-Details länger anzeigen, damit man sie ablesen kann
        toast(errorText(err), { error: true, duration: err?.detail ? 12000 : 3500 });
      } finally {
        estimateButton.disabled = false;
        estimateButton.textContent = 'Kalorien schätzen';
      }
    },
  }, 'Kalorien schätzen');

  container.append(
    h('div', { class: 'card' },
      h('h2', {}, 'Foto-Erfassung'),
      !hasKey
        ? h('div', { class: 'hint' },
            `Für die Foto-Schätzung wird ein API-Key für ${prov.name} benötigt. ${prov.keyHint}.`,
            configured.length > 0 ? h('span', {}, h('br'), `Alternativ konfiguriert: ${configured.join(', ')} – Anbieter in den Einstellungen umschalten.`) : null,
            h('br'),
            h('a', { href: '#/settings' }, 'In den Einstellungen hinterlegen'),
          )
        : h('div', { class: 'hint neutral' }, `Anbieter: ${prov.name} · Modell: ${model}`),
      h('div', { class: 'hint neutral' }, 'Hinweis: Bei der Schätzung wird das Foto an den konfigurierten externen Anbieter übertragen. Das Bild wird vorher auf max. 1024 px verkleinert.'),
      h('label', { class: 'field' }, h('span', {}, 'Foto aufnehmen oder auswählen'), fileInput),
      preview,
      h('div', { class: 'btn-row' }, estimateButton),
    ),
    resultBox,
  );
}

/** Editierbarer Vorschlag mit Portionsregler (D-57) und Bestandteilen (D-58). */
function renderEstimateSuggestion(container, day, estimate, dataUrl) {
  clear(container);
  const s = ctx.state;
  const factors = { small: s.settings.portionFactorSmall, large: s.settings.portionFactorLarge };
  let portion = 'medium';
  let components = estimate.components.map((c) => ({ ...c }));
  const baseGrams = components.map((c) => c.grams);

  const nameInput = h('input', { value: estimate.name, maxlength: '60' });
  const kcalInfo = h('div', { class: 'row' });
  const componentsTable = h('div', {});
  const saveAsDish = h('input', { type: 'checkbox' });

  function totalKcal() {
    if (components.length > 0) return componentsTotalKcal(components);
    return estimate.totalKcal;
  }

  function applyPortion(choice) {
    portion = choice;
    const factor = D.portionFactor(choice, factors);
    if (factor != null) {
      components = components.map((c, i) => ({ ...c, grams: Math.max(1, Math.round(baseGrams[i] * factor)) }));
    }
    renderComponents();
    updateKcalInfo();
    for (const btn of portionButtons) btn.classList.toggle('primary', btn.dataset.portion === choice);
  }

  function updateKcalInfo() {
    clear(kcalInfo);
    kcalInfo.append(
      h('span', { class: 'label' }, 'Geschätzte Gesamt-kcal'),
      h('span', { class: 'value' }, `${fmtKcal(totalKcal())} kcal`),
    );
  }

  function renderComponents() {
    clear(componentsTable);
    if (components.length === 0) {
      componentsTable.append(h('p', { class: 'muted' }, 'Keine Bestandteile erkannt – die kcal sind direkt editierbar.'));
      const kcalInput = h('input', { type: 'number', value: String(estimate.totalKcal), min: '1', max: '5000' });
      kcalInput.addEventListener('input', () => {
        estimate.totalKcal = Number(kcalInput.value);
        updateKcalInfo();
      });
      componentsTable.append(h('label', { class: 'field' }, h('span', {}, 'kcal'), kcalInput));
      return;
    }
    const table = h('table', { class: 'components' },
      h('tr', {}, h('th', {}, 'Bestandteil'), h('th', {}, 'g'), h('th', {}, 'kcal/100 g')),
      components.map((c, i) => h('tr', {},
        h('td', {}, c.name),
        h('td', {}, h('input', {
          type: 'number', value: String(c.grams), min: '1', max: '2000', style: 'width:70px',
          oninput: (e) => { components[i].grams = Number(e.target.value); baseGrams[i] = Number(e.target.value); updateKcalInfo(); },
        })),
        h('td', {}, h('input', {
          type: 'number', value: String(c.kcalPer100g), min: '0', max: '900', step: '0.1', style: 'width:80px',
          oninput: (e) => { components[i].kcalPer100g = Number(e.target.value); updateKcalInfo(); },
        })),
      )),
    );
    componentsTable.append(table);
  }

  const portionButtons = ['small', 'medium', 'large'].map((choice) => h('button', {
    class: choice === 'medium' ? 'primary' : '',
    dataset: { portion: choice },
    onclick: () => applyPortion(choice),
  }, { small: 'Klein', medium: 'Mittel', large: 'Groß' }[choice]));

  renderComponents();
  updateKcalInfo();

  container.append(
    h('div', { class: 'card' },
      h('h2', {}, 'Vorschlag (editierbar)'),
      h('img', { class: 'img-preview', src: dataUrl, alt: 'Foto' }),
      h('label', { class: 'field' }, h('span', {}, 'Name'), nameInput),
      h('div', { class: 'muted small' }, 'Portion:'),
      h('div', { class: 'btn-row' }, portionButtons),
      kcalInfo,
      h('h3', {}, 'Bestandteile'),
      componentsTable,
      h('label', { class: 'field' }, saveAsDish, ' Als Gericht speichern'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'primary', onclick: () => {
          try {
            const kcal = Math.round(totalKcal());
            store.saveIntakeEntry({
              logicalDate: day,
              name: nameInput.value,
              kcal,
              source: 'PHOTO_AI',
              composition: components.length > 0 ? { components, portion } : null,
            });
            if (saveAsDish.checked) {
              store.saveDish({ name: nameInput.value, kcal, origin: 'PHOTO' });
            }
            toast('Eintrag gespeichert.');
            navigate(`#/day?day=${day}`);
          } catch (err) {
            toast(errorText(err), { error: true });
          }
        } }, 'Übernehmen'),
      ),
      h('div', { class: 'estimate-hint' }, 'Schätzung der KI – bitte prüfen und bei Bedarf anpassen.'),
    ),
  );
}

// ---------- Barcode-Tab [I8] ----------

function renderBarcodeTab(container, day) {
  const eanInput = h('input', { inputmode: 'numeric', placeholder: 'z. B. 4000417025005', maxlength: '14' });
  const resultBox = h('div', {});

  async function doLookup() {
    clear(resultBox);
    searchButton.disabled = true;
    searchButton.textContent = 'Suche …';
    try {
      const result = await lookupBarcode(eanInput.value);
      if (result.status === 'found') renderOffResult(resultBox, day, result);
      else if (result.status === 'noKcal') resultBox.append(h('div', { class: 'hint' }, `„${result.name || 'Produkt'}“ gefunden, aber ohne kcal-Angabe.`));
      else resultBox.append(h('div', { class: 'hint' }, 'Produkt nicht gefunden.'));
    } catch (err) {
      toast(errorText(err), { error: true });
    } finally {
      searchButton.disabled = false;
      searchButton.textContent = 'Produkt suchen';
    }
  }

  const searchButton = h('button', { class: 'primary', onclick: doLookup }, 'Produkt suchen');

  const scanButton = h('button', {
    onclick: () => openScannerModal((ean) => {
      eanInput.value = ean;
      doLookup();
    }),
  }, 'Mit Kamera scannen');

  container.append(
    h('div', { class: 'card' },
      h('h2', {}, 'Barcode'),
      h('p', { class: 'muted' }, 'EAN scannen oder manuell eingeben – die Nährwerte kommen von Open Food Facts.'),
      h('div', { class: 'btn-row' }, scanButton),
      h('label', { class: 'field' }, h('span', {}, 'EAN-Code'), eanInput),
      h('div', { class: 'btn-row' }, searchButton),
    ),
    resultBox,
  );
}

/** Öffnet den Kamera-Scanner als Modal; onDetected(ean) wird bei einem Treffer aufgerufen. */
function openScannerModal(onDetected) {
  const video = h('video', { class: 'scanner-video', muted: 'true', playsinline: 'true' });
  const status = h('p', { class: 'muted' }, 'Kamera wird gestartet …');
  const content = h('div', {}, video, status);
  const close = openModal('Barcode scannen', content, {
    onClose: () => scanner?.stop(),
  });
  let scanner = null;
  startCameraScan(video, {
    onResult: (text) => {
      scanner?.stop();
      close();
      onDetected(text);
    },
    onError: (err) => {
      status.textContent = errorText(err);
    },
    onStatus: (text) => {
      status.textContent = text;
    },
  }).then((s) => {
    scanner = s;
  }).catch((err) => {
    status.textContent = errorText(err);
  });
}

function renderOffResult(container, day, result) {
  clear(container);
  const gramsInput = h('input', {
    type: 'number',
    value: String(result.servingGrams ?? result.packageGrams ?? 100),
    min: '1',
  });
  const kcalInfo = h('span', { class: 'value' });
  const saveAsDish = h('input', { type: 'checkbox' });

  function update() {
    const grams = Number(gramsInput.value);
    const kcal = grams > 0 ? Math.round((grams * result.kcalPer100g) / 100) : 0;
    kcalInfo.textContent = `${fmtKcal(kcal)} kcal`;
    kcalInfo.dataset.kcal = String(kcal);
  }
  gramsInput.addEventListener('input', update);
  update();

  container.append(
    h('div', { class: 'card' },
      h('h2', {}, result.name || 'Produkt'),
      h('div', { class: 'row' }, h('span', { class: 'label' }, 'Brennwert'), h('span', { class: 'value' }, `${fmtDecimal(result.kcalPer100g, 0)} kcal/100 g`)),
      result.servingGrams ? h('div', { class: 'row' }, h('span', { class: 'label' }, 'Portion'), h('span', { class: 'value' }, `${result.servingGrams} g`)) : null,
      h('label', { class: 'field' }, h('span', {}, 'Menge in Gramm'), gramsInput),
      h('div', { class: 'row' }, h('span', { class: 'label' }, 'kcal'), kcalInfo),
      h('label', { class: 'field' }, saveAsDish, ' Als Gericht speichern'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'primary', onclick: () => {
          try {
            const kcal = Number(kcalInfo.dataset.kcal);
            store.saveIntakeEntry({
              logicalDate: day,
              name: result.name || 'Produkt',
              kcal,
              source: 'BARCODE',
            });
            if (saveAsDish.checked) {
              store.saveDish({ name: result.name || 'Produkt', kcal, origin: 'BARCODE' });
            }
            toast('Eintrag gespeichert.');
            navigate(`#/day?day=${day}`);
          } catch (err) {
            toast(errorText(err), { error: true });
          }
        } }, 'Übernehmen'),
      ),
    ),
  );
}

// ---------- Gerichte-Tab [I3] ----------

function renderDishesTab(container, day) {
  const s = ctx.state;
  const dishes = [...s.dishes].sort((a, b) => {
    if ((b.favorite ? 1 : 0) !== (a.favorite ? 1 : 0)) return (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0);
    return String(b.lastUsedAt ?? '').localeCompare(String(a.lastUsedAt ?? '')) || a.name.localeCompare(b.name);
  });

  const list = h('div', {});
  if (dishes.length === 0) {
    list.append(h('p', { class: 'muted' }, 'Noch keine Gerichte angelegt.'));
  } else {
    list.append(h('ul', { class: 'list' }, dishes.map((dish) => h('li', {},
      h('button', {
        class: 'item-main',
        style: 'text-align:left;border:none;background:none;padding:0;flex:1',
        title: 'Zu diesem Tag hinzufügen',
        onclick: () => {
          try {
            store.saveIntakeEntry({
              logicalDate: day,
              name: dish.name,
              kcal: dish.kcal,
              source: 'DISH',
              dishId: dish.id,
            });
            toast(`„${dish.name}“ hinzugefügt.`);
          } catch (err) {
            toast(errorText(err), { error: true });
          }
        },
      },
        h('div', { class: 'item-name' }, dish.favorite ? '★ ' : '', dish.name),
        h('div', { class: 'item-sub' }, dish.origin === 'PHOTO' ? 'aus Foto' : dish.origin === 'BARCODE' ? 'aus Barcode' : 'manuell'),
      ),
      h('span', { class: 'item-kcal' }, `${fmtKcal(dish.kcal)} kcal`),
      h('div', { class: 'item-actions' },
        h('button', { class: 'small-btn', onclick: () => editDishDialog(dish) }, 'Edit'),
        h('button', { class: 'small-btn danger', onclick: () => confirmDialog('Gericht löschen', `„${dish.name}“ wirklich löschen?`, () => {
          store.deleteDish(dish.id);
          toast('Gericht gelöscht.');
        }, { confirmLabel: 'Löschen', danger: true }) }, 'Del'),
      ),
    ))));
  }

  container.append(
    h('div', { class: 'card' },
      h('h2', {}, 'Gerichteliste'),
      h('p', { class: 'muted' }, 'Tippen trägt das Gericht für diesen Tag ein. Zuletzt genutzte und Favoriten stehen oben.'),
      list,
      h('div', { class: 'btn-row' },
        h('button', { class: 'primary', onclick: () => editDishDialog(null) }, 'Neues Gericht'),
      ),
    ),
  );
}

function editDishDialog(dish) {
  const nameInput = h('input', { value: dish?.name ?? '', maxlength: '60' });
  const kcalInput = h('input', { type: 'number', value: dish ? String(dish.kcal) : '', min: '1', max: '5000' });
  const favoriteInput = h('input', { type: 'checkbox', checked: dish?.favorite ?? false });
  const content = h('div', {},
    h('label', { class: 'field' }, h('span', {}, 'Name'), nameInput),
    h('label', { class: 'field' }, h('span', {}, 'kcal'), kcalInput),
    h('label', { class: 'field' }, favoriteInput, ' Favorit'),
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: () => {
        try {
          store.saveDish({
            id: dish?.id,
            name: nameInput.value,
            kcal: Number(kcalInput.value),
            favorite: favoriteInput.checked,
            origin: dish?.origin ?? 'MANUAL',
            lastUsedAt: dish?.lastUsedAt ?? null,
          });
          closeModal();
          toast('Gericht gespeichert.');
        } catch (err) {
          toast(errorText(err), { error: true });
        }
      } }, 'Speichern'),
    ),
  );
  openModal(dish ? 'Gericht bearbeiten' : 'Neues Gericht', content);
}

// ---------- Manuell-Tab (mit BLS-Katalogsuche) ----------

function renderManualTab(container, day) {
  const nameInput = h('input', { placeholder: 'z. B. Quesadilla', maxlength: '60' });
  const kcalInput = h('input', { type: 'number', placeholder: 'z. B. 700', min: '1', max: '5000' });

  const addButton = h('button', {
    class: 'primary',
    onclick: () => {
      try {
        store.saveIntakeEntry({
          logicalDate: day,
          name: nameInput.value,
          kcal: Number(kcalInput.value),
          source: 'MANUAL',
        });
        toast('Eintrag gespeichert.');
        nameInput.value = '';
        kcalInput.value = '';
        navigate(`#/intake?day=${day}&tab=manual`);
      } catch (err) {
        toast(errorText(err), { error: true });
      }
    },
  }, 'Hinzufügen');

  // BLS-Katalogsuche
  const searchInput = h('input', { placeholder: 'z. B. Hafer Flocken', maxlength: '60' });
  const resultsBox = h('div', {});
  let searchTimer = null;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    const query = searchInput.value.trim();
    if (query.length < 2) {
      clear(resultsBox);
      return;
    }
    searchTimer = setTimeout(async () => {
      clear(resultsBox);
      resultsBox.append(h('p', { class: 'muted' }, 'Suche …'));
      try {
        const results = await searchFoods(query, 30);
        clear(resultsBox);
        if (results.length === 0) {
          resultsBox.append(h('p', { class: 'muted' }, 'Keine Treffer im BLS-Katalog.'));
          return;
        }
        resultsBox.append(h('ul', { class: 'list' }, results.map((r) => h('li', {},
          h('button', {
            class: 'item-main',
            style: 'text-align:left;border:none;background:none;padding:0;flex:1',
            onclick: () => foodAmountDialog(day, r),
          },
            h('div', { class: 'item-name' }, r.name),
            h('div', { class: 'item-sub' }, `BLS ${r.code}`),
          ),
          h('span', { class: 'item-kcal' }, `${fmtDecimal(r.kcalPer100g, 0)} kcal/100 g`),
        ))));
      } catch (err) {
        clear(resultsBox);
        toast(errorText(err), { error: true });
      }
    }, 300);
  });

  container.append(
    h('div', { class: 'card' },
      h('h2', {}, 'Manuell'),
      h('label', { class: 'field' }, h('span', {}, 'Name'), nameInput),
      h('label', { class: 'field' }, h('span', {}, 'kcal'), kcalInput),
      h('div', { class: 'btn-row' }, addButton),
    ),
    h('div', { class: 'card' },
      h('h2', {}, 'BLS-Lebensmittelkatalog'),
      h('p', { class: 'muted' }, 'Suche im Bundeslebensmittelschlüssel (7140 Lebensmittel, kcal pro 100 g).'),
      h('label', { class: 'field' }, h('span', {}, 'Suchbegriff'), searchInput),
      resultsBox,
    ),
  );
}

/** Mengen-Dialog für einen BLS-Treffer: Gramm → kcal. */
function foodAmountDialog(day, food) {
  const gramsInput = h('input', { type: 'number', value: '100', min: '1' });
  const kcalInfo = h('span', { class: 'value' });
  function update() {
    const grams = Number(gramsInput.value);
    const kcal = grams > 0 ? Math.round((grams * food.kcalPer100g) / 100) : 0;
    kcalInfo.textContent = `${fmtKcal(kcal)} kcal`;
    kcalInfo.dataset.kcal = String(kcal);
  }
  gramsInput.addEventListener('input', update);
  update();
  const content = h('div', {},
    h('p', {}, h('strong', {}, food.name), h('br'), h('span', { class: 'muted' }, `${fmtDecimal(food.kcalPer100g, 0)} kcal/100 g (BLS ${food.code})`)),
    h('label', { class: 'field' }, h('span', {}, 'Menge in Gramm'), gramsInput),
    h('div', { class: 'row' }, h('span', { class: 'label' }, 'kcal'), kcalInfo),
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: () => {
        try {
          store.saveIntakeEntry({
            logicalDate: day,
            name: food.name,
            kcal: Number(kcalInfo.dataset.kcal),
            source: 'MANUAL',
          });
          closeModal();
          toast('Eintrag gespeichert.');
          navigate(`#/day?day=${day}`);
        } catch (err) {
          toast(errorText(err), { error: true });
        }
      } }, 'Übernehmen'),
    ),
  );
  openModal('Menge angeben', content);
}

// ---------- Aktivitäten ----------

export function renderActivityScreen(screen) {
  const day = dayOfRoute();
  const s = ctx.state;
  const summary = summaryOf(day);
  const entries = s.activityEntries.filter((e) => e.logicalDate === day);
  const typesById = new Map(s.activityTypes.map((t) => [t.id, t]));

  // BMR des Tages für die kcal-Vorschau
  const bmrForDay = summary?.bmr ?? (() => {
    const trendKg = currentTrendKg() ?? s.weights[s.weights.length - 1]?.kg;
    if (!s.profile || !trendKg) return null;
    return D.bmr(s.profile.sex, trendKg, s.profile.heightCm, D.ageAt(s.profile.birthYear, day));
  })();

  const typeButtons = h('div', { class: 'btn-row' },
    s.activityTypes.map((t) => h('button', {
      onclick: () => durationDialog(day, t, bmrForDay),
      disabled: t.met == null,
      title: t.met == null ? 'Typ ohne MET-Wert ist gesperrt' : `${fmtDecimal(t.met, 1)} MET`,
    }, t.name)),
  );

  const entriesList = entries.length === 0
    ? h('p', { class: 'muted' }, 'Keine Aktivitäten an diesem Tag.')
    : h('ul', { class: 'list' }, entries.map((e) => {
        const type = typesById.get(e.typeId);
        const kcal = bmrForDay != null && type?.met != null ? D.activityNetKcal(type.met, bmrForDay, e.durationMin) : 0;
        return h('li', {},
          h('div', { class: 'item-main' },
            h('div', { class: 'item-name' }, type?.name ?? 'Unbekannt', e.excluded ? h('span', { class: 'source-badge' }, 'ausgeschlossen') : null),
            h('div', { class: 'item-sub' }, `${e.durationMin} min · ${fmtDecimal(type?.met ?? 0, 1)} MET`),
          ),
          h('span', { class: 'item-kcal' }, `${fmtKcal(kcal)} kcal`),
          h('div', { class: 'item-actions' },
            h('button', { class: 'small-btn', onclick: () => durationDialog(day, type, bmrForDay, e) }, 'Edit'),
            h('button', { class: 'small-btn danger', onclick: () => confirmDialog('Aktivität löschen', 'Eintrag wirklich löschen?', () => {
              store.deleteActivityEntry(e.id);
              toast('Aktivität gelöscht.');
            }, { confirmLabel: 'Löschen', danger: true }) }, 'Del'),
          ),
        );
      }));

  // Typverwaltung
  const typeList = h('ul', { class: 'list' }, s.activityTypes.map((t) => h('li', {},
    h('div', { class: 'item-main' },
      h('div', { class: 'item-name' }, t.name),
      h('div', { class: 'item-sub' }, `${fmtDecimal(t.met ?? 0, 1)} MET`),
    ),
    h('div', { class: 'item-actions' },
      h('button', { class: 'small-btn', onclick: () => editTypeDialog(t) }, 'Edit'),
      h('button', { class: 'small-btn danger', onclick: () => confirmDialog('Typ löschen', `„${t.name}“ wirklich löschen?Vorhandene Einträge behalten ihre Dauer, rechnen dann aber 0 kcal.`, () => {
        store.deleteActivityType(t.id);
        toast('Typ gelöscht.');
      }, { confirmLabel: 'Löschen', danger: true }) }, 'Del'),
    ),
  )));

  screen.append(
    dayNav(day, '#/activity'),
    h('div', { class: 'card' },
      h('h2', {}, 'Aktivität erfassen'),
      h('p', { class: 'muted' }, 'Netto-kcal = (MET − 1) × Grundumsatz/24 × Dauer. Es zählen nur die Mehr-kcal über dem Ruheverbrauch.'),
      typeButtons,
    ),
    h('div', { class: 'card' },
      h('h2', {}, 'Einträge'),
      entriesList,
    ),
    h('div', { class: 'card' },
      h('h2', {}, 'Aktivitätstypen'),
      typeList,
      h('div', { class: 'btn-row' },
        h('button', { onclick: () => editTypeDialog(null) }, 'Neuer Typ'),
      ),
    ),
  );
}

/** Dauer-Dialog mit Schnellwahl und Live-kcal-Vorschau. */
function durationDialog(day, type, bmrValue, existing = null) {
  if (!type) return;
  const minutesInput = h('input', { type: 'number', value: String(existing?.durationMin ?? 30), min: '0', step: '5' });
  const kcalInfo = h('span', { class: 'value' });

  function update() {
    const minutes = Number(minutesInput.value);
    const kcal = bmrValue != null && type.met != null && minutes >= 0
      ? D.activityNetKcal(type.met, bmrValue, minutes)
      : 0;
    kcalInfo.textContent = `${fmtKcal(kcal)} kcal`;
    kcalInfo.dataset.kcal = String(Math.round(kcal));
  }
  minutesInput.addEventListener('input', update);
  update();

  const quick = [15, 30, 45, 60, 90, 120].map((m) => h('button', {
    class: 'small-btn',
    onclick: () => { minutesInput.value = String(m); update(); },
  }, `${m} min`));

  const content = h('div', {},
    h('p', {}, h('strong', {}, type.name), h('br'), h('span', { class: 'muted' }, `${fmtDecimal(type.met ?? 0, 1)} MET`)),
    h('label', { class: 'field' }, h('span', {}, 'Dauer in Minuten'), minutesInput),
    h('div', { class: 'btn-row' }, quick),
    h('div', { class: 'row' }, h('span', { class: 'label' }, 'Netto-kcal'), kcalInfo),
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: () => {
        try {
          store.saveActivityEntry({
            id: existing?.id,
            logicalDate: day,
            typeId: type.id,
            durationMin: Number(minutesInput.value),
            distanceKm: existing?.distanceKm ?? null,
            excluded: existing?.excluded ?? false,
          });
          closeModal();
          toast('Aktivität gespeichert.');
        } catch (err) {
          toast(errorText(err), { error: true });
        }
      } }, 'Speichern'),
    ),
  );
  openModal(existing ? 'Aktivität bearbeiten' : 'Dauer angeben', content);
}

function editTypeDialog(type) {
  const nameInput = h('input', { value: type?.name ?? '', maxlength: '60' });
  const metInput = h('input', { type: 'number', value: type ? String(type.met) : '3.5', min: '1', max: '20', step: '0.1' });
  const content = h('div', {},
    h('label', { class: 'field' }, h('span', {}, 'Name'), nameInput),
    h('label', { class: 'field' }, h('span', {}, 'MET-Wert (Compendium of Physical Activities, 1,0–20,0)'), metInput),
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: () => {
        try {
          store.saveActivityType({ id: type?.id, name: nameInput.value, met: Number(metInput.value) });
          closeModal();
          toast('Typ gespeichert.');
        } catch (err) {
          toast(errorText(err), { error: true });
        }
      } }, 'Speichern'),
    ),
  );
  openModal(type ? 'Typ bearbeiten' : 'Neuer Aktivitätstyp', content);
}
