import { afterEach, describe, expect, it, vi } from "vitest";
import type { SummaryFilm } from "@/domain/summary";
import { SKETCH_KINDS } from "@/domain/summary";
import { conciseSummary } from "@/providers/video/concise";
import { createJson2VideoProvider, movieBody } from "@/providers/video/json2video";

const KEY = "super-secret-json2";

const film: SummaryFilm = {
  matchId: "harbor-cup-final",
  competition: "Harbor Cup",
  venue: "Marina Oval",
  scenes: SKETCH_KINDS.map((kind) => ({
    id: kind,
    kind,
    headline: kind === "toss" ? "A & B" : kind.toUpperCase(),
    caption: "A clean line.",
    narration: kind === "wicket" ? "Place a bet on 99." : "The chase is on.",
    durationSec: 4,
    audioSrc: null,
  })),
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("JSON2Video movie", () => {
  it("draws each sketch on cream paper and speaks with Azure", () => {
    const allowed = new Set<string>();
    const movie = movieBody(film, "hi-IN", allowed);
    expect(movie).toMatchObject({ resolution: "custom", width: 1280, height: 720, quality: "high" });
    expect(movie.scenes).toHaveLength(SKETCH_KINDS.length);
    for (const kind of SKETCH_KINDS) {
      const scene = movie.scenes.find((item) => item.elements[0]?.html?.includes(`data-kind="${kind}"`));
      expect(scene?.duration).toBe(-1);
      expect(scene?.elements[1]).toMatchObject({ type: "voice", model: "azure", voice: "hi-IN-SwaraNeural" });
      expect(scene?.elements[0]?.html).toContain("#f4efe2");
      expect(scene?.elements[0]?.html).toContain("color:#161616");
    }
    const toss = movie.scenes[0]?.elements[0]?.html ?? "";
    expect(toss).toContain("A &amp; B");
    expect(toss).not.toContain("A & B<");
    const wicket = movie.scenes.find((item) => item.elements[0]?.html?.includes('data-kind="wicket"'));
    expect(wicket?.elements[1]?.text).toBe("A clean line.");
    expect(wicket?.elements[1]?.text).not.toMatch(/bet/i);
    expect(JSON.stringify(movie)).not.toContain(KEY);
  });

  it("replaces a blank line with the safe beat", () => {
    const quiet: SummaryFilm = {
      ...film,
      scenes: [{ ...film.scenes[0]!, narration: "   ", caption: "   ", headline: "TOSS" }],
    };
    const movie = movieBody(quiet, "en-IN", new Set());
    expect(movie.scenes[0]?.elements[1]).toMatchObject({ voice: "en-IN-NeerjaNeural", text: "The match turns." });
    expect(movie.scenes[0]?.duration).toBe(-1);
  });

  it("starts a movie without leaking the key when the host answers with it", async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>)["x-api-key"]).toBe(KEY);
      expect(init?.signal).toBeTruthy();
      return new Response(JSON.stringify({ success: false, error: `bad ${KEY}` }), { status: 500 });
    });
    const provider = createJson2VideoProvider({ JSON2VIDEO_API_KEY: KEY }, fetchImpl as typeof fetch);
    await expect(provider.start(film, { language: "en-IN", allowed: new Set() })).rejects.toThrow(/bad \[redacted\]/);
    await expect(provider.start(film, { language: "en-IN", allowed: new Set() })).rejects.not.toThrow(new RegExp(KEY));
  });

  it("reads a finished movie", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        success: true,
        movie: { success: true, status: "done", message: "", project: "abcd1234", url: "https://cdn.example/film.mp4", duration: 12, size: 1, rendering_time: 4 },
      }),
    );
    const provider = createJson2VideoProvider({ JSON2VIDEO_API_KEY: KEY }, fetchImpl as typeof fetch);
    await expect(provider.status("abcd1234")).resolves.toEqual({
      state: "done",
      url: "https://cdn.example/film.mp4",
      durationSec: 12,
      message: "",
      remainingQuotaSec: undefined,
    });
  });

  it("caps a long film at six scenes and a minute", () => {
    const long: SummaryFilm = {
      ...film,
      scenes: Array.from({ length: 8 }, (_, index) => ({ ...film.scenes[0]!, id: `s${index}`, durationSec: 12 })),
    };
    const short = conciseSummary(long);
    expect(short.scenes.length).toBeLessThanOrEqual(6);
    expect(short.scenes.reduce((sum, scene) => sum + scene.durationSec, 0)).toBeLessThanOrEqual(60);
  });
});
