import { z } from "zod";
import { serverClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// Nur für Akzeptanztests im Wegwerf-Stack (tests/e2e/app.env: E2E_TESTLOGIN=ja): Passwort-Anmeldung, damit Playwright
// ohne Microsoft eine Sitzung bekommt. In prod nie aktiv, auch nicht mit gesetztem Schalter; sonst 404 wie jede unbekannte Route.
const erlaubt = () =>
  process.env.E2E_TESTLOGIN === "ja" && process.env.APP_ENV !== "prod";

export async function POST(req: Request) {
  if (!erlaubt()) return new Response("Not Found", { status: 404 });
  const eingabe = z
    .strictObject({ email: z.string().max(320), passwort: z.string().max(200) })
    .safeParse(await req.json());
  if (!eingabe.success) return Response.json({ ok: false }, { status: 400 });
  const supabase = await serverClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: eingabe.data.email,
    password: eingabe.data.passwort,
  });
  return Response.json({ ok: !error }, { status: error ? 401 : 200 });
}
