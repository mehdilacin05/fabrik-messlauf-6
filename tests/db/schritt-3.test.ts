import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";

// DB-Tests Schritt 3 gegen die Test-DB aus `make testdb` (DATABASE_URL).
// Die meisten Tests laufen in einer Transaktion und werden zurückgerollt (Schema wird aus den Migrationen neu gebaut).
// Der Parallel-Test braucht echte Transaktionen und läuft deshalb in einer Kopie des Schemas (inventar_par),
// damit er die Tests aus schritt-2 (eigene Transaktionen auf `inventar`) nicht stört.
const url = process.env.DATABASE_URL;
const db = new pg.Client({ connectionString: url });
const DOMAIN = "firma.test";

const migrationen = (schema: string) =>
  readdirSync("supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) =>
      readFileSync(`supabase/migrations/${f}`, "utf8").replaceAll(
        "inventar",
        schema,
      ),
    );

beforeAll(() => db.connect());
afterAll(() => db.end());

describe("Funktionen und Historie", () => {
  beforeEach(async () => {
    angemeldet = false;
    await db.query("begin");
    await db.query("drop schema if exists inventar cascade");
    for (const sql of migrationen("inventar")) await db.query(sql);
  });
  afterEach(() => db.query("rollback"));

  let nr = 0;
  // Testdaten anlegt der Eigentümer: Rolle kurz ablegen, danach wieder annehmen.
  let angemeldet = false;
  async function konto(name: string) {
    const war = angemeldet;
    if (war) await db.query("reset role");
    const { rows } = await db.query(
      `insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
       values (gen_random_uuid(), $1, '{"provider":"azure"}', $2) returning id`,
      [`${name}${++nr}@${DOMAIN}`, JSON.stringify({ name })],
    );
    if (war) await db.query("set local role authenticated");
    return rows[0].id as string;
  }
  async function person(name: string, rolle = "mitarbeiter", aktiv = true) {
    const id = await konto(name);
    const war = angemeldet;
    if (war) await db.query("reset role");
    await db.query(
      "insert into inventar.personen (id, name, email, rolle, aktiv) values ($1, $2, $3, $4, $5)",
      [id, name, `${name}${nr}@${DOMAIN}`, rolle, aktiv],
    );
    if (war) await db.query("set local role authenticated");
    return id;
  }
  async function als(id: string) {
    await db.query("reset role");
    await db.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: id, role: "authenticated" }),
    ]);
    await db.query("set local role authenticated");
    angemeldet = true;
  }
  /** Aufruf, der mit genau diesem Code scheitern muss; Zustand bleibt per Savepoint erhalten. */
  async function scheitert(
    sql: string,
    params: unknown[],
    meldung: string,
    code?: string,
  ) {
    await db.query("savepoint s");
    await expect(db.query(sql, params)).rejects.toMatchObject(
      code ? { message: meldung, code } : { message: meldung },
    );
    await db.query("rollback to savepoint s");
  }
  const erfassen = (id: string, sn: string) =>
    db.query(
      "select inventar.geraet_erfassen($1, 'laptop', 'Laptop', $2) as id",
      [id, sn],
    );
  const uuid = async () =>
    (await db.query("select gen_random_uuid() as id")).rows[0].id as string;
  const historie = async (g: string) =>
    (
      await db.query(
        "select aktion from inventar.historie where geraet_id = $1 order by created_at, aktion",
        [g],
      )
    ).rows.map((r) => r.aktion);

  async function aufbau() {
    const v = await person("v", "verwaltung");
    const a = await person("a");
    await als(v);
    const g = await uuid();
    await erfassen(g, "SN-1");
    return { v, a, g };
  }

  it("Erfassen legt ein Gerät im Lager an, mit Historie; gleiche Client-UUID ist idempotent", async () => {
    const { g } = await aufbau();
    await erfassen(g, "SN-1");
    const r = await db.query(
      "select status, besitzer_id from inventar.geraete where id = $1",
      [g],
    );
    expect(r.rows).toEqual([{ status: "lager", besitzer_id: null }]);
    expect(await historie(g)).toEqual(["erfasst"]);
  });

  it("Erfassen: doppelte Seriennummer, gleiche ID mit anderen Daten, ungültige Eingabe", async () => {
    const { g } = await aufbau();
    await scheitert(
      "select inventar.geraet_erfassen(gen_random_uuid(), 'laptop', 'X', 'SN-1')",
      [],
      "seriennummer_vergeben",
    );
    await scheitert(
      "select inventar.geraet_erfassen($1, 'laptop', 'Laptop', 'SN-ANDERS')",
      [g],
      "konflikt",
    );
    await scheitert(
      "select inventar.geraet_erfassen(gen_random_uuid(), 'auto', 'X', 'SN-2')",
      [],
      "ungueltig",
    );
    await scheitert(
      "select inventar.geraet_erfassen(gen_random_uuid(), 'laptop', '', 'SN-2')",
      [],
      "ungueltig",
    );
  });

  it("Ausgeben, Zurücknehmen, Ausmustern setzen Status und hängen Historie an", async () => {
    const { v, a, g } = await aufbau();
    await db.query("select inventar.geraet_ausgeben($1, $2)", [g, a]);
    let r = await db.query(
      "select status, besitzer_id from inventar.geraete where id = $1",
      [g],
    );
    expect(r.rows).toEqual([{ status: "ausgegeben", besitzer_id: a }]);
    await db.query("select inventar.geraet_zuruecknehmen($1)", [g]);
    await db.query("select inventar.geraet_ausmustern($1, 'defekt')", [g]);
    r = await db.query(
      "select status, besitzer_id, ausmusterung_grund, ausgemustert_am is not null as am from inventar.geraete where id = $1",
      [g],
    );
    expect(r.rows).toEqual([
      {
        status: "ausgemustert",
        besitzer_id: null,
        ausmusterung_grund: "defekt",
        am: true,
      },
    ]);
    expect(await historie(g)).toEqual([
      "ausgegeben",
      "ausgemustert",
      "erfasst",
      "zurueckgenommen",
    ]);
    const h = await db.query(
      "select aktion, person_id, ausgefuehrt_von from inventar.historie where geraet_id = $1 and aktion in ('ausgegeben', 'zurueckgenommen')",
      [g],
    );
    for (const z of h.rows) {
      expect(z.person_id).toBe(a);
      expect(z.ausgefuehrt_von).toBe(v);
    }
  });

  it("Ausgeben: falscher Status, unbekannt, inaktive Person, unbekannte Person", async () => {
    const { a, g } = await aufbau();
    const inaktiv = await person("i", "mitarbeiter", false);
    await scheitert(
      "select inventar.geraet_ausgeben($1, $2)",
      [g, inaktiv],
      "person_inaktiv",
    );
    await scheitert(
      "select inventar.geraet_ausgeben($1, $2)",
      [g, await uuid()],
      "nicht_gefunden",
    );
    await scheitert(
      "select inventar.geraet_ausgeben($1, $2)",
      [await uuid(), a],
      "nicht_gefunden",
    );
    await db.query("select inventar.geraet_ausgeben($1, $2)", [g, a]);
    await scheitert(
      "select inventar.geraet_ausgeben($1, $2)",
      [g, a],
      "konflikt",
    );
    await scheitert(
      "select inventar.geraet_ausmustern($1, 'x')",
      [g],
      "konflikt",
    );
    expect(await historie(g)).toEqual(["ausgegeben", "erfasst"]);
  });

  it("Zurücknehmen und Ausmustern: falscher Status → konflikt; Ausmustern ohne Grund → ungueltig", async () => {
    const { g } = await aufbau();
    await scheitert(
      "select inventar.geraet_zuruecknehmen($1)",
      [g],
      "konflikt",
    );
    await scheitert(
      "select inventar.geraet_ausmustern($1, '  ')",
      [g],
      "ungueltig",
    );
    await scheitert(
      "select inventar.geraet_zuruecknehmen($1)",
      [await uuid()],
      "nicht_gefunden",
    );
  });

  it("ausgemustertes Gerät ist nie wieder ausgebbar, zurücknehmbar oder erneut ausmusterbar", async () => {
    const { a, g } = await aufbau();
    await db.query("select inventar.geraet_ausmustern($1, 'defekt')", [g]);
    await scheitert(
      "select inventar.geraet_ausgeben($1, $2)",
      [g, a],
      "konflikt",
    );
    await scheitert(
      "select inventar.geraet_zuruecknehmen($1)",
      [g],
      "konflikt",
    );
    await scheitert(
      "select inventar.geraet_ausmustern($1, 'nochmal')",
      [g],
      "konflikt",
    );
    // auch am Constraint/Trigger vorbei (Besitzer-Rolle der Migration) bleibt ausgemustert Endstatus
    await db.query("reset role");
    await db.query("savepoint s");
    await expect(
      db.query(
        "update inventar.geraete set status = 'lager', ausmusterung_grund = null, ausgemustert_am = null where id = $1",
        [g],
      ),
    ).rejects.toMatchObject({ code: "23514" });
    await db.query("rollback to savepoint s");
  });

  it("Mitarbeiter und Fremdkonto dürfen keine Funktion ausführen (nicht_erlaubt, nichts geändert)", async () => {
    const { a, g } = await aufbau();
    const fremd = await konto("fremd");
    for (const wer of [a, fremd]) {
      await als(wer);
      await scheitert(
        "select inventar.geraet_erfassen(gen_random_uuid(), 'laptop', 'X', 'SN-M')",
        [],
        "nicht_erlaubt",
        "42501",
      );
      await scheitert(
        "select inventar.geraet_ausgeben($1, $2)",
        [g, wer],
        "nicht_erlaubt",
        "42501",
      );
      await scheitert(
        "select inventar.geraet_zuruecknehmen($1)",
        [g],
        "nicht_erlaubt",
        "42501",
      );
      await scheitert(
        "select inventar.geraet_ausmustern($1, 'x')",
        [g],
        "nicht_erlaubt",
        "42501",
      );
      await scheitert(
        "select inventar.person_rolle_setzen($1, 'verwaltung')",
        [wer],
        "nicht_erlaubt",
        "42501",
      );
      await scheitert(
        "select inventar.person_aktiv_setzen($1, false)",
        [wer],
        "nicht_erlaubt",
        "42501",
      );
    }
    // deaktivierte Verwaltung zählt nicht mehr als Verwaltung
    await db.query("reset role");
    await db.query(
      "update inventar.personen set aktiv = false where rolle = 'verwaltung'",
    );
    const v = (
      await db.query(
        "select id from inventar.personen where rolle = 'verwaltung'",
      )
    ).rows[0].id;
    await als(v);
    await scheitert(
      "select inventar.geraet_ausgeben($1, $2)",
      [g, a],
      "nicht_erlaubt",
      "42501",
    );
  });

  it("anon darf keine Funktion aufrufen", async () => {
    const { a, g } = await aufbau();
    await db.query("reset role");
    await db.query("set local role anon");
    await scheitert(
      "select inventar.geraet_ausgeben($1, $2)",
      [g, a],
      "permission denied for function geraet_ausgeben",
      "42501",
    );
  });

  it("Historie: Update, Delete und Truncate scheitern, auch für den Eigentümer und service_role", async () => {
    const { g } = await aufbau();
    for (const rolle of ["postgres", "service_role"]) {
      await db.query("reset role");
      if (rolle !== "postgres") await db.query(`set local role ${rolle}`);
      await scheitert(
        "update inventar.historie set grund = 'x' where geraet_id = $1",
        [g],
        "historie_nur_anhaengen",
      );
      await scheitert(
        "delete from inventar.historie where geraet_id = $1",
        [g],
        "historie_nur_anhaengen",
      );
      await scheitert(
        "truncate inventar.historie",
        [],
        "historie_nur_anhaengen",
      );
      await scheitert(
        "truncate inventar.geraete cascade",
        [],
        "historie_nur_anhaengen",
      );
    }
    await db.query("reset role");
    expect(await historie(g)).toEqual(["erfasst"]);
  });

  it("letzte Verwaltung ist nicht entziehbar (Rolle, Deaktivieren); mit zweiter Verwaltung geht es", async () => {
    const { v, a } = await aufbau();
    await scheitert(
      "select inventar.person_rolle_setzen($1, 'mitarbeiter')",
      [v],
      "letzte_verwaltung",
    );
    await scheitert(
      "select inventar.person_aktiv_setzen($1, false)",
      [v],
      "letzte_verwaltung",
    );
    await db.query("select inventar.person_rolle_setzen($1, 'verwaltung')", [
      a,
    ]);
    await db.query("select inventar.person_rolle_setzen($1, 'mitarbeiter')", [
      v,
    ]);
    // jetzt ist a die letzte Verwaltung
    await als(a);
    await scheitert(
      "select inventar.person_rolle_setzen($1, 'mitarbeiter')",
      [a],
      "letzte_verwaltung",
    );
    await scheitert(
      "select inventar.person_aktiv_setzen($1, false)",
      [a],
      "letzte_verwaltung",
    );
    await scheitert(
      "select inventar.person_rolle_setzen($1, 'chef')",
      [a],
      "ungueltig",
    );
    await scheitert(
      "select inventar.person_rolle_setzen($1, 'verwaltung')",
      [await uuid()],
      "nicht_gefunden",
    );
  });

  it("Deaktivieren mit Gerät → hat_geraete; nach Rücknahme geht es; reaktivieren geht", async () => {
    const { a, g } = await aufbau();
    await db.query("select inventar.geraet_ausgeben($1, $2)", [g, a]);
    await scheitert(
      "select inventar.person_aktiv_setzen($1, false)",
      [a],
      "hat_geraete",
    );
    await db.query("select inventar.geraet_zuruecknehmen($1)", [g]);
    await db.query("select inventar.person_aktiv_setzen($1, false)", [a]);
    await scheitert(
      "select inventar.geraet_ausgeben($1, $2)",
      [g, a],
      "person_inaktiv",
    );
    await db.query("select inventar.person_aktiv_setzen($1, true)", [a]);
    await db.query("select inventar.geraet_ausgeben($1, $2)", [g, a]);
  });
});

describe("Gleichzeitigkeit (Q2)", () => {
  const S = "inventar_par";
  let pool: pg.Pool;
  let verwaltung: string;
  let personen: string[];
  let geraet: string;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url, max: 25 });
    await db.query(`drop schema if exists ${S} cascade`);
    for (const sql of migrationen(S)) await db.query(sql);
    const ids: string[] = [];
    for (let i = 0; i < 21; i++) {
      const { rows } = await db.query(
        `insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
         values (gen_random_uuid(), $1, '{"provider":"azure"}', '{}') returning id`,
        [`par${i}-${Date.now()}@${DOMAIN}`],
      );
      ids.push(rows[0].id);
    }
    verwaltung = ids[0];
    personen = ids.slice(1);
    await db.query(
      `insert into ${S}.personen (id, name, email, rolle) select id, 'p', email, case when id = $1 then 'verwaltung' else 'mitarbeiter' end
       from auth.users where id = any($2)`,
      [verwaltung, ids],
    );
    geraet = (
      await db.query(
        `insert into ${S}.geraete (kategorie, bezeichnung, seriennummer) values ('laptop', 'L', 'PAR-1') returning id`,
      )
    ).rows[0].id;
  });
  afterAll(async () => {
    await pool.end();
    await db.query(`drop schema if exists ${S} cascade`);
    await db.query("delete from auth.users where id = any($1)", [
      [verwaltung, ...personen],
    ]);
  });

  /** Eigene Verbindung, eigene Transaktion, als angemeldete Verwaltung (wie PostgREST). */
  async function aufruf(sql: string, params: unknown[]) {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: verwaltung, role: "authenticated" }),
      ]);
      await c.query("set local role authenticated");
      await c.query(sql, params);
      await c.query("commit");
      return "ok";
    } catch (e) {
      await c.query("rollback");
      return (e as Error).message;
    } finally {
      c.release();
    }
  }

  it("20 parallele Ausgaben desselben Geräts an 20 Personen → genau 1 Erfolg, 19 konflikt", async () => {
    const r = await Promise.all(
      personen.map((p) =>
        aufruf(`select ${S}.geraet_ausgeben($1, $2)`, [geraet, p]),
      ),
    );
    expect(r.filter((x) => x === "ok")).toHaveLength(1);
    expect(r.filter((x) => x === "konflikt")).toHaveLength(19);
    const g = await db.query(
      `select status, besitzer_id from ${S}.geraete where id = $1`,
      [geraet],
    );
    expect(g.rows[0].status).toBe("ausgegeben");
    expect(personen).toContain(g.rows[0].besitzer_id);
    const h = await db.query(
      `select aktion from ${S}.historie where geraet_id = $1 and aktion = 'ausgegeben'`,
      [geraet],
    );
    expect(h.rowCount).toBe(1);
  });

  it("20 parallele Ausgaben an dieselbe Person → ebenfalls genau 1 Erfolg", async () => {
    const g = (
      await db.query(
        `insert into ${S}.geraete (kategorie, bezeichnung, seriennummer) values ('laptop', 'L', 'PAR-2') returning id`,
      )
    ).rows[0].id;
    const r = await Promise.all(
      Array.from({ length: 20 }, () =>
        aufruf(`select ${S}.geraet_ausgeben($1, $2)`, [g, personen[0]]),
      ),
    );
    expect(r.filter((x) => x === "ok")).toHaveLength(1);
    expect(r.filter((x) => x === "konflikt")).toHaveLength(19);
  });

  it("zwei gleichzeitige Rollenentzüge der letzten zwei Verwaltungen lassen mindestens eine übrig", async () => {
    const zweite = personen[1];
    await db.query(
      `update ${S}.personen set rolle = 'verwaltung' where id = $1`,
      [zweite],
    );
    const als2 = async (wer: string, ziel: string) => {
      const c = await pool.connect();
      try {
        await c.query("begin");
        await c.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: wer, role: "authenticated" }),
        ]);
        await c.query("set local role authenticated");
        await c.query(`select ${S}.person_rolle_setzen($1, 'mitarbeiter')`, [
          ziel,
        ]);
        await c.query("commit");
        return "ok";
      } catch (e) {
        await c.query("rollback");
        return (e as Error).message;
      } finally {
        c.release();
      }
    };
    const r = await Promise.all([
      als2(verwaltung, zweite),
      als2(zweite, verwaltung),
    ]);
    const n = await db.query(
      `select count(*)::int as n from ${S}.personen where rolle = 'verwaltung' and aktiv`,
    );
    expect(n.rows[0].n).toBeGreaterThanOrEqual(1);
    expect(r.filter((x) => x === "ok").length).toBeLessThanOrEqual(1);
  });
});
