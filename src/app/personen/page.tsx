import { Navigation } from "@/components/navigation";
import { verwaltungsSeite } from "@/lib/seite";
import { PersonenTabelle, type PersonZeile } from "./tabelle";

export const dynamic = "force-dynamic";

export default async function Personen() {
  const { db } = await verwaltungsSeite();
  // shortcut: höchstens 500 Personen ohne Seiten, bei größerem Büro mit Suche und Seiten ausbauen.
  const { data, error } = await db
    .from("personen")
    .select("id, name, email, rolle, aktiv")
    .order("name")
    .limit(500);
  if (error || !data) throw new Error(`personen lesen: ${error?.message}`);
  return (
    <main>
      <Navigation />
      <h1>Personen</h1>
      <PersonenTabelle personen={data as PersonZeile[]} />
    </main>
  );
}
