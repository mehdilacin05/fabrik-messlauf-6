import { test, expect } from '@playwright/test';
import { nutzer, anmelden, seriennummer } from './hilfen';

test('@schritt-4 ohne Anmeldung leitet jede Seite auf /login', async ({ page }) => {
  for (const pfad of ['/geraete', '/meine-geraete', '/personen']) {
    await page.goto(pfad);
    await expect(page).toHaveURL(/\/login/);
  }
});

test('@smoke @schritt-4 Login-Seite bietet Anmeldung mit Microsoft', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: /Microsoft/i })).toBeVisible();
});

test('@schritt-4 Mitarbeiter darf keine Verwaltungsaktion ausführen', async ({ page }) => {
  const m = await nutzer('mitarbeiter', 'mia');
  await anmelden(page, m);
  const res = await page.request.post('/api/aktion/geraet_erfassen', {
    data: { id: crypto.randomUUID(), kategorie: 'laptop', bezeichnung: 'X', seriennummer: seriennummer() },
  });
  expect((await res.json()).code).toBe('nicht_erlaubt');
});

test('@schritt-4 Verwaltung: ungültige Eingabe liefert Code ungueltig', async ({ page }) => {
  const v = await nutzer('verwaltung', 'vera');
  await anmelden(page, v);
  const res = await page.request.post('/api/aktion/geraet_erfassen', {
    data: { id: crypto.randomUUID(), kategorie: 'toaster', bezeichnung: '', seriennummer: '' },
  });
  expect(await res.json()).toEqual({ ok: false, code: 'ungueltig' });
});

test('@schritt-4 ohne Sitzung liefert die Aktion nicht_angemeldet', async ({ request }) => {
  const res = await request.post('/api/aktion/geraet_erfassen', { data: {} });
  expect((await res.json()).code).toBe('nicht_angemeldet');
});
