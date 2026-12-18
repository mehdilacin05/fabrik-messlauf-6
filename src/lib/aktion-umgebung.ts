// Verbindet den Umschlag (src/lib/aktion.ts) mit der echten Sitzung und Datenbank des Aufrufers.
import type { Umgebung } from "./aktion";
import { appSchema, type Client } from "./supabase";

export function umgebungVon(supabase: Client): Umgebung {
  const schema = () => supabase.schema(appSchema());
  return {
    async benutzerId() {
      // getClaims prüft das Token (nie getSession: liest das Cookie ungeprüft)
      const { data, error } = await supabase.auth.getClaims();
      if (error || !data?.claims.sub) return null;
      return data.claims.sub;
    },
    async person(id) {
      const { data, error } = await schema()
        .from("personen")
        .select("rolle, aktiv")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(`personen lesen: ${error.message}`);
      return data;
    },
    db: {
      async rpc(name, args) {
        const { error } = await schema().rpc(name, args);
        return { error };
      },
      async geraetStammdaten(id, werte) {
        const { data, error } = await schema()
          .from("geraete")
          .update(werte)
          .eq("id", id)
          .select("id");
        return { gefunden: !!data && data.length > 0, error };
      },
    },
  };
}
