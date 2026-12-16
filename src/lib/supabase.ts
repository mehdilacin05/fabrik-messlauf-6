import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { lies } from "./konfig";

/** Supabase-Client mit der Cookie-Sitzung des Aufrufers. `schreibbar` false: Server-Komponenten dürfen keine Cookies setzen. */
export async function serverClient(schreibbar = true) {
  const jar = await cookies();
  return createServerClient(
    lies("SUPABASE_URL"),
    lies("SUPABASE_PUBLISHABLE_KEY"),
    {
      cookies: {
        getAll: () => jar.getAll(),
        setAll: (liste) => {
          if (!schreibbar) return; // das Proxy hat die Sitzung schon erneuert
          for (const { name, value, options } of liste)
            jar.set(name, value, options);
        },
      },
    },
  );
}

export type Client = Awaited<ReturnType<typeof serverClient>>;
export const appSchema = () => lies("APP_SCHEMA");
