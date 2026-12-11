import Phaser from "phaser";
import {
  TetrisEngine,
  pieceCells,
  type ActivePiece,
  type Board,
  type LockEvent,
  type PieceKind,
} from "../domain/tetris";
import { TetrisEffects } from "../../fx/tetrisEffects";

export type TetrisStatus = "menu" | "playing" | "paused" | "over";

export interface TetrisHud {
  score: number;
  lines: number;
  level: number;
  next: PieceKind[];
  hold: PieceKind | null;
  status: TetrisStatus;
}

export interface RunResult {
  score: number;
  lines: number;
  level: number;
  durationMS: number;
}

export interface TetrisCallbacks {
  onReady(): void;
  onHud(hud: TetrisHud): void;
  onFinish(result: RunResult): void;
  onStart(): void;
  onRestart(): void;
  /** Return null when the leaderboard opened, or a reason to show instead. */
  onLeaderboard(): string | null;
}

/** Neon palette for the seven tetrominoes. */
const PIECE_COLORS: Record<PieceKind, number> = {
  I: 0x4fd1e0,
  O: 0xf2c94c,
  T: 0xb07cf0,
  S: 0x6fdc8c,
  Z: 0xef6f6f,
  J: 0x5b8def,
  L: 0xf2a65c,
};

const FONT_FAMILY =
  '"PingFang SC", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif';

const TOP_PAD = 126;
const BOTTOM_PAD = 152;

interface Layout {
  width: number;
  height: number;
  cell: number;
  boardX: number;
  boardY: number;
  boardWidth: number;
  boardHeight: number;
  sideX: number;
  sideWidth: number;
  previewCell: number;
}

function computeLayout(width: number, height: number): Layout {
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const sideWidth = Phaser.Math.Clamp(Math.round(safeWidth * 0.2), 72, 132);
  const usableWidth = safeWidth - sideWidth - 28;
  const usableHeight = safeHeight - TOP_PAD - BOTTOM_PAD;
  const cell = Math.max(
    8,
    Math.floor(Math.min(usableWidth / 10, usableHeight / 20)),
  );
  const boardWidth = cell * 10;
  const boardHeight = cell * 20;
  const groupWidth = boardWidth + 14 + sideWidth;
  const boardX = Math.max(8, Math.round((safeWidth - groupWidth) / 2));
  const boardY =
    TOP_PAD + Math.max(0, Math.round((usableHeight - boardHeight) / 2));
  const previewCell = Math.max(8, Math.floor((sideWidth - 12) / 4));
  return {
    width: safeWidth,
    height: safeHeight,
    cell,
    boardX,
    boardY,
    boardWidth,
    boardHeight,
    sideX: boardX + boardWidth + 14,
    sideWidth,
    previewCell,
  };
}

function font(size: number, weight = "600"): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: FONT_FAMILY,
    fontSize: `${Math.round(size)}px`,
    fontStyle: weight,
    color: "#f7f1d7",
  };
}

function buildMenuScene(callbacks: TetrisCallbacks): Phaser.Scene {
  return new (class MenuScene extends Phaser.Scene {
    private root?: Phaser.GameObjects.Container;
    private started = false;

    constructor() {
      super("menu");
    }

    create() {
      this.root = this.add.container(0, 0);
      this.scale.on(Phaser.Scale.Events.RESIZE, this.render, this);
      this.input.keyboard?.on("keydown", this.handleKey, this);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        this.scale.off(Phaser.Scale.Events.RESIZE, this.render, this);
        this.input.keyboard?.off("keydown", this.handleKey, this);
      });
      this.render();
      this.started = false;
      this.callbacks().onReady();
    }

    private callbacks(): TetrisCallbacks {
      return callbacks;
    }

    private render() {
      if (!this.root) return;
      this.root.removeAll(true);
      const width = this.scale.width;
      const height = this.scale.height;
      const backdrop = this.add.rectangle(
        0,
        0,
        width,
        height,
        0x07110e,
      );
      backdrop.setOrigin(0, 0);
      this.root.add(backdrop);

      const accent = this.add.circle(
        width * 0.82,
        height * 0.16,
        Math.min(width, height) * 0.28,
        0x28513d,
        0.18,
      );
      this.root.add(accent);

      const block = Math.max(16, Math.min(width, height) * 0.045);
      const motif: Array<[number, number, PieceKind]> = [
        [0, 0, "I"],
        [1, 0, "I"],
        [2, 0, "I"],
        [3, 0, "I"],
        [0, 1, "T"],
        [1, 1, "T"],
        [2, 1, "T"],
        [1, 2, "T"],
      ];
      const motifX = width / 2 - block * 2;
      const motifY = Math.max(height * 0.16, 150);
      for (const [col, row, kind] of motif) {
        const rect = this.add
          .rectangle(
            motifX + col * block,
            motifY + row * block,
            block - 3,
            block - 3,
            PIECE_COLORS[kind],
            0.9,
          )
          .setOrigin(0, 0);
        this.root.add(rect);
      }

      const titleSize = Phaser.Math.Clamp(width * 0.12, 38, 68);
      const title = this.add
        .text(width / 2, motifY + block * 3.6, "俄罗斯方块", font(titleSize, "700"))
        .setOrigin(0.5, 0);
      this.root.add(title);
      const subtitle = this.add
        .text(
          width / 2,
          title.y + title.height + 10,
          "TETRIS · 经典方块消除",
          {
            ...font(Phaser.Math.Clamp(width * 0.032, 12, 17), "500"),
            color: "#d8c27f",
          },
        )
        .setOrigin(0.5, 0);
      this.root.add(subtitle);

      const buttonWidth = Math.min(width * 0.62, 300);
      const buttonHeight = Math.max(56, block * 2.6);
      const buttonY = subtitle.y + subtitle.height + Math.max(38, height * 0.07);
      const button = this.add
        .rectangle(
          width / 2,
          buttonY,
          buttonWidth,
          buttonHeight,
          0xe9c86f,
        )
        .setOrigin(0.5, 0)
        .setInteractive({ useHandCursor: true });
      button.on("pointerdown", () => this.start());
      this.root.add(button);
      const buttonLabel = this.add
        .text(width / 2, buttonY + buttonHeight / 2, "开始游戏", {
          ...font(Math.max(20, buttonHeight * 0.34), "700"),
          color: "#17231c",
        })
        .setOrigin(0.5);
      this.root.add(buttonLabel);

      const hint = [
        "← → 移动　↑ / X 顺时针旋转　Z 逆时针",
        "↓ 软降　空格 硬降　C 暂存　P 暂停",
        "移动端可使用屏幕下方按钮",
      ].join("\n");
      const hintText = this.add
        .text(width / 2, buttonY + buttonHeight + 30, hint, {
          ...font(Phaser.Math.Clamp(width * 0.032, 12, 16), "400"),
          color: "#c8d3c9",
          align: "center",
          lineSpacing: 8,
        })
        .setOrigin(0.5, 0);
      this.root.add(hintText);
    }

    private handleKey(event: KeyboardEvent) {
      if (event.code === "Enter" || event.code === "Space") {
        event.preventDefault();
        this.start();
      }
    }

    private start() {
      if (this.started) return;
      this.started = true;
      callbacks.onStart();
    }
  })();
}

function buildPlayScene(callbacks: TetrisCallbacks): Phaser.Scene {
  return new (class TetrisScene extends Phaser.Scene {
    private engine = new TetrisEngine();
    private fx?: TetrisEffects;
    private graphics?: Phaser.GameObjects.Graphics;
    private nextLabel?: Phaser.GameObjects.Text;
    private holdLabel?: Phaser.GameObjects.Text;
    private pauseLayer?: Phaser.GameObjects.Container;
    private pauseWidth = 0;
    private pauseHeight = 0;
    private paused = false;
    private finished = false;
    private playedMS = 0;

    constructor() {
      super("play");
    }

    create() {
      this.engine = new TetrisEngine();
      this.paused = false;
      this.finished = false;
      this.playedMS = 0;

      this.fx = new TetrisEffects(this, (kind) => PIECE_COLORS[kind]);
      this.engine.onLock = (event) => this.handleLock(event);

      this.graphics = this.add.graphics();
      this.nextLabel = this.add.text(0, 0, "", font(12, "700"));
      this.holdLabel = this.add.text(0, 0, "", font(12, "700"));
      this.nextLabel.setText("下一个");
      this.holdLabel.setText("暂存");

      this.buildPauseLayer();
      this.scale.on(Phaser.Scale.Events.RESIZE, this.draw, this);
      this.input.keyboard?.on("keydown", this.handleKey, this);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        this.scale.off(Phaser.Scale.Events.RESIZE, this.draw, this);
        this.input.keyboard?.off("keydown", this.handleKey, this);
        this.engine.onLock = null;
        this.fx?.destroy();
        this.fx = undefined;
      });

      this.draw();
      this.emitHud();
    }

    private buildPauseLayer() {
      const layer = this.add.container(0, 0).setVisible(false).setDepth(20);
      const shade = this.add.rectangle(0, 0, 10, 10, 0x030908, 0.72).setOrigin(0, 0);
      const title = this.add
        .text(0, 0, "已暂停", font(32, "700"))
        .setOrigin(0.5);
      const hint = this.add
        .text(0, 0, "点击任意位置继续", {
          ...font(15, "400"),
          color: "#c8d3c9",
        })
        .setOrigin(0.5);
      shade.setInteractive({ useHandCursor: true });
      shade.on("pointerdown", () => this.togglePause());
      layer.add([shade, title, hint]);
      this.pauseLayer = layer;
      this.layoutPauseLayer();
    }

    private layoutPauseLayer() {
      if (!this.pauseLayer) return;
      const width = this.scale.width;
      const height = this.scale.height;
      const [shade, title, hint] = this.pauseLayer
        .list as unknown as [
        Phaser.GameObjects.Rectangle,
        Phaser.GameObjects.Text,
        Phaser.GameObjects.Text,
      ];
      if (width !== this.pauseWidth || height !== this.pauseHeight) {
        this.pauseWidth = width;
        this.pauseHeight = height;
        shade.setSize(width, height);
        shade.setInteractive({ useHandCursor: true });
      }
      title.setPosition(width / 2, height / 2 - 24);
      hint.setPosition(width / 2, height / 2 + 28);
    }

    togglePause() {
      if (this.finished) return;
      this.paused = !this.paused;
      this.pauseLayer?.setVisible(this.paused);
      this.layoutPauseLayer();
      this.emitHud();
    }

    private handleKey(event: KeyboardEvent) {
      if (this.finished) return;
      if (event.code === "KeyP" || event.code === "Escape") {
        event.preventDefault();
        this.togglePause();
        return;
      }
      if (this.paused) return;
      switch (event.code) {
        case "ArrowLeft":
          this.move(-1);
          break;
        case "ArrowRight":
          this.move(1);
          break;
        case "ArrowDown":
          this.softDropStep();
          break;
        case "ArrowUp":
        case "KeyX":
          this.rotate();
          break;
        case "KeyZ":
          this.rotateCounter();
          break;
        case "Space":
          this.hardDrop();
          break;
        case "KeyC":
        case "ShiftLeft":
        case "ShiftRight":
          this.holdPiece();
          break;
        default:
          return;
      }
      event.preventDefault();
    }

    private afterInput() {
      this.draw();
      this.emitHud();
      if (this.engine.gameOver) this.finish();
    }

    move(direction: -1 | 1) {
      if (this.paused || this.finished) return;
      this.engine.moveHorizontal(direction);
      this.afterInput();
    }

    rotate() {
      if (this.paused || this.finished) return;
      this.engine.rotate(1);
      this.afterInput();
    }

    rotateCounter() {
      if (this.paused || this.finished) return;
      this.engine.rotate(-1);
      this.afterInput();
    }

    softDropStep() {
      if (this.paused || this.finished) return;
      const before = this.engine.active;
      this.engine.softDrop();
      this.trackDropTrail(before);
      this.afterInput();
    }

    hardDrop() {
      if (this.paused || this.finished) return;
      this.engine.hardDrop();
      this.afterInput();
    }

    holdPiece() {
      if (this.paused || this.finished) return;
      this.engine.hold();
      this.afterInput();
    }

    update(_time: number, delta: number) {
      if (this.paused || this.finished) return;
      const before = this.engine.active;
      this.engine.tick(delta);
      this.trackDropTrail(before);
      this.playedMS += Math.max(0, delta);
      this.draw();
      this.emitHud();
      if (this.engine.gameOver) this.finish();
    }

    /** Enable or disable the presentation-only effects layer. */
    setEffectsEnabled(enabled: boolean) {
      this.fx?.setEnabled(enabled);
    }

    /**
     * Reaction to a lock, driven by the engine's observational `onLock` hook.
     * All coordinates are recomputed so the effect matches the current layout.
     */
    private handleLock(event: LockEvent) {
      const fx = this.fx;
      if (!fx) return;
      const layout = computeLayout(this.scale.width, this.scale.height);
      const visibleCells = event.cells.filter(
        (cell) => cell.y >= 0 && cell.y < event.board.length,
      );
      if (event.clearedRows.length > 0) {
        fx.clearRows(event.clearedRows, event.board, layout);
      }
      if (event.hardDropDistance > 0) {
        fx.hardDropImpact(
          visibleCells,
          event.piece.kind,
          layout,
          event.hardDropDistance,
        );
      }
    }

    /** Fading ghosts behind a piece that just fell one or two cells. */
    private trackDropTrail(before: ActivePiece | null) {
      const after = this.engine.active;
      if (!before || !after || after === before) return;
      if (after.kind !== before.kind || after.y <= before.y) return;
      if (after.y - before.y > 2) return;
      const layout = computeLayout(this.scale.width, this.scale.height);
      this.fx?.dropTrail(pieceCells(before), before.kind, layout);
    }

    private finish() {
      if (this.finished) return;
      this.finished = true;
      this.paused = false;
      this.pauseLayer?.setVisible(false);
      const snapshot = this.engine.snapshot;
      const result: RunResult = {
        score: snapshot.score,
        lines: snapshot.lines,
        level: snapshot.level,
        durationMS: Math.round(this.playedMS),
      };
      this.emitHud("over");
      callbacks.onFinish(result);
      this.scene.pause();
      this.scene.launch("result", result);
    }

    private lastHudKey = "";

    private emitHud(status?: TetrisStatus) {
      const snapshot = this.engine.snapshot;
      const hud: TetrisHud = {
        score: snapshot.score,
        lines: snapshot.lines,
        level: snapshot.level,
        next: snapshot.next,
        hold: snapshot.hold,
        status:
          status ?? (this.finished ? "over" : this.paused ? "paused" : "playing"),
      };
      const key = `${hud.score}|${hud.lines}|${hud.level}|${hud.status}|${hud.next.join("")}|${hud.hold ?? ""}`;
      if (key === this.lastHudKey) return;
      this.lastHudKey = key;
      callbacks.onHud(hud);
    }

    private draw() {
      const graphics = this.graphics;
      if (!graphics) return;
      const layout = computeLayout(this.scale.width, this.scale.height);
      graphics.clear();
      graphics.fillStyle(0x07110e, 1);
      graphics.fillRect(0, 0, layout.width, layout.height);

      this.drawField(graphics, this.engine.board, layout);
      this.drawGhostAndPiece(graphics, layout);
      this.drawPreviews(graphics, layout);
      this.nextLabel?.setPosition(layout.sideX, layout.boardY);
      this.holdLabel?.setPosition(
        layout.sideX,
        layout.boardY + layout.previewCell * 4 * 3 + 40,
      );
      this.layoutPauseLayer();
    }

    private drawField(
      graphics: Phaser.GameObjects.Graphics,
      board: Board,
      layout: Layout,
    ) {
      graphics.fillStyle(0x0d1a25, 1);
      graphics.fillRect(
        layout.boardX,
        layout.boardY,
        layout.boardWidth,
        layout.boardHeight,
      );
      graphics.lineStyle(1, 0xffffff, 0.06);
      for (let column = 1; column < 10; column += 1) {
        const x = layout.boardX + column * layout.cell;
        graphics.lineBetween(x, layout.boardY, x, layout.boardY + layout.boardHeight);
      }
      for (let row = 1; row < 20; row += 1) {
        const y = layout.boardY + row * layout.cell;
        graphics.lineBetween(layout.boardX, y, layout.boardX + layout.boardWidth, y);
      }
      graphics.lineStyle(2, 0x9bb4a4, 0.3);
      graphics.strokeRect(
        layout.boardX - 1,
        layout.boardY - 1,
        layout.boardWidth + 2,
        layout.boardHeight + 2,
      );

      board.forEach((row, rowIndex) => {
        row.forEach((cell, columnIndex) => {
          if (!cell) return;
          this.drawCell(
            graphics,
            layout.boardX + columnIndex * layout.cell,
            layout.boardY + rowIndex * layout.cell,
            layout.cell,
            cell,
            1,
          );
        });
      });
    }

    private drawGhostAndPiece(
      graphics: Phaser.GameObjects.Graphics,
      layout: Layout,
    ) {
      const active = this.engine.active;
      if (!active) return;
      const ghost: ActivePiece = { ...active, y: this.engine.snapshot.ghostY };
      for (const cell of pieceCells(ghost)) {
        if (cell.y < 0) continue;
        this.drawCell(
          graphics,
          layout.boardX + cell.x * layout.cell,
          layout.boardY + cell.y * layout.cell,
          layout.cell,
          active.kind,
          0.18,
        );
      }
      for (const cell of pieceCells(active)) {
        if (cell.y < 0) continue;
        this.drawCell(
          graphics,
          layout.boardX + cell.x * layout.cell,
          layout.boardY + cell.y * layout.cell,
          layout.cell,
          active.kind,
          1,
        );
      }
    }

    private drawPreviews(
      graphics: Phaser.GameObjects.Graphics,
      layout: Layout,
    ) {
      const snapshot = this.engine.snapshot;
      snapshot.next.forEach((kind, index) => {
        const baseY =
          layout.boardY + index * layout.previewCell * 4 +
          (index === 0 ? 22 : 8);
        this.drawMiniPiece(
          graphics,
          kind,
          layout.sideX,
          baseY,
          layout.previewCell,
        );
      });
      if (snapshot.hold) {
        this.drawMiniPiece(
          graphics,
          snapshot.hold,
          layout.sideX,
          layout.boardY + layout.previewCell * 4 * 3 + 62,
          layout.previewCell,
        );
      }
    }

    private drawMiniPiece(
      graphics: Phaser.GameObjects.Graphics,
      kind: PieceKind,
      x: number,
      y: number,
      cell: number,
    ) {
      const origin: ActivePiece = { kind, rotation: 0, x: 0, y: 0 };
      for (const part of pieceCells(origin)) {
        this.drawCell(graphics, x + part.x * cell, y + part.y * cell, cell, kind, 1);
      }
    }

    private drawCell(
      graphics: Phaser.GameObjects.Graphics,
      x: number,
      y: number,
      size: number,
      kind: PieceKind,
      alpha: number,
    ) {
      const color = PIECE_COLORS[kind];
      graphics.fillStyle(color, alpha);
      graphics.fillRect(x + 1, y + 1, size - 2, size - 2);
      if (alpha >= 1) {
        graphics.fillStyle(0xffffff, 0.18);
        graphics.fillRect(x + 2, y + 2, size - 4, Math.max(1, size * 0.12));
        graphics.lineStyle(1, 0xffffff, 0.12);
        graphics.strokeRect(x + 1, y + 1, size - 2, size - 2);
      } else {
        graphics.lineStyle(1, color, 0.6);
        graphics.strokeRect(x + 2, y + 2, size - 4, size - 4);
      }
    }
  })();
}

function buildResultScene(callbacks: TetrisCallbacks): Phaser.Scene {
  return new (class GameOverScene extends Phaser.Scene {
    private result: RunResult = { score: 0, lines: 0, level: 1, durationMS: 0 };
    private root?: Phaser.GameObjects.Container;

    constructor() {
      super("result");
    }

    init(data: RunResult) {
      this.result = data;
    }

    create() {
      this.root = this.add.container(0, 0).setDepth(30);
      this.scale.on(Phaser.Scale.Events.RESIZE, this.render, this);
      this.input.keyboard?.on("keydown", this.handleKey, this);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        this.scale.off(Phaser.Scale.Events.RESIZE, this.render, this);
        this.input.keyboard?.off("keydown", this.handleKey, this);
      });
      this.render();
    }

    private showLeaderboardHint(message: string) {
      const hint = this.root?.getByName("leaderboard-hint");
      if (hint instanceof Phaser.GameObjects.Text) {
        hint.setText(message).setVisible(true);
      }
    }

    private handleKey(event: KeyboardEvent) {
      if (event.code === "KeyR" || event.code === "Enter") {
        event.preventDefault();
        callbacks.onRestart();
      } else if (event.code === "KeyL") {
        event.preventDefault();
        const reason = callbacks.onLeaderboard();
        if (reason) this.showLeaderboardHint(reason);
      }
    }

    private render() {
      if (!this.root) return;
      this.root.removeAll(true);
      const width = this.scale.width;
      const height = this.scale.height;
      const shade = this.add
        .rectangle(0, 0, width, height, 0x030908, 0.78)
        .setOrigin(0, 0);
      this.root.add(shade);

      const panelWidth = Math.min(width * 0.86, 380);
      const panelHeight = Math.min(height * 0.7, 430);
      const panelX = (width - panelWidth) / 2;
      const panelY = (height - panelHeight) / 2;
      const panel = this.add
        .rectangle(panelX, panelY, panelWidth, panelHeight, 0x0d1a25, 0.96)
        .setOrigin(0, 0)
        .setStrokeStyle(1, 0x9bb4a4, 0.35);
      this.root.add(panel);

      const centerX = width / 2;
      const title = this.add
        .text(centerX, panelY + 42, "游戏结束", font(30, "700"))
        .setOrigin(0.5, 0);
      this.root.add(title);

      const scoreLabel = this.add
        .text(centerX, panelY + 104, "本局得分", {
          ...font(13, "500"),
          color: "#9fb3a5",
        })
        .setOrigin(0.5, 0);
      this.root.add(scoreLabel);
      const score = this.add
        .text(centerX, panelY + 126, String(this.result.score), font(46, "700"))
        .setOrigin(0.5, 0);
      this.root.add(score);

      const detail = this.add
        .text(
          centerX,
          panelY + 196,
          `消除 ${this.result.lines} 行 · 等级 ${this.result.level}`,
          {
            ...font(15, "500"),
            color: "#c8d3c9",
          },
        )
        .setOrigin(0.5, 0);
      this.root.add(detail);

      const buttonWidth = panelWidth - 56;
      const buttonHeight = 54;
      const restartY = panelY + panelHeight - 148;
      const restart = this.add
        .rectangle(centerX, restartY, buttonWidth, buttonHeight, 0xe9c86f)
        .setOrigin(0.5, 0)
        .setInteractive({ useHandCursor: true });
      restart.on("pointerdown", () => callbacks.onRestart());
      this.root.add(restart);
      this.root.add(
        this.add
          .text(centerX, restartY + buttonHeight / 2, "再来一局", {
            ...font(20, "700"),
            color: "#17231c",
          })
          .setOrigin(0.5),
      );

      const leaderboardY = restartY + buttonHeight + 14;
      const leaderboard = this.add
        .rectangle(centerX, leaderboardY, buttonWidth, buttonHeight, 0x101f2b)
        .setOrigin(0.5, 0)
        .setStrokeStyle(1, 0x9bb4a4, 0.45)
        .setInteractive({ useHandCursor: true });
      leaderboard.on("pointerdown", () => {
        const reason = callbacks.onLeaderboard();
        if (reason) this.showLeaderboardHint(reason);
      });
      this.root.add(leaderboard);
      this.root.add(
        this.add
          .text(centerX, leaderboardY + buttonHeight / 2, "查看排行榜", {
            ...font(18, "600"),
            color: "#f7f1d7",
          })
          .setOrigin(0.5),
      );
      const hint = this.add
        .text(centerX, leaderboardY + buttonHeight + 10, "", {
          ...font(12, "400"),
          color: "#ffb4a8",
          align: "center",
          wordWrap: { width: buttonWidth },
        })
        .setOrigin(0.5, 0)
        .setName("leaderboard-hint")
        .setVisible(false);
      this.root.add(hint);
    }
  })();
}

/**
 * Thin wrapper owning the Phaser game and exposing input/control methods to
 * the platform page. Pure rules live in `domain/tetris.ts`.
 */
export class TetrisGame {
  private readonly game: Phaser.Game;
  private readonly play: Phaser.Scene;

  constructor(parent: HTMLElement, callbacks: TetrisCallbacks) {
    const menu = buildMenuScene(callbacks);
    const play = buildPlayScene(callbacks);
    const result = buildResultScene(callbacks);
    this.play = play;
    this.game = new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      width: Math.max(1, parent.clientWidth),
      height: Math.max(1, parent.clientHeight),
      backgroundColor: "#07110e",
      scene: [menu, play, result],
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.NO_CENTER,
      },
      render: { antialias: true, pixelArt: false },
    });
  }

  /** Restart the play scene from the menu or the result screen. */
  begin() {
    this.game.scene.stop("result");
    this.game.scene.stop("play");
    this.game.scene.stop("menu");
    this.game.scene.start("play");
  }

  togglePause() {
    (this.play as Phaser.Scene & { togglePause?(): void }).togglePause?.();
  }

  /** Turn the visual effects layer on or off without touching the rules. */
  setEffectsEnabled(enabled: boolean) {
    (
      this.play as Phaser.Scene & { setEffectsEnabled?(value: boolean): void }
    ).setEffectsEnabled?.(enabled);
  }

  moveLeft() {
    (this.play as Phaser.Scene & { move?(direction: -1 | 1): void }).move?.(-1);
  }

  moveRight() {
    (this.play as Phaser.Scene & { move?(direction: -1 | 1): void }).move?.(1);
  }

  rotate() {
    (this.play as Phaser.Scene & { rotate?(): void }).rotate?.();
  }

  softDropStep() {
    (this.play as Phaser.Scene & { softDropStep?(): void }).softDropStep?.();
  }

  hardDrop() {
    (this.play as Phaser.Scene & { hardDrop?(): void }).hardDrop?.();
  }

  holdPiece() {
    (this.play as Phaser.Scene & { holdPiece?(): void }).holdPiece?.();
  }

  destroy() {
    this.game.destroy(true);
  }
}
