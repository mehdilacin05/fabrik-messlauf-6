# Freigabe Design: Geräte-Inventar fürs Büro

Stand: 2026-12-16 · Klasse: S · Heikel: nein · Höchstens 1 Seite. Freigabe = Merge des Design-PR; Änderungen als Kommentar mit Nummer.

**App-Typ:** A Internes Werkzeug · **In einem Satz:** Büro (ca. 25 Personen) erfasst Geräte, gibt sie aus, nimmt sie zurück und mustert sie aus; Mitarbeiter sehen nur ihre eigenen.

**Architektur in 5 Zeilen**
1. Eine Next.js-App (Module `geraete`, `personen`) hinter Traefik auf dem vorhandenen VPS in Deutschland.
2. Daten im eigenen Schema der vorhandenen Supabase; Rechte je Zeile per RLS.
3. Ausgeben, Zurücknehmen, Ausmustern: je eine DB-Funktion, atomar, mit nie änderbarer Historie.
4. Anmeldung nur mit Microsoft (Firmenmandant).
5. Staging als eigener Stack; Server zieht per Tag `staging`/`prod`.

**Bauplan** (Details: `docs/BAUPLAN.md`)
1. Gerüst – fertig, wenn `make check`, `make image-groesse`, `make health-test` grün
2. Tabellen und RLS – Mitarbeiter sieht keine fremden Geräte (Q1)
3. DB-Funktionen und Historie – 20 parallele Ausgaben ergeben genau 1 Besitzer (Q2)
4. Login und Server Actions – Negativtest je Action grün
5. Verwaltungsseiten – erfassen, ausgeben, zurücknehmen, ausmustern per Browsertest
6. Meine Geräte, Suche, Filter – p95 < 500 ms (Q3)
7. Sicherheitstests – `make security` grün

**Laufende Kosten je Monat:** 0 € (vorhandener Server; Budget im Interview nicht genannt)

**Annahmen, bitte bestätigen**
1. A1 ca. 25 Nutzer, p95 < 500 ms nur Messpunkt → Abschnitt 6
2. A2 99,5 %, RTO 4 h, RPO 24 h, keine Bereitschaft → Abschnitt 11
3. A4 Ausmustern ist Endstatus; A5 Mitarbeiter werden deaktiviert, nicht gelöscht → Abschnitt 5
4. A7 Microsoft-Anbieter der Server-Supabase gilt nur für den Firmenmandanten → Abschnitt 7, 10
5. A9 Erste Verwaltungsperson setzt der Betreiber einmal per SQL → Abschnitt 5

**Fragen**
1. Wie lautet die Firmen-Maildomain (`FIRMEN_MAILDOMAIN`)? Vorschlag: Sie nennen sie vor Schritt 4.
2. Beim Totalausfall überschreitet RTO 240 min das Monatsbudget (216 min). Akzeptiert?

**Prüfbefunde (nur nach Stufe 04)**
Stufe 04 entfällt (Klasse S, nicht heikel, kein Risiko-Auslöser).

**Freigabe:** Merge des PR „Design: Geräte-Inventar“ durch den Auftraggeber. Danach starten die Bau-Karten von selbst.
