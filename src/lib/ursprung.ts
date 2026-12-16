// Öffentliche Adresse der App aus den Anfrage-Headern (hinter Traefik ist die Adresse der Anfrage die interne).
// Wird nur für Weiterleitungen und Origin-Vergleich genutzt; Microsoft/GoTrue prüfen redirectTo gegen ihre Erlaubnisliste.
export function ursprung(headers: Headers): string {
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  if (!host) throw new Error("Anfrage ohne Host-Header");
  // standardwert: http für lokale Läufe; Traefik setzt x-forwarded-proto
  const proto = headers.get("x-forwarded-proto") === "https" ? "https" : "http";
  return `${proto}://${host}`;
}
