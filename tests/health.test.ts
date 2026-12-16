import { describe, expect, it, vi } from "vitest";
import { pruefeHealth } from "../src/lib/health";

const env = {
  SUPABASE_URL: "http://db.test",
  SUPABASE_PUBLISHABLE_KEY: "pk",
  APP_SCHEMA: "inventar",
  GIT_SHA: "abc1234",
};

describe("pruefeHealth", () => {
  it("200 mit revision, wenn die Datenbank antwortet (Schema aus APP_SCHEMA)", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }));
    const r = await pruefeHealth(env, fetchFn as unknown as typeof fetch);
    expect(r).toEqual({
      status: 200,
      body: { status: "ok", revision: "abc1234" },
    });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("http://db.test/rest/v1/");
    expect((init.headers as Record<string, string>)["Accept-Profile"]).toBe(
      "inventar",
    );
    expect((init.headers as Record<string, string>).apikey).toBe("pk");
  });

  it("503, wenn die Datenbank mit Fehler antwortet", async () => {
    const r = await pruefeHealth(
      env,
      (async () => new Response("x", { status: 502 })) as typeof fetch,
    );
    expect(r).toEqual({
      status: 503,
      body: { status: "datenbank", revision: "abc1234" },
    });
  });

  it("503, wenn die Datenbank nicht erreichbar ist", async () => {
    const r = await pruefeHealth(env, (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch);
    expect(r.status).toBe(503);
    expect(r.body.status).toBe("datenbank");
  });

  it("503, wenn die Konfiguration fehlt (laut scheitern, kein Standardwert)", async () => {
    const r = await pruefeHealth(
      { GIT_SHA: "abc1234" },
      (async () => new Response("{}")) as typeof fetch,
    );
    expect(r).toEqual({
      status: 503,
      body: { status: "konfiguration", revision: "abc1234" },
    });
  });

  it("revision ist 'dev' ohne Commit-SHA", async () => {
    const r = await pruefeHealth(
      {},
      (async () => new Response("{}")) as typeof fetch,
    );
    expect(r.body.revision).toBe("dev");
    const r2 = await pruefeHealth(
      { GIT_SHA: "unbekannt" },
      (async () => new Response("{}")) as typeof fetch,
    );
    expect(r2.body.revision).toBe("dev");
  });
});
