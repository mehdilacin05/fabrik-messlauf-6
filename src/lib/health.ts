// /health: 200 nur, wenn die Daten-API (PostgREST) das Schema der App erreicht. Sonst 503, ohne Interna nach außen.
type Env = Record<string, string | undefined>;
type Ergebnis = {
  status: 200 | 503;
  body: { status: "ok" | "datenbank" | "konfiguration"; revision: string };
};

export async function pruefeHealth(
  env: Env,
  fetchFn: typeof fetch = fetch,
): Promise<Ergebnis> {
  // standardwert: "dev" für lokale Läufe ohne Image-Build (Dockerfile setzt GIT_SHA=unbekannt)
  const sha = env.GIT_SHA;
  const revision = sha && sha !== "unbekannt" ? sha : "dev";
  const {
    SUPABASE_URL: url,
    SUPABASE_PUBLISHABLE_KEY: key,
    APP_SCHEMA: schema,
  } = env;
  if (!url || !key || !schema)
    return { status: 503, body: { status: "konfiguration", revision } };
  try {
    const res = await fetchFn(`${url.replace(/\/$/, "")}/rest/v1/`, {
      headers: { apikey: key, "Accept-Profile": schema },
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (res.ok) return { status: 200, body: { status: "ok", revision } };
    console.error(`health: Daten-API antwortet ${res.status}`);
  } catch (fehler) {
    console.error(
      "health: Daten-API nicht erreichbar",
      fehler instanceof Error ? fehler.message : fehler,
    );
  }
  return { status: 503, body: { status: "datenbank", revision } };
}
