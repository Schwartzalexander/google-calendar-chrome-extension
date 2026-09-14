const summary = document.querySelector("#summary");
const importButton = document.querySelector("#importButton");
const bottomImportButton = document.querySelector("#bottomImportButton");
const progress = document.querySelector("#progress");
const progressText = document.querySelector("#progressText");
const statusText = document.querySelector("#status");
const eventList = document.querySelector("#eventList");

let previewData = null;

initPreview();
importButton.addEventListener("click", importPreviewEvents);
bottomImportButton.addEventListener("click", importPreviewEvents);

async function initPreview() {
  const { pendingImportPreview } = await chrome.storage.local.get("pendingImportPreview");
  previewData = pendingImportPreview;

  if (!previewData?.events?.length) {
    importButton.disabled = true;
    bottomImportButton.disabled = true;
    showError("Keine Vorschau-Daten gefunden. Bitte die Datei erneut uber das Extension-Popup auswahlen.");
    return;
  }

  const eventCount = previewData.events.length;
  summary.textContent = `${eventCount} Termin${eventCount === 1 ? "" : "e"} aus ${previewData.fileName} fur ${previewData.calendarName}`;
  eventList.innerHTML = previewData.events.map(renderEvent).join("");
}

async function importPreviewEvents() {
  if (!previewData?.events?.length) {
    return;
  }

  setBusy(true);

  try {
    const token = await getAuthToken();
    const firstEventDate = getFirstEventDate(previewData.events);
    let imported = 0;

    for (const event of previewData.events) {
      showStatus(`Importiere ${imported + 1} von ${previewData.events.length}...`);
      await insertEvent(previewData.calendarId, event, token);
      imported += 1;
    }

    await chrome.storage.local.remove("pendingImportPreview");
    showSuccess(`${imported} von ${previewData.events.length} Terminen importiert.`);
    openCalendarAtDate(firstEventDate);
  } catch (error) {
    showError(error.message || "Import fehlgeschlagen.");
  } finally {
    setBusy(false);
  }
}

function renderEvent(event) {
  const location = event.location || "-";
  const locationValue = event.location
    ? `<a href="${googleMapsUrl(event.location)}" target="_blank" rel="noreferrer">${escapeHtml(event.location)}</a>`
    : escapeHtml(location);

  return `
    <article class="event-card">
      <h2 class="event-title">${escapeHtml(event.summary || "Ohne Titel")}</h2>
      <dl class="event-meta">
        <dt>Datum</dt>
        <dd>${escapeHtml(formatEventDate(event))}</dd>
        <dt>Zeit</dt>
        <dd>${escapeHtml(formatEventTimeRange(event))}</dd>
        <dt>Zeitzone</dt>
        <dd>${escapeHtml(getEventTimeZone(event))}</dd>
        <dt>Ort</dt>
        <dd>${locationValue}</dd>
        <dt>Beschreibung</dt>
        <dd>${escapeHtml(event.description || "-")}</dd>
      </dl>
    </article>
  `;
}

function formatEventDate(event) {
  const start = event.start.date || event.start.dateTime;
  return new Intl.DateTimeFormat("de-DE", { dateStyle: "full" }).format(parseEventDate(start));
}

function formatEventTimeRange(event) {
  if (event.start.date) {
    return "Ganztagig";
  }

  const formatter = new Intl.DateTimeFormat("de-DE", { timeStyle: "short" });
  return `${formatter.format(parseEventDate(event.start.dateTime))} - ${formatter.format(parseEventDate(event.end.dateTime))}`;
}

function getEventTimeZone(event) {
  if (event.start.date) {
    return "Ganztagig";
  }

  return event.start.timeZone || "UTC / lokale Browser-Zeitzone";
}

function parseEventDate(value) {
  return new Date(value.length === 10 ? `${value}T00:00:00` : value);
}

function googleMapsUrl(location) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
}

function setBusy(isBusy) {
  importButton.disabled = isBusy;
  bottomImportButton.disabled = isBusy;
  progress.hidden = !isBusy;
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
