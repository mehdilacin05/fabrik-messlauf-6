import { describe, expect, it, vi } from "vitest";
import { fuehreAktionAus, type Db, type Umgebung } from "../src/lib/aktion";
import { AKTIONEN } from "../src/lib/aktionen";

// Negativtests je Aktion: nicht_angemeldet, nicht_erlaubt, ungueltig, fremde ID. Die Liste unten muss genau die
// registrierten Aktionen enthalten: eine neue Aktion ohne Eintrag macht den Test rot.
const U = "11111111-1111-4111-8111-111111111111";
const G = "33333333-3333-4333-8333-333333333333";
const gueltig: Record<string, unknown> = {
  geraet_erfassen: {
    id: G,
    kategorie: "laptop",
    bezeichnung: "L",
    seriennummer: "S1",
  },
  geraet_aendern: {
    id: G,
    kategorie: "laptop",
    bezeichnung: "L",
    seriennummer: "S1",
  },
  geraet_ausgeben: { geraet: G, person: U },
  geraet_zuruecknehmen: { geraet: G },
  geraet_ausmustern: { geraet: G, grund: "defekt" },
  person_rolle_setzen: { person: U, rolle: "mitarbeiter" },
  person_aktiv_setzen: { person: U, aktiv: false },
};
const ungueltig: Record<string, unknown> = {
  geraet_erfassen: {
    id: G,
    kategorie: "toaster",
    bezeichnung: "",
    seriennummer: "",
  },
  geraet_aendern: {
    id: "kein-uuid",
    kategorie: "laptop",
    bezeichnung: "L",
    seriennummer: "S1",
  },
  geraet_ausgeben: { geraet: G },
  geraet_zuruecknehmen: { geraet: "x" },
  geraet_ausmustern: { geraet: G, grund: "   " },
  person_rolle_setzen: { person: U, rolle: "chef" },
  person_aktiv_setzen: { person: U, aktiv: "ja" },
};

function umgebung(
  o: {
    benutzer?: string | null;
    rolle?: string | null;
    aktiv?: boolean;
    dbFehler?: { message: string; code?: string };
  } = {},
) {
  const rpc = vi.fn(async () => ({ error: o.dbFehler ?? null }));
  const geraetStammdaten = vi.fn(async () => ({
    gefunden: !o.dbFehler,
    error: o.dbFehler ?? null,
  }));
  const db: Db = { rpc, geraetStammdaten };
  const umg: Umgebung = {
    benutzerId: async () => (o.benutzer === undefined ? U : o.benutzer),
    person: async () =>
      o.rolle === null
        ? null
        : { rolle: o.rolle ?? "verwaltung", aktiv: o.aktiv ?? true },
    db,
  };
  return { umg, rpc, geraetStammdaten };
}
const keineSchreibaufrufe = (e: ReturnType<typeof umgebung>) => {
  expect(e.rpc).not.toHaveBeenCalled();
  expect(e.geraetStammdaten).not.toHaveBeenCalled();
};

it("jede registrierte Aktion hat Negativtests (keine fehlt, keine überzählig)", () => {
  expect(Object.keys(AKTIONEN).sort()).toEqual(Object.keys(gueltig).sort());
  expect(Object.keys(AKTIONEN).sort()).toEqual(Object.keys(ungueltig).sort());
});

describe.each(Object.keys(AKTIONEN))("Aktion %s", (name) => {
  const aktion = AKTIONEN[name];
  const lauf = (e: ReturnType<typeof umgebung>, eingabe: unknown) =>
    fuehreAktionAus(aktion, async () => eingabe, e.umg);

  it("ohne Sitzung: nicht_angemeldet, nichts geändert", async () => {
    const e = umgebung({ benutzer: null });
    expect(await lauf(e, gueltig[name])).toEqual({
      ok: false,
      code: "nicht_angemeldet",
    });
    keineSchreibaufrufe(e);
  });

  it("Mitarbeiter, deaktiviert oder ohne Personenzeile: nicht_erlaubt, nichts geändert", async () => {
    for (const o of [
      { rolle: "mitarbeiter" },
      { aktiv: false },
      { rolle: null },
    ]) {
      const e = umgebung(o);
      expect(await lauf(e, gueltig[name])).toEqual({
        ok: false,
        code: "nicht_erlaubt",
      });
      keineSchreibaufrufe(e);
    }
  });

  it("ungültige Eingabe und Zusatzfelder (Mass Assignment): ungueltig, nichts geändert", async () => {
    for (const eingabe of [
      ungueltig[name],
      undefined,
      "text",
      { ...(gueltig[name] as object), zusatz: "verwaltung" },
    ]) {
      const e = umgebung();
      expect(await lauf(e, eingabe)).toEqual({ ok: false, code: "ungueltig" });
      keineSchreibaufrufe(e);
    }
  });

  it("kein JSON im Aufruf: ungueltig", async () => {
    const e = umgebung();
    const r = await fuehreAktionAus(
      aktion,
      async () => {
        throw new Error("kein JSON");
      },
      e.umg,
    );
    expect(r).toEqual({ ok: false, code: "ungueltig" });
    keineSchreibaufrufe(e);
  });

  it("fremde oder unbekannte ID: nicht_gefunden aus der Datenbank, ohne Daten zu verraten", async () => {
    const e = umgebung({ dbFehler: { message: "nicht_gefunden" } });
    expect(await lauf(e, gueltig[name])).toEqual({
      ok: false,
      code: "nicht_gefunden",
    });
  });

  it("unbekannter Datenbankfehler: intern mit Referenz, ohne Meldung nach außen", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const e = umgebung({
      dbFehler: { message: "relation x does not exist", code: "42P01" },
    });
    const r = await lauf(e, gueltig[name]);
    expect(r).toEqual({
      ok: false,
      code: "intern",
      referenz: expect.any(String),
    });
    expect(JSON.stringify(r)).not.toContain("relation");
  });

  it("Verwaltung mit gültiger Eingabe: ok", async () => {
    const e = umgebung();
    const r = await lauf(e, gueltig[name]);
    expect(r.ok).toBe(true);
    expect(e.rpc.mock.calls.length + e.geraetStammdaten.mock.calls.length).toBe(
      1,
    );
  });
});

describe("Fehlercodes der Datenbank", () => {
  it.each([
    ["geraet_erfassen", "seriennummer_vergeben"],
    ["geraet_ausgeben", "konflikt"],
    ["geraet_ausgeben", "person_inaktiv"],
    ["geraet_zuruecknehmen", "konflikt"],
    ["geraet_ausmustern", "konflikt"],
    ["person_rolle_setzen", "letzte_verwaltung"],
    ["person_aktiv_setzen", "hat_geraete"],
    ["person_aktiv_setzen", "letzte_verwaltung"],
  ])("%s: %s wird durchgereicht", async (name, code) => {
    const e = umgebung({ dbFehler: { message: code } });
    const r = await fuehreAktionAus(
      AKTIONEN[name],
      async () => gueltig[name],
      e.umg,
    );
    expect(r).toEqual({ ok: false, code });
  });

  it("geraet_aendern: doppelte Seriennummer (23505) ist seriennummer_vergeben", async () => {
    const e = umgebung({
      dbFehler: { message: "duplicate key", code: "23505" },
    });
    const r = await fuehreAktionAus(
      AKTIONEN.geraet_aendern,
      async () => gueltig.geraet_aendern,
      e.umg,
    );
    expect(r).toEqual({ ok: false, code: "seriennummer_vergeben" });
  });

  it("die Datenbank selbst sagt nicht_erlaubt (42501): nicht_erlaubt", async () => {
    const e = umgebung({ dbFehler: { message: "x", code: "42501" } });
    const r = await fuehreAktionAus(
      AKTIONEN.geraet_ausgeben,
      async () => gueltig.geraet_ausgeben,
      e.umg,
    );
    expect(r).toEqual({ ok: false, code: "nicht_erlaubt" });
  });

  it("eine Ausnahme beim Lesen der Rolle ist intern, nie Erfolg (fail closed)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const e = umgebung();
    e.umg.person = async () => {
      throw new Error("db weg");
    };
    const r = await fuehreAktionAus(
      AKTIONEN.geraet_erfassen,
      async () => gueltig.geraet_erfassen,
      e.umg,
    );
    expect(r).toMatchObject({ ok: false, code: "intern" });
    keineSchreibaufrufe(e);
  });
});

it("geraet_aendern gibt nur die drei Stammdatenfelder an die DB (nie id)", async () => {
  const e = umgebung();
  const r = await fuehreAktionAus(
    AKTIONEN.geraet_aendern,
    async () => gueltig.geraet_aendern,
    e.umg,
  );
  expect(r).toEqual({ ok: true });
  expect(e.geraetStammdaten).toHaveBeenCalledWith(G, {
    kategorie: "laptop",
    bezeichnung: "L",
    seriennummer: "S1",
  });
});

it("rpc-Aktionen geben die erwarteten p_*-Argumente weiter", async () => {
  const e = umgebung();
  await fuehreAktionAus(
    AKTIONEN.geraet_ausgeben,
    async () => gueltig.geraet_ausgeben,
    e.umg,
  );
  expect(e.rpc).toHaveBeenCalledWith("geraet_ausgeben", {
    p_geraet: G,
    p_person: U,
  });
});
