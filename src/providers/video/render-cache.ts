export interface RenderRecord {
  key: string;
  project: string;
  state: "running" | "done" | "error";
  url?: string;
  durationSec?: number;
  message?: string;
  expiresAt: number;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const byKey = new Map<string, RenderRecord>();
const byProject = new Map<string, string>();
const hits = new Map<string, number[]>();

export function renderTtl(now: number): number {
  return now + WEEK_MS;
}

export function resetRenderCache(): void {
  byKey.clear();
  byProject.clear();
  hits.clear();
}

export function readRender(key: string, now: number): RenderRecord | null {
  const row = byKey.get(key);
  if (!row) return null;
  if (row.expiresAt <= now) {
    byKey.delete(key);
    byProject.delete(row.project);
    return null;
  }
  return row;
}

export function readProject(project: string, now: number): RenderRecord | null {
  const key = byProject.get(project);
  if (!key) return null;
  return readRender(key, now);
}

export function saveRender(row: RenderRecord): void {
  byKey.set(row.key, row);
  byProject.set(row.project, row.key);
}

/** ponytail: per-instance memory, 3 starts an hour. A second instance does not see these hits. */
export function allowRender(ip: string, now: number): boolean {
  const recent = (hits.get(ip) ?? []).filter((at) => now - at < HOUR_MS);
  if (recent.length >= 3) {
    hits.set(ip, recent);
    return false;
  }
  recent.push(now);
  hits.set(ip, recent);
  return true;
}
