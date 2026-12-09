/**
 * All tunable Tetris gameplay values. Kept outside the engine and scenes so
 * balance can be changed without touching logic, per the gameplay-code rules.
 */
export interface TetrisConfig {
  /** Number of visible columns. */
  readonly boardWidth: number;
  /** Number of visible rows. */
  readonly boardHeight: number;
  /** Lines cleared per level-up. */
  readonly linesPerLevel: number;
  /** Gravity interval at level 1, in milliseconds. */
  readonly gravityBaseMs: number;
  /** Gravity interval removed per level, in milliseconds. */
  readonly gravityStepMs: number;
  /** Fastest gravity interval, in milliseconds. */
  readonly gravityMinMs: number;
  /** Score multiplier per simultaneous line clear; index 0 is unused. */
  readonly lineScores: readonly number[];
  /** Points awarded for each cell travelled by a soft drop. */
  readonly softDropPointsPerCell: number;
  /** Points awarded for each cell travelled by a hard drop. */
  readonly hardDropPointsPerCell: number;
  /** Upcoming pieces shown in the preview. */
  readonly nextPreviewCount: number;
  /** Upper bound accepted by the platform save schema. */
  readonly maxScore: number;
}

export const DEFAULT_TETRIS_CONFIG: TetrisConfig = {
  boardWidth: 10,
  boardHeight: 20,
  linesPerLevel: 10,
  gravityBaseMs: 800,
  gravityStepMs: 70,
  gravityMinMs: 80,
  lineScores: [0, 100, 300, 500, 800],
  softDropPointsPerCell: 1,
  hardDropPointsPerCell: 2,
  nextPreviewCount: 3,
  maxScore: 1_000_000,
};

/** Gravity interval for a level, never faster than `gravityMinMs`. */
export function gravityMsForLevel(
  level: number,
  config: TetrisConfig = DEFAULT_TETRIS_CONFIG,
): number {
  const safeLevel = Math.max(1, Math.floor(level));
  return Math.max(
    config.gravityMinMs,
    config.gravityBaseMs - (safeLevel - 1) * config.gravityStepMs,
  );
}
