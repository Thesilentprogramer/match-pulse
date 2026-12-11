import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { foldDeliveries } from "@/domain/score";
import { parseLiveScoresHtml, parseMatchHtml, statusChip } from "@/providers/cricbuzz/parse";

const liveHtml = readFileSync(new URL("../../../fixtures/cricbuzz/live-scores.html", import.meta.url), "utf8");
const matchHtml = readFileSync(new URL("../../../fixtures/cricbuzz/match-page.html", import.meta.url), "utf8");
const liveToday = readFileSync(new URL("../../../fixtures/cricbuzz/live-scores-2026-12-11.html", import.meta.url), "utf8");
const testToday = readFileSync(new URL("../../../fixtures/cricbuzz/match-test-2026-12-11.html", import.meta.url), "utf8");
const t20Today = readFileSync(new URL("../../../fixtures/cricbuzz/match-t20-2026-12-11.html", import.meta.url), "utf8");

describe("cricbuzz parsers", () => {
  it("reads in-progress matches from the live scores page", () => {
    const matches = parseLiveScoresHtml(liveHtml);
    expect(matches.map((match) => match.matchId)).toEqual([175690, 161260]);
    expect(matches[0]?.inProgress).toBe(true);
    expect(matches[1]?.inProgress).toBe(false);
    expect(matches[0]?.title).toContain("INDU19");
    expect(matches[0]?.city).toBe("Al Amerat");
    expect(matches[0]?.scoreText).toContain("11/2");
  });

  it("turns commentary plus the scoreboard into one log", () => {
    const snapshot = parseMatchHtml(matchHtml);
    const score = foldDeliveries(snapshot.deliveries, snapshot.meta);
    expect(score.runs).toBe(11);
    expect(score.wickets).toBe(2);
    expect(score.legalBalls).toBe(6);
    const summary = snapshot.deliveries.find((delivery) => delivery.feed === "scoreboard");
    expect(summary?.note).toMatch(/Scoreboard before the live commentary/);
    expect(summary?.boardSpan).toBeGreaterThan(1);
    const four = snapshot.deliveries.find((delivery) => delivery.boundary === 4);
    expect(four?.feed).toBe("ball");
    expect(four?.strikerId).toBe("1");
    const wicket = snapshot.deliveries.find((delivery) => delivery.wicket && delivery.feed === "ball");
    expect(wicket?.wicket?.dismissal).toBe("caught");
    expect(snapshot.deliveries.some((delivery) => delivery.kind === "wide")).toBe(true);
    expect(snapshot.meta.venue).toContain("Al Amerat");
    expect(snapshot.inProgress).toBe(true);
    expect(snapshot.meta.target).toBeGreaterThan(5000);
    expect(snapshot.meta.balls).toBeLessThan(30);
  });

  it("rejects a page with no payload", () => {
    expect(() => parseLiveScoresHtml("<html><body>nothing</body></html>")).toThrow(/no match payload/);
  });

  it("reads every category from the current Cricbuzz list", () => {
    const matches = parseLiveScoresHtml(liveToday);
    const aus = matches.find((match) => match.matchId === 151217);
    const women = matches.find((match) => match.matchId === 169743);
    const league = matches.find((match) => match.matchId === 149000 || /DCP|GG/.test(match.title));
    expect(aus?.inProgress).toBe(true);
    expect(aus?.status).toMatch(/trail by 90/);
    expect(aus?.scoreText).toContain("289/6");
    expect(aus?.format).toBe("TEST");
    expect(statusChip(aus?.state ?? "", aus?.status ?? "")).toBe("LIVE");
    expect(women?.inProgress).toBe(false);
    expect(statusChip(women?.state ?? "", women?.status ?? "")).toBe("STUMPS");
    expect(women?.scoreText).toContain("388/6");
    expect(league?.title).toMatch(/GG|DCP/);
    expect(league?.inProgress).toBe(false);
    expect(matches.some((match) => /Upcoming|Preview|starts at/i.test(match.status))).toBe(false);
    const reduced = matches.find((match) => match.matchId === 185747);
    expect(reduced?.inProgress).toBe(true);
    expect(reduced?.status).toMatch(/need 98 runs/);
    expect(matches.filter((match) => match.inProgress).length).toBeGreaterThan(1);
    const formats = new Set(matches.map((match) => match.format));
    expect(formats.has("TEST")).toBe(true);
    expect(formats.has("T20")).toBe(true);
  });

  it("parses a Test and a T20 from today's match pages without inventing a target", () => {
    const test = parseMatchHtml(testToday);
    const testScore = foldDeliveries(test.deliveries, test.meta);
    expect(testScore.runs).toBe(289);
    expect(testScore.wickets).toBe(6);
    expect(test.meta.target).toBeGreaterThan(5000);
    expect(test.meta.balls).toBeLessThan(800);
    expect(test.meta.firstInnings).toMatch(/trail by 90/);
    expect(test.inProgress).toBe(true);

    const t20 = parseMatchHtml(t20Today);
    const t20Score = foldDeliveries(t20.deliveries, t20.meta);
    expect(t20Score.runs).toBe(23);
    expect(t20Score.wickets).toBe(3);
    expect(t20.meta.target).toBe(140);
    expect(t20.meta.balls).toBe(120);
    expect(t20.meta.firstInnings).toMatch(/need 117 runs/);
    expect(t20.inProgress).toBe(true);
  });
});
