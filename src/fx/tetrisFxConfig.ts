/**
 * Tuning values for the presentation-only effects layer. Kept out of the
 * effect code so feel can be adjusted without touching logic, mirroring
 * `tetrisConfig.ts` for gameplay values. None of these affect the rules.
 */
export interface TetrisFxConfig {
  /** Breakpoint (canvas px) below which the mobile particle budget applies. */
  readonly compactWidth: number;
  /** Maximum pooled particles: reduced-motion / compact / desktop. */
  readonly maxParticlesReduced: number;
  readonly maxParticlesCompact: number;
  readonly maxParticlesDesktop: number;

  /** Line-clear chime volume (0–1). */
  readonly chimeVolume: number;
  /** Playback rate added per extra cleared row, and its upper bound. */
  readonly chimeRateStep: number;
  readonly chimeRateMax: number;

  /** White row flash duration (ms) and alpha, normal vs reduced motion. */
  readonly flashDurationMs: number;
  readonly flashDurationReducedMs: number;
  readonly flashAlpha: number;
  readonly flashAlphaReduced: number;

  /** Shatter particles per cell: reduced / multi-row / normal. */
  readonly shardsPerCellReduced: number;
  readonly shardsPerCellMulti: number;
  readonly shardsPerCell: number;
  /** Row count from which the multi-row shard budget applies. */
  readonly multiRowThreshold: number;
  /** Scatter radius as a multiple of the cell size. */
  readonly shardSpreadCells: number;
  readonly shardSizeMin: number;
  readonly shardSizeMax: number;
  readonly shardJitterCells: number;
  readonly shardVelocityX: number;
  readonly shardVelocityYMin: number;
  readonly shardVelocityYMax: number;
  readonly shardDurationMinMs: number;
  readonly shardDurationMaxMs: number;
  readonly shardSpinMaxDegrees: number;
  /** Final scale of a shard as a fraction of its spawned size. */
  readonly shardEndScale: number;

  /** Camera shake on clear: base + per-row, with reduced-motion switch. */
  readonly clearShakeBaseMs: number;
  readonly clearShakePerRowMs: number;
  readonly clearShakeBaseIntensity: number;
  readonly clearShakePerRowIntensity: number;
  /** Zoom pulse on clear: strength scaling, cap, and duration. */
  readonly zoomPulseBase: number;
  readonly zoomPulsePerRow: number;
  readonly zoomPulsePerStrength: number;
  readonly zoomPulseMax: number;
  readonly zoomPulseDurationMs: number;

  /** Hard-drop shockwave ring and dust. */
  readonly impactRingScaleCells: number;
  readonly impactRingEndScaleReduced: number;
  readonly impactRingEndScale: number;
  readonly impactRingDurationMs: number;
  readonly impactRingDurationReducedMs: number;
  readonly impactDustReduced: number;
  readonly impactDustBase: number;
  readonly impactDustMax: number;
  readonly impactDustSizeMin: number;
  readonly impactDustSizeMax: number;
  readonly impactDustJitterCells: number;
  readonly impactDustLiftCells: number;
  readonly impactDustVelocityX: number;
  readonly impactDustVelocityYMin: number;
  readonly impactDustVelocityYMax: number;
  readonly impactDustDurationMinMs: number;
  readonly impactDustDurationMaxMs: number;
  readonly impactShakeMinDistance: number;
  readonly impactShakeMs: number;
  readonly impactShakeBaseIntensity: number;
  readonly impactShakePerCellIntensity: number;
  readonly impactShakeMaxExtra: number;

  /** Gravity/soft-drop trail. */
  readonly trailSizeCells: number;
  readonly trailMaxCells: number;
  readonly trailAlpha: number;
  readonly trailAlphaReduced: number;
  readonly trailEndScale: number;
  readonly trailDurationMs: number;
  readonly trailDurationReducedMs: number;
}

export const DEFAULT_TETRIS_FX_CONFIG: TetrisFxConfig = {
  compactWidth: 720,
  maxParticlesReduced: 40,
  maxParticlesCompact: 90,
  maxParticlesDesktop: 160,

  chimeVolume: 0.35,
  chimeRateStep: 0.1,
  chimeRateMax: 1.5,

  flashDurationMs: 110,
  flashDurationReducedMs: 80,
  flashAlpha: 0.9,
  flashAlphaReduced: 0.55,

  shardsPerCellReduced: 1,
  shardsPerCellMulti: 3,
  shardsPerCell: 2,
  multiRowThreshold: 3,
  shardSpreadCells: 2.4,
  shardSizeMin: 0.3,
  shardSizeMax: 0.6,
  shardJitterCells: 0.2,
  shardVelocityX: 1,
  shardVelocityYMin: -1.7,
  shardVelocityYMax: 0.5,
  shardDurationMinMs: 300,
  shardDurationMaxMs: 520,
  shardSpinMaxDegrees: 200,
  shardEndScale: 0.12,

  clearShakeBaseMs: 120,
  clearShakePerRowMs: 20,
  clearShakeBaseIntensity: 0.0025,
  clearShakePerRowIntensity: 0.0008,
  zoomPulseBase: 0.9,
  zoomPulsePerRow: 0.06,
  zoomPulsePerStrength: 0.006,
  zoomPulseMax: 0.018,
  zoomPulseDurationMs: 80,

  impactRingScaleCells: 1.2,
  impactRingEndScaleReduced: 2.2,
  impactRingEndScale: 3.4,
  impactRingDurationMs: 320,
  impactRingDurationReducedMs: 180,
  impactDustReduced: 3,
  impactDustBase: 4,
  impactDustMax: 12,
  impactDustSizeMin: 0.12,
  impactDustSizeMax: 0.28,
  impactDustJitterCells: 0.5,
  impactDustLiftCells: 0.2,
  impactDustVelocityX: 2,
  impactDustVelocityYMin: -1.4,
  impactDustVelocityYMax: -0.2,
  impactDustDurationMinMs: 240,
  impactDustDurationMaxMs: 420,
  impactShakeMinDistance: 4,
  impactShakeMs: 90,
  impactShakeBaseIntensity: 0.0016,
  impactShakePerCellIntensity: 0.00012,
  impactShakeMaxExtra: 0.002,

  trailSizeCells: 0.9,
  trailMaxCells: 8,
  trailAlpha: 0.22,
  trailAlphaReduced: 0.12,
  trailEndScale: 0.7,
  trailDurationMs: 150,
  trailDurationReducedMs: 90,
};
