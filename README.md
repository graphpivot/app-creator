# HTML Application Factory (HAF) v0.5.0 – Node.js / TypeScript / Dokploy

Lokale Single-HTML-Entwicklungs- und Testplattform mit KI-Agenten. Ergebnis eines Projektes ist eine einzelne `application.html`; Testpläne, Nachweise, Versionen und Regelwerk bleiben separat. Die Node.js-Version ersetzt den Python-Prototyp. Keine Python-Laufzeit erforderlich.

## GitHub / Dokploy (Serverbetrieb)

Für einen einfachen GitHub-Deploy nutze [DOKPLOY.md](DOKPLOY.md), `compose.dokploy.yaml` und `.env.dokploy.example`. Diese Variante erfordert HTTPS und einen starken Passwortschutz; nur `app:8765` wird über Dokploy geroutet, `runner` bleibt netzlos. Die lokale Compose-Datei bleibt separat erhalten.

## 1. Schnellstart mit Docker Compose (lokal)

Voraussetzung: Docker Engine/Desktop mit Compose v2, Internetzugang beim Image-Build, Linux-Container und genügend Arbeitsspeicher (mindestens 4 GB für Docker empfohlen). Images und npm-Paket werden beim ersten Build bezogen.

1. ZIP entpacken und im entpackten Projektordner ein Terminal öffnen.
2. Konfiguration erstellen:

   ```sh
   cp .env.example .env
   ```

   Windows PowerShell: `Copy-Item .env.example .env`

3. `.env` bearbeiten. Für die mitgelieferte Demo können die KI-Werte leer bleiben. Für eine OpenAI-kompatible eigene KI-API beispielsweise:

   ```dotenv
   HAF_AI_URL=https://deine-ki-api.example/v1
   HAF_AI_MODEL=dein-modell
   HAF_AI_KEY=dein-api-schluessel
   ```

   Keine echten Schlüssel in Git oder im HTML speichern. Bei privaten internen HTTP-Endpunkten muss `HAF_ALLOW_HTTP_AI=true` explizit gesetzt werden; kein HTTP im öffentlichen Netz. Der API-Endpunkt muss aus dem App-Container erreichbar sein. `localhost` im Container ist nicht der Docker-Host. Unter Docker Desktop kann `host.docker.internal` genutzt werden; auf Linux muss die Host-Anbindung separat eingerichtet werden. Der Worker benötigt keinen KI-Zugang.

4. Start:

   ```sh
   docker compose up -d --build
   docker compose ps
   ```

5. Im Browser `http://127.0.0.1:8765` öffnen. Bei geändertem `HAF_PORT` den gewählten Host-Port verwenden.

   ```sh
   curl http://127.0.0.1:8765/api/health
   docker compose logs -f app runner
   ```

   `runner_ready: true` bedeutet: aktueller Heartbeat und erfolgreicher Chromium-Sandbox-Selbsttest. Es beweist noch nicht die volle Browser-Matrix; dafür die Demo testen. Bei blockierter Sandbox werden Aufträge ohne Ausführung als blockiert gespeichert. Bei fehlendem Runner greift das Zeitlimit.

### Betrieb, Update und Backup

```sh
docker compose stop             # pausieren
docker compose start            # wieder starten
docker compose down             # Container entfernen, Daten behalten
docker compose up -d --build    # neue Version bauen und starten
docker compose logs --tail=100 runner
```

**Nicht `docker compose down -v` verwenden**, wenn Projektdaten erhalten bleiben sollen. Das löscht die benannten Volumes. `haf_data` enthält Projekte, Konfigurationen, Regeln, Versionshistorie, Testberichte. `queue_in` und `queue_out` dienen nur dem Testaustausch. Für eine konsistente Sicherung die App und den Runner stoppen und das Volume `haf_haf_data` sichern, z. B. mit Docker Desktop oder einem Backup-Container. Vor Versionswechseln ein Backup erstellen. Die App initialisiert ihre Regeldateien nur, wenn sie im Datenvolume fehlen; bestehende Regeln bleiben erhalten. Die URL aus `.env` ist bei gesetztem Wert verbindlich, das Standardmodell aus `.env` wird initial übernommen; spätere Modellzuordnungen sind über die UI konfigurierbar.

### Zugriff über einen Server

Standardmäßig ist die Webanwendung nur auf der Loopback-Adresse veröffentlicht. Für einen entfernten Server z. B. SSH-Portforwarding verwenden: `ssh -L 8765:127.0.0.1:8765 benutzer@server`. Alternativ einen TLS-Reverse-Proxy mit Authentifizierung, Zugriffsbeschränkung und ausreichenden Request-Timeouts vorschalten. Für TLS-Reverse-Proxys die Dokploy-Compose-Variante verwenden: HTTPS und Domain werden ausschließlich am Proxy konfiguriert, der originale Host muss erhalten bleiben. Schreibzugriffe erfordern den exakt passenden HTTPS-Origin. Keine X-Forwarded-Header werden als Vertrauensquelle genutzt. Die optionale Host-Allowlist gilt nur im lokalen HTTP-Modus. **Nicht ungeschützt ins Internet stellen**: die App enthält optionalen Basic-Auth-Passwortschutz, aber keine Benutzerverwaltung. Für Serverbetrieb die Dokploy-Variante mit verpflichtendem Passwortschutz und TLS einsetzen. Ein `HAF_BIND_IP=0.0.0.0` öffnet den Port und ist ohne zusätzliche Zugriffssicherung nicht empfohlen.

## 2. Demo ohne KI testen

1. `+ Neues Projekt` → `Demo mit Testplan laden` wählen.
2. Im Testplan die fünf Tests prüfen und `Gespeicherten Testplan freigeben` drücken.
3. `Testcenter` → `Browser-Tests starten`. Standardmäßig Chromium, Firefox und WebKit (15 Testinstanzen).
4. Ergebnis und ggf. Fehlerdetails, Screenshots, JSON-Report und HTML-Report ansehen. Ein blockierter Browser ist kein Erfolg.
5. HTML herunterladen und lokal öffnen. Für eine geprüfte Freigabe im Workflow den Nachweis manuell kontrollieren und dokumentieren. Der Download ist auch für Entwürfe möglich, nicht automatisch eine Freigabe.

Die Demo enthält CSV-Import, Summen, Filter, Download und Fehlerbehandlung. Sie ist zugleich als `demo-application.html` und `demo-testplan.json` beigefügt.

## 3. Eigene Projekte und Agenten

- Neu entwickeln, lokale HTML-Datei hochladen oder eine einzelne HTML-Datei aus einem öffentlichen GitHub-Repository importieren (`owner/repo`, Ref, Dateipfad). Importierte `AGENTS.md` wird separat angezeigt und erst nach Prüfung aktiviert. Private Repositories, Push und Pull Requests sind nicht enthalten.
- `Rules & KI-API`: globale AGENTS.md, technische JSON-Policies, Rollenprompts, Modell pro Rolle. Die API nutzt serverseitig `POST <Basis-URL>/chat/completions`, Bearer-Key und `choices[0].message.content`. Für andere API-Protokolle die Funktion `ai()` in `src/server.ts` anpassen.
- Anforderungen eingeben, Testplan erzeugen und fachlich freigeben. Jede Anforderung braucht mindestens einen Test mit Assertion. Bestandsfunktionen, die unverändert bleiben sollen, als `baseline:true` markieren und vor Änderungen erfolgreich testen. Bei neuen Projekten entfällt die Baseline für die erste Entwicklung.
- Agenten entwickeln, testen und korrigieren (maximal fünf Reparaturen gemäß Policy). Fehlende Testnachweise stoppen die Schleife. Der Entwickler erhält den freigegebenen Plan, kann ihn aber nicht über seine Modellantwort verändern.
- Review und manuelle Freigabe, Versionen vergleichen/wiederherstellen und HTML exportieren. Regel- oder Testplanänderungen invalidieren alte Freigaben. Qualitätsnachweise enthalten SHA-256 des tatsächlich getesteten Artefakts.

### Agenten und Regeln

`requirements`, `developer`, `debugger`, `reviewer` sind konfigurierbare Rollen. Supervisor und Test-Runner sind deterministischer Node-Code. Die globale `config/AGENTS.md` betrifft die erzeugten Anwendungen; die `AGENTS.md` im Projektstamm schreibt Node.js/TypeScript und Docker Compose für die Factory selbst vor. `config/policies.json` definiert technische Grenzen sowie Design- und Bibliotheksvorgaben. Globale MUSS-Regeln haben Vorrang; Projektregeln sind ergänzend. Bibliotheks- und Designprüfung sind noch nicht vollständig technisch erzwungen, sondern Agenten-/manuelle Prüfungen. Eine semantische Konflikterkennung für Markdown-Regeln existiert noch nicht.

### Testplan-Format

```json
{
  "requirements": [{"id":"R1","description":"Summe korrekt"}],
  "tests": [{"id":"T1","name":"Summenanzeige","requirement":"R1","baseline":false,"steps":[{"action":"text","selector":"#total","expected":"42"}]}]
}
```

Aktionen: `click`, `fill`/`select` (`value`), `upload` (`filename`, `content` oder `base64`, optional `mime`), `text`, `contains`, `value`, `visible`, `count` (Ganzzahl), `number` (numerischer Sollwert, optional `tolerance`), `download_text`, `download_sha256`. Der Runner akzeptiert keinen frei generierten Testcode und führt die Schritte mit Playwright aus. Tests starten jeweils in frischem Browserkontext mit offline=true, `file://`, blockierten Zusatzressourcen, Konsolen-/JS-Fehlerprüfung und Screenshot-Nachweisen. Zahlen mit Tausendertrennzeichen als formatierte Text-Assertion prüfen. Browser-Download-Inhalte können direkt oder anhand einer unabhängigen SHA-256-Prüfsumme geprüft werden. Die Gesamtzeit pro Lauf ist begrenzt; für große Testpläne Browser-Matrix und `HAF_TEST_TIMEOUT_MS` berücksichtigen (Worker-Hardcap 600 s).

## 4. Architektur und Sicherheitsgrenzen

- `app`: Node.js 22 / TypeScript, native HTTP-API und HTML-Oberfläche; persistente JSON-/Dateiablage. Der serverseitige KI-Key wird nicht an den Browser oder den Runner ausgegeben.
- `runner`: Playwright 1.55.0 in einem separaten Container, Netzwerk deaktiviert, Eingangsvolume read-only, Ergebnisvolume schreibbar, kein Docker-Socket, keine KI-Credentials, nicht-root, read-only Root-FS, Ressourcen-/Zeitlimits. Der Node-Worker startet pro Auftrag einen neuen Browser-Prozess und prüft die Artefakt-Prüfsumme. Die App validiert die vollständige Test-/Browser-Matrix und akzeptiert keine unvollständigen oder ungültigen Nachweise.
- Beide Container werden über Dateiaufträge statt Docker-API gekoppelt. Das Studio rendert unbekanntes HTML nicht in seiner eigenen Origin; nur Screenshots aus dem Testlauf.
- Chromium-Sandbox ist verpflichtend; es gibt keinen unsandboxed Fallback und keine ENV-Option zum Abschalten. Compose lädt `security/seccomp-chromium.json`, eine projektspezifische Default-Deny-Allowlist für Linux x86_64/arm64. Der Runner verwendet Non-Root UID 10001, no-new-privileges, keine Linux-Capabilities und temporäre Home-/Arbeitsverzeichnisse je Auftrag. Der Selbsttest prüft vor der Auftragsannahme Chromium-intern Namespace, PID-Namespace und Seccomp-BPF; bei Fehlern meldet der Runner `blocked` und prüft nach 30 Sekunden erneut. Chromium wird bei jedem Chromium-Testlauf erneut geprüft. Details: [SECURITY.md](SECURITY.md). Containerisolation ist **keine ausreichende Sicherheitsgrenze für aktiv bösartigen Code**. Für nicht vertrauenswürdige oder mandantenübergreifende Repositories eine zusätzliche VM-/MicroVM-Isolation mit kurzlebigen Jobs und getrennten Ergebnissen einsetzen. Nur vertrauenswürdige Projekte verwenden. Quellcode und Testdaten werden an die konfigurierte KI übertragen; Datenschutz vorher prüfen. Statische Prüfungen sind heuristisch und kein Sicherheitsbeweis.

### Lokaler Entwicklungsmodus (nur vertrauenswürdiger Code)

Node.js >=22.16.0 auf Linux mit Non-Root-Benutzer und verfügbarer Chromium-Sandbox. `npm install` (Netz erforderlich), `npx playwright install` (unter Linux ggf. `npx playwright install --with-deps`). Dann zwei Terminals:

```sh
node --env-file=.env --experimental-strip-types src/server.ts
# zweites Terminal, ohne .env / ohne Schlüssel:
npm run runner
```

`npm run dev` startet den Server mit Watch-Modus; `.env` wird dabei nicht automatisch geladen. Lokal entfällt die Container-/Netzwerkisolation des Workers; daher nur vertrauenswürdige HTML-Dateien testen. Keine echten Freigaben aus einem unisolierten Testbetrieb ableiten. Das Backend nutzt Node.js-Bordmittel anstelle von Fastify, um es ohne npm-Download verifizieren zu können. SQLite, Monaco, esbuild, ESLint, Vitest und axe-core wurden noch nicht integriert; bestehende Funktionen wurden auf die neue Laufzeit portiert, kein vollständiger Ausbau der früheren Roadmap.

## 5. Tests und Status

```sh
npm test             # Node-Test-Runner, keine externen npm-Abhängigkeiten erforderlich
npm run typecheck    # nach npm install
```

Der lokale Smoke-Test nutzt einen simulierten KI-HTTP-Dienst und einen simulierten Queue-Runner. Er überprüft Validierung, Import, Regeln, Freigaben, Versionswechsel, Rollback, Korrektur, Qualitätsreport und fehlerhafte/fehlende Nachweise. Er beweist nicht, dass Playwright oder Docker laufen. In der Erstellungsumgebung war Docker nicht installiert und npm-DNS nicht verfügbar. Compose-YAML wurde geparst, kein echter Compose-Build gestartet. Die neuen Sandbox-Status- und Freigaberegressionstests nutzen keine echte Browserengine; der neue Docker-CI-Job startet die vollständige Demo-Matrix. TypeScript wurde für Server, Shared-Code, Worker und Tests mit lokalen Node-Typen geprüft, Browser-Module nur auf Syntax, da die Playwright-Typen fehlten. Die tatsächliche Browser-Matrix und die persönliche KI-API müssen nach Deployment geprüft werden. Paketversionen sind fixiert, ein npm-Lockfile konnte ohne Registry nicht erzeugt werden.

## 6. Migration vom Python-Prototyp

Bei einer bestehenden Installation vor dem Wechsel das alte `data/` vollständig sichern. Ab v0.2 verwendet HAF dieselbe projektbezogene Dateistruktur, aber kanonische JSON-Hashes und ein anderes Runner-Format; alte Freigaben und Nachweise dürfen nicht als aktuelle Nachweise übernommen werden. Automatische Migration wurde nicht implementiert oder getestet. Für eine sichere Übernahme bestehende HTML-Dateien und Testpläne in neue Projekte importieren, Projektregeln kopieren und erneut freigeben/testen. Die alte Installation nicht löschen, solange historische Versionen benötigt werden.

## 7. Dokploy-Domainverwaltung (seit v0.4)

Dokploy benötigt keine `HAF_PUBLIC_ORIGIN` oder `HAF_ALLOWED_HOSTS` mehr. `compose.dokploy.yaml` setzt intern `HAF_PROXY_MODE=traefik` und verlangt starke Basic-Auth-Zugangsdaten. Das Backend prüft den originalen Host syntaktisch und bildet daraus die erwartete HTTPS-Origin für POST und PUT. Fehlende, fremde, mehrdeutige und null-Origins werden abgewiesen; vorhandene Fetch-Metadata muss same-origin sein. Forwarded-Header werden ignoriert. Die Domain-Freigabe und TLS/HTTP-Redirect liegen bei Traefik; kein direkter Host-Port und kein Catch-all-Router. Kein Nachweis einer TLS-Verbindung allein durch den Backend-Check. Nur den vorgesehenen Proxy als öffentlichen Zugangsweg nutzen.

Lokaler HTTP-Modus bleibt mit Loopback-Publishing, optionaler lokaler Host-Allowlist und CLI-Kompatibilität erhalten. Die bestehende Dateiablage und das Volume-Schema bleiben unverändert. Bei Upgrade vom v0.3-Dokploy-Release beide alten Domainvariablen löschen, denselben Compose-Service behalten und nach Backup neu deployen. Die KI- und Auth-Daten bleiben in Dokploy. Echtes Docker-/Dokploy-Deployment und reale Browserprüfungen bleiben offen. Siehe TESTSTATUS.txt und DOKPLOY.md.

## 8. Upgrade v0.4 → v0.5

Bestehenden Compose-Service und Volumes beibehalten; Projekte und Historie vorab sichern, laufende Jobs abschließen. Alle neuen Dateien einschließlich `security/` in GitHub übernehmen und neu deployen. `HAF_CHROMIUM_SANDBOX` aus der ENV entfernen (wird nicht mehr verwendet). Keine zusätzliche Domain-/ENV-Konfiguration. Historische Berichte und Freigabevermerke bleiben erhalten; aktuelle Freigaben brauchen einen neuen Testlauf mit `sandbox_verified: true`. Testplan und Regeln bleiben unverändert. Die Anwendung zeigt den Sandbox-Status in der Kopfzeile.

Wenn die Host-Konfiguration die Chromium-Sandbox nicht zulässt, bleibt der Runner blockiert und ungesund. Keine Sandbox-Abschaltung, kein `privileged`, kein `seccomp=unconfined`. Hinweise unter [SECURITY.md](SECURITY.md).
