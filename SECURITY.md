# Runner-Sicherheit (HAF v0.5)

## Betrieb

Beide Compose-Dateien aktivieren Chromium-Sandbox zwingend und laden die Datei `security/seccomp-chromium.json`. Kein zusätzlicher ENV-Schalter. Die Datei ist eine eigene Default-Deny-Syscall-Allowlist für Linux x86_64/arm64, orientiert an der offiziellen Playwright-Empfehlung für `clone`, `setns`, `unshare` und üblichen Runtime-Syscalls. Sie ist keine unveränderte Kopie des Upstream-Profils. `clone3` wird mit ENOSYS abgewiesen, damit unterstützende Runtimes auf `clone` zurückfallen können. Mount, BPF, ptrace, Kernelmodule und io_uring gehören nicht zur Allowlist. Das Profil wurde statisch geprüft, aber noch nicht in Docker auf einem realen Host erprobt. Docker/libseccomp muss die Syscall-Namen unterstützen.

Der Runner läuft als UID/GID 10001, `network_mode: none`, `cap_drop: ALL`, `no-new-privileges`, read-only Root-FS, begrenztem RAM/CPU/PIDs und temporären Verzeichnissen. Kein Docker-Socket, keine KI- oder Auth-Zugangsdaten. Queue-In ist nur lesbar, Queue-Out schreibbar. Pro Job wird eine Kopie der HTML-Datei in ein eigenes temporäres Verzeichnis gelegt; HOME/TMPDIR und Browserprofile werden nach dem Job gelöscht. Das sind keine separaten Sicherheitsgrenzen zwischen Mandanten.

## Selbsttest und Diagnose

Beim Start führt der Worker ein separates Probe-Programm aus, das vollständiges Chromium im neuen Headless-Modus mit `chromiumSandbox: true` startet. Die interne `chrome://sandbox/`-Seite muss Namespace-, PID-Namespace- und Seccomp-BPF-Sandbox bestätigen. Zusätzlich wird eine lokale Testseite gerendert. Unbekannte Statusformate, fehlende Browser oder Startup-Fehler gelten als blockiert. Chromium wird bei jedem Chromium-Testlauf erneut geprüft. Firefox und WebKit nutzen ihre eigenen Browser-Sicherheitsmechanismen; diese werden nicht durch den Chromium-Test verifiziert.

- `starting`: Selbsttest läuft; keine Testaufträge werden ausgeführt.
- `ready`: Selbsttest bestanden, aktueller Heartbeat; nicht gleichbedeutend mit erfolgreicher Browser-Matrix.
- `blocked`: Fehler; Aufträge werden als blockiert zurückgegeben, Probe wird nach 30 Sekunden erneut versucht.
- `offline`: fehlender/ungültiger/veralteter Heartbeat; App bleibt bedienbar, Testnachweise fehlen.

Header und `/api/health` zeigen den Zustand. Runner-Healthcheck prüft denselben Status. Ein alter Heartbeat ohne Sandbox-Nachweis zählt nicht mehr. Ein fehlender Sandbox-Nachweis im Testreport blockiert das Quality Gate und die Freigabe.

Bei einem blockierten Runner:

```sh
docker compose logs --tail=100 runner
docker compose ps
# auf dem Host: Docker/Kernel- und Namespace-Konfiguration prüfen
sysctl user.max_user_namespaces
# wenn vorhanden:
sysctl kernel.unprivileged_userns_clone
sysctl kernel.apparmor_restrict_unprivileged_userns
```

Für Dokploy die Logs dort öffnen oder den korrekten Compose-Projektnamen verwenden. Prüfe auf dem Host Kernel, libseccomp, Docker/runc und AppArmor-Richtlinien. Manche Hosts (insbesondere Ubuntu 24.04 oder verschachtelte LXC-Umgebungen) beschränken unprivilegierte User Namespaces. Falls erforderlich, durch den Administrator gezielt eine geeignete Host-Sicherheitskonfiguration bzw. eine dedizierte VM bereitstellen; keine globalen Sicherheitsmechanismen pauschal deaktivieren. Keine automatische Absenkung des Schutzes, kein `privileged`, kein `SYS_ADMIN`, kein `seccomp=unconfined`.

## Nachweis und Grenzen

Der GitHub-Workflow enthält einen echten Docker-Build/Browser-Smoke-Test (`scripts/docker-smoke.mjs`). Dieser muss auf einem geeigneten Host ausgeführt werden; er wurde in der Erstellungsumgebung nicht ausgeführt. Bei erfolgreichem Lauf werden Chromium-Selbsttest und alle Demo-Funktionstests in Chromium/Firefox/WebKit nachgewiesen. GitHub-Runner können selbst Namespace-Beschränkungen haben; ein fehlgeschlagener CI-Job ist kein Freigabenachweis.

Die Chromium-interne Statusseite ist ein technischer Konfigurationsnachweis, kein Beweis für Fehlerfreiheit oder Schutz vor jeder Browser-/Kernel-Lücke. Der persistente Runner und die gemeinsamen Queues sind nicht für aktiv bösartigen Code oder mehrere Mandanten geeignet. Nur vertrauenswürdige Projekte einsetzen; für untrusted Code pro Job separate VM/MicroVM oder vergleichbare zusätzliche Isolation, getrennte Queues und aktuelle, geprüfte Browser-Images vorsehen. Die Playwright-Version 1.55.0 wurde aus v0.4 übernommen und nicht aktualisiert oder auf aktuelle CVEs geprüft. Vor produktivem Einsatz Browser/Images auf einen aktuellen geprüften Stand bringen und erneut testen.

Quellen:
- https://playwright.dev/docs/docker
- https://github.com/microsoft/playwright/blob/v1.55.0/utils/docker/seccomp_profile.json
- https://chromium.googlesource.com/chromium/src/+/HEAD/sandbox/policy/linux/sandbox_linux.h
