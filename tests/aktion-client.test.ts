import { afterEach, describe, expect, it, vi } from "vitest";
import { FACHCODES } from "../src/lib/aktion";
import { meldung, sendeAktion } from "../src/lib/aktion-client";

afterEach(() => vi.unstubAllGlobals());

describe("meldung", () => {
  it("kennt jeden Fachcode mit eigenem Text", () => {
    const standard = meldung("unbekannt");
    for (const c of FACHCODES) expect(meldung(c)).not.toBe(standard);
  });
  it("Seriennummer-Fehler nennt „Seriennummer“ und „vergeben“", () => {
    expect(meldung("seriennummer_vergeben")).toMatch(/Seriennummer.*vergeben/);
  });
});

describe("sendeAktion", () => {
  it("meldet Erfolg", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ ok: true }));
    expect(await sendeAktion("geraet_erfassen", {})).toEqual({ ok: true });
  });
  it("reicht den Fehlercode durch", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json({ ok: false, code: "konflikt" }, { status: 409 }),
    );
    expect(await sendeAktion("geraet_ausgeben", {})).toEqual({
      ok: false,
      code: "konflikt",
    });
  });
  it("Netzfehler oder kaputte Antwort ist intern, nie Erfolg", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("offline");
    });
    expect(await sendeAktion("x", {})).toEqual({ ok: false, code: "intern" });
    vi.stubGlobal("fetch", async () => new Response("<html>"));
    expect(await sendeAktion("x", {})).toEqual({ ok: false, code: "intern" });
  });
});
