const MELDUNG: Record<string, string> = {
  nicht_erlaubt: "Dieses Konto ist für das Geräte-Inventar nicht zugelassen.",
  anmeldung: "Die Anmeldung ist fehlgeschlagen. Bitte noch einmal versuchen.",
};

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ fehler?: string }>;
}) {
  const { fehler } = await searchParams;
  const text =
    fehler && Object.hasOwn(MELDUNG, fehler) ? MELDUNG[fehler] : null;
  return (
    <main>
      <h1>Geräte-Inventar</h1>
      {text && <p role="alert">{text}</p>}
      <form action="/auth/anmelden" method="post">
        <button type="submit">Mit Microsoft anmelden</button>
      </form>
    </main>
  );
}
