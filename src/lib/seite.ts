// Gemeinsamer Einstieg der Verwaltungsseiten: Sitzung und Rolle prüfen, dann den Client mit dem Token des Aufrufers liefern.
// Die Daten schützt zusätzlich RLS; die Weiterleitung hier ist nur Bedienkomfort.
import { redirect } from "next/navigation";
import { umgebungVon } from "./aktion-umgebung";
import { appSchema, serverClient } from "./supabase";

export async function verwaltungsSeite() {
  const supabase = await serverClient(false);
  const umg = umgebungVon(supabase);
  const id = await umg.benutzerId();
  if (!id) redirect("/login");
  const person = await umg.person(id);
  if (!person?.aktiv || person.rolle !== "verwaltung")
    redirect("/meine-geraete");
  return { db: supabase.schema(appSchema()), ich: id };
}
