-- Schema der App (APP_SCHEMA zur Laufzeit; hier der Name für lokal, Staging und CI). Tabellen kommen in Schritt 2.
create schema if not exists inventar;
grant usage on schema inventar to anon, authenticated, service_role;
