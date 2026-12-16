import { test, expect } from '@playwright/test';

// Pfade, die es nie geben darf (Sicherheitstest 12).
for (const pfad of ['v1', 'beta', 'test', 'admin', 'swagger', 'openapi.json', 'metrics', '.env', '.git/config']) {
  test(`@schritt-7 @smoke Pfad /${pfad} liefert nie 200 mit Inhalt`, async ({ request }) => {
    const res = await request.get(`/${pfad}`, { maxRedirects: 0 });
    expect([301, 302, 303, 307, 308, 401, 403, 404]).toContain(res.status());
  });
}

test('@schritt-7 @smoke ohne Login liefert jede Seite eine Weiterleitung statt Daten', async ({ request }) => {
  for (const pfad of ['/geraete', '/meine-geraete', '/personen']) {
    const res = await request.get(pfad, { maxRedirects: 0 });
    expect([302, 303, 307, 401]).toContain(res.status());
  }
});
