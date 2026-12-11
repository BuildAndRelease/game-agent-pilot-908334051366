import {
  DEFAULT_TETRIS_CONFIG,
  gravityMsForLevel,
  type TetrisConfig,
} from "./tetrisConfig";

/** The seven tetromino kinds, in bag order. */
export const PIECE_KINDS = ["I", "O", "T", "S", "Z", "J", "L"] as const;
export type PieceKind = (typeof PIECE_KINDS)[number];

export type Rotation = 0 | 1 | 2 | 3;

export interface ActivePiece {
  kind: PieceKind;
  rotation: Rotation;
  /** Board column of the piece matrix origin. */
  x: number;
  /** Board row of the piece matrix origin; may be negative above the field. */
  y: number;
}

export interface CellPosition {
  x: number;
  y: number;
}

export type BoardCell = PieceKind | null;
export type Board = BoardCell[][];

/**
 * Observation payload emitted when a piece locks. Purely informational: the
 * engine has already written the cells and removed full rows before handing
 * this out, and no consumer can influence the outcome.
 */
export interface LockEvent {
  /** The piece that just locked. */
  readonly piece: ActivePiece;
  /** Absolute cells the piece occupied when it locked. */
  readonly cells: CellPosition[];
  /** Board contents after the lock, before full rows were removed. */
  readonly board: Board;
  /** Row indices removed by this lock, in pre-clear coordinates. */
  readonly clearedRows: number[];
  /** Cells travelled by a hard drop; 0 for gravity or soft-drop locks. */
  readonly hardDropDistance: number;
}

export interface EngineSnapshot {
  board: Board;
  active: ActivePiece | null;
  ghostY: number;
  next: PieceKind[];
  hold: PieceKind | null;
  canHold: boolean;
  score: number;
  lines: number;
  level: number;
  gameOver: boolean;
}

/** Matrix layouts for each rotation state, using SRS convention. */
const SHAPES: Record<PieceKind, readonly number[][][]> = {
  I: [
    [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 0, 1, 0],
      [0, 0, 1, 0],
      [0, 0, 1, 0],
      [0, 0, 1, 0],
    ],
    [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
    ],
    [
      [0, 1, 0, 0],
      [0, 1, 0, 0],
      [0, 1, 0, 0],
      [0, 1, 0, 0],
    ],
  ],
  O: [
    [
      [1, 1],
      [1, 1],
    ],
    [
      [1, 1],
      [1, 1],
    ],
    [
      [1, 1],
      [1, 1],
    ],
    [
      [1, 1],
      [1, 1],
    ],
  ],
  T: [
    [
      [0, 1, 0],
      [1, 1, 1],
      [0, 0, 0],
    ],
    [
      [0, 1, 0],
      [0, 1, 1],
      [0, 1, 0],
    ],
    [
      [0, 0, 0],
      [1, 1, 1],
      [0, 1, 0],
    ],
    [
      [0, 1, 0],
      [1, 1, 0],
      [0, 1, 0],
    ],
  ],
  S: [
    [
      [0, 1, 1],
      [1, 1, 0],
      [0, 0, 0],
    ],
    [
      [0, 1, 0],
      [0, 1, 1],
      [0, 0, 1],
    ],
    [
      [0, 0, 0],
      [0, 1, 1],
      [1, 1, 0],
    ],
    [
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ],
  ],
  Z: [
    [
      [1, 1, 0],
      [0, 1, 1],
      [0, 0, 0],
    ],
    [
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
    [
      [0, 0, 0],
      [1, 1, 0],
      [0, 1, 1],
    ],
    [
      [0, 1, 0],
      [1, 1, 0],
      [1, 0, 0],
    ],
  ],
  J: [
    [
      [1, 0, 0],
      [1, 1, 1],
      [0, 0, 0],
    ],
    [
      [0, 1, 1],
      [0, 1, 0],
      [0, 1, 0],
    ],
    [
      [0, 0, 0],
      [1, 1, 1],
      [0, 0, 1],
    ],
    [
      [0, 1, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
  ],
  L: [
    [
      [0, 0, 1],
      [1, 1, 1],
      [0, 0, 0],
    ],
    [
      [0, 1, 0],
      [0, 1, 0],
      [0, 1, 1],
    ],
    [
      [0, 0, 0],
      [1, 1, 1],
      [1, 0, 0],
    ],
    [
      [1, 1, 0],
      [0, 1, 0],
      [0, 1, 0],
    ],
  ],
};

const SPAWN_OFFSETS: Record<PieceKind, readonly [number, number]> = {
  I: [3, -1],
  O: [4, 0],
  T: [3, 0],
  S: [3, 0],
  Z: [3, 0],
  J: [3, 0],
  L: [3, 0],
};

type KickKey = `${Rotation}>${Rotation}`;
type KickTable = Partial<Record<KickKey, ReadonlyArray<readonly [number, number]>>>;

/**
 * SRS wall kicks converted to screen coordinates (x right, y down).
 * A positive SRS vertical offset lifts the piece, hence the negated y.
 */
const JLSTZ_KICKS: KickTable = {
  "0>1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "1>0": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "1>2": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "2>1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "2>3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "3>2": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "3>0": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "0>3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
};

const I_KICKS: KickTable = {
  "0>1": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  "1>0": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  "1>2": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  "2>1": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  "2>3": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  "3>2": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  "3>0": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  "0>3": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
};

export function createBoard(
  width: number = DEFAULT_TETRIS_CONFIG.boardWidth,
  height: number = DEFAULT_TETRIS_CONFIG.boardHeight,
): Board {
  return Array.from({ length: height }, () =>
    Array.from({ length: width }, () => null as BoardCell),
  );
}

/** Absolute board cells occupied by a piece. */
export function pieceCells(piece: ActivePiece): CellPosition[] {
  const matrix = SHAPES[piece.kind][piece.rotation];
  const cells: CellPosition[] = [];
  matrix.forEach((row, rowIndex) => {
    row.forEach((value, columnIndex) => {
      if (value === 1) {
        cells.push({ x: piece.x + columnIndex, y: piece.y + rowIndex });
      }
    });
  });
  return cells;
}

/**
 * 7-bag randomizer: every bag contains each tetromino exactly once, shuffled
 * with the injected RNG so tests can be deterministic.
 */
export class PieceBag {
  private bag: PieceKind[] = [];

  constructor(private readonly random: () => number = Math.random) {}

  next(): PieceKind {
    if (this.bag.length === 0) this.bag = this.shuffledBag();
    return this.bag.pop() as PieceKind;
  }

  reset(): void {
    this.bag = [];
  }

  private shuffledBag(): PieceKind[] {
    const bag = [...PIECE_KINDS];
    for (let index = bag.length - 1; index > 0; index -= 1) {
      const value = Math.min(
        index,
        Math.max(0, Math.floor(this.random() * (index + 1))),
      );
      [bag[index], bag[value]] = [bag[value], bag[index]];
    }
    return bag;
  }
}

export class TetrisEngine {
  board: Board;
  active: ActivePiece | null = null;
  holdKind: PieceKind | null = null;
  canHold = true;
  score = 0;
  lines = 0;
  level = 1;
  gameOver = false;
  /** Optional observer notified after every lock; never affects the rules. */
  onLock: ((event: LockEvent) => void) | null = null;

  private queue: PieceKind[] = [];
  private gravityAccumulator = 0;
  private readonly bag: PieceBag;
  private readonly config: TetrisConfig;

  constructor(
    config: TetrisConfig = DEFAULT_TETRIS_CONFIG,
    random: () => number = Math.random,
  ) {
    this.config = config;
    this.board = createBoard(config.boardWidth, config.boardHeight);
    this.bag = new PieceBag(random);
    this.reset();
  }

  reset(): void {
    this.board = createBoard(this.config.boardWidth, this.config.boardHeight);
    this.active = null;
    this.holdKind = null;
    this.canHold = true;
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.gameOver = false;
    this.gravityAccumulator = 0;
    this.queue = [];
    this.bag.reset();
    this.fillQueue();
    this.spawnNext();
  }

  get snapshot(): EngineSnapshot {
    return {
      board: this.board,
      active: this.active,
      ghostY: this.ghostY(),
      next: this.queue.slice(0, this.config.nextPreviewCount),
      hold: this.holdKind,
      canHold: this.canHold,
      score: this.score,
      lines: this.lines,
      level: this.level,
      gameOver: this.gameOver,
    };
  }

  isOccupied(x: number, y: number): boolean {
    if (x < 0 || x >= this.config.boardWidth || y >= this.config.boardHeight) {
      return true;
    }
    if (y < 0) return false;
    return this.board[y][x] !== null;
  }

  isValidPosition(piece: ActivePiece): boolean {
    return pieceCells(piece).every((cell) => !this.isOccupied(cell.x, cell.y));
  }

  moveHorizontal(direction: -1 | 1): boolean {
    if (!this.active || this.gameOver) return false;
    const candidate = { ...this.active, x: this.active.x + direction };
    if (!this.isValidPosition(candidate)) return false;
    this.active = candidate;
    return true;
  }

  /** Rotate clockwise (direction 1) or counter-clockwise (direction -1). */
  rotate(direction: 1 | -1 = 1): boolean {
    if (!this.active || this.gameOver) return false;
    if (this.active.kind === "O") return true;
    const from = this.active.rotation;
    const to = ((from + (direction === 1 ? 1 : 3)) % 4) as Rotation;
    const table = this.active.kind === "I" ? I_KICKS : JLSTZ_KICKS;
    const kicks = table[`${from}>${to}`] ?? [[0, 0]];
    for (const [dx, dy] of kicks) {
      const candidate: ActivePiece = {
        ...this.active,
        rotation: to,
        x: this.active.x + dx,
        y: this.active.y + dy,
      };
      if (this.isValidPosition(candidate)) {
        this.active = candidate;
        return true;
      }
    }
    return false;
  }

  /** One cell down. Locks the piece when it cannot move further. */
  softDrop(): boolean {
    if (!this.active || this.gameOver) return false;
    const candidate = { ...this.active, y: this.active.y + 1 };
    if (!this.isValidPosition(candidate)) {
      this.lockPiece();
      return false;
    }
    this.active = candidate;
    this.gravityAccumulator = 0;
    this.score = Math.min(
      this.config.maxScore,
      this.score + this.config.softDropPointsPerCell,
    );
    return true;
  }

  /** Drops to the lowest valid row and locks. Returns cells travelled. */
  hardDrop(): number {
    if (!this.active || this.gameOver) return 0;
    let distance = 0;
    while (true) {
      const candidate: ActivePiece = {
        ...this.active,
        y: this.active.y + 1,
      };
      if (!this.isValidPosition(candidate)) break;
      this.active = candidate;
      distance += 1;
    }
    this.score = Math.min(
      this.config.maxScore,
      this.score + distance * this.config.hardDropPointsPerCell,
    );
    this.lockPiece(distance);
    return distance;
  }

  /** Swap the active piece with the hold slot. Once per piece. */
  hold(): boolean {
    if (!this.active || this.gameOver || !this.canHold) return false;
    const current = this.active.kind;
    if (this.holdKind === null) {
      this.holdKind = current;
      this.spawnNext();
    } else {
      const swapped = this.holdKind;
      this.holdKind = current;
      this.spawnPiece(swapped);
    }
    this.canHold = false;
    this.gravityAccumulator = 0;
    return true;
  }

  /** Advance gravity by elapsed milliseconds. */
  tick(deltaMs: number): void {
    if (!this.active || this.gameOver) return;
    this.gravityAccumulator += Math.max(0, deltaMs);
    let guard = 0;
    while (
      this.active &&
      !this.gameOver &&
      this.gravityAccumulator >= gravityMsForLevel(this.level, this.config) &&
      guard < 200
    ) {
      guard += 1;
      this.gravityAccumulator -= gravityMsForLevel(this.level, this.config);
      const candidate: ActivePiece = {
        ...this.active,
        y: this.active.y + 1,
      };
      if (this.isValidPosition(candidate)) {
        this.active = candidate;
      } else {
        this.lockPiece();
      }
    }
  }

  private ghostY(): number {
    if (!this.active) return 0;
    let ghost: ActivePiece = this.active;
    while (true) {
      const candidate: ActivePiece = { ...ghost, y: ghost.y + 1 };
      if (!this.isValidPosition(candidate)) break;
      ghost = candidate;
    }
    return ghost.y;
  }

  private fillQueue(): void {
    while (this.queue.length < this.config.nextPreviewCount + 1) {
      this.queue.push(this.bag.next());
    }
  }

  private spawnNext(): void {
    this.fillQueue();
    const kind = this.queue.shift() as PieceKind;
    this.fillQueue();
    this.spawnPiece(kind);
  }

  private spawnPiece(kind: PieceKind): void {
    const [x, y] = SPAWN_OFFSETS[kind];
    const piece: ActivePiece = { kind, rotation: 0, x, y };
    this.active = piece;
    if (!this.isValidPosition(piece)) {
      this.gameOver = true;
    }
  }

  private lockPiece(hardDropDistance = 0): void {
    if (!this.active) return;
    const piece = this.active;
    const cells = pieceCells(piece);
    const lockedAboveTop = cells.some((cell) => cell.y < 0);
    for (const cell of cells) {
      if (
        cell.y >= 0 &&
        cell.y < this.config.boardHeight &&
        cell.x >= 0 &&
        cell.x < this.config.boardWidth
      ) {
        this.board[cell.y][cell.x] = piece.kind;
      }
    }
    this.active = null;

    // Snapshot for presentation layers, taken after the lock and before the
    // rows disappear, so each cleared cell keeps its original colour.
    const boardBeforeClear: Board = this.board.map((row) => row.slice());
    const clearedRows = this.clearFullRows();
    const cleared = clearedRows.length;
    if (cleared > 0) {
      const table = this.config.lineScores;
      const points = table[Math.min(cleared, table.length - 1)] ?? 0;
      this.score = Math.min(
        this.config.maxScore,
        this.score + points * this.level,
      );
      this.lines += cleared;
      this.level = Math.floor(this.lines / this.config.linesPerLevel) + 1;
    }

    this.onLock?.({
      piece,
      cells,
      board: boardBeforeClear,
      clearedRows,
      hardDropDistance,
    });

    if (lockedAboveTop) {
      this.gameOver = true;
      return;
    }

    this.canHold = true;
    this.spawnNext();
  }

  private clearFullRows(): number[] {
    const fullRows: number[] = [];
    this.board.forEach((row, index) => {
      if (row.every((cell) => cell !== null)) fullRows.push(index);
    });
    if (fullRows.length === 0) return fullRows;
    const kept = this.board.filter((_, index) => !fullRows.includes(index));
    const fresh: Board = Array.from({ length: fullRows.length }, () =>
      Array.from({ length: this.config.boardWidth }, () => null as BoardCell),
    );
    this.board = [...fresh, ...kept];
    return fullRows;
  }
}
