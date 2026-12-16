// Next.js-Proxy (früher Middleware): jede Seite außer den offenen verlangt eine gültige Sitzung, sonst Weiterleitung auf /login.
// Offen: /login, /auth/*, /health. /api/aktion/* antwortet selbst mit nicht_angemeldet (JSON statt Weiterleitung).
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { lies } from "@/lib/konfig";
import { ursprung } from "@/lib/ursprung";

const OFFEN = /^\/(login|auth|health|api\/aktion)(\/|$)/;

export async function proxy(request: NextRequest) {
  if (OFFEN.test(request.nextUrl.pathname)) return NextResponse.next();
  let antwort = NextResponse.next({ request });
  const supabase = createServerClient(
    lies("SUPABASE_URL"),
    lies("SUPABASE_PUBLISHABLE_KEY"),
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (liste) => {
          for (const { name, value } of liste) request.cookies.set(name, value);
          antwort = NextResponse.next({ request });
          for (const { name, value, options } of liste)
            antwort.cookies.set(name, value, options);
        },
      },
    },
  );
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims)
    return NextResponse.redirect(
      new URL("/login", ursprung(request.headers)),
      303,
    );
  return antwort;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
