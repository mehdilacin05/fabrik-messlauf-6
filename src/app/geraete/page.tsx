import Link from "next/link";
import { Navigation } from "@/components/navigation";
import { verwaltungsSeite } from "@/lib/seite";
import { ErfassenFormular } from "./erfassen-formular";

export const dynamic = "force-dynamic";

type Zeile = {
  id: string;
  kategorie: string;
  bezeichnung: string;
  seriennummer: string;
  status: string;
  besitzer: { name: string } | null;
};

export default async function Geraete() {
  const { db } = await verwaltungsSeite();
  const { data, error } = await db
    .from("geraete")
    .select(
      "id, kategorie, bezeichnung, seriennummer, status, besitzer:personen(name)",
    )
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(`geraete lesen: ${error.message}`);
  const zeilen = (data ?? []) as unknown as Zeile[];
  return (
    <main>
      <Navigation />
      <h1>Geräte</h1>
      <ErfassenFormular />
      <table>
        <thead>
          <tr>
            <th>Seriennummer</th>
            <th>Kategorie</th>
            <th>Bezeichnung</th>
            <th>Status</th>
            <th>Besitzer</th>
          </tr>
        </thead>
        <tbody>
          {zeilen.map((g) => (
            <tr key={g.id}>
              <td>
                <Link href={`/geraete/${g.id}`}>{g.seriennummer}</Link>
              </td>
              <td>{g.kategorie}</td>
              <td>{g.bezeichnung}</td>
              <td>{g.status}</td>
              <td>{g.besitzer?.name ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
