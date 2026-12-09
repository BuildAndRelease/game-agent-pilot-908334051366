import type { GameSaveData } from "../../platform/types";

/** Maximum score accepted by `schema/save.schema.json`. */
export const MAX_SCORE = 1_000_000;

/** Result of one finished (game-over) Tetris run. */
export interface FinishedRunSummary {
  /** Final single-run score. */
  score: number;
  /** Lines cleared during the run. */
  lines: number;
  /** Level reached at the end of the run. */
  level: number;
  /** Play time in milliseconds. */
  durationMS: number;
}

export function shanghaiDateKey(now = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now));
}

function emptyDaily(now = Date.now()) {
  return {
    period_date: shanghaiDateKey(now),
    participated: false,
    completed_runs: 0,
    play_seconds: 0,
    primary_progress: 0,
  };
}

export function createEmptyProgress(now = Date.now()): GameSaveData {
  return {
    state: { completed_runs: 0, total_stars: 0 },
    leaderboard: { eligible: true, value: 0, secondary_value: 0, achieved_at: "" },
    stats: { finished_run_count: 0, finished_duration_ms: 0 },
    last_run: {
      completed: false,
      value: 0,
      secondary_value: 0,
      achieved_at: "",
    },
    daily: emptyDaily(now),
  };
}

function safeInteger(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.round(value))
    : fallback;
}

/**
 * Fold one completed run into the save data.
 *
 * - `leaderboard.value` is the best single-run score; `secondary_value` is the
 *   duration of that run, so a faster run wins a score tie (ascending).
 * - `state.total_stars` (a fixed schema field) stores lifetime cleared lines.
 * - `daily.primary_progress` accumulates lines cleared today.
 */
export function applyFinishedRun(
  current: GameSaveData,
  run: FinishedRunSummary,
  now = Date.now(),
): GameSaveData {
  const score = Math.min(MAX_SCORE, safeInteger(run.score));
  const lines = safeInteger(run.lines);
  const duration = safeInteger(run.durationMS);
  const completedAt = new Date(now).toISOString();
  const completed = current.state.completed_runs + 1;

  const previousBest = safeInteger(current.leaderboard.value);
  const previousSecondary = safeInteger(current.leaderboard.secondary_value);
  const isNewBest =
    score > previousBest ||
    previousBest === 0 ||
    (score === previousBest && duration < previousSecondary);

  const daily =
    current.daily.period_date === shanghaiDateKey(now)
      ? current.daily
      : emptyDaily(now);

  return {
    state: {
      completed_runs: completed,
      total_stars: safeInteger(current.state.total_stars) + lines,
    },
    leaderboard: {
      eligible: true,
      value: isNewBest ? score : previousBest,
      secondary_value: isNewBest ? duration : previousSecondary,
      achieved_at: isNewBest ? completedAt : current.leaderboard.achieved_at,
    },
    stats: {
      finished_run_count: safeInteger(current.stats.finished_run_count) + 1,
      finished_duration_ms:
        safeInteger(current.stats.finished_duration_ms) + duration,
    },
    last_run: {
      completed: true,
      value: score,
      secondary_value: duration,
      achieved_at: completedAt,
    },
    daily: {
      period_date: daily.period_date,
      participated: true,
      completed_runs: safeInteger(daily.completed_runs) + 1,
      play_seconds: safeInteger(daily.play_seconds) + Math.ceil(duration / 1000),
      primary_progress: safeInteger(daily.primary_progress) + lines,
    },
  };
}

export function averageRunSeconds(data: GameSaveData): number | null {
  if (data.stats.finished_run_count === 0) return null;
  return data.stats.finished_duration_ms / data.stats.finished_run_count / 1000;
}
