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

test('@schritt-6 Mitarbeiter sieht nur eigene Geräte, nicht die der Kollegin', async ({ page, browser }) => {
  const v = await nutzer('verwaltung', 'vera');
  const mia = await nutzer('mitarbeiter', 'mia');
  const max = await nutzer('mitarbeiter', 'max');
  const snMia = seriennummer();
  const snMax = seriennummer();

  await anmelden(page, v);
  for (const [sn, p] of [[snMia, mia], [snMax, max]] as const) {
    await erfassen(page, 'handy', 'Handy', sn);
    await page.getByRole('link', { name: sn }).click();
    await page.getByRole('button', { name: 'Ausgeben' }).click();
    await page.getByLabel('Person').selectOption({ label: p.name });
    await page.getByRole('button', { name: 'Bestätigen' }).click();
  }

  const ctx = await browser.newContext();
  const seite = await ctx.newPage();
  await anmelden(seite, mia);
  await seite.goto('/meine-geraete');
  await expect(seite.getByText(snMia)).toBeVisible();
  await expect(seite.getByText(snMax)).toHaveCount(0);
  await ctx.close();
});

test('@schritt-6 Suche und Filter grenzen die Liste ein', async ({ page }) => {
  const v = await nutzer('verwaltung', 'vera');
  await anmelden(page, v);
  const sn = seriennummer();
  await erfassen(page, 'headset', 'Suchtest-Headset', sn);
  await page.getByLabel('Suche').fill('Suchtest-Headset');
  await expect(page.getByText(sn)).toBeVisible();
  await page.getByLabel('Kategorie-Filter').selectOption('monitor');
  await expect(page.getByText(sn)).toHaveCount(0);
});

test('@smoke @schritt-6 Liste ist mobil ohne waagerechtes Scrollen bedienbar', async ({ page }) => {
  const v = await nutzer('verwaltung', 'vera');
  await page.setViewportSize({ width: 375, height: 700 });
  await anmelden(page, v);
  await page.goto('/geraete');
  const breit = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(breit).toBe(false);
});
