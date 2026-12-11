"use client";

import { playerName } from "@/domain/players";
import { usePrefersReducedMotion } from "@/hooks/use-reduced-motion";
import type { InningsMeta } from "@/domain/types";
import type { MatchView } from "@/domain/selectors";
import { NumberTicker } from "@/components/number-ticker";
import { ProgressBar } from "@/components/base/progress/progress";

export function Scorebug({
  meta,
  view,
  burst,
}: {
  meta: InningsMeta | null;
  view: MatchView;
  burst: "six" | "wicket" | "result" | null;
}) {
  const score = view.score;
  const batting = meta?.teams.find((team) => team.id === meta.battingTeamId);
  const bowling = meta?.teams.find((team) => team.id === meta.bowlingTeamId);
  const striker = batterLine(meta, score?.strikerId ?? null, score, true);
  const nonStriker = batterLine(meta, score?.nonStrikerId ?? null, score, false);
  const noChase = view.equation.startsWith("No target");
  const feedStatus = meta?.firstInnings.replace(/^First innings\.\s*/, "") ?? "";
  const publishedStatus = /need|trail|lead|stumps|session|won|opt to|break|rain|lunch|\btea\b/i.test(feedStatus);
  const statusLine = publishedStatus ? feedStatus : noChase ? feedStatus || view.equation : view.equation;

  return (
    <section className="mp-glass relative mt-3 min-h-[32rem] overflow-hidden rounded-3xl p-4 sm:p-5" aria-label="Score">
      {burst ? (
        <p
          className={`mp-display absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-full px-4 py-1 text-2xl shadow-[var(--mp-elev-2)] ${
            burst === "wicket" ? "bg-[var(--mp-coral)] text-black" : "bg-[var(--mp-accent)] text-white"
          }`}
        >
          {burst === "wicket" ? "Wicket" : burst === "result" ? "Home" : "Six"}
        </p>
      ) : null}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="mp-kicker flex h-5 min-w-0 items-center gap-2 text-white/75">
            <span className="size-1.5 shrink-0 rounded-full" style={{ background: batting?.color ?? "var(--mp-teal)" }} />
            <span className="truncate">{batting?.name ?? "Batting"}</span>
            <span className="shrink-0 text-white/55">vs</span>
            <span className="size-1.5 shrink-0 rounded-full" style={{ background: bowling?.color ?? "var(--mp-coral)" }} />
            <span className="shrink-0">{bowling?.short ?? "OPP"}</span>
          </p>
          <div className="mt-2 flex h-20 min-w-0 items-end gap-3 overflow-hidden">
            <p className="mp-display text-[clamp(2.75rem,14vw,4.75rem)] leading-none text-white tabular-nums">
              {score ? (
                <>
                  <NumberTicker value={score.runs} />
                  <span className="text-white/35">/{score.wickets}</span>
                </>
              ) : (
                <span className="text-white/30">–</span>
              )}
            </p>
            <p className="mb-1 font-mono text-sm text-[var(--mp-lime)] tabular-nums">{score?.oversLabel ?? "0.0"}</p>
          </div>
          <p className="mt-2 line-clamp-2 h-10 max-w-md text-sm text-white/80">{statusLine}</p>
        </div>
        <div className="grid size-[4.5rem] shrink-0 place-items-center">
          {noChase ? (
            <p className="mp-kicker rounded-full border border-white/15 px-2 py-3 text-center text-white/75">Inn.</p>
          ) : (
            <WinDial value={view.winProb} />
          )}
        </div>
      </div>
      <div className="mt-4 grid h-16 items-center gap-3 sm:grid-cols-[minmax(0,1fr)_140px]">
        {noChase ? (
          <p className="text-sm text-white/70">No chase on the board yet.</p>
        ) : (
          <>
            <ProgressBar label="Win chance" value={Math.round(view.winProb * 100)} className="text-[var(--mp-accent)]" />
            <WinChart series={view.winSeries} />
          </>
        )}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <Stat label="CRR" value={view.crrLabel} />
        <Stat label="RRR" value={view.rrrLabel} />
        <Stat label="Strike" value={striker} />
        <Stat label="Other end" value={nonStriker} />
      </dl>
      <div className="mt-4 flex h-9 items-center gap-1.5 overflow-x-auto" aria-label={view.tapeLabel}>
        <span className="mp-kicker mr-1 shrink-0 text-white/70">{view.tapeLabel || "This over"}</span>
        {view.tape.map((chip, index) => (
          <span key={`${chip}-${index}`} className={`grid size-7 shrink-0 place-items-center rounded-md font-mono text-xs ${chipColor(chip)}`}>
            {chip}
          </span>
        ))}
      </div>
      <OverStrip cards={view.cards} />
    </section>
  );
}

function OverStrip({ cards }: { cards: MatchView["cards"] }) {
  const overs = new Map<string, string>();
  for (const card of cards) overs.set(card.overLabel, card.headline);
  const rows = [...overs.entries()].slice(-12);
  return (
    <ol className="mt-4 flex h-16 gap-2 overflow-x-auto" aria-label="Overs">
      {rows.map(([over, headline]) => (
        <li key={over} className="min-w-28 shrink-0 rounded-xl bg-black/25 px-2 py-1.5">
          <p className="mp-kicker text-white/70">{over}</p>
          <p className="truncate text-xs text-white/85">{headline}</p>
        </li>
      ))}
    </ol>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-black/25 px-3 py-2">
      <dt className="mp-kicker text-white/70">{label}</dt>
      <dd className="mt-1 truncate font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function batterLine(meta: InningsMeta | null, id: string | null, score: MatchView["score"], strike: boolean): string {
  if (!meta || !id || !score) return "—";
  const card = score.batters[id] ?? { runs: 0, balls: 0, out: false };
  const star = card.out ? "" : strike ? "*" : "";
  const name = playerName(meta, id);
  if (name.startsWith("Earlier")) return "—";
  const surname = name.split(" ").slice(-1)[0] ?? "";
  return `${surname} ${card.runs}${star} (${card.balls})`;
}

function chipColor(chip: string): string {
  if (chip.includes("W")) return "bg-[var(--mp-coral)] text-black";
  if (chip === "6") return "bg-[var(--mp-accent)] text-white";
  if (chip === "4") return "bg-[var(--mp-teal)] text-black";
  if (chip === "0" || chip === "wd") return "bg-white/10 text-white/70";
  return "bg-white/15 text-white";
}

function WinChart({ series }: { series: number[] }) {
  const points = series.slice(-48);
  if (points.length < 2) {
    return <p className="text-xs text-white/70">Win chance draws itself as balls arrive.</p>;
  }
  const width = 140;
  const height = 36;
  const path = points
    .map((value, index) => {
      const x = (index / (points.length - 1)) * width;
      const y = height - Math.min(1, Math.max(0, value)) * height;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-9 w-full" role="img" aria-label="Win chance across the balls you have seen">
      <path d={path} fill="none" stroke="var(--mp-accent)" strokeWidth="2" />
    </svg>
  );
}

function WinDial({ value }: { value: number }) {
  const reduce = usePrefersReducedMotion();
  const radius = 28;
  const circ = 2 * Math.PI * radius;
  return (
    <div className="relative grid size-[4.5rem] shrink-0 place-items-center">
      <svg viewBox="0 0 72 72" className="absolute inset-0 size-full" aria-hidden>
        <circle cx="36" cy="36" r={radius} stroke="rgb(255 255 255 / 16%)" strokeWidth="7" fill="none" />
        <circle
          cx="36"
          cy="36"
          r={radius}
          stroke="var(--mp-lime)"
          strokeWidth="7"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - Math.min(1, Math.max(0, value)))}
          style={{
            transformOrigin: "36px 36px",
            rotate: "-90deg",
            transition: reduce ? "none" : "stroke-dashoffset 450ms cubic-bezier(0.2, 0.8, 0.2, 1)",
          }}
        />
      </svg>
      <div className="text-center">
        <p className="mp-display text-xl tabular-nums">{Math.round(value * 100)}</p>
        <p className="mp-kicker text-[0.55rem] text-white/50">win</p>
      </div>
    </div>
  );
}
