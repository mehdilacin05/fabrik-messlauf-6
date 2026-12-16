# Bauplan: Geräte-Inventar fürs Büro

Grundlage: `docs/ARCHITEKTUR.md` (Status: Entwurf, Freigabe mit Merge des Design-PR). Ein Schritt = eine Karte = ein PR; fertig, wenn `make check` grün und das Kriterium erfüllt ist. Prüfen: `python3 {SKILL_DIR}/scripts/pruefe_bauplan.py .`

| # | Typ | Was | Nachweis | Fertig, wenn | umkehrbar | Ziele |
|---|---|---|---|---|---|---|
| 1 | geruest | Repo-Gerüst nach `GERUEST.md` und „Liefert“ des Ziels vps (Makefile, Dockerfile, compose, `ci-vorschlag/`, `/health` mit DB-Prüfung und `revision`, `docs/BETRIEB.md`, `docs/NACHWEISE.md`) | make check, make image-groesse, make health-test | alle drei Exit 0; `/health` liefert 200 mit Commit-SHA und 503 ohne Datenbank; Test „@smoke @schritt-1 Health“ grün | ja | – |
| 2 | bauen | Migration `personen`, `geraete`, `historie` mit RLS, `ist_verwaltung()`, `ist_aktiv()`, Spaltenrechte, Constraints, `profil_anlegen` (nur Anbieter Microsoft und `FIRMEN_MAILDOMAIN`) | make check, make testdb, make test | DB-Tests: Mitarbeiter A liest Geräte von B → leer; ohne Personenzeile (Fremdkonto) → leer; Update auf `rolle`, `aktiv`, `status` per Direktzugriff scheitert | ja | Q1 |
| 3 | bauen | Migration Funktionen `geraet_erfassen`, `geraet_ausgeben`, `geraet_zuruecknehmen`, `geraet_ausmustern`, Rollen-/Aktiv-Funktionen; `for update`, Historie-Trigger (kein Update, Delete, Truncate) | make check, make testdb, make test | DB-Tests: 20 parallele Ausgaben desselben Geräts → genau 1 Erfolg, 19 `konflikt`; Update/Delete auf `historie` scheitert; ausgemustertes Gerät nie wieder ausgebbar; letzte Verwaltung nicht entziehbar | ja | Q2 |
| 4 | bauen | Microsoft-Login (`/login`, `/auth/callback`), Aktions-Umschlag (`getClaims`, Rolle, Zod, feste Fehlercodes) und alle Server Actions aus Abschnitt 5 | make check, make test, make e2e | je Action ein Negativtest (`nicht_angemeldet`, `nicht_erlaubt`, `ungueltig`, fremde ID) grün; Tests „@schritt-4“ in `tests/akzeptanz/schritt-4.spec.ts` grün | ja | – |
| 5 | bauen | Verwaltungsseiten `/geraete`, `/geraete/[id]` (mit Historie), `/personen` mit Formularen für Erfassen, Ausgeben, Zurücknehmen, Ausmustern, Rollen | make check, make e2e | Tests „@schritt-5“ in `tests/akzeptanz/schritt-5.spec.ts` grün: Verwaltung erfasst, gibt aus, nimmt zurück, mustert aus und sieht die Historie | ja | – |
| 6 | bauen | `/meine-geraete`, Filter und Suche (`limit` 100), mobile Ansicht, Lasttest der Liste | make check, make e2e, make last | Tests „@schritt-6“ grün (Mitarbeiter sieht nur eigene Geräte); `make last` mit 1 Anfrage/s: p95 < 500 ms | ja | Q3 |
| 7 | bauen | Sicherheitstests vor dem Livegang: Tests 1, 2, 3, 4, 5, 7, 8, 12, 13, 14, 16 aus `sicherheit-tests.md` (Ports und Alarm: Liste in `docs/NACHWEISE.md`) | make check, make security | alle Tests bestanden; Ergebnis mit Datum in `docs/NACHWEISE.md` | ja | – |

- Schritte 2–6 zählen gegen die Grenze 5 der Klasse S (5 Schritte, keine Überschreitung); Gerüst und Sicherheitstests zählen nicht.
- Fitness-Tests: Q1/Q2 `make test` (Schritte 2, 3); Q3 `make last` legt Schritt 6 an, der es zuerst braucht.
- Akzeptanztests (vor dem Bau rot): `tests/akzeptanz/schritt-1.spec.ts` bis `schritt-7.spec.ts` (außer 2, 3: DB-Tests laufen in `make test`).
