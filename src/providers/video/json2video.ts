import { containsBannedLanguage } from "@/domain/guard";
import { validateGroundedAnswer } from "@/domain/grounding";
import type { SketchKind, SummaryFilm, SummaryScene } from "@/domain/summary";
import type { RenderLanguage, RenderStatus, VideoRenderProvider } from "@/providers/video/types";

const ENDPOINT = "https://api.json2video.com/v2/movies";
const PAPER = "#f4efe2";
const INK = "#161616";
const RED = "#e10000";

export const PROJECT_ID = /^[A-Za-z0-9]{8,32}$/;

export class Json2VideoError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "Json2VideoError";
    this.status = status;
  }
}

export function createJson2VideoProvider(env: { JSON2VIDEO_API_KEY?: string }, fetchImpl: typeof fetch = fetch): VideoRenderProvider {
  const key = env.JSON2VIDEO_API_KEY ?? "";
  return {
    async start(film, opts) {
      const body = movieBody(film, opts.language, opts.allowed);
      const payload = await callJson2Video(fetchImpl, key, ENDPOINT, {
        method: "POST",
        body: JSON.stringify(body),
      });
      const project = typeof payload.project === "string" ? payload.project : "";
      if (!payload.success || !PROJECT_ID.test(project)) {
        throw new Json2VideoError(502, "JSON2Video did not start a movie.");
      }
      return { project };
    },
    async status(project) {
      const payload = await callJson2Video(fetchImpl, key, `${ENDPOINT}?project=${encodeURIComponent(project)}`, {
        method: "GET",
      });
      return readStatus(payload);
    },
  };
}

export function movieBody(film: SummaryFilm, language: RenderLanguage, allowed: ReadonlySet<string>) {
  return {
    resolution: "custom",
    width: 1280,
    height: 720,
    quality: "high",
    scenes: film.scenes.map((scene) => sceneBody(scene, language, allowed)),
  };
}

function sceneBody(scene: SummaryScene, language: RenderLanguage, allowed: ReadonlySet<string>) {
  const narration = groundedLine(scene, allowed);
  return {
    duration: narration ? -1 : scene.durationSec,
    elements: [
      {
        type: "html",
        width: 1280,
        height: 720,
        html: sceneHtml(scene),
      },
      {
        type: "voice",
        model: "azure",
        voice: language === "hi-IN" ? "hi-IN-SwaraNeural" : "en-IN-NeerjaNeural",
        text: narration,
      },
    ],
  };
}

function groundedLine(scene: SummaryScene, allowed: ReadonlySet<string>): string {
  const narration = scene.narration.replace(/\s+/g, " ").trim();
  if (narration && validateGroundedAnswer(narration, allowed).ok) return narration;
  const caption = scene.caption.replace(/\s+/g, " ").trim();
  if (caption && validateGroundedAnswer(caption, allowed).ok && !containsBannedLanguage(caption)) return caption;
  const stripped = scene.narration.replace(/\d+(?:\.\d+)?/g, "").replace(/\s+/g, " ").trim();
  if (stripped && validateGroundedAnswer(stripped, allowed).ok && !containsBannedLanguage(stripped)) return stripped;
  return "The match turns.";
}

function sceneHtml(scene: SummaryScene): string {
  return `<div style="width:1280px;height:720px;background:${PAPER};color:${INK};font-family:Arial,sans-serif;overflow:hidden">
${sketchSvg(scene.kind)}
<div style="padding:8px 48px 0">
<div style="color:${INK};font-size:42px;font-weight:700;line-height:1.1">${escapeHtml(scene.headline)}</div>
<div style="color:#3a342c;font-size:24px;line-height:1.3;margin-top:8px">${escapeHtml(scene.caption)}</div>
</div>
</div>`;
}

function sketchSvg(kind: SketchKind): string {
  return `<svg viewBox="0 0 1280 460" width="1280" height="460" data-kind="${kind}">${SKETCH[kind]}</svg>`;
}

const stroke = `fill="none" stroke="${INK}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"`;

function figure(x: number, y: number, blue = false): string {
  const shirt = blue ? `<rect x="-26" y="48" width="52" height="70" rx="8" fill="#1d4e89"/>` : "";
  return `<g transform="translate(${x} ${y})"><circle cx="0" cy="0" r="28" fill="#fff" stroke="${INK}" stroke-width="8"/>
<line x1="0" y1="28" x2="0" y2="150" ${stroke}/>${shirt}
<line x1="0" y1="60" x2="-50" y2="120" ${stroke}/><line x1="0" y1="60" x2="50" y2="110" ${stroke}/>
<line x1="0" y1="150" x2="-36" y2="250" ${stroke}/><line x1="0" y1="150" x2="36" y2="250" ${stroke}/></g>`;
}

function stumps(x: number, y: number): string {
  return `<g stroke="${INK}" stroke-width="8" stroke-linecap="round"><line x1="${x}" y1="${y}" x2="${x}" y2="${y + 110}"/>
<line x1="${x + 28}" y1="${y}" x2="${x + 28}" y2="${y + 110}"/><line x1="${x + 56}" y1="${y}" x2="${x + 56}" y2="${y + 110}"/>
<line x1="${x - 6}" y1="${y}" x2="${x + 62}" y2="${y}"/></g>`;
}

const SKETCH: Record<SketchKind, string> = {
  toss: `${figure(460, 180)}${figure(820, 180, true)}<circle cx="640" cy="140" r="16" fill="${RED}"/>`,
  rain: `<line x1="180" y1="40" x2="160" y2="100" stroke="#8aa" stroke-width="4"/><line x1="420" y1="60" x2="400" y2="120" stroke="#8aa" stroke-width="4"/><line x1="700" y1="40" x2="680" y2="100" stroke="#8aa" stroke-width="4"/><line x1="980" y1="70" x2="960" y2="130" stroke="#8aa" stroke-width="4"/>${figure(520, 220, true)}${figure(760, 220)}`,
  wicket: `${figure(280, 160)}${figure(620, 180, true)}${stumps(900, 250)}<circle cx="460" cy="360" r="14" fill="${RED}"/>`,
  fighter: `${figure(640, 150)}${stumps(360, 260)}<circle cx="300" cy="400" r="14" fill="${RED}"/>`,
  collapse: `${figure(640, 170, true)}${stumps(860, 260)}`,
  partnership: `${figure(480, 170, true)}${figure(800, 180, true)}`,
  result: `${figure(480, 180, true)}${figure(800, 180, true)}<circle cx="640" cy="80" r="18" fill="${RED}"/>`,
};

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function callJson2Video(
  fetchImpl: typeof fetch,
  key: string,
  url: string,
  init: { method: string; body?: string },
): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: init.method,
      body: init.body,
      signal: AbortSignal.timeout(10_000),
      headers: {
        "x-api-key": key,
        ...(init.body ? { "content-type": "application/json" } : {}),
      },
    });
  } catch (error) {
    throw new Json2VideoError(502, redact(error instanceof Error ? error.message : "JSON2Video did not answer.", key));
  }
  const text = await response.text();
  if (!response.ok) {
    throw new Json2VideoError(response.status, redact(clip(text), key));
  }
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Json2VideoError(502, "JSON2Video returned a body that was not JSON.");
  }
}

function readStatus(payload: Record<string, unknown>): RenderStatus {
  const movie = asRecord(payload.movie);
  const status = movie.status;
  const state = status === "done" || status === "error" || status === "running" ? status : "error";
  const url = typeof movie.url === "string" && movie.url ? movie.url : undefined;
  const duration = typeof movie.duration === "number" ? movie.duration : undefined;
  const message = typeof movie.message === "string" ? movie.message : undefined;
  const quota = asRecord(payload.remaining_quota);
  const remainingQuotaSec = typeof quota.time === "number" ? quota.time : undefined;
  return { state, url, durationSec: duration, message, remainingQuotaSec };
}

function redact(message: string, key: string): string {
  const clean = key ? message.split(key).join("[redacted]") : message;
  return clip(clean).replace(/x-api-key[^\n]*/gi, "[redacted]");
}

function clip(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, 240);
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return {};
}
