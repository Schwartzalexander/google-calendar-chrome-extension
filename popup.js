const calendarSelect = document.querySelector("#calendarSelect");
const previewCheckbox = document.querySelector("#previewCheckbox");
const fileInput = document.querySelector("#fileInput");
const chooseButton = document.querySelector("#chooseButton");
const switchTimezoneButton = document.querySelector("#switchTimezoneButton");
const dropZone = document.querySelector("#dropZone");
const progress = document.querySelector("#progress");
const progressText = document.querySelector("#progressText");
const statusText = document.querySelector("#status");

const calendarSettingsUrl = "https://calendar.google.com/calendar/u/0/r/settings";

initPopup();

chooseButton.addEventListener("click", () => fileInput.click());
switchTimezoneButton.addEventListener("click", switchCalendarTimezones);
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

async function switchCalendarTimezones() {
  clearStatus();
  setBusy(true);

  try {
    showStatus("Google Calendar Einstellungen werden geoffnet...");
    const tab = await getOrCreateSettingsTab();
    await waitForTabComplete(tab.id);

    showStatus("Zeitzonen werden gewechselt...");
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: clickSwitchTimezoneButton
    });

    if (!result?.result?.clicked) {
      throw new Error(result?.result?.message || "Button 'Zeitzone wechseln' wurde nicht gefunden.");
    }

    showSuccess("Zeitzonen wurden gewechselt.");
  } catch (error) {
    showError(error.message || "Zeitzonen konnten nicht gewechselt werden.");
  } finally {
    setBusy(false);
  }
}

async function getOrCreateSettingsTab() {
  const [existingTab] = await chrome.tabs.query({ url: `${calendarSettingsUrl}*` });

  if (existingTab?.id) {
    return existingTab;
  }

  return chrome.tabs.create({ url: calendarSettingsUrl, active: false });
}

function waitForTabComplete(tabId) {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(handleUpdated);
      reject(new Error("Google Calendar Einstellungen wurden nicht rechtzeitig geladen."));
    }, 30000);

    function finish() {
      clearTimeout(timeoutId);
      chrome.tabs.onUpdated.removeListener(handleUpdated);
      resolve();
    }

    function handleUpdated(updatedTabId, changeInfo) {
      if (updatedTabId === tabId && changeInfo.status === "complete") {
        finish();
      }
    }

    chrome.tabs.onUpdated.addListener(handleUpdated);
    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError) {
        clearTimeout(timeoutId);
        chrome.tabs.onUpdated.removeListener(handleUpdated);
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }

      if (tab.status === "complete") {
        finish();
      }
    });
  });
}

function clickSwitchTimezoneButton() {
  const buttonTexts = ["Zeitzone wechseln", "Zeitzonen wechseln", "Switch time zones", "Swap time zones"];
  const deadline = Date.now() + 10000;

  return new Promise((resolve) => {
    function tryClick() {
      const button = [...document.querySelectorAll("button, [role='button']")].find((candidate) => {
        const text = `${candidate.getAttribute("aria-label") || ""} ${candidate.textContent || ""}`.trim();
        return buttonTexts.some((buttonText) => text.includes(buttonText));
      });

      if (button) {
        button.click();
        resolve({ clicked: true });
        return;
      }

      if (Date.now() >= deadline) {
        resolve({ clicked: false, message: "Button 'Zeitzone wechseln' wurde nicht gefunden." });
        return;
      }

      setTimeout(tryClick, 250);
    }

    tryClick();
  });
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
  switchTimezoneButton.disabled = isBusy;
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
