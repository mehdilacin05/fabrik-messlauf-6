import { test, expect } from '@playwright/test';

test('@smoke @schritt-1 Health meldet 200 mit Commit-SHA', async ({ request }) => {
  const res = await request.get('/health');
  expect(res.status()).toBe(200);
  expect((await res.json()).revision).toMatch(/^[0-9a-f]{7,40}$|^dev$/);
});
