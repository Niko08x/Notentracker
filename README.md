# HTL Notentracker

Moderne, übersichtliche Web-App zur Verwaltung von Schulnoten, fachspezifischen Gewichtungen und Terminen für eine österreichische HTL (vorkonfiguriert mit allen 16 Fächern).

## Features

- **16 vorkonfigurierte HTL-Fächer** mit exakten Gewichtungsregeln (POS, Robotik, SYP, AM, NSCS, E, D, BWM, WMC, DBI, DSAI, GGP, NW2, RK, BSP, GD).
- **Anteilige Hochrechnung:** Fehlen in einer Kategorie noch Einträge, werden vorhandene Kategorien automatisch auf 100 % hochgerechnet (inkl. Hinweis *„Projektnote ausständig“* bei SYP).
- **Sonderfälle abgedeckt:**
  - **NSCS:** 100 % Protokolle mit Prozentwerten (0–100 %) und anpassbaren Noten-Schwellenwerten.
  - **GGP & NW2 (Kombi-Fächer):** Getrennte Teilschnitte (Geographie/Geschichte bzw. Physik/Chemie) sowie gemeinsame Jahresnote.
  - **Deutsch:** Optionale Einzelgewichtung (z. B. Tests doppelt gegenüber Mitarbeit).
  - **RK & BSP:** Standardmäßig auf Note 1 fixiert, manuell überschreibbar.
  - **GD (Freifach):** Direkte Wunschnote / Selbstwahl (1–5).
- **Chart.js Verlaufsdiagramme:** Zeitlicher Notenverlauf (1 oben bis 5 unten bzw. 0–100 % bei NSCS) inklusive laufendem Durchschnitt.
- **Termine & Sonstiges:** Agenda & Monatskalender für PLFs, SAs, Tests, Protokoll-Abgaben, Referate und To-Dos mit Abhak-Funktion.
- **Lokale Datenspeicherung:** Automatisches Speichern im `localStorage`, JSON-Export & -Import (Backup) sowie Reset auf Standardwerte.
- **Dark Mode** als Standard mit optionalem **Light Mode**, vollständig responsiv.

## Lokal starten

Die App benötigt keinen Build-Schritt und läuft direkt im Browser:

1. `index.html` direkt im Browser öffnen (funktioniert auch über `file://`), **oder**
2. einen beliebigen lokalen Webserver im Projektordner starten, z. B.:
   ```bash
   python3 -m http.server 8080
   ```

## Projektstruktur

- `index.html` — Semantische HTML5-Struktur & Chart.js CDN
- `css/styles.css` — Dark/Light Design System & responsives Layout
- `js/defaults.js` — 16 vorkonfigurierte HTL-Fächer & Regeln
- `js/calculator.js` — Gewichtungs-, Prozent-, Kombi- & Gesamtschnitt-Engine
- `js/storage.js` — `localStorage`-Persistenz, JSON-Export/Import & Reset
- `js/charts.js` — Chart.js Liniendiagramme mit Theme-Synchronisation
- `js/app.js` — UI-Controller (Dashboard, Fach-Detail, Termine/Kalender, Modals)
