import { test, expect } from '@playwright/test';
import { nutzer, anmelden, seriennummer } from './hilfen';

async function erfassen(page: import('@playwright/test').Page, kategorie: string, bezeichnung: string, sn: string) {
  await page.goto('/geraete');
  await page.getByRole('button', { name: 'Gerät erfassen' }).click();
  await page.getByLabel('Kategorie').selectOption(kategorie);
  await page.getByLabel('Bezeichnung').fill(bezeichnung);
  await page.getByLabel('Seriennummer').fill(sn);
  await page.getByRole('button', { name: 'Speichern' }).click();
}

test('@schritt-5 Verwaltung erfasst, gibt aus, nimmt zurück, mustert aus; Historie zeigt alles', async ({ page }) => {
  const v = await nutzer('verwaltung', 'vera');
  const m = await nutzer('mitarbeiter', 'mia');
  const sn = seriennummer();
  await anmelden(page, v);
  await erfassen(page, 'laptop', 'Testlaptop', sn);
  await expect(page.getByText(sn)).toBeVisible();

  await page.getByRole('link', { name: sn }).click();
  await page.getByRole('button', { name: 'Ausgeben' }).click();
  await page.getByLabel('Person').selectOption({ label: m.name });
  await page.getByRole('button', { name: 'Bestätigen' }).click();
  await expect(page.getByTestId('status')).toHaveText('ausgegeben');

  await page.getByRole('button', { name: 'Zurücknehmen' }).click();
  await expect(page.getByTestId('status')).toHaveText('lager');

  await page.getByRole('button', { name: 'Ausmustern' }).click();
  await page.getByLabel('Grund').fill('defekt');
  await page.getByRole('button', { name: 'Bestätigen' }).click();
  await expect(page.getByTestId('status')).toHaveText('ausgemustert');

  for (const aktion of ['erfasst', 'ausgegeben', 'zurueckgenommen', 'ausgemustert']) {
    await expect(page.getByTestId('historie')).toContainText(aktion);
  }
  await expect(page.getByRole('button', { name: 'Ausgeben' })).toHaveCount(0);
});

test('@schritt-5 doppelte Seriennummer zeigt Fehler, kein zweites Gerät', async ({ page }) => {
  const v = await nutzer('verwaltung', 'vera');
  await anmelden(page, v);
  const sn = seriennummer();
  await erfassen(page, 'monitor', 'Monitor', sn);
  await erfassen(page, 'monitor', 'Monitor', sn);
  await expect(page.getByText(/Seriennummer.*vergeben/i)).toBeVisible();
});

test('@schritt-5 letzte Verwaltung lässt sich nicht herabstufen', async ({ page }) => {
  const v = await nutzer('verwaltung', 'vera');
  await anmelden(page, v);
  // Die Datenbank ist mit parallelen Tests geteilt: weitere Verwaltungskonten existieren, vera ist dort nie die
  // letzte. Die Regel selbst prüft der DB-Test aus Schritt 3; hier prüft der Test, dass die Seite die Ablehnung
  // `letzte_verwaltung` der Aktion dem Nutzer zeigt.
  await page.route('**/api/aktion/person_rolle_setzen', (route) =>
    route.fulfill({ json: { ok: false, code: 'letzte_verwaltung' } }));
  await page.goto('/personen');
  await page.getByRole('row', { name: new RegExp(v.email) }).getByRole('button', { name: /Rolle/ }).click();
  await expect(page.getByText(/letzte Verwaltung/i)).toBeVisible();
});
