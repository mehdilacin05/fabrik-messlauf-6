import { NextResponse } from "next/server";
import { serverClient } from "@/lib/supabase";
import { ursprung } from "@/lib/ursprung";

export const dynamic = "force-dynamic";

// Startet die Microsoft-Anmeldung (Authorization Code mit PKCE; das Verifier-Cookie setzt @supabase/ssr).
export async function POST(req: Request) {
  const basis = ursprung(req.headers);
  const supabase = await serverClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "azure",
    options: {
      redirectTo: `${basis}/auth/callback`,
      scopes: "email",
      skipBrowserRedirect: true,
    },
  });
  if (error || !data.url) {
    console.error("anmeldung: OAuth-Start fehlgeschlagen", error?.message);
    return NextResponse.redirect(`${basis}/login?fehler=anmeldung`, 303);
  }
  return NextResponse.redirect(data.url, 303);
}
