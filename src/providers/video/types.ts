import type { SummaryFilm } from "@/domain/summary";

export type RenderLanguage = "en-IN" | "hi-IN";

export interface RenderStart {
  project: string;
}

export interface RenderStatus {
  state: "running" | "done" | "error";
  url?: string;
  durationSec?: number;
  message?: string;
  remainingQuotaSec?: number;
}

/** A host that turns a grounded summary film into an MP4. */
export interface VideoRenderProvider {
  start(film: SummaryFilm, opts: { language: RenderLanguage; allowed: ReadonlySet<string> }): Promise<RenderStart>;
  status(project: string): Promise<RenderStatus>;
}
