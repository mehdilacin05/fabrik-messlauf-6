import { z } from "zod";
import { ausDbFehler, definiereAktion } from "../../lib/aktion";

export const personRolleSetzen = definiereAktion({
  schema: z.strictObject({
    person: z.uuid(),
    rolle: z.enum(["verwaltung", "mitarbeiter"]),
  }),
  async ausfuehren(e, db) {
    const { error } = await db.rpc("person_rolle_setzen", {
      p_person: e.person,
      p_rolle: e.rolle,
    });
    return error ? ausDbFehler(error) : { ok: true };
  },
});

export const personAktivSetzen = definiereAktion({
  schema: z.strictObject({ person: z.uuid(), aktiv: z.boolean() }),
  async ausfuehren(e, db) {
    const { error } = await db.rpc("person_aktiv_setzen", {
      p_person: e.person,
      p_aktiv: e.aktiv,
    });
    return error ? ausDbFehler(error) : { ok: true };
  },
});
