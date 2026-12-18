"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { meldung, sendeAktion } from "@/lib/aktion-client";

type Formular = "ausgeben" | "ausmustern" | null;

export function GeraetAktionen({
  geraet,
  status,
  personen,
}: {
  geraet: string;
  status: string;
  personen: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [offen, setOffen] = useState<Formular>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);

  async function los(name: string, daten: Record<string, unknown>) {
    setLaeuft(true);
    const antwort = await sendeAktion(name, { geraet, ...daten });
    setLaeuft(false);
    if (!antwort.ok) return setFehler(meldung(antwort.code));
    setFehler(null);
    setOffen(null);
    router.refresh();
  }

  function absenden(name: string) {
    return (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      return los(name, Object.fromEntries(f));
    };
  }

  if (status === "ausgemustert") return <p>Dieses Gerät ist ausgemustert.</p>;
  return (
    <section>
      {fehler && <p role="alert">{fehler}</p>}
      <p>
        {status === "lager" && (
          <button type="button" onClick={() => setOffen("ausgeben")}>
            Ausgeben
          </button>
        )}{" "}
        {status === "ausgegeben" && (
          <button
            type="button"
            disabled={laeuft}
            onClick={() => los("geraet_zuruecknehmen", {})}
          >
            Zurücknehmen
          </button>
        )}{" "}
        {status === "lager" && (
          <button type="button" onClick={() => setOffen("ausmustern")}>
            Ausmustern
          </button>
        )}
      </p>
      {offen === "ausgeben" && (
        <form onSubmit={absenden("geraet_ausgeben")}>
          <label>
            Person
            <select name="person" required defaultValue="">
              <option value="" disabled>
                bitte wählen
              </option>
              {personen.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>{" "}
          <button type="submit" disabled={laeuft}>
            Bestätigen
          </button>{" "}
          <button type="button" onClick={() => setOffen(null)}>
            Abbrechen
          </button>
        </form>
      )}
      {offen === "ausmustern" && (
        <form onSubmit={absenden("geraet_ausmustern")}>
          <label>
            Grund
            <input name="grund" required maxLength={500} />
          </label>{" "}
          <button type="submit" disabled={laeuft}>
            Bestätigen
          </button>{" "}
          <button type="button" onClick={() => setOffen(null)}>
            Abbrechen
          </button>
        </form>
      )}
    </section>
  );
}
