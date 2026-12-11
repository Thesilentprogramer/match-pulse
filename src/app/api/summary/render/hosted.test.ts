import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as renderSummary } from "@/app/api/summary/render/route";
import { GET as renderStatus } from "@/app/api/summary/render/[project]/route";
import { resetRenderCache } from "@/providers/video/render-cache";

const KEY = "super-secret-json2";

function post(body: unknown, ip = "203.0.113.10"): Promise<Response> {
  return renderSummary(
    new Request("http://127.0.0.1/api/summary/render", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify(body),
    }),
  );
}

function status(project: string): Promise<Response> {
  return renderStatus(new Request(`http://127.0.0.1/api/summary/render/${project}`), {
    params: Promise.resolve({ project }),
  });
}

beforeEach(() => {
  resetRenderCache();
  process.env.JSON2VIDEO_API_KEY = KEY;
});

afterEach(() => {
  delete process.env.JSON2VIDEO_API_KEY;
  vi.unstubAllGlobals();
  resetRenderCache();
});

describe("hosted summary render", () => {
  it("returns 501 when the key is missing", async () => {
    delete process.env.JSON2VIDEO_API_KEY;
    const response = await post({ matchId: "harbor-cup-final", language: "en-IN" });
    expect(response.status).toBe(501);
    const body = (await response.json()) as { unavailable: boolean };
    expect(body.unavailable).toBe(true);
  });

  it("starts a short movie, then serves the cached url", async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, method: init?.method ?? "GET", body: typeof init?.body === "string" ? init.body : undefined });
        if (init?.method === "POST") return Response.json({ success: true, project: "abcd1234", timestamp: "2026-12-11T00:00:00Z" });
        return Response.json({
          success: true,
          movie: { success: true, status: "done", message: "", project: "abcd1234", url: "https://cdn.example/film.mp4", duration: 18, size: 10, rendering_time: 6 },
          remaining_quota: { time: 580 },
        });
      }),
    );
    const started = await post({ matchId: "harbor-cup-final", language: "en-IN" });
    expect(started.status).toBe(200);
    expect(await started.json()).toEqual({ project: "abcd1234" });
    const movie = JSON.parse(calls[0]?.body ?? "{}") as { scenes: unknown[] };
    expect(movie.scenes.length).toBeGreaterThan(0);
    expect(movie.scenes.length).toBeLessThanOrEqual(6);
    expect(JSON.stringify(movie)).not.toContain(KEY);

    const running = await status("abcd1234");
    expect(running.status).toBe(200);
    const done = (await running.json()) as { state: string; url: string; durationSec: number };
    expect(done.state).toBe("done");
    expect(done.url).toBe("https://cdn.example/film.mp4");
    expect(done.durationSec).toBe(18);

    const again = await post({ matchId: "harbor-cup-final", language: "en-IN" });
    expect(await again.json()).toEqual({ state: "done", url: "https://cdn.example/film.mp4" });
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(1);
  });

  it("maps a quota response to 402 and rejects a bad project id", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("quota exceeded", { status: 402 })));
    const response = await post({ matchId: "harbor-cup-final", language: "hi-IN" }, "203.0.113.11");
    expect(response.status).toBe(402);
    expect(await response.json()).toEqual({ error: "MP4 render quota is used up." });
    const bad = await status("nope");
    expect(bad.status).toBe(400);
  });

  it("reports running and error without calling out for an illegal id", async () => {
    let polls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "POST") return Response.json({ success: true, project: "abcd1234", timestamp: "2026-12-11T00:00:00Z" });
        polls += 1;
        const movieStatus = polls === 1 ? "running" : "error";
        return Response.json({
          success: true,
          movie: { success: false, status: movieStatus, message: movieStatus === "error" ? "render failed" : "working", project: "abcd1234", url: null, duration: 0 },
        });
      }),
    );
    await post({ matchId: "harbor-cup-final" }, "203.0.113.12");
    const running = (await (await status("abcd1234")).json()) as { state: string; message: string };
    expect(running.state).toBe("running");
    expect(running.message).toBe("working");
    const failed = (await (await status("abcd1234")).json()) as { state: string; message: string };
    expect(failed.state).toBe("error");
    expect(failed.message).toBe("render failed");
  });
});
