import "./style.css";
import type {
  RunResult,
  TetrisGame as TetrisGameInstance,
  TetrisHud,
} from "./game/scenes/tetris";
import { applyFinishedRun, createEmptyProgress } from "./game/domain/progress";
import { PlatformClient, PlatformError } from "./platform/client";
import { LoginSDK } from "./platform/ms-web-sdk";
import {
  isPreviewMode,
  readGameLocator,
  type GameLocator,
} from "./platform/locator";
import type {
  GameActivitySummary,
  GameContext,
  GameSaveData,
  GameSession,
  PlayerAward,
  RewardCenter,
  RewardContact,
  RewardRanking,
} from "./platform/types";
import { SaveAdapter, userFacingSaveError } from "./save/adapter";
import {
  effectsEnabledFromStorage,
  storeEffectsEnabled,
} from "./fx/preference";

type Screen = "boot" | "entry" | "login" | "game" | "reward" | "error";
type IdentityMode = "guest" | "formal";
type ActivityCenterTab = "ranking" | "me" | "awards" | "address";

function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`缺少页面元素 ${selector}`);
  return found;
}

const views: Record<Screen, HTMLElement> = {
  boot: element("#boot-view"),
  entry: element("#entry-view"),
  login: element("#login-view"),
  game: element("#game-view"),
  reward: element("#reward-view"),
  error: element("#error-view"),
};
const activityMeta = element<HTMLElement>("#activity-meta");
const environmentBadge = element<HTMLElement>("#environment-badge");
const guestButton = element<HTMLButtonElement>("#guest-button");
const loginButton = element<HTMLButtonElement>("#login-button");
const loginBack = element<HTMLButtonElement>("#login-back");
const loginForm = element<HTMLFormElement>("#login-form");
const phoneInput = element<HTMLInputElement>("#phone");
const codeInput = element<HTMLInputElement>("#verify-code");
const sendCodeButton = element<HTMLButtonElement>("#send-code");
const loginSubmit = element<HTMLButtonElement>("#login-submit");
const loginMessage = element<HTMLElement>("#login-message");
const identityBadge = element<HTMLElement>("#identity-badge");
const scoreValue = element<HTMLOutputElement>("#score");
const levelValue = element<HTMLOutputElement>("#level");
const linesValue = element<HTMLOutputElement>("#lines");
const bestScore = element<HTMLOutputElement>("#best-score");
const gameContainer = element<HTMLElement>("#game");
const gameStatus = element<HTMLElement>("#game-status");
const saveStatus = element<HTMLElement>("#save-status");
const startGameButton = element<HTMLButtonElement>("#start-game");
const retrySaveButton = element<HTMLButtonElement>("#retry-save");
const leaveGameButton = element<HTMLButtonElement>("#leave-game");
const pauseGameButton = element<HTMLButtonElement>("#pause-game");
const fxToggleButton = element<HTMLButtonElement>("#fx-toggle");
const touchControls = element<HTMLElement>("#touch-controls");
const entryRankingButton = element<HTMLButtonElement>("#entry-ranking");
const entryMessage = element<HTMLElement>("#entry-message");
const openRewardsButton = element<HTMLButtonElement>("#open-rewards");
const rewardBackButton = element<HTMLButtonElement>("#reward-back");
const rewardMessage = element<HTMLElement>("#reward-message");
const activitySelector = element<HTMLSelectElement>("#activity-selector");
const rewardRulesContainer = element<HTMLElement>("#reward-rules");
const rewardRankingContainer = element<HTMLElement>("#reward-ranking");
const rewardMeContainer = element<HTMLElement>("#reward-me");
const rewardPointsContainer = element<HTMLElement>("#reward-points");
const rewardAwardsContainer = element<HTMLElement>("#reward-awards");
const rewardAddressList = element<HTMLElement>("#reward-address-list");
const rewardAddressForm = element<HTMLFormElement>("#reward-address-form");
const rewardAwardID = element<HTMLInputElement>("#reward-award-id");
const errorTitle = element<HTMLElement>("#error-title");
const errorMessage = element<HTMLElement>("#error-message");
const retryContextButton = element<HTMLButtonElement>("#retry-context");

let locator: GameLocator;
let client: PlatformClient;
let context: GameContext;
let loginSDK: LoginSDK | undefined;
let saveAdapter: SaveAdapter | undefined;
let activeGame: TetrisGameInstance | undefined;
let formalSession: GameSession | undefined;
let joinedActivities: GameActivitySummary[] = [];
let selectedActivityID = "";
let selectedAwardActivity = "";
let activeActivityTab: ActivityCenterTab = "ranking";
let identityMode: IdentityMode = "guest";
let currentData: GameSaveData = createEmptyProgress();
let countdownTimer: number | undefined;
let pendingLeaderboard = false;
let softDropTimer: number | undefined;
let hudStatus: TetrisHud["status"] = "menu";
let pausedForReward = false;
let effectsEnabled = effectsEnabledFromStorage();

/** Reflect the persisted effects preference on the HUD toggle. */
function renderFxToggle() {
  fxToggleButton.textContent = effectsEnabled ? "特效 开" : "特效 关";
  fxToggleButton.setAttribute("aria-pressed", String(effectsEnabled));
}

renderFxToggle();

/**
 * 首屏背景图的地址：随附素材放在 public/assets/imported 中，按 Vite base
 * 拼出相对路径，避免写死任何 CDN 地址。
 */
const ENTRY_BACKDROP_PATH =
  "assets/imported/4e7bedfb97ef-0ab64807-composer-background-1796874913795.png";
const entryBackdrop = element<HTMLElement>("#entry-backdrop");

entryBackdrop.style.backgroundImage = `url("${import.meta.env.BASE_URL}${ENTRY_BACKDROP_PATH}")`;

/**
 * 游戏 ICON 的地址：同样由 Vite base 拼接相对路径，素材不入 Git。
 */
const BRAND_ICON_PATH =
  "assets/imported/7c1d55672848-c0193692-homeIconD.png";
const brandIcon = element<HTMLImageElement>("#brand-icon");

brandIcon.src = `${import.meta.env.BASE_URL}${BRAND_ICON_PATH}`;

document.body.dataset.screen = "boot";

function setScreen(screen: Screen) {
  document.body.dataset.screen = screen;
  entryBackdrop.hidden = screen !== "entry";
  for (const [name, view] of Object.entries(views)) {
    view.hidden = name !== screen;
  }
}

function showError(title: string, message: string) {
  errorTitle.textContent = title;
  errorMessage.textContent = message;
  setScreen("error");
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function renderData(data: GameSaveData) {
  bestScore.value = String(data.leaderboard.value);
}

function setSaveStatus(message: string, isError = false) {
  saveStatus.textContent = message;
  saveStatus.classList.toggle("error", isError);
}

function setLoginMessage(message: string, success = false) {
  loginMessage.textContent = message;
  loginMessage.classList.toggle("success", success);
}

function setLoginBusy(busy: boolean) {
  loginSubmit.disabled = busy;
  phoneInput.disabled = busy;
  codeInput.disabled = busy;
  if (busy && countdownTimer === undefined) sendCodeButton.disabled = true;
  if (!busy && countdownTimer === undefined) sendCodeButton.disabled = false;
}

function startCodeCountdown(seconds: number) {
  if (countdownTimer !== undefined) window.clearInterval(countdownTimer);
  let remaining = seconds;
  const render = () => {
    sendCodeButton.textContent = `${remaining} 秒后重发`;
    sendCodeButton.disabled = true;
  };
  render();
  countdownTimer = window.setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      if (countdownTimer !== undefined) window.clearInterval(countdownTimer);
      countdownTimer = undefined;
      sendCodeButton.textContent = "重新获取";
      sendCodeButton.disabled = false;
      return;
    }
    render();
  }, 1000);
}

async function enterFormalGame(session: GameSession) {
  formalSession = session;
  joinedActivities = session.activities ?? [];
  identityMode = "formal";
  if (!saveAdapter) {
    saveAdapter = new SaveAdapter(client, locator, context);
  }
  let restored = false;
  setSaveStatus("");
  try {
    const loaded = await saveAdapter.load();
    restored = loaded.exists;
    currentData = loaded.data;
  } catch (error) {
    // A failed read must not block play; keep the session and start fresh.
    currentData = saveAdapter.useFallbackProgress();
    setSaveStatus(
      `存档读取失败，本次以新进度开始：${userFacingSaveError(error)}`,
      true,
    );
  }
  renderData(currentData);
  setScreen("game");
  identityBadge.textContent = session.user_public.display_name
    ? `已登录 · ${session.user_public.display_name}`
    : "已登录玩家";
  openRewardsButton.hidden = joinedActivities.length === 0;
  leaveGameButton.textContent = "退出登录";
  pauseGameButton.textContent = "暂停";
  pauseGameButton.disabled = true;
  const activeCount = joinedActivities.filter((activity) => {
    const now = Date.now();
    return Date.parse(activity.starts_at) <= now && Date.parse(activity.ends_at) > now;
  }).length;
  const historyCount = joinedActivities.length - activeCount;
  if (!saveStatus.classList.contains("error")) {
    setSaveStatus(
      restored
        ? `已恢复最高分 ${currentData.leaderboard.value}；同步 ${activeCount} 个进行中活动，可查看 ${historyCount} 个历史活动。`
        : joinedActivities.length
          ? `首次登录；已自动加入 ${activeCount} 个进行中活动，可查看 ${historyCount} 个历史活动。`
          : "首次登录；当前没有进行中的活动，进度保存到基础存档。",
    );
  }
  if (pendingLeaderboard) {
    pendingLeaderboard = false;
    if (joinedActivities.length) {
      setScreen("reward");
      syncActivitySelector();
      setActivityCenterTab("ranking");
      void loadActivityCenter();
    } else {
      setScreen("game");
      gameStatus.textContent = "当前没有进行中的活动排行榜，可直接开始游戏。";
      void prepareGame();
    }
  } else {
    void prepareGame();
  }
}

async function exchangeExistingToken(sdk: LoginSDK): Promise<boolean> {
  const token = sdk.existingToken();
  if (!token) return false;
  setLoginMessage("正在恢复登录状态…", true);
  setLoginBusy(true);
  try {
    const session = await client.exchangeSession(token);
    await enterFormalGame(session);
    return true;
  } catch (error) {
    if (error instanceof PlatformError && error.status === 401) {
      setLoginMessage("登录已过期，请重新验证手机号。");
      return false;
    }
    setLoginMessage(
      error instanceof Error ? error.message : "登录状态恢复失败，请重试。",
    );
    return false;
  } finally {
    setLoginBusy(false);
  }
}

async function openLogin() {
  if (!context.auth) {
    setLoginMessage("当前游戏未配置可用的登录服务，请选择游客游玩。");
    setScreen("login");
    return;
  }
  setScreen("login");
  setLoginMessage("正在准备登录…", true);
  setLoginBusy(true);
  try {
    loginSDK = await LoginSDK.create(context.auth);
    setLoginMessage("");
    const restored = await exchangeExistingToken(loginSDK);
    if (!restored) phoneInput.focus();
  } catch (error) {
    setLoginMessage(
      error instanceof Error ? error.message : "登录服务初始化失败",
    );
  } finally {
    setLoginBusy(false);
  }
}

async function sendCode() {
  if (!loginSDK) {
    setLoginMessage("登录服务尚未就绪，请稍后重试。");
    return;
  }
  const phone = phoneInput.value.trim();
  if (!/^1\d{10}$/.test(phone)) {
    setLoginMessage("请输入有效的 11 位手机号。");
    phoneInput.focus();
    return;
  }
  sendCodeButton.disabled = true;
  sendCodeButton.textContent = "发送中…";
  setLoginMessage("");
  try {
    await loginSDK.sendCode(phone);
    setLoginMessage("验证码已发送，请查看短信。", true);
    startCodeCountdown(60);
    codeInput.focus();
  } catch (error) {
    sendCodeButton.disabled = false;
    sendCodeButton.textContent = "重新获取";
    setLoginMessage(error instanceof Error ? error.message : "验证码发送失败");
  }
}

async function submitLogin(event: SubmitEvent) {
  event.preventDefault();
  if (!loginSDK) {
    setLoginMessage("登录服务尚未就绪，请稍后重试。");
    return;
  }
  const phone = phoneInput.value.trim();
  const code = codeInput.value.trim();
  if (!/^1\d{10}$/.test(phone) || !code) {
    setLoginMessage("请输入手机号和短信验证码。");
    return;
  }
  setLoginMessage("正在验证并进入游戏…", true);
  setLoginBusy(true);
  try {
    const token = await loginSDK.login(phone, code);
    const session = await client.exchangeSession(token);
    await enterFormalGame(session);
  } catch (error) {
    setLoginMessage(
      error instanceof Error ? error.message : "登录失败，请重试",
    );
  } finally {
    setLoginBusy(false);
  }
}

async function persistFormalRun(run: RunResult) {
  if (!saveAdapter || !formalSession) return;
  startGameButton.disabled = true;
  retrySaveButton.hidden = true;
  setSaveStatus("正在保存本局成绩…");
  try {
    const saved = await saveAdapter.saveFinished(run);
    currentData = saved.data;
    renderData(currentData);
    gameStatus.textContent = `游戏结束 · 本局得分 ${run.score}`;
    setSaveStatus(
      `已保存 · 最高分 ${saved.data.leaderboard.value} · 累计 ${saved.data.state.completed_runs} 局`,
    );
  } catch (error) {
    currentData = saveAdapter.getData();
    renderData(currentData);
    gameStatus.textContent = `游戏结束 · 本局得分 ${run.score}，成绩尚未保存。`;
    setSaveStatus(userFacingSaveError(error), true);
    retrySaveButton.hidden = !saveAdapter.hasPendingSave();
    if (error instanceof PlatformError && error.status === 401) {
      formalSession = undefined;
      leaveGameButton.textContent = "返回登录";
    }
  } finally {
    startGameButton.disabled = saveAdapter.hasPendingSave();
    startGameButton.textContent = "再来一局";
  }
}

async function retrySave() {
  if (!saveAdapter) return;
  retrySaveButton.disabled = true;
  setSaveStatus("正在重试保存…");
  try {
    const saved = await saveAdapter.retryPending();
    currentData = saved.data;
    renderData(currentData);
    retrySaveButton.hidden = true;
    startGameButton.disabled = false;
    startGameButton.textContent = "再来一局";
    gameStatus.textContent = `已保存 · 本局得分 ${saved.data.last_run.value}`;
    setSaveStatus(
      `已保存 · 最高分 ${saved.data.leaderboard.value} · 累计 ${saved.data.state.completed_runs} 局`,
    );
  } catch (error) {
    setSaveStatus(userFacingSaveError(error), true);
  } finally {
    retrySaveButton.disabled = false;
  }
}

function previousShanghaiDate(): string {
  const previous = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(previous);
}

function rewardRuleText(rule: RewardCenter["rules"][number]): string {
  if (rule.criterion_type === "daily_task") {
    return `每日任务：${rule.task_field} ${rule.task_operator} ${String(rule.task_value)}，奖励 ${rule.resource_name} × ${rule.quantity_per_award}`;
  }
  const scope = rule.period_type === "daily" ? "每日榜" : "活动最终榜";
  const range =
    rule.rank_from && rule.rank_to
      ? `第 ${rule.rank_from}${rule.rank_to === rule.rank_from ? "" : `–${rule.rank_to}`} 名`
      : "指定名次";
  return `${scope} ${range}：按 ${rule.primary_field} ${rule.primary_order}${rule.secondary_field ? `，再按 ${rule.secondary_field} ${rule.secondary_order}` : ""}，奖励 ${rule.resource_name} × ${rule.quantity_per_award}`;
}

function metricText(metrics: Record<string, unknown>): string {
  const labels: Array<[string, string]> = [
    ["leaderboard.value", "成绩"],
    ["leaderboard.secondary_value", "辅助值"],
    ["leaderboard.achieved_at", "达成时间"],
  ];
  const parts = labels.flatMap(([path, label]) => {
    const value = metrics[path];
    return value === undefined ? [] : [`${label}：${String(value)}`];
  });
  if (parts.length) return parts.join(" · ");
  return Object.entries(metrics)
    .map(([key, value]) => `${key}：${String(value)}`)
    .join(" · ");
}

function emptyMessage(container: HTMLElement, text: string) {
  const empty = document.createElement("p");
  empty.className = "muted";
  empty.textContent = text;
  container.replaceChildren(empty);
}

function renderRewardRules(rules: RewardCenter["rules"]) {
  rewardRulesContainer.replaceChildren();
  if (!rules.length) {
    emptyMessage(rewardRulesContainer, "当前活动暂无奖励规则。");
    return;
  }
  for (const rule of rules) {
    const item = document.createElement("article");
    item.className = "reward-center-item";
    const title = document.createElement("strong");
    title.textContent = rule.resource_name;
    const body = document.createElement("p");
    body.textContent = rewardRuleText(rule);
    item.append(title, body);
    rewardRulesContainer.append(item);
  }
}

function renderTotalRanking(ranking: RewardRanking | null) {
  rewardRankingContainer.replaceChildren();
  if (!ranking || ranking.items.length === 0) {
    emptyMessage(rewardRankingContainer, "当前还没有可展示的活动成绩。");
    return;
  }
  const list = document.createElement("ol");
  list.className = "activity-ranking-list";
  for (const row of ranking.items) {
    const item = document.createElement("li");
    if (ranking.me?.user_id === row.user_id) item.classList.add("is-me");
    item.textContent = `第 ${row.rank} 名 · ${row.display_name} · ${metricText(row.metrics)}`;
    list.append(item);
  }
  rewardRankingContainer.append(list);
}

function renderMyRanking(ranking: RewardRanking | null) {
  rewardMeContainer.replaceChildren();
  if (!ranking?.me) {
    emptyMessage(
      rewardMeContainer,
      "你还没有活动有效成绩。完成一局游戏后，从活动开始后的成绩会进入这里。",
    );
    return;
  }
  const item = document.createElement("article");
  item.className = "reward-center-item activity-my-result";
  const title = document.createElement("strong");
  title.textContent = `我的排名：第 ${ranking.me.rank} 名`;
  const body = document.createElement("p");
  body.textContent = metricText(ranking.me.metrics);
  item.append(title, body);
  rewardMeContainer.append(item);
}

function renderRewardAwards(data: RewardCenter) {
  rewardPointsContainer.replaceChildren();
  for (const balance of data.point_balances) {
    const badge = document.createElement("span");
    badge.textContent = `${balance.name}：${balance.balance}`;
    rewardPointsContainer.append(badge);
  }
  rewardAwardsContainer.replaceChildren();
  if (!data.awards.length) {
    emptyMessage(
      rewardAwardsContainer,
      "暂无已授奖记录。运营人工确认后会显示在这里。",
    );
    return;
  }
  for (const award of data.awards) {
    const item = document.createElement("article");
    item.className = "reward-center-item";
    const title = document.createElement("strong");
    title.textContent = `${award.resource_name} × ${award.quantity}`;
    const body = document.createElement("p");
    body.textContent =
      award.resource_kind === "physical"
        ? `已授奖 · ${award.address_state === "submitted" ? "地址已提交" : "待填地址"}`
        : "已授奖";
    item.append(title, body);
    if (award.resource_kind === "cdk") {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "查看 CDK";
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          const result = await client.cdk(award.activity_id, award.award_id);
          const code = document.createElement("code");
          code.className = "cdk-code";
          code.textContent = result.codes.join("  ");
          item.append(code);
          button.remove();
        } catch (error) {
          rewardMessage.textContent = userFacingSaveError(error);
          button.disabled = false;
        }
      });
      item.append(button);
    }
    rewardAwardsContainer.append(item);
  }
}

function renderAddressAwards(data: RewardCenter) {
  rewardAddressList.replaceChildren();
  const physical = data.awards.filter(
    (award) => award.resource_kind === "physical",
  );
  if (!physical.length) {
    emptyMessage(rewardAddressList, "暂无可填写的实物奖励地址。");
    return;
  }
  for (const award of physical) {
    const item = document.createElement("article");
    item.className = "reward-center-item";
    const title = document.createElement("strong");
    title.textContent = award.resource_name;
    const state = document.createElement("p");
    state.textContent =
      award.address_state === "submitted" ? "地址已提交" : "等待填写地址";
    item.append(title, state);
    const button = document.createElement("button");
    button.type = "button";
    button.textContent =
      award.address_state === "submitted" ? "修改地址" : "填写收货地址";
    button.addEventListener("click", () =>
      showRewardAddressForm(award.award_id, award.activity_id),
    );
    item.append(button);
    rewardAddressList.append(item);
  }
}

function setActivityCenterTab(tab: ActivityCenterTab) {
  activeActivityTab = tab;
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    "[data-activity-tab]",
  )) {
    button.setAttribute(
      "aria-selected",
      String(button.dataset.activityTab === tab),
    );
  }
  for (const panel of document.querySelectorAll<HTMLElement>(
    "[data-activity-panel]",
  )) {
    panel.hidden = panel.dataset.activityPanel !== tab;
  }
}

function showRewardAddressForm(awardID: string, activityID: string) {
  rewardAwardID.value = awardID;
  selectedAwardActivity = activityID;
  rewardAddressForm.hidden = false;
  setActivityCenterTab("address");
  rewardAddressForm.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function renderRewardCenter(data: RewardCenter, ranking: RewardRanking | null) {
  renderRewardRules(data.rules);
  renderRewardAwards(data);
  renderAddressAwards(data);
  renderTotalRanking(ranking);
  renderMyRanking(ranking);
}

function syncActivitySelector() {
  const previous = selectedActivityID;
  activitySelector.replaceChildren();
  for (const activity of joinedActivities) {
    const option = document.createElement("option");
    option.value = activity.activity_id;
    const ended = Date.parse(activity.ends_at) <= Date.now();
    option.textContent = ended ? `${activity.name}（已结束）` : activity.name;
    activitySelector.append(option);
  }
  selectedActivityID = joinedActivities.some(
    (activity) => activity.activity_id === previous,
  )
    ? previous
    : joinedActivities[0]?.activity_id || "";
  activitySelector.value = selectedActivityID;
  activitySelector.disabled = joinedActivities.length <= 1;
}

function fillAddressForm(address: RewardContact | null) {
  const fields = [
    "recipient_name",
    "phone",
    "province",
    "city",
    "district",
    "address_detail",
  ] as const;
  for (const key of fields) {
    const input = rewardAddressForm.elements.namedItem(key);
    if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
      input.value = address?.[key] || "";
    }
  }
}

async function loadActivityCenter() {
  if (!formalSession || !selectedActivityID) return;
  rewardMessage.textContent = "正在读取活动信息…";
  rewardAddressForm.hidden = true;
  try {
    const [data, ranking, address] = await Promise.all([
      client.rewards(selectedActivityID),
      client.rewardRanking(selectedActivityID).catch(() => null),
      client.loadProfileAddress(selectedActivityID),
    ]);
    fillAddressForm(address.exists ? address.address : null);
    await renderRewardCenter(data, ranking);
    rewardMessage.textContent = "";
  } catch (error) {
    rewardMessage.textContent = userFacingSaveError(error);
  }
}

async function openRewardCenter(activityID?: string) {
  if (!formalSession || joinedActivities.length === 0) return;
  if (hudStatus === "playing" && activeGame) {
    activeGame.togglePause();
    pausedForReward = true;
  }
  if (activityID) selectedActivityID = activityID;
  syncActivitySelector();
  setScreen("reward");
  setActivityCenterTab("ranking");
  await loadActivityCenter();
}

async function submitRewardAddress(event: SubmitEvent) {
  event.preventDefault();
  if (!formalSession || !rewardAwardID.value || !selectedAwardActivity) return;
  const form = new FormData(rewardAddressForm);
  const address: RewardContact = {
    recipient_name: String(form.get("recipient_name") || "").trim(),
    phone: String(form.get("phone") || "").trim(),
    province: String(form.get("province") || "").trim(),
    city: String(form.get("city") || "").trim(),
    district: String(form.get("district") || "").trim(),
    address_detail: String(form.get("address_detail") || "").trim(),
  };
  try {
    await client.saveAwardAddress(
      selectedAwardActivity,
      rewardAwardID.value,
      address,
    );
    rewardMessage.textContent = "收货地址已保存";
    rewardAddressForm.hidden = true;
    await loadActivityCenter();
    setActivityCenterTab(activeActivityTab);
  } catch (error) {
    rewardMessage.textContent = userFacingSaveError(error);
  }
}

function stopSoftDrop() {
  if (softDropTimer !== undefined) {
    window.clearInterval(softDropTimer);
    softDropTimer = undefined;
  }
}

function startSoftDrop() {
  stopSoftDrop();
  softDropTimer = window.setInterval(() => activeGame?.softDropStep(), 55);
}

function applyHud(hud: TetrisHud) {
  hudStatus = hud.status;
  scoreValue.value = String(hud.score);
  levelValue.value = String(hud.level);
  linesValue.value = String(hud.lines);
  const inPlay = hud.status === "playing" || hud.status === "paused";
  pauseGameButton.disabled = !inPlay;
  pauseGameButton.textContent = hud.status === "paused" ? "继续" : "暂停";
  touchControls.hidden = !inPlay;
  if (!inPlay) stopSoftDrop();
  if (hud.status === "menu") {
    startGameButton.disabled = false;
    startGameButton.textContent = "开始游戏";
  } else if (inPlay) {
    startGameButton.disabled = true;
    startGameButton.textContent = "重新开始";
  }
}

function handleFinish(run: RunResult) {
  stopSoftDrop();
  startGameButton.textContent = "再来一局";
  if (identityMode === "guest") {
    currentData = applyFinishedRun(currentData, run);
    renderData(currentData);
    gameStatus.textContent = `游戏结束 · 本局得分 ${run.score}`;
    setSaveStatus("游客成绩仅本次有效，不保存、不参与排行榜。");
    startGameButton.disabled = false;
    return;
  }
  void persistFormalRun(run);
}

function openLeaderboardFromGame(): string | null {
  if (identityMode === "guest" || !formalSession) {
    return "游客不参与排行榜，登录后可上榜。";
  }
  if (!joinedActivities.length) {
    return "当前没有进行中的活动排行榜。";
  }
  void openRewardCenter(selectedActivityID || undefined);
  return null;
}

async function prepareGame() {
  activeGame?.destroy();
  stopSoftDrop();
  scoreValue.value = "0";
  levelValue.value = "1";
  linesValue.value = "0";
  startGameButton.disabled = true;
  startGameButton.textContent = "开始游戏";
  gameStatus.textContent = "点击开始游戏。";
  retrySaveButton.hidden = true;
  pauseGameButton.disabled = true;
  touchControls.hidden = true;
  const { TetrisGame } = await import("./game/scenes/tetris");
  activeGame = new TetrisGame(gameContainer, {
    onReady() {
      if (!saveAdapter?.hasPendingSave()) startGameButton.disabled = false;
    },
    onHud(hud) {
      applyHud(hud);
    },
    onStart() {
      beginRound();
    },
    onRestart() {
      beginRound();
    },
    onLeaderboard() {
      return openLeaderboardFromGame();
    },
    onFinish(run) {
      handleFinish(run);
    },
  });
  activeGame.setEffectsEnabled(effectsEnabled);
}

function beginRound() {
  if (!activeGame) return;
  if (identityMode === "formal" && saveAdapter?.hasPendingSave()) {
    gameStatus.textContent = "上一局成绩尚未保存，请先重试保存。";
    return;
  }
  stopSoftDrop();
  startGameButton.disabled = true;
  gameStatus.textContent = "游戏进行中。";
  if (identityMode === "guest") {
    setSaveStatus("游客成绩不保存、不参与排行榜。");
  } else {
    setSaveStatus("");
  }
  activeGame.begin();
}

function beginGuestGame() {
  identityMode = "guest";
  formalSession = undefined;
  joinedActivities = [];
  selectedActivityID = "";
  selectedAwardActivity = "";
  saveAdapter = undefined;
  currentData = createEmptyProgress();
  renderData(currentData);
  identityBadge.textContent = "游客";
  openRewardsButton.hidden = true;
  leaveGameButton.textContent = "返回选择";
  setSaveStatus("游客成绩不保存、不参与排行榜。");
  setScreen("game");
  void prepareGame();
}

async function leaveGame() {
  leaveGameButton.disabled = true;
  try {
    if (formalSession) await client.logout();
  } catch {
    // A revoked/expired session still ends the local game entry path.
  }
  loginSDK?.logout();
  window.location.reload();
}

async function boot() {
  setScreen("boot");
  if (isPreviewMode(window.location)) {
    activityMeta.textContent = "预览模式 · 游客成绩仅本次有效，不保存、不参与排行榜。";
    environmentBadge.textContent = "平台预览";
    environmentBadge.hidden = false;
    loginButton.disabled = true;
    entryRankingButton.disabled = true;
    setScreen("entry");
    return;
  }
  try {
    locator = readGameLocator(window.location);
    client = new PlatformClient(locator);
    context = await client.getContext();
    if (context.game_id !== locator.gameID) {
      throw new Error("游戏上下文与页面定位信息不一致");
    }
    if (!context.release_compatible) {
      throw new Error("当前游戏代码版本与活动统计定义不兼容");
    }
    activityMeta.textContent = context.active_activities.length
      ? `${context.title} · 当前 ${context.active_activities.length} 个活动进行中 · 登录后自动参与全部活动`
      : `${context.title} · 当前没有进行中的活动 · 登录后保存最高分并上榜`;
    openRewardsButton.hidden = true;
    environmentBadge.textContent =
      context.auth?.env === "prod" ? "正式环境" : "测试环境";
    environmentBadge.hidden = false;
    if (!context.auth) {
      loginButton.disabled = true;
      entryRankingButton.disabled = true;
      entryMessage.textContent = "当前游戏未配置登录服务，排行榜仅对登录玩家开放。";
    }
    setScreen("entry");
  } catch (error) {
    showError(
      "游戏信息不可用",
      error instanceof Error ? error.message : "游戏信息读取失败，请重试",
    );
  }
}

guestButton.addEventListener("click", beginGuestGame);
loginButton.addEventListener("click", () => void openLogin());
loginBack.addEventListener("click", () => {
  pendingLeaderboard = false;
  entryMessage.textContent = "";
  setLoginMessage("");
  setScreen("entry");
});
entryRankingButton.addEventListener("click", () => {
  entryMessage.textContent = "";
  if (isPreviewMode(window.location)) {
    entryMessage.textContent = "预览模式暂不支持排行榜。";
    return;
  }
  if (!context?.auth) {
    entryMessage.textContent = "当前游戏未配置登录服务，排行榜仅对登录玩家开放。";
    return;
  }
  pendingLeaderboard = true;
  entryMessage.textContent = "登录后将打开排行榜。";
  void openLogin();
});
sendCodeButton.addEventListener("click", () => void sendCode());
loginForm.addEventListener("submit", (event) => void submitLogin(event));
startGameButton.addEventListener("click", beginRound);
pauseGameButton.addEventListener("click", () => activeGame?.togglePause());
fxToggleButton.addEventListener("click", () => {
  effectsEnabled = !effectsEnabled;
  storeEffectsEnabled(effectsEnabled);
  renderFxToggle();
  activeGame?.setEffectsEnabled(effectsEnabled);
});
retrySaveButton.addEventListener("click", () => void retrySave());
leaveGameButton.addEventListener("click", () => {
  stopSoftDrop();
  void leaveGame();
});
openRewardsButton.addEventListener("click", () => void openRewardCenter());
for (const button of touchControls.querySelectorAll<HTMLButtonElement>(
  "[data-action]",
)) {
  const action = button.dataset.action;
  button.addEventListener("contextmenu", (event) => event.preventDefault());
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    if (action === "soft") {
      activeGame?.softDropStep();
      startSoftDrop();
      return;
    }
    if (action === "left") activeGame?.moveLeft();
    else if (action === "right") activeGame?.moveRight();
    else if (action === "rotate") activeGame?.rotate();
    else if (action === "hard") activeGame?.hardDrop();
  });
  if (action === "soft") {
    for (const name of ["pointerup", "pointercancel", "pointerleave"]) {
      button.addEventListener(name, () => stopSoftDrop());
    }
  }
}
activitySelector.addEventListener("change", () => {
  selectedActivityID = activitySelector.value;
  rewardAddressForm.hidden = true;
  setActivityCenterTab("ranking");
  void loadActivityCenter();
});
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-activity-tab]",
)) {
  button.addEventListener("click", () => {
    const tab = button.dataset.activityTab as ActivityCenterTab | undefined;
    if (tab) setActivityCenterTab(tab);
  });
}
rewardBackButton.addEventListener("click", () => {
  setScreen("game");
  if (!activeGame) {
    gameStatus.textContent = "点击开始游戏。";
    void prepareGame();
  } else if (pausedForReward) {
    pausedForReward = false;
    activeGame.togglePause();
  }
});
rewardAddressForm.addEventListener(
  "submit",
  (event) => void submitRewardAddress(event),
);
retryContextButton.addEventListener("click", () => window.location.reload());
window.addEventListener("pagehide", () => {
  stopSoftDrop();
  activeGame?.destroy();
}, {
  once: true,
});

void boot();
