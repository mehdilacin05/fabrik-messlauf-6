// Pflicht-Variable lesen. Fehlt sie, scheitert der Aufruf laut (kein Standardwert, nie bei Sicherheit).
export function lies(
  name: string,
  env: Record<string, string | undefined> = process.env,
): string {
  const wert = env[name];
  if (!wert) throw new Error(`Umgebungsvariable ${name} fehlt`);
  return wert;
}
