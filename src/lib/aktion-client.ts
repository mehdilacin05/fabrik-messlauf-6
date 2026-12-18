// Aufruf einer Aktion aus dem Browser (POST /api/aktion/<name>, Antwort { ok } oder { ok: false, code }).
export type AktionAntwort = { ok: true } | { ok: false; code: string };

const MELDUNG: Record<string, string> = {
  nicht_angemeldet: "Die Sitzung ist abgelaufen. Bitte neu anmelden.",
  nicht_erlaubt: "Dafür fehlt die Berechtigung.",
  ungueltig: "Die Eingabe ist ungültig.",
  nicht_gefunden: "Nicht gefunden.",
  seriennummer_vergeben: "Diese Seriennummer ist bereits vergeben.",
  konflikt:
    "Das Gerät hat inzwischen einen anderen Status. Bitte die Seite neu laden.",
  person_inaktiv: "Diese Person ist deaktiviert.",
  letzte_verwaltung: "Die letzte Verwaltung kann nicht herabgestuft werden.",
  hat_geraete: "Die Person hat noch Geräte und kann nicht deaktiviert werden.",
};

export const meldung = (code: string) =>
  MELDUNG[code] ??
  "Das hat nicht geklappt. Bitte später noch einmal versuchen.";

export async function sendeAktion(
  name: string,
  daten: Record<string, unknown>,
): Promise<AktionAntwort> {
  try {
    const res = await fetch(`/api/aktion/${name}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(daten),
    });
    const antwort = (await res.json()) as AktionAntwort;
    return antwort.ok === true
      ? { ok: true }
      : { ok: false, code: String((antwort as { code?: string }).code) };
  } catch {
    return { ok: false, code: "intern" };
  }
}
