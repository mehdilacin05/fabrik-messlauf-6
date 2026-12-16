# Architektur: Geräte-Inventar fürs Büro

Auftraggeber: Büro (ca. 25 Personen), Issue #1 · Stand: 2026-12-14 · Klasse: S · Heikel: nein · Risiko: keins
Profil: profile/nextjs-supabase · Ziel: ziele/vps
Status: Entwurf

Prüfen: `python3 {SKILL_DIR}/scripts/pruefe_architektur.py .` · Rechnen: `python3 {SKILL_DIR}/scripts/rechnen.py . --schreiben`

## 1. Kurzfassung
- **App-Typ:** A Internes Werkzeug
- **In einem Satz:** Web-App, in der die Büroverwaltung Geräte erfasst, ausgibt, zurücknimmt und ausmustert; Mitarbeiter sehen nur ihre eigenen Geräte.
- **Architektur in 5 Zeilen:** Modularer Monolith: eine Next.js-App (Module `geraete`, `personen`) hinter Traefik. Daten im eigenen Schema (`APP_SCHEMA`) der vorhandenen Supabase des Servers, Rechte je Zeile per RLS. Ausgeben, Zurücknehmen, Ausmustern laufen atomar in je einer DB-Funktion, die das Gerät sperrt und eine Historienzeile anhängt. Anmeldung nur Microsoft (OIDC, nur Firmenmandant). Staging als zweiter Stack mit eigener kleiner Supabase; Auslieferung per Tag `staging`/`prod`, der Server zieht.

## 2. Anforderungen (aus dem Interview)
Quelle: Issue #1. Was das Issue nicht sagt, ist als Annahme markiert und steht unten.

| # | Frage | Antwort |
|---|---|---|
| 1 | Was tut die App, für wen? Kernfunktion Tag 1? | Geräteinventar (Laptops, Monitore, Handys, Headsets) für ein Büro mit ca. 25 Leuten. Kern: Gerät erfassen (Kategorie, Bezeichnung, Seriennummer), an genau eine Person ausgeben, zurücknehmen, ausmustern; Historie je Gerät. Dazu Übersicht mit Filter und Suche. |
| 2 | Rollen, wer ruft die Schnittstelle auf? | Verwaltung (2–3 Personen): pflegt alles. Mitarbeiter (ca. 25): lesen nur ihre eigenen Geräte. Anmeldung nur mit Microsoft-Firmenkonto. Schnittstelle nur von der eigenen App. |
| 3 | Last, Antwortzeit? | Annahme A1: ca. 25 Nutzer, wenige Aktionen am Tag, 8 h, DACH. p95 < 500 ms als Messpunkt, nicht zugesagt. |
| 4 | Welche Daten, Menge, Aufbewahrung? | Name und Firmen-Mail der Mitarbeiter (personenbezogen), Gerätedaten, Ausgabe-Historie. Historie wird nie gelöscht. Server nur in Deutschland. Menge klein (einige hundert Geräte, einige tausend Historienzeilen). |
| 5 | Mandanten? | Nein (ein Büro). |
| 6 | Web/Handy, offline? | Web, mobil angepasst. Keine Handy-App, kein Offline (laut Issue). |
| 7 | Anbindungen? | Microsoft-Anmeldung (Firmenkonto). Sonst keine; keine Bestellungen, Rechnungen, Barcode-Scanner (laut Issue). |
| 8 | Hosting, Verfügbarkeit, RTO/RPO? | Ein Server in Deutschland, Ziel vps. Annahme A2: 99,5 % per externem Check auf `/health`, RTO 4 h, RPO 24 h, keine Bereitschaft, keine SLA. |

### Annahmen (noch beim Kunden zu klären)
- A1: Last wie in Frage 3 → betrifft Abschnitt 6
- A2: Verfügbarkeit, RTO, RPO wie in Frage 8 → betrifft Abschnitt 11
- A3: Mitarbeiter-Stammdaten (Name, Mail) entstehen bei der ersten Microsoft-Anmeldung; wer Verwaltung ist, legt die Verwaltung fest → betrifft Abschnitt 5
- A4: „Ausmustern“ ist ein Endstatus mit Datum und Grund; ein ausgemustertes Gerät wird nie wieder ausgegeben, bleibt aber in Suche und Historie → betrifft Abschnitt 5
- A5: Ausgeschiedene Mitarbeiter werden nicht gelöscht, sondern deaktiviert (Historie bleibt) → betrifft Abschnitt 5
- A6: Hosting beim deutschen Anbieter des Ziels vps (Server in Deutschland); die Microsoft-Anmeldung verarbeitet nur Anmeldedaten bei Microsoft → betrifft Abschnitt 10
- A7: Die App läuft auf dem vorhandenen VPS des Büros (keine Zusatzkosten); der Microsoft-Anbieter der Server-Supabase ist nur für den Firmenmandanten eingerichtet → betrifft Abschnitt 7, 10
- A8: Löschung auf Anfrage (DSGVO) = Name und Mail der Person durch „gelöscht-ID“ ersetzen; die Historie bleibt → betrifft Abschnitt 5, 10
- A9: Die erste Verwaltungsperson setzt der Betreiber einmal per SQL (steht in `docs/BETRIEB.md`); danach vergibt die Verwaltung Rollen → betrifft Abschnitt 5

## 3. Qualitätsziele
Rang 1 gewinnt im Konflikt.

| Kennung | Rang | Merkmal | Szenario | Zielwert | Nachweis |
|---|---|---|---|---|---|
| Q1 | 1 | Datentrennung | Wenn ein Mitarbeiter die Geräteliste lädt, dann sieht er nur seine eigenen Geräte | 0 fremde Zeilen | make test |
| Q2 | 2 | Nachvollziehbarkeit | Wenn ein Gerät ausgegeben oder zurückgenommen wird, dann entsteht eine Historienzeile, die nie geändert oder gelöscht werden kann; ein Gerät hat nie zwei Besitzer | 0 verlorene oder doppelte Besitzer | make test |
| Q3 | 3 | Bedienbarkeit | Wenn die Verwaltung die Übersicht filtert oder sucht, dann kommt die Antwort schnell | p95 < 500 ms | make last |

## 4. Kontext
```mermaid
flowchart LR
  Verwaltung --> App
  Mitarbeiter --> App
  App --> MS[Microsoft-Anmeldung]
```
| Akteur oder System | Art | Interview |
|---|---|---|
| Verwaltung | Rolle | Frage 2 |
| Mitarbeiter | Rolle | Frage 2 |
| Microsoft-Anmeldung | Anbindung | Frage 7 |

## 5. Daten
Schema aus `APP_SCHEMA`. IDs `uuid`, Zeiten `timestamptz` (UTC). Einziger Schreibweg für Status und Historie: DB-Funktionen (`security definer`, `search_path = ''`), die zuerst `ist_verwaltung()` prüfen.
```mermaid
erDiagram
  personen ||--o{ geraete : besitzt
  geraete ||--o{ historie : hat
  personen ||--o{ historie : betrifft
  personen {
    uuid id PK "= auth.uid()"
    text name
    text email
    text rolle "verwaltung|mitarbeiter"
    bool aktiv
  }
  geraete {
    uuid id PK
    text kategorie "laptop|monitor|handy|headset|sonstiges"
    text bezeichnung
    text seriennummer UK
    text status "lager|ausgegeben|ausgemustert"
    uuid besitzer_id FK "nur bei ausgegeben"
    text ausmusterung_grund
  }
  historie {
    uuid id PK
    uuid geraet_id FK
    text aktion "erfasst|ausgegeben|zurueckgenommen|ausgemustert|geaendert"
    uuid person_id FK
    uuid ausgefuehrt_von FK
    text grund
    timestamptz created_at
  }
```
| Tabelle | Inhalt | Personenbezogen | Wer liest | Wer schreibt | Konsistenz (stark / darf nachhängen) |
|---|---|---|---|---|---|
| personen | Konto je Microsoft-Login | name, email | eigene Zeile; Verwaltung alle | Funktion `profil_anlegen` (erste Anmeldung, nur Firmen-Maildomain, Rolle `mitarbeiter`); Rolle/aktiv nur Verwaltung per Funktion, letzte Verwaltung nicht entziehbar | stark |
| geraete | Stammdaten, Status, Besitzer | besitzer_id | Verwaltung alle; Mitarbeiter nur `besitzer_id = auth.uid()` | Verwaltung: Stammdaten per Spaltenrecht (kategorie, bezeichnung, seriennummer); Status nur per Funktion | stark |
| historie | anhängendes Protokoll | person_id, ausgefuehrt_von | nur Verwaltung | nur die Funktionen; Trigger verbietet Update, Delete, Truncate | stark |

RLS verlangt bei jeder Regel `ist_aktiv()` (deaktiviert = sieht nichts). Constraints: `status = 'ausgegeben'` ⇔ `besitzer_id is not null` (nie zwei Besitzer, Q2); ausgemustert ist Endstatus (A4); `seriennummer` unique. Indizes: `geraete(besitzer_id)`, `historie(geraet_id, created_at)`; Suche per `ilike` (wenige hundert Zeilen, Stufe 9 nicht nötig).

**Routen** (Server Actions, Rückgabe `{ ok: false, code }`; jede kann `nicht_angemeldet`, `nicht_erlaubt`, `ungueltig`):
| Aktion | Wer | Weitere Fehler |
|---|---|---|
| geraet_erfassen (Client-UUID = Idempotenz) | Verwaltung | `seriennummer_vergeben` |
| geraet_aendern | Verwaltung | `nicht_gefunden`, `seriennummer_vergeben` |
| geraet_ausgeben (Gerät, Person) | Verwaltung | `nicht_gefunden`, `konflikt` (nicht im Lager), `person_inaktiv` |
| geraet_zuruecknehmen, geraet_ausmustern (mit Grund) | Verwaltung | `nicht_gefunden`, `konflikt` (falscher Status) |
| person_rolle_setzen, person_aktiv_setzen | Verwaltung | `nicht_gefunden`, `letzte_verwaltung`, `hat_geraete` (deaktivieren) |

Seiten: `/geraete` (Liste, Filter, Suche, `limit` 100), `/geraete/[id]` (mit Historie), `/meine-geraete`, `/personen`; offen nur `/login`, `/auth/callback`, `/health`.

## 6. Rechnung
```text
nutzer_aktiv_tag = 25
aktionen_je_nutzer = 20
aktive_stunden_tag = 8
spitzenfaktor = 5
anteil_schreiben = 0.1
bytes_je_schreiben = 1000
aufbewahrung_jahre = 10
p95_ms = 500
db_aufrufe_je_anfrage = 3
lasttest = ja                      # Q3 nennt eine Zahl; Lasttest mit lasttest_rps
anfragen_s_mittel = 0,0174
anfragen_s_spitze = 0,0868
lasttest_rps = 1
daten_gb_gesamt = 0,182
```

## 7. Bausteine und Dienste
```mermaid
flowchart LR
  Nutzer --> Traefik --> App --> SB[(Supabase des Servers)]
  App --> MS[Microsoft-Anmeldung]
  Traefik --> GW[Gateway Staging] --> AppS[App Staging] --> SBS[(Supabase Staging)]
  N1[nachzieher live] -.-> App
  N2[nachzieher staging] -.-> AppS
  Check[externer Check] -.-> Traefik
```
| Dienst | Aufgabe | Grund | RAM MB | €/Monat | Pflege h/Monat |
|---|---|---|---|---|---|
| App | Next.js, Seiten und Server Actions | Kern | 768 | 0 | 0,5 |
| Supabase des Servers | Postgres, Auth, PostgREST; vorhanden (A7) | Kern | 0 | 0 | 0 |
| Traefik | TLS, Eingang; vorhanden | Kern | 0 | 0 | 0 |
| nachzieher live | zieht Tag `prod` | Kern | 64 | 0 | 0 |
| App Staging | Prüfung vor Promote | Kern | 512 | 0 | 0,25 |
| Supabase Staging | eigene kleine Supabase, nur Testdaten | Kern | 1024 | 0 | 0,25 |
| Gateway Staging | Eingang des Staging-Stacks | Kern | 64 | 0 | 0 |
| nachzieher staging | zieht Tag `staging` | Kern | 64 | 0 | 0 |
| externer Check | `/health` jede Minute, nicht auf diesem Server; vorhanden | Frage 8 | 0 | 0 | 0,1 |

Muster: Modularer Monolith, Health Endpoint, Gateway Routing, Federated Identity.

## 8. Abläufe
1. **Ausgeben:** Verwaltung wählt Gerät und Person → Action prüft Sitzung, Rolle, Eingabe → `geraet_ausgeben` sperrt die Zeile (`for update`), prüft `status = 'lager'` und Person aktiv, setzt Besitzer, hängt Historie an, alles in einer Transaktion. Fehler: `konflikt`, nichts geändert.
2. **Erste Anmeldung:** Microsoft-Login → `/auth/callback` → `profil_anlegen` (nur Firmen-Maildomain, sonst abgemeldet mit `nicht_erlaubt`).

## 9. Skalierung: was bricht zuerst?
| Stufe | Symptom | Messen | Auslöser (Zahl) | Lösung | Preis | In Version 1? |
|---|---|---|---|---|---|---|
| 7 | Doppelklick gibt Gerät zweimal aus | Test mit parallelen Aufrufen | ab Tag 1 | `for update` + Constraint | keiner | ja |
| 1 | Liste langsam | p95 je Seite | p95 > 500 ms | Index, `pg_trgm` | Schreiben teurer | nein |

Bei 10-fachem Wachstum (250 Nutzer) bricht nichts; zuerst Stufe 1.

## 10. Sicherheit
ASVS 5.0 Stufe 1: internes Werkzeug, ein Firmenmandant, nicht heikel, keine Zahlung, keine offene Registrierung.

★-Punkte, umgesetzt durch: **Login** Supabase Auth + Microsoft OIDC, nur Firmenmandant (2FA regelt der Microsoft-Mandant). **Sitzung** `getClaims()` im Aktions-Umschlag `src/lib/`. **Rechte auf dem Server** Umschlag prüft Sitzung, Rolle, Eingabe; Test je Action. **RLS** an jeder Tabelle, Test A sieht B nicht (Q1). **BOLA** jede ID aus der Eingabe per RLS und Funktion geprüft, Test mit fremder ID. **Eingabe** Zod je Action. **SQL** nur supabase-js/`rpc`, kein `dangerouslySetInnerHTML`. **Geheimnisse** nur `.env`. **Netz** nur 80/443/SSH, SSH nur Schlüssel, HTTPS mit HSTS, ohne Versions-Header. **Abhängigkeiten** Dependabot, feste Image-Versionen. **Logs** ohne Tokens. **EU-Hosting** Server in Deutschland.

Weitere: Mass Assignment (keine Update-Rechte auf `rolle`, `aktiv`, `status`), BFLA (Rollenprüfung zentral in `ist_verwaltung()`), Audit-Spur nur anhängend (Trigger, Q2), feste Fehlercodes, CSRF über Server Actions (Origin-Prüfung) und `SameSite`, Listen mit `limit`, Löschung nach A8. Nicht relevant, weil kein Passwort- oder Code-Login, keine Uploads, Webhooks, Fremdabrufe, API-Keys, Mails, KI.

### Datenschutz-Rollen
Personenbezogene Daten: Name, Firmen-Mail, Gerätezuordnung, Historie. Verarbeitet von: App und Supabase auf dem VPS (Deutschland); Microsoft Entra ID (Anmeldung, beim Kunden vorhanden); GitHub nur Code und fiktive Testdaten.

### Bedrohungsmodell
- Woran arbeiten wir? Personendaten und eine lückenlose Geräte-Historie.
- Was kann schiefgehen? Mitarbeiter liest fremde Geräte; Konto einer anderen App der Server-Supabase meldet sich an; Historie wird nachträglich geändert.
- Was tun wir dagegen? RLS + Test (Q1); `profil_anlegen` nur bei Anbieter Microsoft und Firmen-Maildomain (`FIRMEN_MAILDOMAIN`), ohne Personenzeile sieht niemand etwas, Test mit Fremdkonto; Trigger + Test (Q2).
- Reicht das? Ja für Stufe 1, wenn A7 stimmt (Microsoft-Anbieter nur Firmenmandant).

## 11. Betrieb
Merge → CI baut einmal → Tag `staging`; Promote setzt `prod` auf denselben Digest; Rollback = Promote mit altem SHA (nur rückwärtskompatible Migrationen). Externer Check meldet per Mail an den Betreiber; Fehler aus den Logs (Correlation-ID je Zeile) über den Server-Wächter. Single Points of Failure: VPS und Server-Supabase (Wiederherstellung aus Tagessicherung; RTO 240 min > Budget 216 min: ein Totalausfall verbraucht den Monat, A2), Microsoft (Ausfall = kein Login, nicht in unserer Hand). Sicherung: täglich (Server-Betrieb) und vor jeder Migration das App-Schema. CI/CD: GitHub Free, Checks `check`, `image`, `app-e2e`; Promote vor Livegang einmal vorwärts und einmal als Rollback geübt. Fristen: GHCR-Lese-Token, Domain, VPS; Node 26 (LTS, geprüft 16.12.2026, Support bis ca. 04/2029).

```text
verfuegbarkeit_prozent = 99.5
fenster_tage = 30
messort = externer Check auf /health, jede Minute
bereitschaft = nein
regel_bei_ueberschreitung = nur noch Fehlerbehebung bis Fensterende
rto_min = 240
rpo_min = 1440
ausfallbudget_min = 216
server_ram_min_gb = 3,05
kosten_eur_monat = 0
pflege_h_monat = 1,1
```

## 12. Nicht in Version 1
- Handy-App, Offline, Bestellungen, Rechnungen, Barcode-Scanner → laut Issue nicht nötig
- Historie für Mitarbeiter, Export → kommt bei Wunsch der Verwaltung

## 14. Entscheidungen
keine (Standard der Stack-Karte, keine echte Wahl)

## 15. Glossar
| Begriff | Bedeutung in einem Satz | Beispiel |
|---|---|---|
| RLS | Regel je Zeile, wer sie sehen oder ändern darf. | Mitarbeiter sieht nur `besitzer_id = auth.uid()`. |
| OIDC | Anmeldeprotokoll mit ID-Token. | „Mit Microsoft anmelden“. |
| BOLA | Zugriff auf ein fremdes Objekt durch Ändern der ID. | `/geraete/43` statt `/42`. |
| Mass Assignment | Server übernimmt zusätzliche Felder des Clients. | `"rolle": "verwaltung"`. |
| Audit-Log | Nur anhängendes Protokoll, wer wann was tat. | Tabelle `historie`. |
| Idempotenz | Zweimal ausführen wirkt wie einmal. | Doppelklick auf „Erfassen“ legt ein Gerät an. |
| Perzentil | Wert, unter dem ein Anteil der Messungen liegt. | p95 = 300 ms: 95 % sind schneller. |
| Health Check | Regelmäßiger Test, ob ein Dienst antwortet. | `/health` jede Minute. |
| Single Point of Failure | Baustein, dessen Ausfall alles stoppt. | Der einzige VPS. |
| Promotion | Geprüftes Image unverändert in die nächste Umgebung heben. | Digest von `staging` wird `prod`. |
| Correlation-ID | Kennung, die eine Anfrage durch alle Logs begleitet. | Gleiche ID in App- und DB-Log. |
