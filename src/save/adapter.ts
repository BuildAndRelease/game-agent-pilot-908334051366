import type { GameLocator } from "../platform/locator";
import { PlatformClient, PlatformError } from "../platform/client";
import type {
  GameContext,
  GameSaveData,
  SaveRecord,
  SaveRequest,
} from "../platform/types";
import {
  MAX_SCORE,
  applyFinishedRun,
  createEmptyProgress,
  type FinishedRunSummary,
} from "../game/domain/progress";

interface PendingSave {
  request: SaveRequest;
}

function safeInteger(value: unknown, maximum = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.min(maximum, Math.max(0, Math.round(value)));
}

function safeDate(value: unknown): string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : "";
}

function safeDay(value: unknown): string | null {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : null;
}

/**
 * Degrade malformed or partial save payloads to a valid in-memory shape so a
 * single bad record cannot block play. Values are clamped to the save schema.
 */
export function normalizeSaveData(raw: unknown, now = Date.now()): GameSaveData {
  const empty = createEmptyProgress(now);
  if (!raw || typeof raw !== "object") return empty;
  const source = raw as Partial<GameSaveData>;
  const state = source.state ?? empty.state;
  const leaderboard = source.leaderboard ?? empty.leaderboard;
  const stats = source.stats ?? empty.stats;
  const lastRun = source.last_run ?? empty.last_run;
  const daily = source.daily ?? empty.daily;
  return {
    state: {
      completed_runs: safeInteger(state.completed_runs),
      total_stars: safeInteger(state.total_stars),
    },
    leaderboard: {
      eligible: leaderboard.eligible !== false,
      value: safeInteger(leaderboard.value, MAX_SCORE),
      secondary_value: safeInteger(leaderboard.secondary_value),
      achieved_at: safeDate(leaderboard.achieved_at),
    },
    stats: {
      finished_run_count: safeInteger(stats.finished_run_count),
      finished_duration_ms: safeInteger(stats.finished_duration_ms),
    },
    last_run: {
      completed: lastRun.completed === true,
      value: safeInteger(lastRun.value, MAX_SCORE),
      secondary_value: safeInteger(lastRun.secondary_value),
      achieved_at: safeDate(lastRun.achieved_at),
    },
    daily: {
      period_date: safeDay(daily.period_date) ?? empty.daily.period_date,
      participated: daily.participated === true,
      completed_runs: safeInteger(daily.completed_runs),
      play_seconds: safeInteger(daily.play_seconds),
      primary_progress: safeInteger(daily.primary_progress),
    },
  };
}

export class SaveAdapter {
  revision = 0;
  data: GameSaveData = createEmptyProgress();
  private pending: PendingSave | null = null;

  constructor(
    private readonly client: PlatformClient,
    private readonly locator: GameLocator,
    private readonly context: GameContext,
  ) {}

  async load(): Promise<{ exists: boolean; data: GameSaveData }> {
    const loaded = await this.client.loadSave(this.context.release_id);
    if (!loaded.exists || !loaded.record) {
      this.revision = 0;
      this.data = createEmptyProgress();
      return { exists: false, data: this.data };
    }
    this.revision = safeInteger(loaded.record.meta.revision);
    this.data = normalizeSaveData(loaded.record.data);
    this.pending = null;
    return { exists: true, data: this.data };
  }

  /** Use an empty in-memory save after a failed load, keeping play available. */
  useFallbackProgress(): GameSaveData {
    this.revision = 0;
    this.data = createEmptyProgress();
    this.pending = null;
    return this.data;
  }

  async saveFinished(run: FinishedRunSummary): Promise<SaveRecord> {
    if (this.pending) return this.retryPending();
    this.data = applyFinishedRun(this.data, run);
    this.pending = {
      request: {
        save_slot: "default",
        ruleset_version: this.context.ruleset_version,
        schema_version: this.context.schema_version,
        release_id: this.context.release_id,
        expected_revision: this.revision,
        request_id: crypto.randomUUID(),
        data: this.data,
      },
    };
    return this.retryPending();
  }

  async retryPending(): Promise<SaveRecord> {
    if (!this.pending) throw new Error("没有待重试的保存");
    const saved = await this.client.save(this.pending.request);
    this.revision = saved.meta.revision;
    this.data = normalizeSaveData(saved.data);
    this.pending = null;
    return saved;
  }

  hasPendingSave(): boolean {
    return this.pending !== null;
  }

  getData(): GameSaveData {
    return this.data;
  }
}

export function userFacingSaveError(error: unknown): string {
  if (!(error instanceof PlatformError)) return "保存失败，请稍后重试";
  if (error.code === "SAVE_CONFLICT")
    return "存档已在其他页面更新，请重新进入活动读取最新进度。";
  if (error.code === "ACTIVITY_NOT_WRITABLE") return "活动已结束，本次成绩未保存。";
  if (error.code === "ACTIVITY_NOT_JOINED") return "请从活动入口重新登录后参与。";
  if (error.code === "SCHEMA_INVALID") return "本次成绩不符合活动规则，未保存。";
  if (error.code === "UNAUTHENTICATED" || error.code === "SESSION_EXPIRED")
    return "登录已失效，请重新登录后继续。";
  if (error.code === "IDEMPOTENCY_CONFLICT")
    return "保存请求发生冲突，请重新进入活动。";
  return error.message || "保存失败，请稍后重试";
}
