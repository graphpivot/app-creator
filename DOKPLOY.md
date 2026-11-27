# GitHub → Dokploy: HAF v0.5

## 1. Repository vorbereiten

Alle Inhalte dieses Ordners (einschließlich `.github`, `.gitignore`, `.env.example` und `.env.dokploy.example`) in ein GitHub-Repository im Hauptverzeichnis legen. Ein privates Repository ist möglich. Keine ausgefüllte `.env` und keine Zugangsdaten committen. Bei bestehendem GitHub-Projekt zuerst einen Backup-Branch anlegen und die Änderungen in einem separaten Commit einspielen.

Beispiel für ein neues, leeres Repository:

```sh
git init -b main
git add .
git commit -m "HAF v0.5 Dokploy deployment"
git remote add origin https://github.com/OWNER/REPOSITORY.git
git push -u origin main
```

Die URL durch die eigene Repository-URL ersetzen. Die GitHub-Verbindung wird in Dokploy unter Git Sources/GitHub eingerichtet; Zugriff auf das Repository erlauben.

## 2. Compose-Service in Dokploy anlegen

| Einstellung | Wert |
|---|---|
| Service-Typ | Docker Compose, **nicht Docker Stack** |
| Source / Provider | GitHub |
| Repository | eigenes HAF-Repository |
| Branch | main (oder der eigene Deployment-Branch) |
| Compose Path | `./compose.dokploy.yaml` |
| Isolated Deployments | **aus** (verhindert automatische Netzwerke am netzlosen Runner) |
| Auto Deploy | zunächst aus; nach erfolgreicher Erstprüfung optional an |

Keine zusätzliche Anwendung und keine externe Datenbank notwendig. Der Compose-Build baut beide Images aus dem gemeinsamen Dockerfile. Empfohlen für diesen Prototyp: Linux-Server mit mindestens 4 GB RAM für Docker/HAF plus ausreichendem Speicher für Dokploy und Builds; bei größeren Testplänen mehr Ressourcen vorsehen.

## 3. Environment

In der Dokploy-Umgebungsvariablenmaske den Inhalt von `.env.dokploy.example` übernehmen und mindestens das Passwort setzen. Dokploy schreibt diese Werte für die Compose-Interpolation in eine `.env`. Die Compose-Datei reicht ausschließlich die benötigten Variablen explizit an den jeweiligen Container weiter.

```dotenv
HAF_AUTH_USER=admin
HAF_AUTH_PASSWORD=
HAF_AI_URL=
HAF_AI_MODEL=
HAF_AI_KEY=
HAF_ALLOW_HTTP_AI=false
HAF_TEST_TIMEOUT_MS=300000
HAF_CHROMIUM_SANDBOX=false
```

Passwort erzeugen: `openssl rand -hex 32`. Den erzeugten Wert in `HAF_AUTH_PASSWORD` eintragen; mindestens 24 Zeichen. Nicht den leeren Beispielwert verwenden. Ohne gültiges Passwort startet die Dokploy-Konfiguration nicht. Keine Domainvariable erforderlich. `HAF_PROXY_MODE=traefik` wird intern durch Compose gesetzt; nicht in der ENV-Maske konfigurieren. Die KI-Werte können für den Demotest leer bleiben. Für echte Agentenarbeit die OpenAI-kompatible Basis-URL (ohne `/chat/completions`), Modell und Key setzen. Der Endpunkt muss aus `app` erreichbar sein; `localhost` bezeichnet dort den Container selbst. Verwende bevorzugt HTTPS und einen fest konfigurierten Endpunkt. Die `.env` wird nicht an `runner` weitergereicht.

## 4. Domain, TLS und Deployment

1. DNS-Eintrag (A, gegebenenfalls AAAA) für die eigene Subdomain auf den Dokploy-Server setzen.
2. In Dokploy **Domains → Add Domain**: Host `haf.example.com` (eigene Domain), Service `app`, Container-Port `8765`, Pfad `/`, HTTPS aktivieren, z. B. Let's Encrypt. HTTP auf HTTPS umleiten; Zugangsdaten niemals über HTTP eingeben. Die App erwartet TLS-Terminierung durch Traefik. Originalen Host-Header erhalten (`passHostHeader=true`, Traefik-Standard), keinen Catch-all-Router verwenden. Die Anwendung nutzt die HTTPS-Origin aus dem originalen Host für schreibende Anfragen; X-Forwarded-Host, X-Forwarded-Proto und Forwarded werden ignoriert. Der Backend-Check ersetzt keine TLS-Terminierung oder Proxy-Zugriffskontrolle.
3. **Preview Compose** kontrollieren: nur `app` bekommt Traefik-Routing/Netzwerk; `runner` muss `network_mode: none`, Non-Root und `seccomp=./security/seccomp-chromium.json` behalten und darf keinen `networks`-Eintrag, keine Traefik-Route und keine KI- oder Auth-Secrets haben. Falls Dokploy die Konfiguration anders umschreibt, nicht deployen, bis die Runner-Isolation erhalten ist. Insbesondere Isolated Deployments deaktivieren; dieses Dokploy-Feature kann Netzwerke an alle Services hängen. Kein Host-Port wird veröffentlicht.
4. Deploy auslösen (bei nachträglicher Domainänderung erneut deployen). Logs von `app` und `runner` prüfen.
5. HTTPS-Domain öffnen. Der Browser fragt per HTTP Basic Authentication nach Benutzername und Passwort. Die Anmeldung schützt UI, APIs, Projektdaten und Downloads; `/api/health` bleibt für Healthchecks ohne Login erreichbar und liefert ausschließlich Statusinformationen. Es gibt keine separate Loginseite und keine Mehrbenutzer-/Rollenverwaltung.

Basic Auth ist für eine private Einzelbenutzer-Instanz vorgesehen. Zugriff zusätzlich per VPN oder IP-Allowlist begrenzen; kein öffentliches Multi-Tenant-System. Die Anwendung implementiert keine eigene Rate-Limit-Sperre gegen Anmeldeversuche. TLS und Zugriffsbegrenzung müssen außerhalb der App sichergestellt werden. Die Proxy-Verbindung benötigt ausreichend lange Request-Timeouts: mehrere KI-Aufrufe und Browser-Testläufe laufen in dieser Version synchron und können mehrere Minuten dauern. Proxy-Timeouts entsprechend konfigurieren; ein Verbindungsabbruch beendet nicht zwangsläufig den serverseitigen Lauf. Kein paralleler zweiter App-/Runner-Replica-Betrieb auf derselben Queue.

## 5. Erstprüfung

- `https://haf.example.com/api/health` aufrufen: `ok:true`, `version:"0.5.0"`, `runner_ready:true` und `runner_state:"ready"` nach bestandenem Chromium-Sandbox-Selbsttest. Die vollständige Browser-Matrix muss separat erfolgreich laufen.
- Ohne Login auf `/api/config` zugreifen: HTTP 401. Mit Login muss die Oberfläche laden.
- In Dokploy bzw. auf dem Server das resultierende Runner-Netzwerk prüfen (`docker inspect --format '{{.HostConfig.NetworkMode}}' <runner-container>` muss `none` liefern).
- Demo mit Testplan laden, freigeben und Browser-Tests starten. Alle drei Browser müssen echte Nachweise erzeugen. Fehlende/Blockierte Nachweise nicht als Erfolg werten.
- Eigene KI-API anschließend mit einem kleinen Entwicklungsauftrag prüfen.

## 6. Updates und Daten

**Upgrade von v0.3:** Im bisherigen Dokploy-Compose-Service denselben Repository-Pfad und dieselben Volumes behalten. Vorher Daten sichern und laufende Jobs abschließen. Die neuen Dateien committen, in Dokploy Environment `HAF_PUBLIC_ORIGIN` und `HAF_ALLOWED_HOSTS` entfernen und neu deployen. Keine Änderung der Domain oder KI-Zugangsdaten erforderlich. Bei einer späteren Domainänderung genügt die Änderung in Dokploy und DNS mit ggf. erneutem Deploy; keine zweite Domain-Konfiguration in HAF.

Schreibende externe API-Clients müssen unter der HTTPS-Domain einen passenden `Origin`-Header mitsenden, z. B. `Origin: https://haf.example.com`. Browser setzen den Header automatisch; fremde/fehlende Origins werden mit HTTP 403 abgelehnt. Die Anmeldung ist weiterhin erforderlich.

Dokploy kann bei Push auf den konfigurierten Branch automatisch neu deployen (Auto Deploy nach der Erstprüfung aktivieren und ggf. Webhook nach Dokploy-Vorgabe einrichten). `.github/workflows/ci.yml` führt Node-Tests, Frontend-Syntaxprüfung und Compose-Konfigurationsprüfung und einen realen Docker-Browser-Integrationstest aus. CI und Dokploy Auto Deploy laufen unabhängig; für kontrollierte Updates erst nach erfolgreicher CI manuell deployen oder einen geschützten Deployment-Branch einsetzen. Keine automatischen Deployments während laufender Entwicklungsvorgänge einplanen.

Projekte, Regeln, Testberichte und Versionshistorie liegen in `haf_data`, nicht in der ausgecheckten Repository-Kopie. `queue_in` und `queue_out` sind separate Volumes. Der Dokploy-Projektname bestimmt die tatsächlichen Volume-Namen; denselben Compose-Service für Updates behalten. Nicht die Volumes löschen. Vor Updates `haf_data` konsistent sichern (App und Runner stoppen). Ein bestehendes lokales v0.2-Volume wird nicht automatisch in Dokploy übernommen; bei Bedarf Inhalt nach Backup in das neue Datenvolume übertragen, UID/GID 10001 erhalten, keine alten Queue-Aufträge kopieren. Alte Regeln im Volume haben Vorrang vor neuen Defaults im Repository.

### Upgrade von v0.4

Nach Backup und Abschluss aller Testaufträge alle Projektdateien einschließlich `security/seccomp-chromium.json` ins Repository übernehmen. `HAF_CHROMIUM_SANDBOX` aus Dokploy Environment entfernen; keine neue Variable notwendig. Bestehenden Compose-Service neu deployen. Die relative Profil-Datei muss im Compose-Projektverzeichnis verfügbar sein. Falls Dokploy die Datei nicht findet oder das Profil verändert, nicht auf unconfined ausweichen. Logs kontrollieren und auf `runner_state: ready` warten. Danach die Demo testen und aktuelle Projektversionen erneut prüfen; frühere Freigaben bleiben historische Nachweise, sind aber nicht als neue Sandbox-geprüfte Freigaben gültig.

Bei blockiertem Runner siehe [SECURITY.md](SECURITY.md). Hostseitige Einschränkungen für User Namespaces/AppArmor können eine gezielte Administrator-Anpassung erfordern; das lässt sich nicht pauschal über Dokploy lösen.

## 7. Grenzen und Quellen

Die lokale Version bleibt über `compose.yaml` nutzbar. Docker/Dokploy, die realen Browserläufe und deine KI-API sind in der Erstellungsumgebung nicht end-to-end geprüft. Chromium-Sandbox ist zwingend aktiviert; der Runner bleibt bei einem fehlgeschlagenen Selbsttest blockiert. Nur vertrauenswürdigen Code verarbeiten und zusätzliche VM-/MicroVM-Isolation für untrusted Code vorsehen. Die Runner-Container-Isolation allein reicht dafür nicht aus. Der neue Authentifizierungsschutz ersetzt keine vollständige Produktionshärtung.

Offizielle Dokumentation:
- https://docs.dokploy.com/docs/core/github
- https://docs.dokploy.com/docs/core/docker-compose
- https://docs.dokploy.com/docs/core/docker-compose/domains
- https://docs.dokploy.com/docs/core/docker-compose/utilities
- https://docs.dokploy.com/docs/core/auto-deploy
- https://doc.traefik.io/traefik/routing/services/
