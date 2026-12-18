"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { meldung, sendeAktion } from "@/lib/aktion-client";

const KATEGORIEN = ["laptop", "monitor", "handy", "headset", "sonstiges"];

export function ErfassenFormular() {
  const router = useRouter();
  const [offen, setOffen] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  // Eine Client-ID je geöffnetem Formular: Doppelklick legt nie zwei Geräte an (Idempotenz).
  const [id, setId] = useState("");

  function oeffnen() {
    setId(crypto.randomUUID());
    setFehler(null);
    setOffen(true);
  }

  async function absenden(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setLaeuft(true);
    const antwort = await sendeAktion("geraet_erfassen", {
      id,
      kategorie: f.get("kategorie"),
      bezeichnung: f.get("bezeichnung"),
      seriennummer: f.get("seriennummer"),
    });
    setLaeuft(false);
    if (!antwort.ok) return setFehler(meldung(antwort.code));
    setOffen(false);
    router.refresh();
  }

  if (!offen)
    return (
      <button type="button" onClick={oeffnen}>
        Gerät erfassen
      </button>
    );
  return (
    <form onSubmit={absenden}>
      <p>
        <label>
          Kategorie
          <select name="kategorie" required defaultValue="laptop">
            {KATEGORIEN.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
      </p>
      <p>
        <label>
          Bezeichnung
          <input name="bezeichnung" required maxLength={200} />
        </label>
      </p>
      <p>
        <label>
          Seriennummer
          <input name="seriennummer" required maxLength={100} />
        </label>
      </p>
      {fehler && <p role="alert">{fehler}</p>}
      <button type="submit" disabled={laeuft}>
        Speichern
      </button>{" "}
      <button type="button" onClick={() => setOffen(false)}>
        Abbrechen
      </button>
    </form>
  );
}
