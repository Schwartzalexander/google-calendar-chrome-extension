# Google Calendar ICS Import Helper

Chrome Extension zum direkten Import von ICS- und VCS-Dateien per Google Calendar API.

## Installation

1. Chrome offnen und `chrome://extensions` aufrufen.
2. `Entwicklermodus` aktivieren.
3. `Entpackte Erweiterung laden` klicken.
4. Diesen Ordner auswahlen.

## Google OAuth Setup

Diese Extension-ID ist durch den festen Manifest-Key stabil:

`lmnbajijajlpkjhmhgohlpocfnmokdak`

Google Cloud Console:

1. `APIs & Services` > `OAuth consent screen` konfigurieren.
2. `APIs & Services` > `Credentials` > `Create credentials` > `OAuth client ID`.
3. Application type: `Chrome Extension`.
4. Extension ID: `lmnbajijajlpkjhmhgohlpocfnmokdak`.
5. Die erzeugte Client ID in `manifest.json` bei `oauth2.client_id` eintragen.

Der private Extension-Key liegt in `extension-key.pem`. Diese Datei nicht veroffentlichen oder teilen. Der offentliche Anteil steht als `key` in `manifest.json` und sorgt fur die stabile Extension-ID.

## Nutzung

1. Extension-Icon anklicken.
2. Beim ersten Start Google OAuth erlauben.
3. Zielkalender auswahlen.
4. ICS- oder VCS-Datei per Drag and Drop ablegen oder `Datei offnen` klicken.
5. Die Extension importiert die Termine direkt per Google Calendar API.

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
