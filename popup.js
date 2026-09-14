const calendarSelect = document.querySelector("#calendarSelect");
const previewCheckbox = document.querySelector("#previewCheckbox");
const fileInput = document.querySelector("#fileInput");
const chooseButton = document.querySelector("#chooseButton");
const dropZone = document.querySelector("#dropZone");
const progress = document.querySelector("#progress");
const progressText = document.querySelector("#progressText");
const statusText = document.querySelector("#status");

initPopup();

chooseButton.addEventListener("click", () => fileInput.click());
previewCheckbox.addEventListener("change", () => {
  chrome.storage.local.set({ showPreviewBeforeImport: previewCheckbox.checked });
});

fileInput.addEventListener("change", () => {
  const [file] = fileInput.files;
  if (file) {
    startImport(file);
  }
});

for (const eventName of ["dragenter", "dragover"]) {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.add("is-dragover");
  });
}

for (const eventName of ["dragleave", "drop"]) {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.remove("is-dragover");
  });
}

dropZone.addEventListener("drop", (event) => {
  const [file] = event.dataTransfer.files;
  if (file) {
    startImport(file);
  }
});

async function initPopup() {
  const { showPreviewBeforeImport = true } = await chrome.storage.local.get("showPreviewBeforeImport");
  previewCheckbox.checked = showPreviewBeforeImport;
  await loadCalendars();
}

async function loadCalendars() {
  setBusy(true);
  showStatus("Google-Kalender werden geladen...");

  try {
    const token = await getAuthToken();
    const calendars = await googleApi("https://www.googleapis.com/calendar/v3/users/me/calendarList", token);
    const writableCalendars = (calendars.items || []).filter((calendar) => {
      return ["owner", "writer"].includes(calendar.accessRole);
    });

    if (!writableCalendars.length) {
      calendarSelect.innerHTML = '<option value="">Keine beschreibbaren Kalender gefunden</option>';
      showError("Kein beschreibbarer Kalender gefunden.");
      return;
    }

    calendarSelect.innerHTML = writableCalendars
      .map((calendar) => `<option value="${escapeHtml(calendar.id)}">${escapeHtml(calendar.summary)}</option>`)
      .join("");

    const primary = writableCalendars.find((calendar) => calendar.primary) || writableCalendars[0];
    calendarSelect.value = primary.id;
    showStatus("Bereit.");
  } catch (error) {
    showError(error.message || "Kalender konnten nicht geladen werden.");
  } finally {
    setBusy(false);
  }
}

async function startImport(file) {
  clearStatus();

  if (!isSupportedFile(file)) {
    showError("Bitte eine ICS- oder VCS-Datei auswahlen.");
    return;
  }

  if (!calendarSelect.value) {
    showError("Bitte zuerst einen Zielkalender auswahlen.");
    return;
  }

  setBusy(true);

  try {
    showStatus("ICS-Datei wird gelesen...");
    const icsText = await file.text();
    const events = parseIcsEvents(icsText);

    if (!events.length) {
      showError("Keine importierbaren Termine in der Datei gefunden.");
      return;
    }

    if (previewCheckbox.checked) {
      await openPreview(file.name, events);
      return;
    }

    await importEvents(events, calendarSelect.value);
  } catch (error) {
    showError(error.message || "Import fehlgeschlagen.");
  } finally {
    setBusy(false);
    fileInput.value = "";
  }
}

async function openPreview(fileName, events) {
  await chrome.storage.local.set({
    pendingImportPreview: {
      fileName,
      calendarId: calendarSelect.value,
      calendarName: calendarSelect.options[calendarSelect.selectedIndex]?.textContent || calendarSelect.value,
      events,
      createdAt: Date.now()
    }
  });
  await chrome.tabs.create({ url: chrome.runtime.getURL("preview.html") });
  showStatus("Vorschau wurde geoffnet.");
}

async function importEvents(events, calendarId) {
  const token = await getAuthToken();
  const firstEventDate = getFirstEventDate(events);
  let imported = 0;

  for (const event of events) {
    showStatus(`Importiere ${imported + 1} von ${events.length}...`);
    await insertEvent(calendarId, event, token);
    imported += 1;
  }

  showSuccess(`${imported} von ${events.length} Terminen importiert.`);
  openCalendarAtDate(firstEventDate);
}

function setBusy(isBusy) {
  chooseButton.disabled = isBusy;
  calendarSelect.disabled = isBusy;
  previewCheckbox.disabled = isBusy;
  dropZone.style.pointerEvents = isBusy ? "none" : "auto";
  progress.hidden = !isBusy;
}

function clearStatus() {
  statusText.classList.remove("error", "success");
  statusText.textContent = "";
}

function showStatus(message) {
  statusText.classList.remove("error", "success");
  statusText.textContent = message;
  progressText.textContent = message;
}

function showSuccess(message) {
  statusText.classList.remove("error");
  statusText.classList.add("success");
  statusText.textContent = message;
  progressText.textContent = "";
}

function showError(message) {
  statusText.classList.remove("success");
  statusText.classList.add("error");
  statusText.textContent = message;
  progressText.textContent = "";
}
