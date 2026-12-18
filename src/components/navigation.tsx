import Link from "next/link";

export function Navigation() {
  return (
    <nav aria-label="Verwaltung">
      <Link href="/geraete">Geräte</Link> <Link href="/personen">Personen</Link>
    </nav>
  );
}
