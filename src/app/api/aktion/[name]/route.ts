import { HTTP_STATUS, fuehreAktionAus, type Code } from "@/lib/aktion";
import { umgebungVon } from "@/lib/aktion-umgebung";
import { AKTIONEN } from "@/lib/aktionen";
import { serverClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const antwort = (code: Code, status = HTTP_STATUS[code]) =>
  Response.json(
    { ok: false, code },
    { status, headers: { "Cache-Control": "no-store" } },
  );

export async function POST(
  req: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params;
  if (!Object.hasOwn(AKTIONEN, name)) return antwort("nicht_gefunden");
  // CSRF: Browser senden bei Cross-Site-Posts Origin; fremde Origin wird abgewiesen (zusätzlich SameSite-Cookie, JSON-Pflicht).
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin) {
    let originHost: string | null = null;
    try {
      originHost = new URL(origin).host; // "null" (opake Origin) wirft: abweisen
    } catch {
      originHost = null;
    }
    if (originHost !== host) return antwort("nicht_erlaubt");
  }
  const supabase = await serverClient();
  const ergebnis = await fuehreAktionAus(
    AKTIONEN[name],
    async () => {
      if (!req.headers.get("content-type")?.startsWith("application/json"))
        throw new Error("kein JSON");
      return req.json();
    },
    umgebungVon(supabase),
  );
  return Response.json(ergebnis, {
    status: ergebnis.ok ? 200 : HTTP_STATUS[ergebnis.code],
    headers: { "Cache-Control": "no-store" },
  });
}
