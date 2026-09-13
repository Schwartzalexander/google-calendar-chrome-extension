const oauthClientId = "645567435795-1bm32jndinun1pflapkgg1hm0vod49dp.apps.googleusercontent.com";
const oauthScopes = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly"
];

const calendarSelect = document.querySelector("#calendarSelect");
const fileInput = document.querySelector("#fileInput");
const chooseButton = document.querySelector("#chooseButton");
const dropZone = document.querySelector("#dropZone");
const progress = document.querySelector("#progress");
const progressText = document.querySelector("#progressText");
const statusText = document.querySelector("#status");

loadCalendars();

chooseButton.addEventListener("click", () => fileInput.click());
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

    const token = await getAuthToken();
    let imported = 0;
    const firstEventDate = getFirstEventDate(events);

    for (const event of events) {
      showStatus(`Importiere ${imported + 1} von ${events.length}...`);
      await insertEvent(calendarSelect.value, event, token);
      imported += 1;
    }

    showSuccess(`${imported} von ${events.length} Terminen importiert.`);
    openCalendarAtDate(firstEventDate);
  } catch (error) {
    showError(error.message || "Import fehlgeschlagen.");
  } finally {
    setBusy(false);
    fileInput.value = "";
  }
}

function parseIcsEvents(icsText) {
  const unfolded = icsText.replace(/\r?\n[ \t]/g, "");
  const blocks = [...unfolded.matchAll(/BEGIN:VEVENT\r?\n([\s\S]*?)\r?\nEND:VEVENT/g)].map((match) => match[1]);

  return blocks.map(parseEventBlock).filter(Boolean);
}

function parseEventBlock(block) {
  const properties = parseProperties(block);
  const uid = firstValue(properties, "UID");
  const summary = firstValue(properties, "SUMMARY") || "Ohne Titel";
  const description = firstValue(properties, "DESCRIPTION");
  const location = firstValue(properties, "LOCATION");
  const status = firstValue(properties, "STATUS");
  const transparency = firstValue(properties, "TRANSP");
  const dtStart = firstProperty(properties, "DTSTART");
  const dtEnd = firstProperty(properties, "DTEND");
  const rrule = firstValue(properties, "RRULE");

  if (!dtStart) {
    return null;
  }

  const event = {
    summary,
    extendedProperties: uid ? { private: { icsUid: uid } } : undefined
  };

  if (description) {
    event.description = description;
  }

  if (location) {
    event.location = location;
  }

  if (status) {
    event.status = status.toLowerCase() === "cancelled" ? "cancelled" : "confirmed";
  }

  if (transparency) {
    event.transparency = transparency.toUpperCase() === "TRANSPARENT" ? "transparent" : "opaque";
  }

  event.start = convertIcsDate(dtStart);
  event.end = dtEnd ? convertIcsDate(dtEnd) : defaultEnd(event.start);

  if (rrule) {
    event.recurrence = [`RRULE:${rrule}`];
  }

  return removeUndefined(event);
}

function parseProperties(block) {
  const properties = new Map();

  for (const line of block.split(/\r?\n/)) {
    const separatorIndex = line.indexOf(":");
    if (separatorIndex === -1) {
      continue;
    }

    const left = line.slice(0, separatorIndex);
    const value = unescapeIcsText(line.slice(separatorIndex + 1));
    const [rawName, ...parameterParts] = left.split(";");
    const name = rawName.toUpperCase();
    const parameters = parseParameters(parameterParts);
    const list = properties.get(name) || [];
    list.push({ value, parameters });
    properties.set(name, list);
  }

  return properties;
}

function parseParameters(parts) {
  const parameters = {};

  for (const part of parts) {
    const [rawKey, ...rawValueParts] = part.split("=");
    if (!rawKey || !rawValueParts.length) {
      continue;
    }

    parameters[rawKey.toUpperCase()] = rawValueParts.join("=").replace(/^"|"$/g, "");
  }

  return parameters;
}

function convertIcsDate(property) {
  const value = property.value;
  const valueType = property.parameters.VALUE?.toUpperCase();
  const timeZone = property.parameters.TZID;

  if (valueType === "DATE" || /^\d{8}$/.test(value)) {
    return { date: `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}` };
  }

  const isoDateTime = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}T${value.slice(9, 11)}:${value.slice(11, 13)}:${value.slice(13, 15) || "00"}`;

  if (value.endsWith("Z")) {
    return { dateTime: `${isoDateTime}Z` };
  }

  return { dateTime: isoDateTime, timeZone: timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone };
}

function defaultEnd(start) {
  if (start.date) {
    return { date: addDays(start.date, 1) };
  }

  const end = new Date(start.dateTime);
  end.setHours(end.getHours() + 1);
  return removeUndefined({ dateTime: end.toISOString(), timeZone: start.timeZone });
}

async function insertEvent(calendarId, event, token) {
  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
  return googleApi(url, token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(event)
  });
}

function getFirstEventDate(events) {
  const dates = events.map(getEventStartDate).filter(Boolean).sort();
  return dates[0] || null;
}

function getEventStartDate(event) {
  if (event.start.date) {
    return event.start.date;
  }

  if (!event.start.dateTime) {
    return null;
  }

  return event.start.dateTime.slice(0, 10);
}

function openCalendarAtDate(dateString) {
  if (!dateString) {
    return;
  }

  const [year, month, day] = dateString.split("-");
  chrome.tabs.create({ url: `https://calendar.google.com/calendar/u/0/r/day/${year}/${month}/${day}` });
}

async function getAuthToken() {
  const cached = await chrome.storage.local.get("googleAccessToken");
  const tokenInfo = cached.googleAccessToken;

  if (tokenInfo?.accessToken && tokenInfo.expiresAt > Date.now() + 60000) {
    return tokenInfo.accessToken;
  }

  const redirectUri = chrome.identity.getRedirectURL();
  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", oauthClientId);
  authUrl.searchParams.set("response_type", "token");
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("scope", oauthScopes.join(" "));
  authUrl.searchParams.set("prompt", "consent");

  const redirectUrl = await launchAuthFlow(authUrl.toString());
  const fragment = new URL(redirectUrl).hash.slice(1);
  const params = new URLSearchParams(fragment);
  const accessToken = params.get("access_token");
  const expiresIn = Number(params.get("expires_in") || "3600");
  const error = params.get("error");

  if (error) {
    throw new Error(`Google OAuth Fehler: ${error}`);
  }

  if (!accessToken) {
    throw new Error("Google OAuth hat keinen Access Token zuruckgegeben.");
  }

  await chrome.storage.local.set({
    googleAccessToken: {
      accessToken,
      expiresAt: Date.now() + expiresIn * 1000
    }
  });

  return accessToken;
}

function launchAuthFlow(url) {
  return new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow({ url, interactive: true }, (redirectUrl) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }

      if (!redirectUrl) {
        reject(new Error("Google OAuth wurde ohne Redirect beendet."));
        return;
      }

      resolve(redirectUrl);
    });
  });
}

async function googleApi(url, token, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    }
  });

  if (response.status === 401) {
    await chrome.storage.local.remove("googleAccessToken");
  }

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Google API Fehler ${response.status}: ${errorText}`);
  }

  return response.json();
}

function firstProperty(properties, name) {
  return properties.get(name)?.[0] || null;
}

function firstValue(properties, name) {
  return firstProperty(properties, name)?.value || "";
}

function unescapeIcsText(value) {
  return value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

function addDays(dateString, days) {
  const date = new Date(`${dateString}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function removeUndefined(value) {
  return Object.fromEntries(Object.entries(value).filter(([, entryValue]) => entryValue !== undefined));
}

function isSupportedFile(file) {
  return /\.(ics|vcs)$/i.test(file.name);
}

function setBusy(isBusy) {
  chooseButton.disabled = isBusy;
  calendarSelect.disabled = isBusy;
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

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
