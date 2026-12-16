// Aktions-Umschlag (docs/ARCHITEKTUR.md, Abschnitt 5 und 10): jede Aktion prüft in dieser Reihenfolge
// (1) Sitzung, (2) Rolle, (3) Eingabe (Zod), dann erst läuft sie. Rückgabe immer { ok: true, … } oder { ok: false, code }.
// Feste Codes, nie Stacktrace. Fail closed: alles Unklare ist ein Fehler, nie ein Erfolg.
import { randomUUID } from "node:crypto";
import type { ZodType, z } from "zod";

export const FACHCODES = [
  "nicht_gefunden",
  "seriennummer_vergeben",
  "konflikt",
  "person_inaktiv",
  "letzte_verwaltung",
  "hat_geraete",
] as const;
export type Code =
  | "nicht_angemeldet"
  | "nicht_erlaubt"
  | "ungueltig"
  | "intern"
  | (typeof FACHCODES)[number];
export type Ergebnis =
  | { ok: true; [feld: string]: unknown }
  | { ok: false; code: Code; referenz?: string };

export type DbFehler = { message: string; code?: string };
/** Was Aktionen von der Datenbank brauchen (im Test ersetzbar). Alles läuft mit dem Token des Aufrufers (RLS). */
export interface Db {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ error: DbFehler | null }>;
  geraetStammdaten(
    id: string,
    werte: { kategorie: string; bezeichnung: string; seriennummer: string },
  ): Promise<{ gefunden: boolean; error: DbFehler | null }>;
}
export interface Umgebung {
  /** `sub` aus den geprüften Claims, sonst null */
  benutzerId(): Promise<string | null>;
  person(id: string): Promise<{ rolle: string; aktiv: boolean } | null>;
  db: Db;
}
export interface Aktion {
  schema: ZodType;
  ausfuehren(eingabe: unknown, db: Db): Promise<Ergebnis>;
}

export const HTTP_STATUS: Record<Code, number> = {
  nicht_angemeldet: 401,
  nicht_erlaubt: 403,
  ungueltig: 400,
  nicht_gefunden: 404,
  seriennummer_vergeben: 409,
  konflikt: 409,
  person_inaktiv: 409,
  letzte_verwaltung: 409,
  hat_geraete: 409,
  intern: 500,
};

/** Alle Aktionen sind Verwaltungsaktionen; die Rolle wird hier zentral geprüft (BFLA), die DB-Funktionen prüfen sie nochmal. */
export function definiereAktion<S extends ZodType>(a: {
  schema: S;
  ausfuehren(eingabe: z.output<S>, db: Db): Promise<Ergebnis>;
}): Aktion {
  // Typsicher am Definitionsort; zur Laufzeit ruft der Umschlag `ausfuehren` nur mit dem Ergebnis von `schema.safeParse` auf.
  return a as unknown as Aktion;
}

/** Datenbankfehler → fester Code. Die DB-Funktionen werfen genau diese Codes als Meldung; alles andere ist `intern`. */
export function ausDbFehler(fehler: DbFehler): Ergebnis {
  if ((FACHCODES as readonly string[]).includes(fehler.message))
    return { ok: false, code: fehler.message as Code };
  if (fehler.message === "nicht_erlaubt" || fehler.code === "42501")
    return { ok: false, code: "nicht_erlaubt" };
  if (fehler.message === "ungueltig") return { ok: false, code: "ungueltig" };
  throw new Error(`Datenbankfehler ${fehler.code ?? "?"}: ${fehler.message}`);
}

export async function fuehreAktionAus(
  aktion: Aktion,
  eingabe: () => Promise<unknown>,
  umg: Umgebung,
): Promise<Ergebnis> {
  try {
    const id = await umg.benutzerId();
    if (!id) return { ok: false, code: "nicht_angemeldet" };
    const person = await umg.person(id);
    if (!person || !person.aktiv || person.rolle !== "verwaltung")
      return { ok: false, code: "nicht_erlaubt" };
    let roh: unknown;
    try {
      roh = await eingabe();
    } catch {
      return { ok: false, code: "ungueltig" };
    }
    const geprueft = aktion.schema.safeParse(roh);
    if (!geprueft.success) return { ok: false, code: "ungueltig" };
    return await aktion.ausfuehren(geprueft.data, umg.db);
  } catch (fehler) {
    const referenz = randomUUID();
    // Nur die Meldung, nie Token oder Eingabe (Logs ohne Geheimnisse).
    console.error(
      `aktion fehlgeschlagen referenz=${referenz}`,
      fehler instanceof Error ? fehler.message : "unbekannt",
    );
    return { ok: false, code: "intern", referenz };
  }
}
