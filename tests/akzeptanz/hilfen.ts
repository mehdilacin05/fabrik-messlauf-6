// Hilfen für Akzeptanztests (kein Test). Nutzer entstehen über den Service-Schlüssel des Wegwerf-Stacks (app-e2e).
import { createClient } from '@supabase/supabase-js';
import type { Page } from '@playwright/test';

const admin = () => createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
const domain = () => process.env.FIRMEN_MAILDOMAIN ?? 'firma.test';

export async function nutzer(rolle: 'verwaltung' | 'mitarbeiter', name: string) {
  const email = `${name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@${domain()}`;
  const passwort = `Pw-${Math.random().toString(36).slice(2)}-Aa1`;
  const a = admin();
  const { data, error } = await a.auth.admin.createUser({
    email, password: passwort, email_confirm: true,
    app_metadata: { provider: 'azure', providers: ['azure'] },
    user_metadata: { name },
  });
  if (error) throw error;
  // Personenzeile wie bei der ersten Anmeldung; die Rolle setzt der Test direkt (Service-Rolle).
  await a.schema(process.env.APP_SCHEMA!).from('personen').upsert({ id: data.user.id, name, email, rolle, aktiv: true });
  return { id: data.user.id, email, passwort, name };
}

// Wie im Gerüst vorgesehen: signInWithPassword im Wegwerf-Stack, danach Cookie-Sitzung der App.
export async function anmelden(page: Page, n: { email: string; passwort: string }) {
  await page.goto('/login');
  const res = await page.request.post('/auth/test-login', { data: { email: n.email, passwort: n.passwort } });
  if (!res.ok()) throw new Error(`Testanmeldung scheitert: ${res.status()}`);
}

export const seriennummer = () => `SN-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
