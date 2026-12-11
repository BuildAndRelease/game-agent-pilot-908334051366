import Phaser from "phaser";
import type { Board, CellPosition, PieceKind } from "../game/domain/tetris";
import {
  DEFAULT_TETRIS_FX_CONFIG,
  type TetrisFxConfig,
} from "./tetrisFxConfig";
import { effectsEnabledFromStorage, prefersReducedMotion } from "./preference";

/**
 * Presentation-only effects for the Tetris board: line-clear bursts and
 * drop impacts/trails. The rules engine knows nothing about this module — it
 * only emits `LockEvent`s, so effects can be switched off without changing
 * scoring, timing or the save contract. All tuning lives in
 * `tetrisFxConfig.ts`, never hardcoded here.
 */

const BLOCK_TEXTURE = "tetris-fx-block";
const RING_TEXTURE = "tetris-fx-ring";
const BLOCK_TEXTURE_SIZE = 8;
const RING_TEXTURE_SIZE = 64;

/** Line-clear chime shipped with the game, resolved against the Vite base. */
const CLEAR_SOUND_PATH =
  "assets/imported/18ba2048f4bd-833fc040-composer-chime-1796885826786.wav";

let chime: HTMLAudioElement | null = null;
let chimeUnavailable = false;

/** Play the imported chime; every failure path is silent by design. */
function playClearChime(rows: number, config: TetrisFxConfig): void {
  if (chimeUnavailable) return;
  try {
    if (!chime) {
      chime = new Audio(`${import.meta.env.BASE_URL}${CLEAR_SOUND_PATH}`);
      chime.preload = "auto";
      chime.volume = config.chimeVolume;
      chime.addEventListener("error", () => {
        chimeUnavailable = true;
      });
    }
    chime.currentTime = 0;
    chime.playbackRate = Math.min(
      config.chimeRateMax,
      1 + (rows - 1) * config.chimeRateStep,
    );
    const played = chime.play();
    if (played) void played.catch(() => undefined);
  } catch {
    chimeUnavailable = true;
  }
}

/** Subset of the scene layout the effects need, in screen pixels. */
export interface FxLayout {
  cell: number;
  boardX: number;
  boardY: number;
  boardWidth: number;
  boardHeight: number;
}

export class TetrisEffects {
  private readonly scene: Phaser.Scene;
  private readonly colorOf: (kind: PieceKind) => number;
  private readonly config: TetrisFxConfig;
  private readonly reduced: boolean;
  private readonly maxParticles: number;
  private enabled: boolean;
  private destroyed = false;
  private readonly pool: Phaser.GameObjects.Image[] = [];
  private readonly free: Phaser.GameObjects.Image[] = [];

  constructor(
    scene: Phaser.Scene,
    colorOf: (kind: PieceKind) => number,
    config: TetrisFxConfig = DEFAULT_TETRIS_FX_CONFIG,
  ) {
    this.scene = scene;
    this.colorOf = colorOf;
    this.config = config;
    this.reduced = prefersReducedMotion();
    this.enabled = effectsEnabledFromStorage();
    const coarse =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches;
    const compact = coarse || scene.scale.width < config.compactWidth;
    this.maxParticles = this.reduced
      ? config.maxParticlesReduced
      : compact
        ? config.maxParticlesCompact
        : config.maxParticlesDesktop;
    this.ensureTextures();
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.clearObjects();
  }

  destroy(): void {
    this.destroyed = true;
    this.clearObjects();
  }

  /**
   * Flash and shatter every row the engine just removed. `board` must be the
   * snapshot taken *after* the piece landed and *before* the rows vanished, so
   * the shatter keeps each cell's original colour.
   */
  clearRows(rows: number[], board: Board, layout: FxLayout): void {
    if (!this.enabled || this.destroyed || rows.length === 0) return;
    const config = this.config;
    const strength = rows.length;
    const flashDuration = this.reduced
      ? config.flashDurationReducedMs
      : config.flashDurationMs;

    for (const row of rows) {
      const flash = this.scene.add
        .rectangle(
          layout.boardX,
          layout.boardY + row * layout.cell,
          layout.boardWidth,
          layout.cell,
          0xffffff,
          this.reduced ? config.flashAlphaReduced : config.flashAlpha,
        )
        .setOrigin(0, 0)
        .setDepth(8);
      this.scene.tweens.add({
        targets: flash,
        alpha: 0,
        duration: flashDuration,
        ease: "Quad.easeOut",
        onComplete: () => flash.destroy(),
      });
    }

    const perCell = this.reduced
      ? config.shardsPerCellReduced
      : strength >= config.multiRowThreshold
        ? config.shardsPerCellMulti
        : config.shardsPerCell;
    const spread = layout.cell * config.shardSpreadCells;
    for (const row of rows) {
      const cells = board[row];
      if (!cells) continue;
      for (let column = 0; column < cells.length; column += 1) {
        const kind = cells[column];
        const tint = kind ? this.colorOf(kind) : 0xffffff;
        const centerX = layout.boardX + (column + 0.5) * layout.cell;
        const centerY = layout.boardY + (row + 0.5) * layout.cell;
        for (let index = 0; index < perCell; index += 1) {
          this.spawnShard(
            centerX +
              Phaser.Math.FloatBetween(
                -config.shardJitterCells,
                config.shardJitterCells,
              ) *
                layout.cell,
            centerY +
              Phaser.Math.FloatBetween(
                -config.shardJitterCells,
                config.shardJitterCells,
              ) *
                layout.cell,
            layout.cell *
              Phaser.Math.FloatBetween(
                config.shardSizeMin,
                config.shardSizeMax,
              ),
            tint,
            Phaser.Math.FloatBetween(
              -config.shardVelocityX,
              config.shardVelocityX,
            ) * spread,
            Phaser.Math.FloatBetween(
              config.shardVelocityYMin,
              config.shardVelocityYMax,
            ) * spread,
            Phaser.Math.Between(
              config.shardDurationMinMs,
              config.shardDurationMaxMs,
            ),
          );
        }
      }
    }

    if (!this.reduced) {
      this.scene.cameras.main.shake(
        config.clearShakeBaseMs + strength * config.clearShakePerRowMs,
        config.clearShakeBaseIntensity +
          strength * config.clearShakePerRowIntensity,
      );
      this.pulseZoom(config.zoomPulseBase + strength * config.zoomPulsePerRow);
    }
    playClearChime(strength, config);
  }

  /** Shockwave ring and dust when a piece slams down from a hard drop. */
  hardDropImpact(
    cells: CellPosition[],
    kind: PieceKind,
    layout: FxLayout,
    distance: number,
  ): void {
    if (!this.enabled || this.destroyed || distance <= 0 || cells.length === 0) {
      return;
    }
    const config = this.config;
    const tint = this.colorOf(kind);
    let bottom = Number.NEGATIVE_INFINITY;
    let sumX = 0;
    let count = 0;
    for (const cell of cells) {
      if (cell.y > bottom) bottom = cell.y;
      sumX += layout.boardX + (cell.x + 0.5) * layout.cell;
      count += 1;
    }
    if (!Number.isFinite(bottom) || count === 0) return;
    const impactX = sumX / count;
    const impactY = layout.boardY + (bottom + 1) * layout.cell;

    const ring = this.scene.add
      .image(impactX, impactY, RING_TEXTURE)
      .setTint(tint)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(9);
    const startScale =
      (layout.cell * config.impactRingScaleCells) / RING_TEXTURE_SIZE;
    ring.setScale(startScale);
    this.scene.tweens.add({
      targets: ring,
      scale:
        startScale *
        (this.reduced
          ? config.impactRingEndScaleReduced
          : config.impactRingEndScale),
      alpha: 0,
      duration: this.reduced
        ? config.impactRingDurationReducedMs
        : config.impactRingDurationMs,
      ease: "Cubic.easeOut",
      onComplete: () => ring.destroy(),
    });

    const dust = this.reduced
      ? config.impactDustReduced
      : Math.min(config.impactDustMax, config.impactDustBase + distance);
    for (let index = 0; index < dust; index += 1) {
      this.spawnShard(
        impactX +
          Phaser.Math.FloatBetween(
            -config.impactDustJitterCells,
            config.impactDustJitterCells,
          ) *
            layout.cell,
        impactY - layout.cell * config.impactDustLiftCells,
        layout.cell *
          Phaser.Math.FloatBetween(
            config.impactDustSizeMin,
            config.impactDustSizeMax,
          ),
        0xdfe8dd,
        Phaser.Math.FloatBetween(-1, 1) *
          layout.cell *
          config.impactDustVelocityX,
        Phaser.Math.FloatBetween(
          config.impactDustVelocityYMin,
          config.impactDustVelocityYMax,
        ) * layout.cell,
        Phaser.Math.Between(
          config.impactDustDurationMinMs,
          config.impactDustDurationMaxMs,
        ),
      );
    }

    if (!this.reduced && distance >= config.impactShakeMinDistance) {
      this.scene.cameras.main.shake(
        config.impactShakeMs,
        config.impactShakeBaseIntensity +
          Math.min(
            config.impactShakeMaxExtra,
            distance * config.impactShakePerCellIntensity,
          ),
      );
    }
  }

  /** Short fading ghosts behind a piece that just moved down a cell. */
  dropTrail(cells: CellPosition[], kind: PieceKind, layout: FxLayout): void {
    if (!this.enabled || this.destroyed) return;
    const config = this.config;
    const tint = this.colorOf(kind);
    const visible = cells
      .filter((cell) => cell.y >= 0)
      .slice(0, config.trailMaxCells);
    for (const cell of visible) {
      const image = this.acquire();
      if (!image) return;
      const base = (layout.cell * config.trailSizeCells) / BLOCK_TEXTURE_SIZE;
      image
        .setPosition(
          layout.boardX + (cell.x + 0.5) * layout.cell,
          layout.boardY + (cell.y + 0.5) * layout.cell,
        )
        .setScale(base)
        .setTint(tint)
        .setAlpha(
          this.reduced ? config.trailAlphaReduced : config.trailAlpha,
        )
        .setBlendMode(Phaser.BlendModes.ADD)
        .setVisible(true)
        .setAngle(0);
      this.scene.tweens.add({
        targets: image,
        alpha: 0,
        scale: base * config.trailEndScale,
        duration: this.reduced
          ? config.trailDurationReducedMs
          : config.trailDurationMs,
        ease: "Quad.easeOut",
        onComplete: () => this.release(image),
      });
    }
  }

  private ensureTextures(): void {
    const textures = this.scene.textures;
    if (!textures.exists(BLOCK_TEXTURE)) {
      const graphics = this.scene.make.graphics({ x: 0, y: 0 }, false);
      graphics.fillStyle(0xffffff, 1);
      graphics.fillRect(0, 0, BLOCK_TEXTURE_SIZE, BLOCK_TEXTURE_SIZE);
      graphics.generateTexture(
        BLOCK_TEXTURE,
        BLOCK_TEXTURE_SIZE,
        BLOCK_TEXTURE_SIZE,
      );
      graphics.destroy();
    }
    if (!textures.exists(RING_TEXTURE)) {
      const graphics = this.scene.make.graphics({ x: 0, y: 0 }, false);
      graphics.lineStyle(6, 0xffffff, 1);
      graphics.strokeCircle(
        RING_TEXTURE_SIZE / 2,
        RING_TEXTURE_SIZE / 2,
        RING_TEXTURE_SIZE / 2 - 6,
      );
      graphics.generateTexture(
        RING_TEXTURE,
        RING_TEXTURE_SIZE,
        RING_TEXTURE_SIZE,
      );
      graphics.destroy();
    }
  }

  private spawnShard(
    x: number,
    y: number,
    size: number,
    tint: number,
    velocityX: number,
    velocityY: number,
    duration: number,
  ): void {
    const image = this.acquire();
    if (!image) return;
    const base = size / BLOCK_TEXTURE_SIZE;
    image
      .setPosition(x, y)
      .setScale(base)
      .setTint(tint)
      .setAlpha(1)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(true)
      .setAngle(0);
    this.scene.tweens.add({
      targets: image,
      x: x + velocityX,
      y: y + velocityY,
      angle: Phaser.Math.Between(
        -this.config.shardSpinMaxDegrees,
        this.config.shardSpinMaxDegrees,
      ),
      scale: base * this.config.shardEndScale,
      alpha: 0,
      duration,
      ease: "Cubic.easeOut",
      onComplete: () => this.release(image),
    });
  }

  private pulseZoom(strength: number): void {
    const camera = this.scene.cameras.main;
    const target =
      1 +
      Math.min(
        this.config.zoomPulseMax,
        this.config.zoomPulsePerStrength * strength,
      );
    this.scene.tweens.killTweensOf(camera);
    camera.setZoom(1);
    this.scene.tweens.add({
      targets: camera,
      zoom: target,
      duration: this.config.zoomPulseDurationMs,
      yoyo: true,
      ease: "Quad.easeOut",
      onComplete: () => camera.setZoom(1),
    });
  }

  private acquire(): Phaser.GameObjects.Image | null {
    const reused = this.free.pop();
    if (reused) {
      this.scene.tweens.killTweensOf(reused);
      reused.setVisible(true).setActive(true);
      return reused;
    }
    if (this.pool.length >= this.maxParticles) return null;
    const image = this.scene.add
      .image(0, 0, BLOCK_TEXTURE)
      .setVisible(false)
      .setDepth(9);
    this.pool.push(image);
    return image;
  }

  private release(image: Phaser.GameObjects.Image): void {
    image.setVisible(false).setActive(false);
    this.free.push(image);
  }

  private clearObjects(): void {
    for (const image of this.pool) {
      this.scene.tweens.killTweensOf(image);
      image.destroy();
    }
    this.pool.length = 0;
    this.free.length = 0;
  }
}
