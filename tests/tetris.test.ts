import { describe, expect, it } from "vitest";
import {
  PIECE_KINDS,
  PieceBag,
  TetrisEngine,
  pieceCells,
  type ActivePiece,
  type Board,
  type LockEvent,
  type PieceKind,
} from "../src/game/domain/tetris";
import {
  DEFAULT_TETRIS_CONFIG,
  gravityMsForLevel,
} from "../src/game/domain/tetrisConfig";

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function emptyBoard(): Board {
  return Array.from({ length: 20 }, () =>
    Array.from({ length: 10 }, () => null),
  );
}

function engineWithBoard(): TetrisEngine {
  const engine = new TetrisEngine(DEFAULT_TETRIS_CONFIG, seededRandom(7));
  engine.board = emptyBoard();
  return engine;
}

function fillRow(board: Board, row: number, from: number, to: number, kind: PieceKind = "J") {
  for (let column = from; column <= to; column += 1) {
    board[row][column] = kind;
  }
}

function setActive(engine: TetrisEngine, piece: ActivePiece) {
  engine.active = piece;
}

describe("7-bag randomizer", () => {
  it("deals each of the seven pieces exactly once per bag", () => {
    // Arrange
    const bag = new PieceBag(seededRandom(42));

    // Act
    const draws = Array.from({ length: 21 }, () => bag.next());

    // Assert
    for (let bagIndex = 0; bagIndex < 3; bagIndex += 1) {
      const slice = draws.slice(bagIndex * 7, bagIndex * 7 + 7);
      expect([...slice].sort()).toEqual([...PIECE_KINDS].sort());
    }
  });
});

describe("rotation", () => {
  it("keeps a T piece rotation inside an empty board", () => {
    // Arrange
    const engine = engineWithBoard();
    setActive(engine, { kind: "T", rotation: 0, x: 3, y: 0 });

    // Act
    const rotated = engine.rotate(1);

    // Assert
    expect(rotated).toBe(true);
    expect(engine.active?.rotation).toBe(1);
    expect(engine.active).toMatchObject({ x: 3, y: 0 });
  });

  it("kicks a wall-hugging I piece left so the rotation is legal", () => {
    // Arrange
    const engine = engineWithBoard();
    setActive(engine, { kind: "I", rotation: 1, x: 7, y: 0 });

    // Act
    const rotated = engine.rotate(1);

    // Assert
    expect(rotated).toBe(true);
    expect(engine.active).toMatchObject({ rotation: 2, x: 6, y: 0 });
    const cells = pieceCells(engine.active as ActivePiece);
    expect(cells.every((cell) => cell.x >= 0 && cell.x < 10)).toBe(true);
  });

  it("refuses a rotation with no legal kick", () => {
    // Arrange
    const engine = engineWithBoard();
    setActive(engine, { kind: "T", rotation: 0, x: 3, y: 0 });
    // Blocks every SRS kick candidate without touching the spawn cells.
    for (const [row, column] of [
      [2, 4],
      [4, 4],
      [2, 3],
      [0, 3],
      [3, 3],
    ]) {
      engine.board[row][column] = "J";
    }

    // Act
    const rotated = engine.rotate(1);

    // Assert
    expect(rotated).toBe(false);
    expect(engine.active?.rotation).toBe(0);
  });
});

describe("line clear scoring", () => {
  it("scores 100 for a single line at level 1", () => {
    // Arrange
    const engine = engineWithBoard();
    fillRow(engine.board, 19, 0, 8);
    setActive(engine, { kind: "I", rotation: 1, x: 7, y: 16 });

    // Act
    engine.hardDrop();

    // Assert
    expect(engine.lines).toBe(1);
    expect(engine.score).toBe(100);
  });

  it("scores 300 for a double", () => {
    // Arrange
    const engine = engineWithBoard();
    fillRow(engine.board, 18, 0, 8);
    fillRow(engine.board, 19, 0, 8);
    setActive(engine, { kind: "I", rotation: 1, x: 7, y: 16 });

    // Act
    engine.hardDrop();

    // Assert
    expect(engine.lines).toBe(2);
    expect(engine.score).toBe(300);
  });

  it("scores 800 for a tetris and levels up every ten lines", () => {
    // Arrange
    const engine = engineWithBoard();
    for (let row = 16; row <= 19; row += 1) fillRow(engine.board, row, 0, 8);
    setActive(engine, { kind: "I", rotation: 1, x: 7, y: 16 });
    engine.lines = 9;
    engine.level = 1;

    // Act
    engine.hardDrop();

    // Assert
    expect(engine.lines).toBe(13);
    expect(engine.level).toBe(2);
    expect(engine.score).toBe(800);
    expect(gravityMsForLevel(2)).toBeLessThan(gravityMsForLevel(1));
  });
});

describe("drop mechanics", () => {
  it("awards two points per cell for a hard drop", () => {
    // Arrange
    const engine = engineWithBoard();
    setActive(engine, { kind: "O", rotation: 0, x: 4, y: 0 });

    // Act
    const distance = engine.hardDrop();

    // Assert
    expect(distance).toBe(18);
    expect(engine.score).toBe(36);
    expect(engine.board[18][4]).toBe("O");
    expect(engine.board[19][5]).toBe("O");
  });

  it("allows hold once per piece", () => {
    // Arrange
    const engine = engineWithBoard();

    // Act
    const first = engine.hold();
    const second = engine.hold();

    // Assert
    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(engine.holdKind).not.toBeNull();
  });

  it("locks the piece when a soft drop cannot move further", () => {
    // Arrange
    const engine = engineWithBoard();
    setActive(engine, { kind: "O", rotation: 0, x: 4, y: 18 });

    // Act
    const moved = engine.softDrop();

    // Assert
    expect(moved).toBe(false);
    expect(engine.board[18][4]).toBe("O");
    expect(engine.board[19][5]).toBe("O");
  });

  it("reaches game over after repeated hard drops stack the board", () => {
    // Arrange
    const engine = new TetrisEngine(DEFAULT_TETRIS_CONFIG, seededRandom(99));

    // Act
    for (let index = 0; index < 500 && !engine.gameOver; index += 1) {
      const shift = (index % 3) - 1;
      if (shift !== 0) engine.moveHorizontal(shift as -1 | 1);
      engine.hardDrop();
    }

    // Assert
    expect(engine.gameOver).toBe(true);
    expect(engine.score).toBeGreaterThan(0);
  });
});

describe("lock observation hook", () => {
  it("reports cleared rows with the pre-clear cell colours", () => {
    // Arrange
    const engine = engineWithBoard();
    const events: LockEvent[] = [];
    engine.onLock = (event) => events.push(event);
    fillRow(engine.board, 19, 0, 9, "J");
    // Reopen the two columns the O piece will fill.
    engine.board[19][3] = null;
    engine.board[19][4] = null;
    setActive(engine, { kind: "O", rotation: 0, x: 3, y: 18 });

    // Act
    engine.hardDrop();

    // Assert
    expect(events).toHaveLength(1);
    expect(events[0].clearedRows).toEqual([19]);
    expect(events[0].board[19][3]).toBe("O");
    expect(events[0].board[19][0]).toBe("J");
    expect(engine.lines).toBe(1);
  });

  it("reports the hard drop distance and emits nothing on a plain move", () => {
    // Arrange
    const engine = engineWithBoard();
    const events: LockEvent[] = [];
    engine.onLock = (event) => events.push(event);
    setActive(engine, { kind: "O", rotation: 0, x: 4, y: 0 });

    // Act
    engine.moveHorizontal(1);
    const movedWithoutLock = events.length;
    engine.hardDrop();

    // Assert
    expect(movedWithoutLock).toBe(0);
    expect(events).toHaveLength(1);
    expect(events[0].hardDropDistance).toBeGreaterThan(0);
    expect(events[0].clearedRows).toEqual([]);
  });
});
