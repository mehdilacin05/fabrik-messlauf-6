# Betrieb: Geräte-Inventar fürs Büro

Stand: 2026-12-16. Stack-Kurzname `APP`: `geraete`; Datenbank-Schema `APP_SCHEMA`: `inventar`. Werte mit „offen“ trägt der Betreiber nach dem Gerüst-Merge ein.

## 1. Wo liegt was

| Was                          | Wo                                                                       | Wer hat Zugang |
| ---------------------------- | ------------------------------------------------------------------------ | -------------- |
| Code, Pipeline               | GitHub: mehdilacin05/fabrik-messlauf-6                                   | offen          |
| Server (Hostinger-VPS)       | Portainer, Adresse offen (hPanel nur für Server und Docker-Installation) | offen          |
| App live / Staging           | offen / offen                                                            | alle           |
| `.env`-Kopie, `JWT_SECRET`   | offen (Passwortmanager des Betreibers)                                   | offen          |
| Domain, DNS                  | offen                                                                    | offen          |
| Mail-Dienst (SPF/DKIM/DMARC) | offen                                                                    | offen          |

## 2. Wenn etwas ausfällt (erst Schaden stoppen, dann Ursache suchen)

1. App nicht erreichbar: Externer Check meldet es. Auf dem Server nur lesen: `docker compose ps`, `docker compose logs --since 1h app`, `df -h`, `free -h`.
2. Nach einer Auslieferung kaputt: **Rollback** = Workflow „promote“ mit dem SHA des letzten guten Stands (GitHub → Actions → promote → Run workflow). Letzter guter Stand: `offen` (bis zum ersten Promote).
3. GitHub nicht erreichbar: auf dem Server `IMAGE_TAG=sha-<alter commit>` in die `.env`, dann `docker compose pull && docker compose up -d`.
4. Platte voll: `docker system df`, alte Images entfernen, Logs prüfen; danach Ursache (Rotation) beheben.
5. Server weg oder defekt: neuen VPS anlegen, `server/setup.sh` ausführen, Compose-Stack aus dem Repo anlegen, Datenbank und `auth`-Schema aus der Sicherung des Betreibers einspielen, DNS umstellen (TTL vorher auf 300 s).

## 3. Sicherung

- Sicherung vor jeder Migration: Volume `backup` (`scripts/migrate.sh`, die letzten 5).
- Tägliche Sicherung des Servers ist Betrieb, nicht Teil dieses Skills.

## 3a. Firmen-Maildomain (einmal, vor dem ersten Login)

`profil_anlegen` legt nur Konten an, deren Anbieter Microsoft ist und deren Mail auf diese Domain endet. Ohne Eintrag legt es niemanden an (fail closed). Der Wert steht nur in der Datenbank, nicht im Browser erreichbar:

```sql
insert into inventar.konfiguration values ('firmen_maildomain', '<firmen-domain>')
  on conflict (schluessel) do update set wert = excluded.wert;
```

## 4. Erste Verwaltungsperson (einmal, nach dem ersten Microsoft-Login der Person)

Gilt, sobald die Tabellen aus Schritt 2 eingespielt sind. Die Person meldet sich einmal an (dabei entsteht ihre Zeile als `mitarbeiter`); danach setzt der Betreiber die Rolle einmal direkt in der Datenbank (Rolle mit Rechten auf das Schema, nicht über die App):

```sql
update inventar.personen set rolle = 'verwaltung' where email = '<firmen-mail der Person>';
```

Weitere Rollen vergibt danach die Verwaltung in der App (`/personen`).

## 5. Gesundheitsprüfung

`GET /health` meldet `200` und `{"status":"ok","revision":"<commit-sha>"}`, wenn die Daten-API das Schema `APP_SCHEMA` erreicht; sonst `503` (`datenbank` oder `konfiguration`). Der externe Check ruft die Adresse jede Minute auf. Lokal prüfen: `make health-test`.
