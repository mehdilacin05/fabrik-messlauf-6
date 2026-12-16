# Nachweise: Geräte-Inventar fürs Büro

Ergebnisse der Läufe (eine Zeile je Lauf; legt der erste Bauschritt an) und die Betreiber-Abnahme. Prüfskripte zählen diese Datei nicht zur Seitengrenze.

## Läufe
| Datum | Schritt | Kennung | Befehl | Ergebnis | Stand (SHA) |
|---|---|---|---|---|---|

## Betreiber-Abnahme nach Promote
Was nur mit Server- oder Fremdzugang prüfbar ist. Der Betreiber prüft nach dem Promote und trägt Datum und Ergebnis ein.

| was | wie prüfen | erwartet | geprüft (Datum, Ergebnis) |
|---|---|---|---|
| Login über Microsoft | mit Firmenkonto auf der Live-Adresse anmelden | Startseite mit eigenem Namen; Konto aus fremdem Mandanten wird abgewiesen | offen |
| Ports (Sicherheitstest 15) | `nmap -Pn <server-ip>` | nur 22, 80, 443 offen | offen |
| Alarm bei Ausfall | `/health` kurz sperren | Mail vom externen Check kommt an | offen |
| Wiederherstellung | App-Schema aus Tagessicherung einspielen | Geräte und Historie vollständig, RTO ≤ 240 min | offen |
| Erste Verwaltungsperson | SQL aus `docs/BETRIEB.md` einmal ausführen | Person sieht `/personen` | offen |
