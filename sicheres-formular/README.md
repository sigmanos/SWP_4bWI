# Sicheres Formular – Lern- und Entwicklungsprojekt

## Voraussetzungen
- Node.js 20 oder neuer
- npm

## Installation
```bash
npm install
```

## Entwicklung starten
```bash
npm run dev
```
Dann `http://localhost:3000` öffnen.

## Für Produktion
Vor dem Start:
- HTTPS über einen korrekt konfigurierten Reverse Proxy aktivieren.
- `NODE_ENV=production` setzen.
- Ein starkes, zufälliges `SESSION_SECRET` (mindestens 32 Zeichen) als Umgebungsvariable setzen.
- `npm run build` und danach `npm start` ausführen.
- Upload-Verzeichnis außerhalb des Webroots belassen und Berechtigungen einschränken.
- Regelmäßige Updates, Backups, Monitoring und Malware-Scanning für Uploads einrichten.
- Reverse Proxy so konfigurieren, dass `trust proxy` nur bei tatsächlich vertrauenswürdigem Proxy aktiv ist.

Beispiel PowerShell:
```powershell
$env:NODE_ENV="production"
$env:SESSION_SECRET="HIER_EINEN_LANGEN_ZUFAELLIGEN_GEHEIMEN_WERT_EINTRAGEN"
npm run build
npm start
```

## Wichtige Grenzen
- Dies ist ein sicheres Ausgangsgerüst, keine Garantie gegen alle Angriffe.
- Der Beispielserver prüft Datei-Signaturen (PDF/PNG/JPEG), aber führt keinen Virenscan und keine vollständige Parser-/Content-Disarm-Prüfung durch.
- Uploads werden mit zufälligen Namen in `private_uploads` gespeichert und nicht öffentlich ausgeliefert.
- Passwörter werden mit Argon2id gehasht. Dieses Beispiel bietet aber keinen Login-/Kontenworkflow.
- Es werden keine Admin- oder Download-Endpunkte bereitgestellt.
- Vor produktivem Einsatz sind ein unabhängiger Sicherheitstest, Dependency-Audit (`npm audit`) und ein Review der Hosting-Konfiguration erforderlich.
- Das Formular speichert Beispieldaten einschließlich Passwort-Hash. Sammle nur Daten, die du wirklich benötigst, und beachte Datenschutzrecht.
- CSRF-Schutz basiert auf einem sitzungsgebundenen Token; SameSite-Cookie ist eine zusätzliche Schutzschicht.
- Security-Header werden mit Helmet gesetzt. Passe CSP bei Änderungen an und teste sie.

## 22 Input-Typen
Die Seite zeigt alle 22 Typen aus der Aufgabenstellung. `submit` ist der normale Absende-Button; `image` ist ebenfalls ein grafischer Submit-Button.
