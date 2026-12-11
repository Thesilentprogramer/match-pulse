import { buildGroundedSnapshot } from "@/domain/grounding";
import { buildMatchStory } from "@/domain/story";
import { allowedSummaryNumbers, buildMatchSummary } from "@/domain/summary";
import { mp4UnavailableResponse } from "@/lib/host";
import { livePoller } from "@/providers/live/poller";
import { conciseSummary } from "@/providers/video/concise";
import { createJson2VideoProvider, Json2VideoError, PROJECT_ID } from "@/providers/video/json2video";
import { allowRender, readProject, readRender, renderTtl, saveRender } from "@/providers/video/render-cache";
import type { RenderLanguage } from "@/providers/video/types";

const QUOTA_MESSAGE = "MP4 render quota is used up.";

export async function startHostedRender(request: Request): Promise<Response> {
  if (!process.env.JSON2VIDEO_API_KEY) return mp4UnavailableResponse();
  const json = (await request.json().catch(() => null)) as { matchId?: unknown; language?: unknown } | null;
  const matchId = typeof json?.matchId === "string" ? json.matchId.trim() : "";
  if (!matchId || matchId.length > 80) return Response.json({ error: "Send a match id." }, { status: 400 });
  const language: RenderLanguage = json?.language === "hi-IN" ? "hi-IN" : "en-IN";
  let snap: Awaited<ReturnType<typeof livePoller.getMatch>>;
  try {
    snap = await livePoller.getMatch(matchId);
  } catch (error) {
    return Response.json({ error: publicError(error) }, { status: 502 });
  }
  const film = conciseSummary(buildMatchSummary({ meta: snap.meta, deliveries: snap.deliveries }));
  const story = buildMatchStory({ meta: snap.meta, deliveries: snap.deliveries, picks: [] });
  const allowed = allowedSummaryNumbers(story, buildGroundedSnapshot(snap.meta, snap.deliveries));
  const last = snap.deliveries.at(-1)?.seq ?? 0;
  const key = `${matchId}:${last}:${language}`;
  const now = Date.now();
  const cached = readRender(key, now);
  if (cached?.state === "done" && cached.url) return Response.json({ state: "done", url: cached.url });
  if (cached?.state === "running") return Response.json({ project: cached.project });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowRender(ip, now)) return Response.json({ error: "Too many MP4 renders this hour." }, { status: 429 });
  try {
    const started = await createJson2VideoProvider({ JSON2VIDEO_API_KEY: process.env.JSON2VIDEO_API_KEY }).start(film, { language, allowed });
    saveRender({ key, project: started.project, state: "running", expiresAt: renderTtl(now) });
    return Response.json({ project: started.project });
  } catch (error) {
    return upstreamResponse(error);
  }
}

export async function statusHostedRender(project: string): Promise<Response> {
  if (!PROJECT_ID.test(project)) return Response.json({ error: "Unknown project." }, { status: 400 });
  if (!process.env.JSON2VIDEO_API_KEY) return mp4UnavailableResponse();
  const now = Date.now();
  try {
    const status = await createJson2VideoProvider({ JSON2VIDEO_API_KEY: process.env.JSON2VIDEO_API_KEY }).status(project);
    const existing = readProject(project, now);
    if (existing) {
      saveRender({
        ...existing,
        state: status.state,
        url: status.url ?? existing.url,
        durationSec: status.durationSec,
        message: status.message,
        expiresAt: existing.expiresAt,
      });
    }
    return Response.json({
      state: status.state,
      url: status.url,
      durationSec: status.durationSec,
      message: status.message,
      remainingQuotaSec: status.remainingQuotaSec,
    });
  } catch (error) {
    return upstreamResponse(error);
  }
}

function upstreamResponse(error: unknown): Response {
  if (error instanceof Json2VideoError && (error.status === 402 || error.status === 403 || /quota/i.test(error.message))) {
    return Response.json({ error: QUOTA_MESSAGE }, { status: 402 });
  }
  return Response.json({ error: publicError(error) }, { status: 502 });
}

function publicError(error: unknown): string {
  const message = error instanceof Error ? error.message : "MP4 render failed.";
  return message.replace(/x-api-key[^\s]*/gi, "[redacted]").slice(0, 240) || "MP4 render failed.";
}
