import type { SummaryFilm, SummaryScene } from "@/domain/summary";

/** Six scenes and a minute of voice is the render budget. Longer films drop the tail. */
export function conciseSummary(film: SummaryFilm): SummaryFilm {
  const picked = film.scenes.slice(0, 6).map((scene) => ({ ...scene, durationSec: Math.min(10, scene.durationSec) }));
  let total = picked.reduce((sum, scene) => sum + scene.durationSec, 0);
  const scenes: SummaryScene[] = [...picked];
  while (scenes.length > 4 && total > 60) {
    const last = scenes.pop();
    total -= last?.durationSec ?? 0;
  }
  return { ...film, scenes };
}
