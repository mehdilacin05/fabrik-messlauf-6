-- Schritt 2: Tabellen, RLS, Rechte, Hilfsfunktionen und profil_anlegen (docs/ARCHITEKTUR.md, Abschnitt 5 und 10).
-- Alles qualifiziert mit inventar (APP_SCHEMA); Funktionen mit leerem search_path.

-- Einstellungen nur für die Datenbank (keine Rechte für anon/authenticated): fail closed, wenn der Wert fehlt.
create table inventar.konfiguration (
  schluessel text primary key,
  wert text not null
);
alter table inventar.konfiguration enable row level security;
revoke all on inventar.konfiguration from public, anon, authenticated;
grant all on inventar.konfiguration to service_role;
comment on table inventar.konfiguration is
  'firmen_maildomain: Betreiber setzt sie einmal per SQL (docs/BETRIEB.md); ohne Wert legt profil_anlegen niemanden an.';

create table inventar.personen (
  id uuid primary key references auth.users (id),
  name text not null check (length(name) between 1 and 200),
  email text not null unique check (length(email) between 3 and 320),
  rolle text not null default 'mitarbeiter' check (rolle in ('verwaltung', 'mitarbeiter')),
  aktiv boolean not null default true,
  created_at timestamptz not null default now()
);

create table inventar.geraete (
  id uuid primary key default gen_random_uuid(),
  kategorie text not null check (kategorie in ('laptop', 'monitor', 'handy', 'headset', 'sonstiges')),
  bezeichnung text not null check (length(bezeichnung) between 1 and 200),
  seriennummer text not null unique check (length(seriennummer) between 1 and 100),
  status text not null default 'lager' check (status in ('lager', 'ausgegeben', 'ausgemustert')),
  besitzer_id uuid references inventar.personen (id),
  ausmusterung_grund text,
  ausgemustert_am timestamptz,
  created_at timestamptz not null default now(),
  -- nie zwei Besitzer, nie Besitzer ohne Ausgabe (Q2)
  constraint besitzer_nur_ausgegeben check ((status = 'ausgegeben') = (besitzer_id is not null)),
  constraint ausmusterung_vollstaendig check (
    (status = 'ausgemustert') = (ausmusterung_grund is not null and ausgemustert_am is not null)
    and (status = 'ausgemustert' or (ausmusterung_grund is null and ausgemustert_am is null))
  )
);
create index geraete_besitzer_idx on inventar.geraete (besitzer_id);

-- ausgemustert ist Endstatus (A4)
create function inventar.geraet_endstatus() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status = 'ausgemustert' and new.status <> 'ausgemustert' then
    raise exception 'ausgemustert ist Endstatus' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger geraete_endstatus before update on inventar.geraete
  for each row execute function inventar.geraet_endstatus();

create table inventar.historie (
  id uuid primary key default gen_random_uuid(),
  geraet_id uuid not null references inventar.geraete (id),
  aktion text not null check (aktion in ('erfasst', 'ausgegeben', 'zurueckgenommen', 'ausgemustert', 'geaendert')),
  person_id uuid references inventar.personen (id),
  ausgefuehrt_von uuid not null references inventar.personen (id),
  grund text,
  created_at timestamptz not null default now()
);
create index historie_geraet_idx on inventar.historie (geraet_id, created_at);

-- Rollenprüfung zentral (BFLA). security definer, damit die Policies auf personen nicht in sich selbst laufen.
create function inventar.ist_aktiv() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from inventar.personen where id = auth.uid() and aktiv)
$$;
create function inventar.ist_verwaltung() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from inventar.personen where id = auth.uid() and aktiv and rolle = 'verwaltung')
$$;
revoke all on function inventar.ist_aktiv(), inventar.ist_verwaltung() from public, anon;
grant execute on function inventar.ist_aktiv(), inventar.ist_verwaltung() to authenticated, service_role;

alter table inventar.personen enable row level security;
alter table inventar.geraete enable row level security;
alter table inventar.historie enable row level security;

-- Jede Regel verlangt ist_aktiv(): deaktiviert oder ohne Personenzeile sieht niemand etwas.
create policy personen_lesen on inventar.personen for select to authenticated
  using (inventar.ist_aktiv() and (id = auth.uid() or inventar.ist_verwaltung()));
create policy geraete_lesen on inventar.geraete for select to authenticated
  using (inventar.ist_aktiv() and (besitzer_id = auth.uid() or inventar.ist_verwaltung()));
create policy geraete_aendern on inventar.geraete for update to authenticated
  using (inventar.ist_verwaltung()) with check (inventar.ist_verwaltung());
create policy historie_lesen on inventar.historie for select to authenticated
  using (inventar.ist_verwaltung());

-- Spaltenrechte (Mass Assignment): rolle, aktiv, status, besitzer_id nie per Direktzugriff änderbar.
-- Schreiben außer Stammdaten-Update nur über DB-Funktionen (Schritt 3).
revoke all on inventar.personen, inventar.geraete, inventar.historie from public, anon, authenticated;
grant select on inventar.personen, inventar.geraete, inventar.historie to authenticated;
grant update (kategorie, bezeichnung, seriennummer) on inventar.geraete to authenticated;
grant all on inventar.personen, inventar.geraete, inventar.historie to service_role;

-- Erste Anmeldung: Zeile für das eigene Konto, nur Anbieter Microsoft (azure) und Firmen-Maildomain.
-- Alles andere: Fehler nicht_erlaubt, keine Zeile (fail closed). Rolle immer mitarbeiter.
create function inventar.profil_anlegen() returns void
language plpgsql security definer set search_path = '' as $$
declare
  u auth.users%rowtype;
  domain text;
begin
  select * into u from auth.users where id = auth.uid();
  select wert into domain from inventar.konfiguration where schluessel = 'firmen_maildomain';
  if u.id is null or domain is null or domain = ''
     or u.raw_app_meta_data ->> 'provider' is distinct from 'azure'
     or lower(coalesce(u.email, '')) not like '%@' || replace(replace(replace(lower(domain), '\', '\\'), '%', '\%'), '_', '\_') then
    raise exception 'nicht_erlaubt' using errcode = '42501';
  end if;
  insert into inventar.personen (id, name, email)
  values (u.id, left(coalesce(nullif(u.raw_user_meta_data ->> 'name', ''), nullif(u.raw_user_meta_data ->> 'full_name', ''), u.email), 200), lower(u.email))
  on conflict (id) do nothing;
end $$;
revoke all on function inventar.profil_anlegen() from public, anon;
grant execute on function inventar.profil_anlegen() to authenticated;
