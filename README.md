# Google Calendar ICS Import Helper

Chrome/Vivaldi Extension zum direkten Import von ICS- und VCS-Dateien per Google Calendar API.

## Installation

1. Chrome `chrome://extensions` oder Vivaldi `vivaldi://extensions` offnen.
2. `Entwicklermodus` aktivieren.
3. `Entpackte Erweiterung laden` klicken.
4. Diesen Ordner auswahlen.

## Google OAuth Setup

Diese Extension-ID ist durch den festen Manifest-Key stabil:

`lmnbajijajlpkjhmhgohlpocfnmokdak`

Google Cloud Console:

1. [Google Calendar API aktivieren](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com).
2. [OAuth Consent Screen konfigurieren](https://console.cloud.google.com/apis/credentials/consent).
3. [Credentials offnen](https://console.cloud.google.com/apis/credentials).
4. [OAuth Client ID erstellen](https://console.cloud.google.com/apis/credentials/oauthclient).
5. Application type: `Web application`.
6. Authorized redirect URI: `https://lmnbajijajlpkjhmhgohlpocfnmokdak.chromiumapp.org/`.
7. Die erzeugte Client ID in `popup.js` bei `oauthClientId` eintragen.

Der private Extension-Key liegt in `extension-key.pem`. Diese Datei nicht veroffentlichen oder teilen. Der offentliche Anteil steht als `key` in `manifest.json` und sorgt fur die stabile Extension-ID.

Kein Client Secret in der Extension speichern. Browser-Extensions sind offentliche Clients; die Extension verwendet `chrome.identity.launchWebAuthFlow` mit Access Token Redirect.

## Nutzung

1. Extension-Icon anklicken.
2. Beim ersten Start Google OAuth erlauben.
3. Zielkalender auswahlen.
4. Optional `Vor dem Import Vorschau anzeigen` aktivieren oder deaktivieren. Die Auswahl wird gespeichert.
5. ICS- oder VCS-Datei per Drag and Drop ablegen oder `Datei offnen` klicken.
6. Wenn die Vorschau aktiv ist, Termine prufen und `Termine importieren` klicken.
7. Die Extension importiert die Termine direkt per Google Calendar API und offnet danach Google Calendar am Datum des ersten importierten Termins.

## Zeitzone über die Menüleiste wechseln

Die Erweiterung fügt links in der oberen Google-Calendar-Menüleiste einen Textbutton
ein, z. B. `Zeitzone: Reise`. Er zeigt den Namen der aktuellen primären Zeitzone an.

- Der Tooltip zeigt das Wechselziel, z. B. `Wechseln zu Zeitzone Zuhause`.
- Ein Klick öffnet die Google-Calendar-Einstellungen im selben Tab, tauscht die beiden Zeitzonen und kehrt zur bisherigen Kalenderansicht zurück.
- Die Namen werden aus der Zeitleiste gelesen. Dafür zunächst die Tages- oder Wochenansicht mit zwei angezeigten Zeitzonen öffnen. Ohne zwei erkannte Zeitzonen ist der Button deaktiviert.
- Das aktuell verwendete Google-Konto sowie Datum und Ansicht bleiben durch die Rückkehr zur ursprünglichen URL erhalten.
- Falls der Wechsel nicht bestätigt werden kann, bleibt die Einstellungsseite mit einer Fehlermeldung geöffnet.

Nach einem Update die Erweiterung unter `chrome://extensions` bzw. `vivaldi://extensions`
neu laden und bereits geöffnete Kalender-Tabs ebenfalls neu laden.

## Unterstutzte ICS-Felder

Die erste API-Version importiert einfache `VEVENT`-Eintrage mit:

- `SUMMARY`
- `DESCRIPTION`
- `LOCATION`
- `DTSTART`
- `DTEND`
- `UID`
- `RRULE`
- `STATUS`
- `TRANSP`
- `TZID`

Nicht umgesetzt sind aktuell Deduplizierung, `EXDATE`, `RECURRENCE-ID`, `ATTENDEE`, `VALARM`, Anhange und CSV-Import.
