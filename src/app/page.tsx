import { redirect } from "next/navigation";
import { umgebungVon } from "@/lib/aktion-umgebung";
import { serverClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// Startseite: Verwaltung sieht alle Geräte, alle anderen ihre eigenen. Ohne Sitzung leitet der Proxy auf /login.
export default async function Startseite() {
  const umg = umgebungVon(await serverClient(false));
  const id = await umg.benutzerId();
  if (!id) redirect("/login");
  const person = await umg.person(id);
  redirect(
    person?.rolle === "verwaltung" && person.aktiv
      ? "/geraete"
      : "/meine-geraete",
  );
}
