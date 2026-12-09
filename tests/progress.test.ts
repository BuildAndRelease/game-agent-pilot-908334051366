import { describe, expect, it } from "vitest";
import { MAX_SCORE, applyFinishedRun, averageRunSeconds, createEmptyProgress } from "../src/game/domain/progress";

describe("progress rules", () => {
  it("increments completed runs and keeps the best score monotonic", () => {
    // Arrange
    const empty = createEmptyProgress(Date.parse("2026-12-08T01:00:00Z"));

    // Act
    const first = applyFinishedRun(
      empty,
      { score: 1200, lines: 12, level: 2, durationMS: 12_500 },
      Date.parse("2026-12-08T01:00:00Z"),
    );
    const second = applyFinishedRun(
      first,
      { score: 800, lines: 8, level: 1, durationMS: 8_000 },
      Date.parse("2026-12-08T01:05:00Z"),
    );

    // Assert
    expect(first.leaderboard.value).toBe(1200);
    expect(first.leaderboard.secondary_value).toBe(12_500);
    expect(second.leaderboard.value).toBe(1200);
    expect(second.leaderboard.secondary_value).toBe(12_500);
    expect(second.state.completed_runs).toBe(2);
    expect(second.state.total_stars).toBe(20);
    expect(second.stats.finished_run_count).toBe(2);
    expect(second.stats.finished_duration_ms).toBe(20_500);
    expect(second.last_run).toEqual({
      completed: true,
      value: 800,
      secondary_value: 8_000,
      achieved_at: "2026-12-08T01:05:00.000Z",
    });
    expect(averageRunSeconds(second)).toBe(10.25);
  });

  it("uses the faster run as the tie-break for an equal best score", () => {
    // Arrange
    const first = applyFinishedRun(
      createEmptyProgress(Date.parse("2026-12-09T01:00:00Z")),
      { score: 1900, lines: 20, level: 3, durationMS: 90_000 },
      Date.parse("2026-12-09T01:00:00Z"),
    );

    // Act
    const faster = applyFinishedRun(
      first,
      { score: 1900, lines: 18, level: 2, durationMS: 50_000 },
      Date.parse("2026-12-09T02:00:00Z"),
    );
    const slower = applyFinishedRun(
      faster,
      { score: 1900, lines: 19, level: 2, durationMS: 80_000 },
      Date.parse("2026-12-09T03:00:00Z"),
    );

    // Assert
    expect(faster.leaderboard.secondary_value).toBe(50_000);
    expect(faster.leaderboard.achieved_at).toBe("2026-12-09T02:00:00.000Z");
    expect(slower.leaderboard.secondary_value).toBe(50_000);
    expect(slower.leaderboard.achieved_at).toBe("2026-12-09T02:00:00.000Z");
  });

  it("records a zero-score completed run with a valid timestamp", () => {
    // Arrange
    const empty = createEmptyProgress(Date.parse("2026-12-09T01:00:00Z"));

    // Act
    const next = applyFinishedRun(
      empty,
      { score: 0, lines: 0, level: 1, durationMS: 4_000 },
      Date.parse("2026-12-09T01:30:00Z"),
    );

    // Assert
    expect(next.leaderboard.value).toBe(0);
    expect(next.leaderboard.achieved_at).toBe("2026-12-09T01:30:00.000Z");
    expect(next.state.completed_runs).toBe(1);
  });

  it("clamps scores to the save schema maximum", () => {
    // Arrange
    const empty = createEmptyProgress();

    // Act
    const next = applyFinishedRun(empty, {
      score: MAX_SCORE + 500,
      lines: 0,
      level: 9,
      durationMS: 1_000,
    });

    // Assert
    expect(next.leaderboard.value).toBe(MAX_SCORE);
  });

  it("tracks daily lines and resets on the next Shanghai day", () => {
    // Arrange
    const first = applyFinishedRun(
      createEmptyProgress(Date.parse("2026-12-08T01:00:00Z")),
      { score: 600, lines: 6, level: 1, durationMS: 12_500 },
      Date.parse("2026-12-08T01:00:00Z"),
    );

    // Act
    const nextDay = applyFinishedRun(
      first,
      { score: 300, lines: 3, level: 1, durationMS: 4_000 },
      Date.parse("2026-12-09T01:00:00Z"),
    );

    // Assert
    expect(first.daily).toEqual({
      period_date: "2026-12-08",
      participated: true,
      completed_runs: 1,
      play_seconds: 13,
      primary_progress: 6,
    });
    expect(nextDay.daily).toEqual({
      period_date: "2026-12-09",
      participated: true,
      completed_runs: 1,
      play_seconds: 4,
      primary_progress: 3,
    });
  });

  it("does not mutate the previous snapshot", () => {
    // Arrange
    const current = createEmptyProgress();

    // Act
    const next = applyFinishedRun(current, {
      score: 100,
      lines: 1,
      level: 1,
      durationMS: 4_000,
    });

    // Assert
    expect(current.state.completed_runs).toBe(0);
    expect(next.state.completed_runs).toBe(1);
  });
});
