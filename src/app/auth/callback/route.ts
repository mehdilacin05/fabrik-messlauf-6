import { NextResponse } from "next/server";
import { appSchema, serverClient } from "@/lib/supabase";
import { ursprung } from "@/lib/ursprung";

export const dynamic = "force-dynamic";

// Rückkehr von Microsoft: Code gegen Sitzung tauschen, dann Personenzeile anlegen (nur Firmen-Maildomain, sonst abmelden).
// Ziel der Weiterleitung ist immer "/", nie ein Wert aus der Anfrage (kein Open Redirect).
export async function GET(req: Request) {
  const basis = ursprung(req.headers);
  const fehler = (art: string) =>
    NextResponse.redirect(`${basis}/login?fehler=${art}`, 303);
  const code = new URL(req.url).searchParams.get("code");
  if (!code) return fehler("anmeldung");
  const supabase = await serverClient();
  const tausch = await supabase.auth.exchangeCodeForSession(code);
  if (tausch.error) {
    console.error(
      "anmeldung: Code-Tausch fehlgeschlagen",
      tausch.error.message,
    );
    return fehler("anmeldung");
  }
  const { error } = await supabase.schema(appSchema()).rpc("profil_anlegen");
  if (error) {
    await supabase.auth.signOut();
    if (error.message === "nicht_erlaubt" || error.code === "42501")
      return fehler("nicht_erlaubt");
    console.error("anmeldung: profil_anlegen fehlgeschlagen", error.message);
    return fehler("anmeldung");
  }
  return NextResponse.redirect(`${basis}/`, 303);
}
