import { z } from "zod";
import { ausDbFehler, definiereAktion } from "../../lib/aktion";

// strictObject: unbekannte Felder (Mass Assignment, z. B. "status") sind ungültig.
const id = z.uuid();
const kategorie = z.enum([
  "laptop",
  "monitor",
  "handy",
  "headset",
  "sonstiges",
]);
const bezeichnung = z.string().trim().min(1).max(200);
const seriennummer = z.string().trim().min(1).max(100);

export const geraetErfassen = definiereAktion({
  schema: z.strictObject({ id, kategorie, bezeichnung, seriennummer }),
  async ausfuehren(e, db) {
    const { error } = await db.rpc("geraet_erfassen", {
      p_id: e.id,
      p_kategorie: e.kategorie,
      p_bezeichnung: e.bezeichnung,
      p_seriennummer: e.seriennummer,
    });
    return error ? ausDbFehler(error) : { ok: true, id: e.id };
  },
});

// Stammdaten per Spaltenrecht (docs/ARCHITEKTUR.md, Abschnitt 5), kein Historieneintrag.
// shortcut: Änderungen stehen nicht in `historie` (Aktion `geaendert` ungenutzt), bei Wunsch der Verwaltung als DB-Funktion nachziehen.
export const geraetAendern = definiereAktion({
  schema: z.strictObject({ id, kategorie, bezeichnung, seriennummer }),
  async ausfuehren(e, db) {
    // id nie mitschicken: authenticated darf nur (kategorie, bezeichnung, seriennummer) ändern.
    const { gefunden, error } = await db.geraetStammdaten(e.id, {
      kategorie: e.kategorie,
      bezeichnung: e.bezeichnung,
      seriennummer: e.seriennummer,
    });
    if (error?.code === "23505")
      return { ok: false, code: "seriennummer_vergeben" };
    if (error) return ausDbFehler(error);
    return gefunden ? { ok: true } : { ok: false, code: "nicht_gefunden" };
  },
});

export const geraetAusgeben = definiereAktion({
  schema: z.strictObject({ geraet: id, person: id }),
  async ausfuehren(e, db) {
    const { error } = await db.rpc("geraet_ausgeben", {
      p_geraet: e.geraet,
      p_person: e.person,
    });
    return error ? ausDbFehler(error) : { ok: true };
  },
});

export const geraetZuruecknehmen = definiereAktion({
  schema: z.strictObject({ geraet: id }),
  async ausfuehren(e, db) {
    const { error } = await db.rpc("geraet_zuruecknehmen", {
      p_geraet: e.geraet,
    });
    return error ? ausDbFehler(error) : { ok: true };
  },
});

export const geraetAusmustern = definiereAktion({
  schema: z.strictObject({
    geraet: id,
    grund: z.string().trim().min(1).max(500),
  }),
  async ausfuehren(e, db) {
    const { error } = await db.rpc("geraet_ausmustern", {
      p_geraet: e.geraet,
      p_grund: e.grund,
    });
    return error ? ausDbFehler(error) : { ok: true };
  },
});
