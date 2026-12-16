-- Schritt 3: Schreibwege als DB-Funktionen (docs/ARCHITEKTUR.md, Abschnitt 5 und 8).
-- Jede Funktion: security definer, search_path leer, prüft zuerst ist_verwaltung(), sperrt mit `for update`,
-- ändert und hängt die Historie in derselben Transaktion an. Fehler = Meldung mit festem Code (Text der Exception).

-- einbahnstrasse: kein Drop oder Löschen; das Wort Truncate steht nur im Trigger, der es verbietet.
-- Historie nur anhängend: kein Update, Delete, Truncate (Q2), auch nicht für service_role.
create function inventar.historie_nur_anhaengen() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'historie_nur_anhaengen' using errcode = 'insufficient_privilege';
end $$;
create trigger historie_kein_aendern before update or delete on inventar.historie
  for each row execute function inventar.historie_nur_anhaengen();
create trigger historie_kein_leeren before truncate on inventar.historie
  for each statement execute function inventar.historie_nur_anhaengen();

-- Gerät erfassen. Client-UUID p_id = Idempotenz: gleicher Aufruf zweimal = ein Gerät, eine Historienzeile.
create function inventar.geraet_erfassen(p_id uuid, p_kategorie text, p_bezeichnung text, p_seriennummer text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  vorhanden inventar.geraete%rowtype;
begin
  if not inventar.ist_verwaltung() then
    raise exception 'nicht_erlaubt' using errcode = '42501';
  end if;
  if p_id is null or p_kategorie is null or p_bezeichnung is null or p_seriennummer is null
     or length(p_bezeichnung) not between 1 and 200 or length(p_seriennummer) not between 1 and 100
     or p_kategorie not in ('laptop', 'monitor', 'handy', 'headset', 'sonstiges') then
    raise exception 'ungueltig';
  end if;
  begin
    insert into inventar.geraete (id, kategorie, bezeichnung, seriennummer)
    values (p_id, p_kategorie, p_bezeichnung, p_seriennummer)
    on conflict (id) do nothing;
  exception when unique_violation then
    raise exception 'seriennummer_vergeben';
  end;
  if found then
    insert into inventar.historie (geraet_id, aktion, ausgefuehrt_von) values (p_id, 'erfasst', auth.uid());
  else
    -- gleiche ID schon da: nur dieselbe Erfassung wiederholen ist idempotent, alles andere ist ein Fehler
    select * into vorhanden from inventar.geraete where id = p_id;
    if vorhanden.seriennummer <> p_seriennummer or vorhanden.kategorie <> p_kategorie
       or vorhanden.bezeichnung <> p_bezeichnung then
      raise exception 'konflikt';
    end if;
  end if;
  return p_id;
end $$;

create function inventar.geraet_ausgeben(p_geraet uuid, p_person uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  g inventar.geraete%rowtype;
  p inventar.personen%rowtype;
begin
  if not inventar.ist_verwaltung() then
    raise exception 'nicht_erlaubt' using errcode = '42501';
  end if;
  if p_geraet is null or p_person is null then
    raise exception 'ungueltig';
  end if;
  select * into g from inventar.geraete where id = p_geraet for update;
  if not found then raise exception 'nicht_gefunden'; end if;
  if g.status <> 'lager' then raise exception 'konflikt'; end if;
  select * into p from inventar.personen where id = p_person for share;
  if not found then raise exception 'nicht_gefunden'; end if;
  if not p.aktiv then raise exception 'person_inaktiv'; end if;
  update inventar.geraete set status = 'ausgegeben', besitzer_id = p_person where id = p_geraet;
  insert into inventar.historie (geraet_id, aktion, person_id, ausgefuehrt_von)
  values (p_geraet, 'ausgegeben', p_person, auth.uid());
end $$;

create function inventar.geraet_zuruecknehmen(p_geraet uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  g inventar.geraete%rowtype;
begin
  if not inventar.ist_verwaltung() then
    raise exception 'nicht_erlaubt' using errcode = '42501';
  end if;
  if p_geraet is null then raise exception 'ungueltig'; end if;
  select * into g from inventar.geraete where id = p_geraet for update;
  if not found then raise exception 'nicht_gefunden'; end if;
  if g.status <> 'ausgegeben' then raise exception 'konflikt'; end if;
  update inventar.geraete set status = 'lager', besitzer_id = null where id = p_geraet;
  insert into inventar.historie (geraet_id, aktion, person_id, ausgefuehrt_von)
  values (p_geraet, 'zurueckgenommen', g.besitzer_id, auth.uid());
end $$;

-- Ausmustern nur aus dem Lager: ein ausgegebenes Gerät wird erst zurückgenommen (klare Historie, Besitzer nie verwaist).
create function inventar.geraet_ausmustern(p_geraet uuid, p_grund text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  g inventar.geraete%rowtype;
begin
  if not inventar.ist_verwaltung() then
    raise exception 'nicht_erlaubt' using errcode = '42501';
  end if;
  if p_geraet is null or p_grund is null or length(btrim(p_grund)) not between 1 and 500 then
    raise exception 'ungueltig';
  end if;
  select * into g from inventar.geraete where id = p_geraet for update;
  if not found then raise exception 'nicht_gefunden'; end if;
  if g.status <> 'lager' then raise exception 'konflikt'; end if;
  update inventar.geraete
    set status = 'ausgemustert', ausmusterung_grund = btrim(p_grund), ausgemustert_am = now()
    where id = p_geraet;
  insert into inventar.historie (geraet_id, aktion, ausgefuehrt_von, grund)
  values (p_geraet, 'ausgemustert', auth.uid(), btrim(p_grund));
end $$;

-- Letzte aktive Verwaltung nicht entziehbar. Alle aktiven Verwaltungszeilen in fester Reihenfolge sperren,
-- damit zwei gleichzeitige Entzüge sich nicht gegenseitig übersehen.
create function inventar.verwaltung_sperren() returns void
language sql security definer set search_path = '' as $$
  select id from inventar.personen where aktiv and rolle = 'verwaltung' order by id for update
$$;
revoke all on function inventar.verwaltung_sperren() from public, anon, authenticated;

create function inventar.person_rolle_setzen(p_person uuid, p_rolle text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  p inventar.personen%rowtype;
begin
  if not inventar.ist_verwaltung() then
    raise exception 'nicht_erlaubt' using errcode = '42501';
  end if;
  if p_person is null or p_rolle is null or p_rolle not in ('verwaltung', 'mitarbeiter') then
    raise exception 'ungueltig';
  end if;
  perform inventar.verwaltung_sperren();
  select * into p from inventar.personen where id = p_person for update;
  if not found then raise exception 'nicht_gefunden'; end if;
  if p.rolle = 'verwaltung' and p.aktiv and p_rolle <> 'verwaltung'
     and not exists (select 1 from inventar.personen where aktiv and rolle = 'verwaltung' and id <> p_person) then
    raise exception 'letzte_verwaltung';
  end if;
  update inventar.personen set rolle = p_rolle where id = p_person;
end $$;

create function inventar.person_aktiv_setzen(p_person uuid, p_aktiv boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  p inventar.personen%rowtype;
begin
  if not inventar.ist_verwaltung() then
    raise exception 'nicht_erlaubt' using errcode = '42501';
  end if;
  if p_person is null or p_aktiv is null then
    raise exception 'ungueltig';
  end if;
  perform inventar.verwaltung_sperren();
  select * into p from inventar.personen where id = p_person for update;
  if not found then raise exception 'nicht_gefunden'; end if;
  if not p_aktiv and p.aktiv then
    if p.rolle = 'verwaltung'
       and not exists (select 1 from inventar.personen where aktiv and rolle = 'verwaltung' and id <> p_person) then
      raise exception 'letzte_verwaltung';
    end if;
    -- Ausgeben sperrt das Gerät und liest die Person mit `for share`: gegen dieses `for update` gibt es keine Lücke.
    if exists (select 1 from inventar.geraete where besitzer_id = p_person) then
      raise exception 'hat_geraete';
    end if;
  end if;
  update inventar.personen set aktiv = p_aktiv where id = p_person;
end $$;

revoke all on function
  inventar.geraet_erfassen(uuid, text, text, text),
  inventar.geraet_ausgeben(uuid, uuid),
  inventar.geraet_zuruecknehmen(uuid),
  inventar.geraet_ausmustern(uuid, text),
  inventar.person_rolle_setzen(uuid, text),
  inventar.person_aktiv_setzen(uuid, boolean)
  from public, anon;
grant execute on function
  inventar.geraet_erfassen(uuid, text, text, text),
  inventar.geraet_ausgeben(uuid, uuid),
  inventar.geraet_zuruecknehmen(uuid),
  inventar.geraet_ausmustern(uuid, text),
  inventar.person_rolle_setzen(uuid, text),
  inventar.person_aktiv_setzen(uuid, boolean)
  to authenticated, service_role;
