import {
  afterAll,
  beforeAll,
  beforeEach,
  afterEach,
  describe,
  expect,
  it,
} from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";

// DB-Tests gegen die Test-DB aus `make testdb` (DATABASE_URL). Jeder Test läuft in einer Transaktion und wird zurückgerollt.
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const DOMAIN = "firma.test";

beforeAll(() => db.connect());
afterAll(() => db.end());
// Jeder Test baut das Schema aus den Migrationen des Arbeitsverzeichnisses neu auf (DDL ist transaktional, Rollback räumt auf).
// So prüft der Test den Code dieses Stands und nicht, was zufällig schon in der Datenbank liegt (make test-rot).
const migrationen = () =>
  readdirSync("supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(`supabase/migrations/${f}`, "utf8"));
beforeEach(async () => {
  await db.query("begin");
  await db.query("drop schema if exists inventar cascade");
  for (const sql of migrationen()) await db.query(sql);
});
afterEach(() => db.query("rollback"));

async function konto(name: string, provider = "azure", domain = DOMAIN) {
  const { rows } = await db.query(
    `insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
     values (gen_random_uuid(), $1, $2, $3) returning id`,
    [
      `${name}@${domain}`,
      JSON.stringify({ provider, providers: [provider] }),
      JSON.stringify({ name }),
    ],
  );
  return rows[0].id as string;
}
async function person(
  id: string,
  name: string,
  rolle = "mitarbeiter",
  aktiv = true,
) {
  await db.query(
    "insert into inventar.personen (id, name, email, rolle, aktiv) values ($1, $2, $3, $4, $5)",
    [id, name, `${name}@${DOMAIN}`, rolle, aktiv],
  );
}
let nr = 0;
async function geraet(besitzer: string | null = null) {
  const { rows } = await db.query(
    `insert into inventar.geraete (kategorie, bezeichnung, seriennummer, status, besitzer_id)
     values ('laptop', 'Laptop', $1, $2, $3) returning id`,
    [
      `SN-${++nr}-${Math.random()}`,
      besitzer ? "ausgegeben" : "lager",
      besitzer,
    ],
  );
  return rows[0].id as string;
}
/** Wie PostgREST: Rolle authenticated mit JWT-Claim sub. */
async function als(id: string) {
  await db.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify({ sub: id, role: "authenticated" }),
  ]);
  await db.query("set local role authenticated");
}
const zurueck = () => db.query("reset role");
const setzeDomain = () =>
  db.query(
    "insert into inventar.konfiguration values ('firmen_maildomain', $1) on conflict (schluessel) do update set wert = excluded.wert",
    [DOMAIN],
  );

describe("RLS (Q1)", () => {
  it("Mitarbeiter A liest Geräte von B → leer, eigene sichtbar", async () => {
    const a = await konto("a");
    const b = await konto("b");
    await person(a, "a");
    await person(b, "b");
    const gb = await geraet(b);
    const ga = await geraet(a);
    await als(a);
    const r = await db.query("select id from inventar.geraete");
    expect(r.rows.map((x) => x.id)).toEqual([ga]);
    const fremd = await db.query(
      "select id from inventar.geraete where id = $1",
      [gb],
    );
    expect(fremd.rows).toEqual([]);
    const p = await db.query("select id from inventar.personen");
    expect(p.rows.map((x) => x.id)).toEqual([a]);
  });

  it("ohne Personenzeile (Fremdkonto) → alles leer", async () => {
    const b = await konto("b");
    await person(b, "b");
    await geraet(b);
    const fremd = await konto("fremd", "email", "anderswo.test");
    await als(fremd);
    for (const t of ["geraete", "personen", "historie"]) {
      expect((await db.query(`select * from inventar.${t}`)).rows).toEqual([]);
    }
  });

  it("deaktivierte Person sieht nichts, auch nicht das eigene Gerät", async () => {
    const a = await konto("a");
    await person(a, "a", "mitarbeiter", false);
    await geraet(a);
    await als(a);
    expect((await db.query("select * from inventar.geraete")).rows).toEqual([]);
    expect((await db.query("select * from inventar.personen")).rows).toEqual(
      [],
    );
  });

  it("Verwaltung sieht alle Geräte, Personen und die Historie; Mitarbeiter keine Historie", async () => {
    const v = await konto("v");
    const a = await konto("a");
    await person(v, "v", "verwaltung");
    await person(a, "a");
    const g = await geraet(a);
    await db.query(
      "insert into inventar.historie (geraet_id, aktion, person_id, ausgefuehrt_von) values ($1, 'ausgegeben', $2, $3)",
      [g, a, v],
    );
    await als(v);
    expect((await db.query("select * from inventar.geraete")).rowCount).toBe(1);
    expect((await db.query("select * from inventar.personen")).rowCount).toBe(
      2,
    );
    expect((await db.query("select * from inventar.historie")).rowCount).toBe(
      1,
    );
    await zurueck();
    await als(a);
    expect((await db.query("select * from inventar.historie")).rows).toEqual(
      [],
    );
  });
});

describe("Spaltenrechte (Mass Assignment)", () => {
  async function aufbau() {
    const v = await konto("v");
    const a = await konto("a");
    await person(v, "v", "verwaltung");
    await person(a, "a");
    const g = await geraet(a);
    return { v, a, g };
  }
  async function scheitertMit42501(sql: string, params: unknown[] = []) {
    await db.query("savepoint s");
    await expect(db.query(sql, params)).rejects.toMatchObject({
      code: "42501",
    });
    await db.query("rollback to savepoint s");
  }

  it("Update auf rolle und aktiv scheitert, auch für Verwaltung und für die eigene Zeile", async () => {
    const { v, a } = await aufbau();
    for (const wer of [a, v]) {
      await als(wer);
      await scheitertMit42501(
        "update inventar.personen set rolle = 'verwaltung' where id = $1",
        [wer],
      );
      await scheitertMit42501(
        "update inventar.personen set aktiv = false where id = $1",
        [wer],
      );
      await zurueck();
    }
  });

  it("Update auf status und besitzer_id scheitert, auch für Verwaltung", async () => {
    const { v, a, g } = await aufbau();
    for (const wer of [a, v]) {
      await als(wer);
      await scheitertMit42501(
        "update inventar.geraete set status = 'lager', besitzer_id = null where id = $1",
        [g],
      );
      await scheitertMit42501(
        "update inventar.geraete set status = 'ausgemustert' where id = $1",
        [g],
      );
      await scheitertMit42501(
        "update inventar.geraete set besitzer_id = $1 where id = $2",
        [wer, g],
      );
      await zurueck();
    }
  });

  it("Schreiben auf historie und Anlegen von Geräten/Personen per Direktzugriff scheitert", async () => {
    const { v, g } = await aufbau();
    await als(v);
    await scheitertMit42501(
      "insert into inventar.historie (geraet_id, aktion, ausgefuehrt_von) values ($1, 'erfasst', $2)",
      [g, v],
    );
    await scheitertMit42501(
      "insert into inventar.geraete (kategorie, bezeichnung, seriennummer) values ('laptop', 'x', 'neu')",
    );
    await scheitertMit42501(
      "insert into inventar.personen (id, name, email) values (gen_random_uuid(), 'x', 'x@y')",
    );
    await scheitertMit42501("delete from inventar.geraete where id = $1", [g]);
  });

  it("Verwaltung ändert Stammdaten; Mitarbeiter ändert nichts (0 Zeilen)", async () => {
    const { v, a, g } = await aufbau();
    await als(a);
    const r1 = await db.query(
      "update inventar.geraete set bezeichnung = 'X' where id = $1",
      [g],
    );
    expect(r1.rowCount).toBe(0);
    await zurueck();
    await als(v);
    const r2 = await db.query(
      "update inventar.geraete set bezeichnung = 'Neu' where id = $1",
      [g],
    );
    expect(r2.rowCount).toBe(1);
  });

  it("anon hat keinen Zugriff", async () => {
    await aufbau();
    await db.query("set local role anon");
    await expect(
      db.query("select * from inventar.geraete"),
    ).rejects.toMatchObject({ code: "42501" });
  });
});

describe("Constraints", () => {
  async function verletzt(sql: string, params: unknown[], code: string) {
    await db.query("savepoint s");
    await expect(db.query(sql, params)).rejects.toMatchObject({ code });
    await db.query("rollback to savepoint s");
  }

  it("Besitzer nur bei ausgegeben, Seriennummer eindeutig, Endstatus ausgemustert", async () => {
    const a = await konto("a");
    await person(a, "a");
    const g = await geraet();
    await verletzt(
      "update inventar.geraete set besitzer_id = $1 where id = $2",
      [a, g],
      "23514",
    );
    await verletzt(
      "update inventar.geraete set status = 'ausgegeben' where id = $1",
      [g],
      "23514",
    );
    await verletzt(
      "update inventar.geraete set status = 'ausgemustert' where id = $1",
      [g],
      "23514",
    );
    const { rows } = await db.query(
      "select seriennummer from inventar.geraete where id = $1",
      [g],
    );
    await verletzt(
      "insert into inventar.geraete (kategorie, bezeichnung, seriennummer) values ('laptop', 'x', $1)",
      [rows[0].seriennummer],
      "23505",
    );
    await db.query(
      "update inventar.geraete set status = 'ausgemustert', ausmusterung_grund = 'defekt', ausgemustert_am = now() where id = $1",
      [g],
    );
    await verletzt(
      "update inventar.geraete set status = 'lager', ausmusterung_grund = null, ausgemustert_am = null where id = $1",
      [g],
      "23514",
    );
  });

  it("ungültige Kategorie und Rolle werden abgelehnt", async () => {
    await verletzt(
      "insert into inventar.geraete (kategorie, bezeichnung, seriennummer) values ('auto', 'x', 'y')",
      [],
      "23514",
    );
    const a = await konto("a");
    await verletzt(
      "insert into inventar.personen (id, name, email, rolle) values ($1, 'a', 'a@b', 'chef')",
      [a],
      "23514",
    );
  });
});

describe("profil_anlegen", () => {
  it("legt für Microsoft-Konto mit Firmen-Maildomain eine Mitarbeiter-Zeile an, idempotent", async () => {
    await setzeDomain();
    const a = await konto("anna");
    await als(a);
    await db.query("select inventar.profil_anlegen()");
    await db.query("select inventar.profil_anlegen()");
    const { rows } = await db.query(
      "select name, email, rolle, aktiv from inventar.personen",
    );
    expect(rows).toEqual([
      {
        name: "anna",
        email: `anna@${DOMAIN}`,
        rolle: "mitarbeiter",
        aktiv: true,
      },
    ]);
  });

  it("Fremdkonto (anderer Anbieter, andere Domain, Domain-Trick) → nicht_erlaubt, keine Zeile", async () => {
    await setzeDomain();
    const fremde = [
      await konto("e", "email"),
      await konto("f", "azure", "anderswo.test"),
      await konto("g", "azure", "evil.firma.test"),
      await konto("h", "azure", "firma.test.evil"),
    ];
    for (const id of fremde) {
      await als(id);
      await db.query("savepoint s");
      await expect(
        db.query("select inventar.profil_anlegen()"),
      ).rejects.toMatchObject({ message: "nicht_erlaubt" });
      await db.query("rollback to savepoint s");
      await zurueck();
    }
    expect((await db.query("select * from inventar.personen")).rows).toEqual(
      [],
    );
  });

  it("ohne konfigurierte Domain legt niemand ein Profil an (fail closed)", async () => {
    await db.query("delete from inventar.konfiguration");
    const a = await konto("anna");
    await als(a);
    await expect(
      db.query("select inventar.profil_anlegen()"),
    ).rejects.toMatchObject({ message: "nicht_erlaubt" });
  });

  it("ohne Anmeldung (anon) nicht aufrufbar; Konfiguration für authenticated unsichtbar", async () => {
    await db.query("set local role anon");
    await db.query("savepoint s");
    await expect(
      db.query("select inventar.profil_anlegen()"),
    ).rejects.toMatchObject({ code: "42501" });
    await db.query("rollback to savepoint s");
    await zurueck();
    const a = await konto("anna");
    await als(a);
    await expect(
      db.query("select * from inventar.konfiguration"),
    ).rejects.toMatchObject({ code: "42501" });
  });
});
