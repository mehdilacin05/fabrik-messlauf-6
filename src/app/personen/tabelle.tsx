"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { meldung, sendeAktion } from "@/lib/aktion-client";

export type PersonZeile = {
  id: string;
  name: string;
  email: string;
  rolle: string;
  aktiv: boolean;
};

export function PersonenTabelle({ personen }: { personen: PersonZeile[] }) {
  const router = useRouter();
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);

  async function los(name: string, daten: Record<string, unknown>) {
    setLaeuft(true);
    const antwort = await sendeAktion(name, daten);
    setLaeuft(false);
    if (!antwort.ok) return setFehler(meldung(antwort.code));
    setFehler(null);
    router.refresh();
  }

  return (
    <>
      {fehler && <p role="alert">{fehler}</p>}
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>E-Mail</th>
            <th>Rolle</th>
            <th>Aktiv</th>
            <th>Aktionen</th>
          </tr>
        </thead>
        <tbody>
          {personen.map((p) => {
            const neu = p.rolle === "verwaltung" ? "mitarbeiter" : "verwaltung";
            return (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>{p.email}</td>
                <td>{p.rolle}</td>
                <td>{p.aktiv ? "ja" : "nein"}</td>
                <td>
                  <button
                    type="button"
                    disabled={laeuft}
                    onClick={() =>
                      los("person_rolle_setzen", { person: p.id, rolle: neu })
                    }
                  >
                    Rolle ändern zu {neu}
                  </button>{" "}
                  <button
                    type="button"
                    disabled={laeuft}
                    onClick={() =>
                      los("person_aktiv_setzen", {
                        person: p.id,
                        aktiv: !p.aktiv,
                      })
                    }
                  >
                    {p.aktiv ? "Deaktivieren" : "Aktivieren"}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
