import { pruefeHealth } from "@/lib/health";

export const dynamic = "force-dynamic";

export async function GET() {
  const { status, body } = await pruefeHealth(process.env);
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
