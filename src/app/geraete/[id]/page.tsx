import { notFound } from "next/navigation";
import { z } from "zod";
import { Navigation } from "@/components/navigation";
import { verwaltungsSeite } from "@/lib/seite";
import { GeraetAktionen } from "./aktionen";

export const dynamic = "force-dynamic";

type Geraet = {
  id: string;
  kategorie: string;
  bezeichnung: string;
  seriennummer: string;
  status: string;
  ausmusterung_grund: string | null;
  besitzer: { name: string } | null;
};
type Eintrag = {
  id: string;
  aktion: string;
  grund: string | null;
  created_at: string;
  person: { name: string } | null;
  von: { name: string } | null;
};

export default async function GeraetSeite({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: roh } = await params;
  const id = z.uuid().safeParse(roh);
  if (!id.success) notFound();
  const { db } = await verwaltungsSeite();

  const { data: g, error } = await db
    .from("geraete")
    .select(
      "id, kategorie, bezeichnung, seriennummer, status, ausmusterung_grund, besitzer:personen(name)",
    )
    .eq("id", id.data)
    .maybeSingle();
  if (error) throw new Error(`geraet lesen: ${error.message}`);
  if (!g) notFound();
  const geraet = g as unknown as Geraet;

  const { data: h, error: hFehler } = await db
    .from("historie")
    .select(
      "id, aktion, grund, created_at, person:personen!person_id(name), von:personen!ausgefuehrt_von(name)",
    )
    .eq("geraet_id", id.data)
    .order("created_at", { ascending: true });
  if (hFehler) throw new Error(`historie lesen: ${hFehler.message}`);
  const historie = (h ?? []) as unknown as Eintrag[];

  // Nur ausgeben darf man an aktive Personen. shortcut: höchstens 500 Personen im Auswahlfeld, bei größerem Büro durch Suche ersetzen.
  const { data: personen, error: pFehler } = await db
    .from("personen")
    .select("id, name")
    .eq("aktiv", true)
    .order("name")
    .limit(500);
  if (pFehler) throw new Error(`personen lesen: ${pFehler.message}`);

  return (
    <main>
      <Navigation />
      <h1>{geraet.bezeichnung}</h1>
      <dl>
        <dt>Seriennummer</dt>
        <dd>{geraet.seriennummer}</dd>
        <dt>Kategorie</dt>
        <dd>{geraet.kategorie}</dd>
        <dt>Status</dt>
        <dd data-testid="status">{geraet.status}</dd>
        {geraet.besitzer && (
          <>
            <dt>Besitzer</dt>
            <dd>{geraet.besitzer.name}</dd>
          </>
        )}
        {geraet.ausmusterung_grund && (
          <>
            <dt>Ausmusterung</dt>
            <dd>{geraet.ausmusterung_grund}</dd>
          </>
        )}
      </dl>
      <GeraetAktionen
        geraet={geraet.id}
        status={geraet.status}
        personen={personen ?? []}
      />
      <h2>Historie</h2>
      <table data-testid="historie">
        <thead>
          <tr>
            <th>Zeitpunkt</th>
            <th>Aktion</th>
            <th>Person</th>
            <th>Von</th>
            <th>Grund</th>
          </tr>
        </thead>
        <tbody>
          {historie.map((e) => (
            <tr key={e.id}>
              <td>
                {new Date(e.created_at).toLocaleString("de-DE", {
                  timeZone: "Europe/Berlin",
                })}
              </td>
              <td>{e.aktion}</td>
              <td>{e.person?.name ?? ""}</td>
              <td>{e.von?.name ?? ""}</td>
              <td>{e.grund ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
