import { test, expect } from '@playwright/test';

// Läuft nur gegen Staging (echter Server mit TLS).
test('@schritt-7 @smoke @nur-staging HSTS gesetzt, keine Versions-Header', async ({ request, baseURL }) => {
  const res = await request.get('/health');
  expect(res.headers()['strict-transport-security']).toMatch(/max-age=\d+/);
  expect(res.headers()['x-powered-by']).toBeUndefined();
  expect(baseURL).toMatch(/^https:/);
});

test('@schritt-7 @smoke @nur-staging http leitet auf https um', async ({ request, baseURL }) => {
  const http = baseURL!.replace(/^https:/, 'http:');
  const res = await request.get(`${http}/health`, { maxRedirects: 0 });
  expect([301, 308]).toContain(res.status());
  expect(res.headers()['location']).toMatch(/^https:/);
});

test('@schritt-7 @smoke @nur-staging TRACE ist 405 und fremde Origin bekommt kein CORS', async ({ request }) => {
  const t = await request.fetch('/health', { method: 'TRACE' });
  expect(t.status()).toBe(405);
  const o = await request.get('/health', { headers: { Origin: 'https://evil.example' } });
  expect(o.headers()['access-control-allow-origin']).toBeUndefined();
});
