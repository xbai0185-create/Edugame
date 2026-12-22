/* =====================================================================
 * QuestBoard 智币棋盘 · js/main.js
 * 职责：应用总入口与核心大脑，负责维护全局 state、通用小工具
 *       （弹窗、提示条、音效、倒计时、颜色柔化）、智能选题与答题/考卷结算、
 *       页面路由切换、全部按钮/表单/键盘/触控监听与启动函数。
 * 提示：以后改挑题算法、连击倍率、音效或快捷键，只需打开本文件。
 * ===================================================================== */

import {
  DEFAULT_SUBJECTS,
  FRAMES,
  DEFAULT_GROUP,
  DIFF_REWARD,
  QUEST_CYCLE_MS,
  QUEST_BOARD_LIMIT,
  QUEST_METRICS,
  DEFAULT_QUEST_TEMPLATES,
  FIRESTORE_RULES_TEMPLATE,
  DEFAULT_QUESTIONS
} from "./data.js";
import { PLAYTIME_PACKS } from "../game/G-js/game_data.js";

import {
  fb,
  auth,
  db,
  googleProvider,
  fbReady,
  fbInitPromise,
  bindCloudAuthObserver,
  mapAuthError,
  handleFirestoreErr,
  scheduleSave,
  flushCloudUser,
  syncCloudLeaderboardEntry,
  saveQuestionStatRemote,
  subscribeLeaderboard,
  cleanupLeaderboardListener,
  clearCloudSaveTimer,
  seedSubjectsBatch,
  ensureCloudSubjectsInitialized,
  ensureCloudQuestionsInitialized,
  seedQuestionsBatch,
  seedQuestsBatch,
  ensureCloudQuestsInitialized,
  saveQuestDoc,
  deleteQuestDoc,
  saveSubjectDoc,
  saveFullQuestionDoc,
  batchDeleteQuestions,
  logAdminAction,
  joinGroupByCode
} from "./firebase.js";

import { init2048, move2048 } from "./games.js";
import { renderAuthGate, renderNav, renderView } from "./views.js";
import {
  loadAdminData,
  openSubjectModal,
  openDeleteSubjectModal,
  openRenameUnitModal,
  openDeleteUnitModal,
  openQuestionModal,
  openQuestModal,
  parseCsvRfc4180,
  escapeCsvCell,
  validateImportRecords,
  commitImportPreview,
  aggregateAllPlayerQuality
} from "./admin.js";

/* =====================================================================
 * 一、全局状态对象
 * ===================================================================== */
export const state = {
  syncStatus: "idle",
  uid: null,
  email: "",
  route: "learn",
  subjects: DEFAULT_SUBJECTS.map(s => Object.assign({}, s, { units: s.units.slice() })),
  subjectsCloudEmpty: false,
  questionsCloudEmpty: false,
  quests: DEFAULT_QUEST_TEMPLATES.map(q => Object.assign({}, q)),
  questsCloudEmpty: false,
  vanishingQuestIds: [],
  questTimer: null,
  subject: "math",
  unitFilter: "ALL",
  chaptersCollapsed: false,
  mobileChaptersOpen: false,
  soundOn: true,
  authTab: "login",
  regAvatar: "🐼",
  authMsg: null,
  pendingReg: null,
  profile: null,
  questionStats: {},
  subjectProgress: {},
  questions: DEFAULT_QUESTIONS.map(q => Object.assign({}, q, { options: q.options.slice() })),
  groups: [DEFAULT_GROUP],
  leaderboardRows: [],
  lbSubject: "math",
  lbScope: "all",
  lbPeriod: "total",
  adminTab: "subjects",
  adminQFilterSubj: "ALL",
  adminQFilterUnit: "ALL",
  adminQFilterStatus: "ALL",
  adminQPage: 1,
  adminSearch: "",
  adminExpandedSubjs: {},
  adminPlayers: [],
  adminPlayerSearch: "",
  adminQualityScope: "self",
  adminQualitySubj: "ALL",
  adminQualityAgg: null,
  adminLogs: [],
  adminLogFilter: "ALL",
  adminImportRaw: "",
  adminImportExt: "",
  adminImportAutoCreate: true,
  adminImportOverwrite: true,
  adminImportPreview: null,
  curQ: null,
  selectedIdx: null,
  answered: false,
  hintShown: false,
  lastFeedback: null,
  cooldownLeft: 0,
  cooldownTimer: null,
  sessionHistory: [],
  examConfig: { subject: "math", units: ["分数加减", "几何与面积"], count: "8", strategy: "balanced" },
  examActive: null,
  activeGame: null,
  gameCleanup: null,
  g2048: null
};

let audioCtx = null;

/* =====================================================================
 * 二、基础工具函数（安全转义、颜色柔化、动态索引、弹窗与音效）
 * ===================================================================== */

/** HTML 特殊字符安全转义，防止 XSS */
export function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** 将主色 HEX 柔化为浅色底色 */
export function hexToSoft(hex) {
  const m = String(hex || "").trim().match(/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
  if (!m) return "#F3EAD8";
  const r = Math.round(parseInt(m[1], 16) * 0.14 + 255 * 0.86);
  const g = Math.round(parseInt(m[2], 16) * 0.14 + 255 * 0.86);
  const b = Math.round(parseInt(m[3], 16) * 0.14 + 255 * 0.86);
  return "#" + [r, g, b].map(x => x.toString(16).padStart(2, "0")).join("");
}

/** 兼容 Firestore Timestamp / 数字 / 字符串的时间戳转换 */
export function tsToMs(val) {
  if (!val) return Date.now();
  if (typeof val === "number") return val;
  if (typeof val.toMillis === "function") return val.toMillis();
  if (typeof val.seconds === "number") return val.seconds * 1000;
  const t = Date.parse(val);
  return isNaN(t) ? Date.now() : t;
}

/** 将日志字段格式化为可读短文本 */
export function formatLogSummary(v) {
  if (v === undefined || v === null || v === "") return "-";
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v);
  try {
    const s = JSON.stringify(v);
    return s.length > 120 ? s.slice(0, 120) + "…" : s;
  } catch (e) {
    return String(v);
  }
}

/** 规范化科目对象并补全缺失默认值 */
export function normalizeSubject(raw, fallbackOrder) {
  const color = /^#[0-9a-f]{6}$/i.test(raw && raw.color ? raw.color : "") ? raw.color : "#2A9D8F";
  const soft = /^#[0-9a-f]{6}$/i.test(raw && raw.soft ? raw.soft : "") ? raw.soft : hexToSoft(color);
  const units = Array.isArray(raw && raw.units)
    ? raw.units.map(u => String(u || "").trim()).filter(Boolean)
    : [];
  return {
    id: String((raw && raw.id) || ("subj_" + Date.now())),
    name: String((raw && raw.name) || "未命名科目"),
    icon: String((raw && raw.icon) || "📘"),
    color,
    soft,
    units: Array.from(new Set(units)),
    order: typeof (raw && raw.order) === "number" ? raw.order : (fallbackOrder || 99),
    isActive: raw && raw.isActive === false ? false : true,
    updatedAt: tsToMs(raw && raw.updatedAt),
    updatedBy: String((raw && raw.updatedBy) || "")
  };
}

export function cloneDefaultSubjects() {
  return DEFAULT_SUBJECTS.map((s, i) => normalizeSubject(Object.assign({}, s, { units: s.units.slice() }), i + 1));
}

export function allSubjects() {
  return state.subjects.slice().sort((a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name, "zh-CN"));
}

export function visibleSubjects() {
  return allSubjects().filter(s => s.isActive !== false);
}

export function getSubjById(id) {
  if (!id) return null;
  return state.subjects.find(s => s.id === id) || null;
}

export function getSubjByName(name) {
  const target = String(name || "").trim();
  if (!target) return null;
  return state.subjects.find(s => s.name === target) || null;
}

export function getSubjByQuestion(q) {
  if (!q) return null;
  if (q.subjectId) {
    const byId = getSubjById(q.subjectId);
    if (byId) return byId;
  }
  return getSubjByName(q.subject);
}

/** 确保当前选中的科目、单元、排行榜科目与组卷配置均有效 */
export function ensureValidSelection() {
  const vis = visibleSubjects();
  if (!vis.length) {
    state.unitFilter = "ALL";
    state.examConfig.units = [];
    return;
  }
  if (!vis.some(s => s.id === state.subject)) {
    state.subject = vis[0].id;
    state.unitFilter = "ALL";
  }
  const curSubj = getSubjById(state.subject);
  if (curSubj && state.unitFilter !== "ALL" && !curSubj.units.includes(state.unitFilter)) {
    state.unitFilter = "ALL";
  }
  if (!vis.some(s => s.id === state.lbSubject)) {
    state.lbSubject = vis[0].id;
  }
  if (!vis.some(s => s.id === state.examConfig.subject)) {
    state.examConfig.subject = vis[0].id;
    state.examConfig.units = vis[0].units.slice(0, Math.min(2, vis[0].units.length));
  } else {
    const exSubj = getSubjById(state.examConfig.subject);
    if (exSubj) {
      state.examConfig.units = (state.examConfig.units || []).filter(u => exSubj.units.includes(u));
      if (!state.examConfig.units.length && exSubj.units.length) {
        state.examConfig.units = exSubj.units.slice(0, Math.min(2, exSubj.units.length));
      }
    }
  }
  applySubjectTheme();
}

export function todayKey() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

export function weekKey() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const t = new Date(d);
  t.setDate(t.getDate() + 4 - (t.getDay() || 7));
  const y0 = new Date(t.getFullYear(), 0, 1);
  const w = Math.ceil((((t - y0) / 86400000) + 1) / 7);
  return t.getFullYear() + "-W" + String(w).padStart(2, "0");
}

/** 计算指定经验值对应的段位等级、称号与升级进度 */
export function stageInfo(xp) {
  const val = xp || 0;
  const lv = Math.min(10, Math.floor(val / 120) + 1);
  const titles = ["新手旅人", "见习学徒", "寻路棋手", "徽章猎手", "破关达人", "智币骑士", "博学导师", "迷宫大师", "传说学者", "棋盘宗师"];
  const base = (lv - 1) * 120;
  const pct = lv >= 10 ? 100 : Math.min(100, Math.round(((val - base) / 120) * 100));
  return { lv, title: titles[lv - 1], pct, nextXP: lv < 10 ? lv * 120 : val };
}

export function frameCss(frameId) {
  const f = FRAMES.find(x => x.id === frameId) || FRAMES[0];
  return f.css;
}

export function copyText(text, okMsg) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.left = "-9999px";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
    toast(okMsg || "已复制到剪贴板！", "ok");
  } catch (e) {
    toast("复制失败，请手动选中复制", "bad");
  }
  ta.remove();
}

export function downloadTextFile(filename, content, mime, withBom) {
  const blob = new Blob([(withBom ? "\uFEFF" : "") + content], { type: mime || "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 弹出右上角轻量提示条 */
export function toast(msg, kind) {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const el = document.createElement("div");
  const bg = kind === "bad" ? "bg-[#FDEAEA] text-[#8C1F1F]" : (kind === "gold" ? "bg-[#FFF6DC]" : "bg-[#E5F5F2] text-[#0F574F]");
  el.className = "toast-msg " + bg;
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

/** 显示顶部 Firebase 异常警告横幅 */
export function showFbBanner(msg) {
  const banner = document.getElementById("fb-alert-banner");
  const text = document.getElementById("fb-alert-text");
  if (banner && text) {
    text.textContent = msg;
    banner.classList.remove("hidden");
  }
}

/** 打开自定义手账风弹窗 */
export function openModal(title, bodyHtml, widthClass) {
  const root = document.getElementById("modal-root");
  if (!root) return;
  root.innerHTML = `<div class="qb-modal-overlay fixed inset-0 z-[100] bg-[#1E2433]/55 flex items-center justify-center p-3 sm:p-4" data-act="modal-bg">
    <div class="qb-card qb-modal-card w-full ${widthClass || "max-w-md"} max-h-[90dvh] flex flex-col bg-[#FFFDF9] overflow-hidden">
      <div class="qb-sheet-handle" aria-hidden="true"></div>
      <div class="shrink-0 flex items-center justify-between gap-2 px-5 py-3.5 border-b-2 border-[#F3EAD8]">
        <h3 class="text-base sm:text-lg font-black m-0">${esc(title)}</h3>
        <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="close-modal">关闭</button>
      </div>
      <div class="flex-1 min-h-0 qb-scroll p-5 pt-4">${bodyHtml}</div>
    </div>
  </div>`;
}

/** 打开底部可上下滑动抽屉（无关闭按钮：点击遮罩或向下滑动退出） */
export function openDrawer(title, bodyHtml) {
  const root = document.getElementById("modal-root");
  if (!root) return;
  root.innerHTML = `<div class="qb-modal-overlay qb-drawer-overlay fixed inset-0 z-[100] bg-[#1E2433]/55 flex items-end justify-center p-0" data-act="modal-bg">
    <div class="qb-card qb-modal-card qb-drawer-card w-full max-w-md max-h-[88dvh] flex flex-col bg-[#FFFDF9] overflow-hidden">
      <div class="qb-drawer-grab shrink-0">
        <div class="qb-sheet-handle" aria-hidden="true"></div>
        <div class="flex items-center justify-center gap-2 px-5 pt-2 pb-3 border-b-2 border-[#F3EAD8]">
          <h3 class="text-base font-black m-0">${esc(title)}</h3>
        </div>
      </div>
      <div class="qb-drawer-body flex-1 min-h-0 qb-scroll p-5 pt-4">${bodyHtml}</div>
    </div>
  </div>`;

  const overlay = root.querySelector(".qb-drawer-overlay");
  const card = root.querySelector(".qb-drawer-card");
  const body = root.querySelector(".qb-drawer-body");
  if (!overlay || !card) return;

  let startY = 0;
  let lastY = 0;
  let lastT = 0;
  let velY = 0;
  let dy = 0;
  let dragging = false;
  let pointerId = null;

  const onDown = (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    // 在内容区拖动时，若内容尚未滚回顶部则优先滚动内容
    const inBody = body && body.contains(e.target);
    if (inBody && body.scrollTop > 0) return;
    pointerId = e.pointerId;
    startY = e.clientY;
    lastY = e.clientY;
    lastT = performance.now();
    velY = 0;
    dy = 0;
    dragging = false;
  };

  const onMove = (e) => {
    if (pointerId === null || e.pointerId !== pointerId) return;
    const rawDy = e.clientY - startY;
    if (!dragging && Math.abs(rawDy) < 6) return;

    const inBody = body && body.contains(e.target);
    if (!dragging && inBody && rawDy < 0 && body.scrollHeight > body.clientHeight) {
      pointerId = null;
      return;
    }

    dragging = true;
    const now = performance.now();
    const dt = Math.max(8, now - lastT);
    velY = (e.clientY - lastY) / dt;
    lastY = e.clientY;
    lastT = now;

    // 向下 1:1 跟随，向上带果冻弹性阻尼
    dy = rawDy >= 0 ? rawDy : -28 * Math.tanh(-rawDy / 90);
    card.style.transition = "none";
    card.style.transform = `translate3d(0, ${dy}px, 0)`;
    if (rawDy >= 0) {
      const fade = Math.max(0.15, 0.55 * (1 - Math.min(1, rawDy / 320)));
      overlay.style.transition = "none";
      overlay.style.backgroundColor = `rgba(30, 36, 51, ${fade.toFixed(3)})`;
    }
  };

  const onUp = (e) => {
    if (pointerId === null || (e && e.pointerId !== pointerId)) return;
    const wasDragging = dragging;
    const finalDy = dy;
    const finalVel = velY;
    pointerId = null;
    dragging = false;

    if (!wasDragging) return;

    if (finalDy > 85 || (finalDy > 30 && finalVel > 0.55)) {
      card.style.transition = "transform 0.22s cubic-bezier(0.32, 0, 0.67, 0)";
      card.style.transform = "translate3d(0, 100%, 0)";
      overlay.style.transition = "background-color 0.22s ease";
      overlay.style.backgroundColor = "rgba(30, 36, 51, 0)";
      setTimeout(() => {
        if (root.contains(overlay)) closeModal();
      }, 210);
    } else {
      card.style.transition = "transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)";
      card.style.transform = "translate3d(0, 0, 0)";
      overlay.style.transition = "background-color 0.24s ease";
      overlay.style.backgroundColor = "rgba(30, 36, 51, 0.55)";
    }
  };

  card.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);

  overlay._cleanupDrawer = () => {
    card.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
  };
}

export function closeModal() {
  const root = document.getElementById("modal-root");
  if (!root) return;
  const overlay = root.querySelector(".qb-drawer-overlay");
  if (overlay && typeof overlay._cleanupDrawer === "function") {
    overlay._cleanupDrawer();
  }
  root.innerHTML = "";
}

/** 打开带回调的确认弹窗（替代浏览器原生 confirm） */
export function confirmModal(title, bodyHtml, okLabel, okClass, onConfirm) {
  window.__qbModalConfirmCb = onConfirm;
  openModal(title, `<div class="space-y-4">
    <div class="text-sm font-bold text-[#1E2433]">${bodyHtml}</div>
    <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
      <button class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
      <button class="qb-btn qb-btn-sm ${okClass || "qb-btn-danger"}" data-act="modal-confirm-ok">${esc(okLabel || "确认执行")}</button>
    </div>
  </div>`);
}

/** 播放 Web Audio 合成音效 */
export function playSfx(type) {
  if (!state.soundOn) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.connect(g);
    g.connect(audioCtx.destination);
    const now = audioCtx.currentTime;
    if (type === "coin") {
      o.type = "sine";
      o.frequency.setValueAtTime(880, now);
      o.frequency.setValueAtTime(1174, now + 0.07);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      o.start(now);
      o.stop(now + 0.22);
    } else if (type === "bad") {
      o.type = "sawtooth";
      o.frequency.setValueAtTime(220, now);
      o.frequency.linearRampToValueAtTime(140, now + 0.18);
      g.gain.setValueAtTime(0.09, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      o.start(now);
      o.stop(now + 0.2);
    } else {
      o.type = "triangle";
      o.frequency.setValueAtTime(480, now);
      g.gain.setValueAtTime(0.05, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      o.start(now);
      o.stop(now + 0.08);
    }
  } catch (e) {}
}

/** 触发从点击位置飞向顶栏金币胶囊的动画 */
export function flyCoin(fromEl, text) {
  const pill = document.getElementById("coin-pill");
  if (!pill) return;
  const r1 = fromEl && fromEl.getBoundingClientRect ? fromEl.getBoundingClientRect() : { left: window.innerWidth / 2, top: window.innerHeight / 2 };
  const r2 = pill.getBoundingClientRect();
  const fc = document.createElement("div");
  fc.className = "fly-coin";
  fc.textContent = "🪙 " + text;
  fc.style.left = r1.left + "px";
  fc.style.top = r1.top + "px";
  document.body.appendChild(fc);
  requestAnimationFrame(() => {
    fc.style.transform = `translate(${r2.left - r1.left}px, ${r2.top - r1.top}px) scale(0.7)`;
    fc.style.opacity = "0";
  });
  setTimeout(() => fc.remove(), 700);
  pill.classList.remove("pop");
  void pill.offsetWidth;
  pill.classList.add("pop");
}

export function emptySubjectProgress() {
  const o = {};
  const wk = weekKey();
  allSubjects().forEach(s => {
    o[s.id] = { xp: 0, stage: 1, unitsCleared: 0, correctCount: 0, attemptCount: 0, weeklyCorrect: 0, weekKey: wk, updatedAt: Date.now() };
  });
  return o;
}

export function currentQuestCycle(ts) {
  return Math.floor((ts || Date.now()) / QUEST_CYCLE_MS);
}

export function questCycleResetAt(cycle) {
  const c = typeof cycle === "number" ? cycle : currentQuestCycle();
  return (c + 1) * QUEST_CYCLE_MS;
}

export function formatQuestCountdown(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}

export function normalizeQuest(raw, fallbackOrder) {
  const metricIds = new Set(QUEST_METRICS.map(m => m.id));
  const metric = raw && metricIds.has(raw.metric) ? raw.metric : "anyAttempt";
  return {
    id: String((raw && raw.id) || ("q_" + Date.now())),
    title: String((raw && raw.title) || "未命名委托"),
    desc: String((raw && raw.desc) || "完成指定学习目标"),
    badge: String((raw && raw.badge) || "循环委托"),
    reward: Math.max(1, Number(raw && raw.reward) || 20),
    target: Math.max(1, Number(raw && raw.target) || 1),
    metric,
    order: typeof (raw && raw.order) === "number" ? raw.order : (fallbackOrder || 99),
    isActive: raw && raw.isActive === false ? false : true,
    updatedAt: tsToMs(raw && raw.updatedAt),
    updatedBy: String((raw && raw.updatedBy) || "")
  };
}

export function cloneDefaultQuests() {
  return DEFAULT_QUEST_TEMPLATES.map((q, i) => normalizeQuest(q, i + 1));
}

export function allQuests() {
  return (state.quests || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.id).localeCompare(String(b.id)));
}

export function activeQuestsForBoard() {
  return allQuests().filter(q => q.isActive !== false).slice(0, QUEST_BOARD_LIMIT);
}

export function questMetricLabel(metric) {
  const found = QUEST_METRICS.find(m => m.id === metric);
  return found ? found.label : metric;
}

export function isQuestMetricSubjDisabled(metric) {
  const map = {
    mathCorrect: ["math", "数学"],
    englishCorrect: ["english", "英语"],
    scienceCorrect: ["science", "科学"],
    historyCorrect: ["history", "历史"]
  };
  const pair = map[metric];
  if (!pair) return false;
  return !visibleSubjects().some(s => s.id === pair[0] || s.name === pair[1]);
}

export function freshDailyQuests() {
  const c = currentQuestCycle();
  return {
    date: todayKey(),
    cycle: c,
    resetAt: questCycleResetAt(c),
    metrics: {
      mathCorrect: 0,
      englishCorrect: 0,
      scienceCorrect: 0,
      historyCorrect: 0,
      anyAttempt: 0,
      anyCorrect: 0,
      revengeHit: 0,
      examDone: 0,
      streakBest: 0,
      arcadePlay: 0
    },
    claimed: {}
  };
}

export function formatPlayTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0");
}

export function makeNewProfile(nickname, role, avatar, email) {
  return {
    nickname: nickname || "新探险家",
    email: email || "",
    avatar: avatar || "🦊",
    avatarFrame: "none",
    role: role || "player",
    coins: 50,
    playTimeSec: 0,
    streak: 0,
    wrongStreak: 0,
    totalAnswered: 0,
    groupIds: [DEFAULT_GROUP.id],
    ownedFrames: ["none"],
    arcadeHighScores: { coin: 0, g2048: 0, brick: 0 },
    dailyQuests: freshDailyQuests(),
    recentQueue: [],
    examHistory: [],
    createdAt: Date.now(),
    lastActiveAt: Date.now()
  };
}

export function ensureDailyFresh() {
  if (!state.profile) return;
  const curCycle = currentQuestCycle();
  if (!state.profile.dailyQuests || state.profile.dailyQuests.cycle !== curCycle) {
    state.profile.dailyQuests = freshDailyQuests();
  } else {
    if (!state.profile.dailyQuests.metrics) state.profile.dailyQuests.metrics = {};
    if (!state.profile.dailyQuests.claimed) state.profile.dailyQuests.claimed = {};
    state.profile.dailyQuests.resetAt = questCycleResetAt(curCycle);
  }
}

export function ensureWeekFresh(sp) {
  const wk = weekKey();
  if (sp.weekKey !== wk) {
    sp.weekKey = wk;
    sp.weeklyCorrect = 0;
  }
}

export function activeQuestions() {
  return state.questions.filter(q => q && q.isActive !== false);
}

export function visibleActiveQuestions() {
  const visIds = new Set(visibleSubjects().map(s => s.id));
  return activeQuestions().filter(q => {
    const s = getSubjByQuestion(q);
    return s && visIds.has(s.id);
  });
}

export function wrongPool() {
  return visibleActiveQuestions().filter(q => state.questionStats[q.id] && state.questionStats[q.id].lastCorrect === false);
}

export function claimableQuestCount() {
  if (!state.profile) return 0;
  ensureDailyFresh();
  const dq = state.profile.dailyQuests;
  return activeQuestsForBoard().filter(t => (dq.metrics[t.metric] || 0) >= t.target && !dq.claimed[t.id]).length;
}

export function unitMastery(subjId, unitName) {
  const subj = getSubjById(subjId);
  if (!subj) return { done: 0, total: 0, pct: 0 };
  const qs = activeQuestions().filter(q => {
    const qsSubj = getSubjByQuestion(q);
    return qsSubj && qsSubj.id === subj.id && q.unit === unitName;
  });
  if (!qs.length) return { done: 0, total: 0, pct: 0 };
  const done = qs.filter(q => (state.questionStats[q.id] && state.questionStats[q.id].correctCount) >= 1).length;
  return { done, total: qs.length, pct: Math.round((done / qs.length) * 100) };
}

export function countUnitsCleared(subjId) {
  const subj = getSubjById(subjId);
  if (!subj || !subj.units.length) return 0;
  return subj.units.filter(u => unitMastery(subjId, u).pct >= 75).length;
}

export function applySubjectTheme() {
  const s = getSubjById(state.subject) || visibleSubjects()[0] || allSubjects()[0];
  if (!s) return;
  document.documentElement.style.setProperty("--accent", s.color);
  document.documentElement.style.setProperty("--accent-soft", s.soft);
}

export function updateTopCounters() {
  const coinVal = document.getElementById("coin-val");
  const streakVal = document.getElementById("streak-val");
  const av = document.getElementById("top-avatar");
  const modePill = document.getElementById("mode-pill");
  const sb = document.getElementById("sound-btn");
  if (coinVal && state.profile) coinVal.textContent = String(state.profile.coins || 0);
  if (streakVal && state.profile) streakVal.textContent = String(state.profile.streak || 0);
  if (av && state.profile) {
    av.textContent = state.profile.avatar || "🦊";
    av.className = "avatar-chip hide-sm " + frameCss(state.profile.avatarFrame);
  }
  if (sb) sb.textContent = state.soundOn ? "🔊" : "🔇";
  if (modePill) {
    if (state.syncStatus === "syncing") {
      modePill.textContent = "☁️ 同步中";
      modePill.style.background = "#FFF6DC";
    } else if (state.syncStatus === "offline") {
      modePill.textContent = "⚠️ 离线";
      modePill.style.background = "#FDEAEA";
    } else {
      modePill.textContent = "☁️ edugame-1d205";
      modePill.style.background = "#E5F5F2";
    }
  }
}

/* =====================================================================
 * 三、智能选题、答题结算与考卷核心逻辑
 * ===================================================================== */

export function clearCooldown() {
  if (state.cooldownTimer) {
    clearInterval(state.cooldownTimer);
    state.cooldownTimer = null;
  }
  state.cooldownLeft = 0;
}

export function clearQuestTimer() {
  if (state.questTimer) {
    clearInterval(state.questTimer);
    state.questTimer = null;
  }
}

export function syncQuestCountdownTimer() {
  clearQuestTimer();
  if (state.route !== "quests" || !state.profile) return;
  state.questTimer = setInterval(() => {
    if (state.route !== "quests" || !state.profile) {
      clearQuestTimer();
      return;
    }
    const prevCycle = state.profile.dailyQuests && state.profile.dailyQuests.cycle;
    const curCycle = currentQuestCycle();
    if (prevCycle !== curCycle) {
      ensureDailyFresh();
      scheduleSave(false);
      renderNav();
      renderView();
      toast("🔄 委托板已按 6 小时周期刷新，8 个新任务已上架！", "gold");
      return;
    }
    const cdEl = document.getElementById("quest-countdown-text");
    if (cdEl) {
      cdEl.textContent = formatQuestCountdown(questCycleResetAt(curCycle) - Date.now());
    }
  }, 1000);
}

/** 按错题权重、艾宾浩斯复习周期与连击动态挑选下一题 */
export function pickNextQuestion(forceId) {
  clearCooldown();
  ensureValidSelection();
  if (forceId) {
    const found = visibleActiveQuestions().find(q => q.id === forceId);
    if (found) {
      state.curQ = found;
      state.selectedIdx = null;
      state.answered = false;
      state.hintShown = false;
      state.lastFeedback = null;
      return;
    }
  }
  const subjObj = getSubjById(state.subject);
  if (!subjObj) {
    state.curQ = null;
    return;
  }
  let pool = activeQuestions().filter(q => {
    const qs = getSubjByQuestion(q);
    return qs && qs.id === subjObj.id;
  });
  if (state.unitFilter !== "ALL") pool = pool.filter(q => q.unit === state.unitFilter);
  if (!pool.length) {
    state.curQ = null;
    state.selectedIdx = null;
    state.answered = false;
    state.hintShown = false;
    state.lastFeedback = null;
    return;
  }
  const recent = state.profile ? (state.profile.recentQueue || []) : [];
  let candidates = pool.filter(q => !recent.includes(q.id));
  if (!candidates.length) candidates = pool;

  const now = Date.now();
  const pStreak = (state.profile && state.profile.streak) || 0;
  const pWrong = (state.profile && state.profile.wrongStreak) || 0;

  const weights = candidates.map(q => {
    const st = state.questionStats[q.id];
    let w = 1;
    if (!st) {
      w = 1.6;
    } else {
      if (st.lastCorrect === false) w *= 4;
      if ((st.streak || 0) >= 3) w *= 0.2;
      if (st.nextReviewAt && st.nextReviewAt > now) w *= 0.25;
      else if (st.nextReviewAt && st.nextReviewAt <= now) w *= 1.8;
    }
    if (pStreak >= 3 && q.difficulty === 3) w *= 1.8;
    if (pStreak >= 3 && q.difficulty === 1) w *= 0.6;
    if (pWrong >= 2 && q.difficulty === 1) w *= 2.0;
    if (pWrong >= 2 && q.difficulty === 3) w *= 0.4;
    return Math.max(0.08, w);
  });

  const sum = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * sum;
  let chosen = candidates[0];
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      chosen = candidates[i];
      break;
    }
  }
  state.curQ = chosen;
  state.selectedIdx = null;
  state.answered = false;
  state.hintShown = false;
  state.lastFeedback = null;
}

/** 结算一次刷题作答（更新金币、XP、连击、错题复仇与委托进度） */
export function recordAnswer(q, isCorrect, sourceEl) {
  const subjObj = getSubjByQuestion(q);
  if (!subjObj) {
    toast("该题目所属科目已被移除或停用，本次答题不计入统计。", "bad");
    return { gainedCoins: 0, gainedXP: 0, wasRevenge: false, tags: ["科目异常未计分"] };
  }

  ensureDailyFresh();
  const now = Date.now();
  const prev = state.questionStats[q.id] || { attempts: 0, correctCount: 0, streak: 0, lastCorrect: true, lastAnsweredAt: 0, nextReviewAt: 0 };
  const wasRevenge = prev.lastCorrect === false;
  const nextSt = {
    attempts: (prev.attempts || 0) + 1,
    correctCount: (prev.correctCount || 0) + (isCorrect ? 1 : 0),
    streak: isCorrect ? (prev.streak || 0) + 1 : 0,
    lastCorrect: isCorrect,
    lastAnsweredAt: now,
    nextReviewAt: isCorrect ? now + ((prev.streak || 0) === 0 ? 1 : ((prev.streak || 0) === 1 ? 3 : 7)) * 86400000 : 0
  };
  state.questionStats[q.id] = nextSt;
  saveQuestionStatRemote(q.id, nextSt);

  state.profile.recentQueue = [q.id].concat((state.profile.recentQueue || []).filter(x => x !== q.id)).slice(0, 12);
  state.profile.totalAnswered = (state.profile.totalAnswered || 0) + 1;
  state.profile.dailyQuests.metrics.anyAttempt = (state.profile.dailyQuests.metrics.anyAttempt || 0) + 1;
  if (isCorrect) {
    state.profile.dailyQuests.metrics.anyCorrect = (state.profile.dailyQuests.metrics.anyCorrect || 0) + 1;
    if (subjObj.id === "math" || subjObj.name === "数学") {
      state.profile.dailyQuests.metrics.mathCorrect = (state.profile.dailyQuests.metrics.mathCorrect || 0) + 1;
    }
    if (subjObj.id === "english" || subjObj.name === "英语") {
      state.profile.dailyQuests.metrics.englishCorrect = (state.profile.dailyQuests.metrics.englishCorrect || 0) + 1;
    }
    if (subjObj.id === "science" || subjObj.name === "科学") {
      state.profile.dailyQuests.metrics.scienceCorrect = (state.profile.dailyQuests.metrics.scienceCorrect || 0) + 1;
    }
    if (subjObj.id === "history" || subjObj.name === "历史") {
      state.profile.dailyQuests.metrics.historyCorrect = (state.profile.dailyQuests.metrics.historyCorrect || 0) + 1;
    }
    if (wasRevenge) {
      state.profile.dailyQuests.metrics.revengeHit = (state.profile.dailyQuests.metrics.revengeHit || 0) + 1;
    }
  }

  const sp = state.subjectProgress[subjObj.id] || { xp: 0, stage: 1, unitsCleared: 0, correctCount: 0, attemptCount: 0, weeklyCorrect: 0, weekKey: weekKey() };
  ensureWeekFresh(sp);
  sp.attemptCount = (sp.attemptCount || 0) + 1;

  let gainedCoins = 0;
  let gainedXP = 0;
  const tags = [];
  if (isCorrect) {
    state.profile.streak = (state.profile.streak || 0) + 1;
    state.profile.wrongStreak = 0;
    state.profile.dailyQuests.metrics.streakBest = Math.max(state.profile.dailyQuests.metrics.streakBest || 0, state.profile.streak);
    const base = DIFF_REWARD[q.difficulty] || DIFF_REWARD[1];
    let mult = 1;
    if (state.profile.streak >= 5) { mult = 2; tags.push("连对5题 2×"); }
    else if (state.profile.streak >= 3) { mult = 1.5; tags.push("连对3题 1.5×"); }
    gainedCoins = Math.round(base.coins * mult);
    gainedXP = base.xp;
    if (wasRevenge) { gainedCoins *= 2; tags.push("错题复仇 双倍!"); }
    state.profile.coins = (state.profile.coins || 0) + gainedCoins;
    sp.xp = (sp.xp || 0) + gainedXP;
    sp.correctCount = (sp.correctCount || 0) + 1;
    sp.weeklyCorrect = (sp.weeklyCorrect || 0) + 1;
    sp.stage = stageInfo(sp.xp).lv;
    playSfx("coin");
    flyCoin(sourceEl, "+" + gainedCoins);
  } else {
    state.profile.streak = 0;
    state.profile.wrongStreak = (state.profile.wrongStreak || 0) + 1;
    playSfx("bad");
  }
  sp.unitsCleared = countUnitsCleared(subjObj.id);
  sp.updatedAt = now;
  state.subjectProgress[subjObj.id] = sp;
  syncCloudLeaderboardEntry(subjObj.id);

  state.sessionHistory.push(isCorrect);
  if (state.sessionHistory.length > 10) state.sessionHistory.shift();

  scheduleSave(false);
  updateTopCounters();
  return { gainedCoins, gainedXP, wasRevenge, tags };
}

/** 按策略生成综合考卷题目列表 */
export function buildExamQuestions() {
  const cfg = state.examConfig;
  const subj = getSubjById(cfg.subject);
  if (!subj) return [];
  const pool = activeQuestions().filter(q => {
    const qs = getSubjByQuestion(q);
    return qs && qs.id === subj.id && cfg.units.includes(q.unit);
  });
  if (!pool.length) return [];
  const count = cfg.count === "ALL" ? pool.length : Math.min(Number(cfg.count) || 8, pool.length);
  const shuffle = arr => arr.slice().sort(() => Math.random() - 0.5);
  let picked = [];
  if (cfg.strategy === "weak") {
    picked = pool.slice().sort((a, b) => {
      const score = q => {
        const s = state.questionStats[q.id];
        return !s ? 1 : (s.lastCorrect === false ? 2 : 0);
      };
      return score(b) - score(a) || (Math.random() - 0.5);
    }).slice(0, count);
  } else if (cfg.strategy === "difficulty") {
    const d1 = shuffle(pool.filter(x => x.difficulty === 1));
    const d2 = shuffle(pool.filter(x => x.difficulty === 2));
    const d3 = shuffle(pool.filter(x => x.difficulty === 3));
    picked = d1.slice(0, Math.ceil(count * 0.5)).concat(d2.slice(0, Math.ceil(count * 0.3)), d3.slice(0, Math.ceil(count * 0.2)));
    shuffle(pool).forEach(q => {
      if (picked.length < count && !picked.some(x => x.id === q.id)) picked.push(q);
    });
    picked = picked.slice(0, count);
  } else {
    const groups = cfg.units.map(u => shuffle(pool.filter(x => x.unit === u))).filter(g => g.length);
    let idx = 0;
    while (picked.length < count && groups.some(g => g.length)) {
      const g = groups[idx % groups.length];
      if (g.length) picked.push(g.shift());
      idx++;
    }
  }
  return picked;
}

/** 考卷单题模式：统计跳过与未答题目索引 */
export function examPendingIndices(ex) {
  const skipped = [];
  const unanswered = [];
  if (!ex || !Array.isArray(ex.questions)) return { skipped, unanswered };
  ex.questions.forEach((q, i) => {
    if (ex.answers[q.id] === undefined) {
      unanswered.push(i);
      if (ex.skipped && ex.skipped[q.id]) skipped.push(i);
    }
  });
  return { skipped, unanswered };
}

export function examNextTargetIndex(ex, fromIdx, preferPending) {
  const total = ex.questions.length;
  if (!total) return 0;
  if (!preferPending) return Math.min(total - 1, fromIdx + 1);
  for (let i = fromIdx + 1; i < total; i++) {
    if (ex.answers[ex.questions[i].id] === undefined) return i;
  }
  for (let i = 0; i < fromIdx; i++) {
    const qid = ex.questions[i].id;
    if (ex.answers[qid] === undefined && ex.skipped && ex.skipped[qid]) return i;
  }
  for (let i = 0; i < fromIdx; i++) {
    if (ex.answers[ex.questions[i].id] === undefined) return i;
  }
  return Math.min(total - 1, fromIdx);
}

export function examFirstPendingIndex(ex, fromIdx) {
  const { skipped, unanswered } = examPendingIndices(ex);
  const start = typeof fromIdx === "number" ? fromIdx : -1;
  const skipAfter = skipped.find(i => i > start);
  if (skipAfter !== undefined) return skipAfter;
  if (skipped.length) return skipped[0];
  const unAfter = unanswered.find(i => i > start);
  if (unAfter !== undefined) return unAfter;
  return unanswered.length ? unanswered[0] : -1;
}

/** 提交综合考卷并统一结算奖励与历史记录 */
export function submitExamNow() {
  const ex = state.examActive;
  if (!ex || ex.submitted) return;
  let correct = 0;
  let baseCoins = 0;
  let totalXP = 0;
  const unitStats = {};
  ex.questions.forEach(q => {
    const ok = ex.answers[q.id] === q.answerIndex;
    if (!unitStats[q.unit]) unitStats[q.unit] = { ok: 0, tot: 0 };
    unitStats[q.unit].tot++;
    if (ok) {
      correct++;
      unitStats[q.unit].ok++;
      baseCoins += (DIFF_REWARD[q.difficulty] || DIFF_REWARD[1]).coins;
    }
    totalXP += ok ? (DIFF_REWARD[q.difficulty] || DIFF_REWARD[1]).xp : 5;
    const prev = state.questionStats[q.id] || { attempts: 0, correctCount: 0, streak: 0, lastCorrect: true, lastAnsweredAt: 0, nextReviewAt: 0 };
    const nextSt = {
      attempts: prev.attempts + 1,
      correctCount: prev.correctCount + (ok ? 1 : 0),
      streak: ok ? prev.streak + 1 : 0,
      lastCorrect: ok,
      lastAnsweredAt: Date.now(),
      nextReviewAt: ok ? Date.now() + 86400000 : 0
    };
    state.questionStats[q.id] = nextSt;
    saveQuestionStatRemote(q.id, nextSt);
  });
  const accuracy = Math.round((correct / ex.questions.length) * 100);
  const bonus = ex.units.length >= 2 ? 1.2 : 1;
  const chest = accuracy >= 90 ? 50 : 0;
  const coins = Math.round(baseCoins * bonus) + chest;
  state.profile.coins = (state.profile.coins || 0) + coins;
  state.profile.totalAnswered = (state.profile.totalAnswered || 0) + ex.questions.length;
  ensureDailyFresh();
  state.profile.dailyQuests.metrics.examDone = (state.profile.dailyQuests.metrics.examDone || 0) + 1;
  const sp = state.subjectProgress[ex.subject] || { xp: 0, stage: 1, unitsCleared: 0, correctCount: 0, attemptCount: 0, weeklyCorrect: 0, weekKey: weekKey() };
  ensureWeekFresh(sp);
  sp.xp += totalXP;
  sp.correctCount += correct;
  sp.attemptCount += ex.questions.length;
  sp.weeklyCorrect += correct;
  sp.stage = stageInfo(sp.xp).lv;
  sp.unitsCleared = countUnitsCleared(ex.subject);
  state.subjectProgress[ex.subject] = sp;
  if (!Array.isArray(state.profile.examHistory)) state.profile.examHistory = [];
  state.profile.examHistory.unshift({ date: todayKey(), subj: ex.subjectName, units: ex.units, total: ex.questions.length, accuracy });
  ex.submitted = true;
  ex.result = { correct, total: ex.questions.length, accuracy, coins, xp: totalXP, chest, unitStats };
  playSfx("coin");
  scheduleSave(true);
  syncCloudLeaderboardEntry(ex.subject);
  updateTopCounters();
  renderNav();
  renderView();
}

/* =====================================================================
 * 四、会话生命周期、路由与登录表单提交
 * ===================================================================== */

export function stopAllGames() {
  if (typeof state.gameCleanup === "function") {
    try { state.gameCleanup(); } catch (e) {}
    state.gameCleanup = null;
  }
  state.activeGame = null;
}

const ROUTE_ORDER = ["queue", "learn", "quests", "exam", "arcade", "ranking", "admin"];
let routeRenderRaf = null;

function cancelPendingRouteRender() {
  if (routeRenderRaf !== null) {
    cancelAnimationFrame(routeRenderRaf);
    routeRenderRaf = null;
  }
}

export function cleanupSession() {
  cancelPendingRouteRender();
  stopAllGames();
  clearCooldown();
  clearQuestTimer();
  cleanupLeaderboardListener();
  clearCloudSaveTimer();
}

export function enterApp() {
  document.getElementById("auth-gate").classList.add("hidden");
  document.getElementById("app-shell").classList.remove("hidden");
  ensureValidSelection();
  const hash = (window.location.hash || "#/learn").replace("#/", "").split("?")[0];
  const valid = ["queue", "learn", "quests", "exam", "arcade", "ranking", "profile", "admin"];
  state.route = valid.includes(hash) ? hash : "learn";
  if (state.route === "admin" && state.profile.role !== "admin") state.route = "learn";
  applySubjectTheme();
  pickNextQuestion();
  renderNav();
  renderView();
  updateTopCounters();
  if (state.route === "admin") loadAdminData();
}

export function goRoute(route) {
  if (route === "admin" && (!state.profile || state.profile.role !== "admin")) {
    toast("仅管理员账号可进入后台", "bad");
    return;
  }
  if (route === state.route) return;

  const prevIdx = ROUTE_ORDER.indexOf(state.route);
  const nextIdx = ROUTE_ORDER.indexOf(route);
  const animClass =
    prevIdx !== -1 && nextIdx !== -1
      ? (nextIdx > prevIdx ? "view-enter-right" : "view-enter-left")
      : "view-enter";

  stopAllGames();
  clearCooldown();
  clearQuestTimer();
  ensureValidSelection();
  state.route = route;
  try { window.location.hash = "#/" + route; } catch (e) {}
  if (route === "learn" && (!state.curQ || !getSubjByQuestion(state.curQ))) pickNextQuestion();
  if (route === "ranking") subscribeLeaderboard(state.lbSubject);
  if (route === "admin") loadAdminData();

  renderNav();

  // 让滑块先启动一帧动画，再挂载新视图并播放入场动效
  cancelPendingRouteRender();
  routeRenderRaf = requestAnimationFrame(() => {
    routeRenderRaf = null;
    if (!state.profile || state.route !== route) return;
    renderView();
    const vr = document.getElementById("view-root");
    if (vr) {
      vr.scrollTop = 0;
      vr.classList.remove("view-enter", "view-enter-left", "view-enter-right");
      void vr.offsetWidth; // 强制重排以重新触发 CSS 动画
      vr.classList.add(animClass);
    }
  });
}

/** 处理登录、注册与重置密码表单提交 */
export async function handleAuthSubmit(e) {
  e.preventDefault();
  const fd = new FormData(e.target);
  const email = String(fd.get("email") || "").trim();
  const password = String(fd.get("password") || "");
  const nickname = String(fd.get("nickname") || "").trim();
  const inviteCode = String(fd.get("inviteCode") || "").trim().toUpperCase();
  const btn = document.getElementById("auth-submit-btn");
  if (btn) btn.disabled = true;

  const ready = fbReady || await fbInitPromise;
  if (!ready) {
    state.authMsg = { kind: "err", text: "当前环境无法连接 Firebase 云端，请检查网络或刷新页面后重试。" };
    renderAuthGate();
    return;
  }
  state.authMsg = null;
  try {
    if (state.authTab === "login") {
      await fb.signInWithEmailAndPassword(auth, email, password);
    } else if (state.authTab === "register") {
      state.pendingReg = { nickname: nickname || email.split("@")[0], avatar: state.regAvatar, inviteCode };
      const cred = await fb.createUserWithEmailAndPassword(auth, email, password);
      try { await fb.updateProfile(cred.user, { displayName: state.pendingReg.nickname }); } catch (e2) {}
      toast("注册成功！赠送 50 启动智币", "gold");
    } else {
      await fb.sendPasswordResetEmail(auth, email);
      state.authMsg = { kind: "ok", text: "密码重置邮件已发送，请查收邮箱（留意垃圾箱）。" };
      renderAuthGate();
    }
  } catch (err) {
    state.pendingReg = null;
    state.authMsg = { kind: "err", text: mapAuthError(err) };
    renderAuthGate();
  }
}

/* =====================================================================
 * 五、全局事件分发（点击、输入、变更、键盘快捷键与触屏手势）
 * ===================================================================== */

document.addEventListener("click", async e => {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act;

  // 模态弹窗与全局横幅
  if (act === "close-modal" || (act === "modal-bg" && e.target === el)) {
    const cancelFn = window.__qbModalCancelCb;
    window.__qbModalConfirmCb = null;
    window.__qbModalCancelCb = null;
    closeModal();
    if (typeof cancelFn === "function") cancelFn();
    return;
  }
  if (act === "modal-confirm-ok") {
    const fn = window.__qbModalConfirmCb;
    window.__qbModalConfirmCb = null;
    window.__qbModalCancelCb = null;
    closeModal();
    if (typeof fn === "function") await fn();
    return;
  }
  if (act === "close-banner") { document.getElementById("fb-alert-banner").classList.add("hidden"); return; }

  // 认证页操作
  if (act === "auth-tab") { state.authTab = el.dataset.tab; state.authMsg = null; renderAuthGate(); return; }
  if (act === "pick-reg-avatar") { state.regAvatar = el.dataset.av; renderAuthGate(); return; }
  if (act === "google-login") {
    const ready = fbReady || await fbInitPromise;
    if (!ready) { state.authMsg = { kind: "err", text: "当前环境无法连接 Firebase 云端，请检查网络或刷新重试。" }; renderAuthGate(); return; }
    try { await fb.signInWithPopup(auth, googleProvider); }
    catch (err) { state.authMsg = { kind: "err", text: mapAuthError(err) }; renderAuthGate(); }
    return;
  }

  // 导航与基础设置
  if (act === "go") { closeModal(); goRoute(el.dataset.route); return; }
  if (act === "toggle-sound") {
    state.soundOn = !state.soundOn;
    updateTopCounters();
    if (el.closest("#modal-root")) el.textContent = state.soundOn ? "🔊 关闭音效" : "🔇 开启音效";
    toast(state.soundOn ? "音效已开启" : "音效已静音", "ok");
    return;
  }
  if (act === "open-more") {
    const isAdmin = state.profile && state.profile.role === "admin";
    openDrawer("更多功能", `<div class="grid grid-cols-2 gap-2.5">
      <button class="qb-btn qb-btn-sand" data-act="go" data-route="queue">📋 学习队列</button>
      <button class="qb-btn qb-btn-sand" data-act="go" data-route="ranking">🏆 排行榜</button>
      <button class="qb-btn qb-btn-sand" data-act="go" data-route="profile">👤 个人中心</button>
      <button class="qb-btn qb-btn-sand" data-act="toggle-sound">${state.soundOn ? "🔊 关闭音效" : "🔇 开启音效"}</button>
      ${isAdmin ? `<button class="qb-btn qb-btn-gold col-span-2" data-act="go" data-route="admin">🛠️ 管理后台</button>` : ""}
      <button class="qb-btn qb-btn-terra col-span-2" data-act="logout-from-modal">退出当前账号</button>
    </div>`);
    return;
  }
  if (act === "logout-from-modal" || act === "logout") {
    closeModal();
    cleanupSession();
    if (fbReady && auth) { try { await fb.signOut(auth); } catch (err) {} }
    state.uid = null;
    state.profile = null;
    renderAuthGate();
    return;
  }

  // 学习刷题交互
  if (act === "pick-subj") {
    state.subject = el.dataset.subj;
    state.unitFilter = "ALL";
    state.mobileChaptersOpen = false;
    applySubjectTheme();
    pickNextQuestion();
    renderView();
    return;
  }
  if (act === "jump-subj") {
    state.subject = el.dataset.subj;
    state.unitFilter = "ALL";
    applySubjectTheme();
    pickNextQuestion();
    goRoute("learn");
    return;
  }
  if (act === "pick-unit") {
    state.unitFilter = el.dataset.unit;
    state.mobileChaptersOpen = false;
    pickNextQuestion();
    renderView();
    return;
  }
  if (act === "jump-q") {
    pickNextQuestion(el.dataset.qid);
    state.mobileChaptersOpen = false;
    renderView();
    return;
  }
  if (act === "toggle-collapse") { state.chaptersCollapsed = !state.chaptersCollapsed; renderView(); return; }
  if (act === "toggle-mobile-ch") { state.mobileChaptersOpen = !state.mobileChaptersOpen; renderView(); return; }
  if (act === "select-opt" && !state.answered) {
    state.selectedIdx = Number(el.dataset.idx);
    playSfx("tap");
    renderView();
    return;
  }
  if (act === "buy-hint" && !state.answered && !state.hintShown) {
    if ((state.profile.coins || 0) < 5) { toast("金币不足，需要 5 金币购买锦囊", "bad"); return; }
    state.profile.coins -= 5;
    state.hintShown = true;
    scheduleSave(false);
    updateTopCounters();
    toast("已消耗 5 金币解锁锦囊提示！", "gold");
    renderView();
    return;
  }
  if (act === "submit-ans" && !state.answered && state.curQ && state.selectedIdx !== null) {
    const ok = state.selectedIdx === state.curQ.answerIndex;
    const res = recordAnswer(state.curQ, ok, el);
    state.answered = true;
    state.lastFeedback = { ok, gainedCoins: res.gainedCoins, gainedXP: res.gainedXP, tags: res.tags };
    renderNav();
    renderView();
    if (!ok) {
      state.cooldownLeft = 3;
      const btn = document.getElementById("next-q-btn");
      if (btn) { btn.disabled = true; btn.textContent = "📖 阅读解析 (3s)"; }
      state.cooldownTimer = setInterval(() => {
        state.cooldownLeft--;
        const b = document.getElementById("next-q-btn");
        if (state.cooldownLeft <= 0) {
          clearCooldown();
          if (b) { b.disabled = false; b.textContent = "下一题 →"; }
        } else if (b) {
          b.textContent = "📖 阅读解析 (" + state.cooldownLeft + "s)";
        }
      }, 1000);
    }
    return;
  }
  if (act === "next-q" && state.cooldownLeft <= 0) { pickNextQuestion(); renderView(); return; }
  if (act === "start-revenge") {
    const wp = wrongPool();
    if (!wp.length) return;
    const s = getSubjByQuestion(wp[0]);
    if (s) { state.subject = s.id; applySubjectTheme(); }
    state.unitFilter = "ALL";
    pickNextQuestion(wp[0].id);
    goRoute("learn");
    return;
  }

  // 委托公告板领奖
  if (act === "claim-quest") {
    ensureDailyFresh();
    const qid = el.dataset.qid;
    const tpl = allQuests().find(t => t.id === qid);
    if (!tpl) return;
    const dq = state.profile.dailyQuests;
    if (dq.claimed[qid] || (dq.metrics[tpl.metric] || 0) < tpl.target) return;
    dq.claimed[qid] = true;
    state.profile.coins = (state.profile.coins || 0) + tpl.reward;
    if (!Array.isArray(state.vanishingQuestIds)) state.vanishingQuestIds = [];
    if (!state.vanishingQuestIds.includes(qid)) state.vanishingQuestIds.push(qid);
    playSfx("coin");
    flyCoin(el, "+" + tpl.reward);
    scheduleSave(true);
    updateTopCounters();
    renderNav();
    renderView();
    toast("盖章完成！委托已领取并撕下，+" + tpl.reward + " 金币 🎉", "gold");
    setTimeout(() => {
      state.vanishingQuestIds = (state.vanishingQuestIds || []).filter(id => id !== qid);
      if (state.route === "quests") renderView();
    }, 820);
    return;
  }

  // 综合考卷（单题模式 + 跳过与回头补答）
  if (act === "exam-subj") {
    state.examConfig.subject = el.dataset.subj;
    const s = getSubjById(el.dataset.subj);
    state.examConfig.units = s ? s.units.slice(0, Math.min(2, s.units.length)) : [];
    renderView();
    return;
  }
  if (act === "exam-toggle-unit") {
    const u = el.dataset.unit;
    const arr = state.examConfig.units;
    const idx = arr.indexOf(u);
    if (idx >= 0) arr.splice(idx, 1);
    else arr.push(u);
    renderView();
    return;
  }
  if (act === "exam-start") {
    const cEl = document.getElementById("exam-count");
    const sEl = document.getElementById("exam-strat");
    if (cEl) state.examConfig.count = cEl.value;
    if (sEl) state.examConfig.strategy = sEl.value;
    const subj = getSubjById(state.examConfig.subject);
    const qs = buildExamQuestions();
    if (!qs.length || !subj) { toast("所选单元暂无可用题目", "bad"); return; }
    state.examActive = {
      subject: subj.id,
      subjectName: subj.name,
      units: state.examConfig.units.slice(),
      questions: qs,
      answers: {},
      skipped: {},
      curIdx: 0,
      submitted: false
    };
    renderView();
    return;
  }
  if (act === "exam-cancel") { state.examActive = null; renderView(); return; }
  if (act === "exam-pick" && state.examActive && !state.examActive.submitted) {
    const qid = el.dataset.qid;
    state.examActive.answers[qid] = Number(el.dataset.oi);
    if (state.examActive.skipped && state.examActive.skipped[qid]) delete state.examActive.skipped[qid];
    playSfx("tap");
    renderView();
    return;
  }
  if (act === "exam-goto" && state.examActive && !state.examActive.submitted) {
    const idx = Number(el.dataset.idx);
    if (Number.isInteger(idx) && idx >= 0 && idx < state.examActive.questions.length) {
      state.examActive.curIdx = idx;
      playSfx("tap");
      renderView();
    }
    return;
  }
  if (act === "exam-prev" && state.examActive && !state.examActive.submitted) {
    if (state.examActive.curIdx > 0) {
      state.examActive.curIdx--;
      playSfx("tap");
      renderView();
    }
    return;
  }
  if (act === "exam-next" && state.examActive && !state.examActive.submitted) {
    const ex = state.examActive;
    if (ex.curIdx < ex.questions.length - 1) {
      ex.curIdx++;
      playSfx("tap");
      renderView();
    }
    return;
  }
  if (act === "exam-skip" && state.examActive && !state.examActive.submitted) {
    const ex = state.examActive;
    const curQ = ex.questions[ex.curIdx];
    if (!ex.skipped) ex.skipped = {};
    if (curQ && ex.answers[curQ.id] === undefined) {
      ex.skipped[curQ.id] = true;
    }
    const nextIdx = examNextTargetIndex(ex, ex.curIdx, true);
    if (nextIdx !== ex.curIdx) {
      ex.curIdx = nextIdx;
      toast("已标记跳过第 " + (ex.questions.indexOf(curQ) + 1) + " 题，稍后可点击题号回头作答", "gold");
    } else {
      toast("已标记跳过，所有其余题目均已作答", "gold");
    }
    playSfx("tap");
    renderView();
    return;
  }
  if (act === "exam-next-pending" && state.examActive && !state.examActive.submitted) {
    const ex = state.examActive;
    const targetIdx = examFirstPendingIndex(ex, ex.curIdx);
    if (targetIdx >= 0) {
      ex.curIdx = targetIdx;
      playSfx("tap");
      renderView();
    }
    return;
  }
  if (act === "exam-jump-pending") {
    const ex = state.examActive;
    closeModal();
    if (ex && !ex.submitted) {
      const pIdx = examFirstPendingIndex(ex, -1);
      if (pIdx >= 0) { ex.curIdx = pIdx; renderView(); }
    }
    return;
  }
  if (act === "exam-submit-force") {
    closeModal();
    submitExamNow();
    return;
  }
  if (act === "exam-submit" && state.examActive && !state.examActive.submitted) {
    const ex = state.examActive;
    const { skipped, unanswered } = examPendingIndices(ex);
    if (unanswered.length > 0) {
      const tipNums = unanswered.slice(0, 6).map(i => "第 " + (i + 1) + " 题").join("、") + (unanswered.length > 6 ? " 等" : "");
      const firstIdx = examFirstPendingIndex(ex, -1);
      openModal("还有题目未作答", `<div class="space-y-3 text-sm font-bold">
        <p class="m-0">你有 <b class="text-[#9A3412]">${unanswered.length}</b> 道题未作答${skipped.length ? `（含 <b class="text-[#9A3412]">${skipped.length}</b> 道已跳过）` : ""}：${esc(tipNums)}。</p>
        <p class="m-0 text-xs text-[#5C6475]">未作答的题目在交卷结算时将按答错处理，建议先回头补答！</p>
        <div class="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
          <button class="qb-btn qb-btn-sm qb-btn-gold" data-act="exam-jump-pending">↩ 回头补答（第 ${firstIdx + 1} 题）</button>
          <button class="qb-btn qb-btn-sm qb-btn-plum" data-act="exam-submit-force">确认直接交卷</button>
        </div>
      </div>`);
      return;
    }
    submitExamNow();
    return;
  }

  // 街机与盲盒图鉴
  if (act === "play-shortcut") { goRoute("arcade"); return; }
  if (act === "buy-playtime") {
    const packId = el.dataset.pack;
    const pack = PLAYTIME_PACKS.find(p => p.id === packId);
    if (!pack || !state.profile) return;
    if ((state.profile.coins || 0) < pack.coins) {
      toast(`金币不足！兑换「${pack.label}」需要 ${pack.coins} 金币，先去刷题赚币吧。`, "bad");
      return;
    }
    state.profile.coins -= pack.coins;
    state.profile.playTimeSec = Math.max(0, Number(state.profile.playTimeSec) || 0) + pack.seconds;
    scheduleSave(true);
    updateTopCounters();
    sfx("ok");
    toast(`已兑换 ${pack.label}（+${pack.minutes} 分钟），剩余游玩时长 ${formatPlayTime(state.profile.playTimeSec)}！`, "gold");
    renderView();
    return;
  }
  if (act === "enter-games" || act === "enter-town") {
    scheduleSave(true);
    window.location.href = "./game/games.html";
    return;
  }
  if (act === "start-game") {
    const game = el.dataset.game;
    if ((state.profile.coins || 0) < 10) { toast("金币不足！每局需 10 金币，先刷几题赚币吧。", "bad"); return; }
    stopAllGames();
    state.profile.coins -= 10;
    ensureDailyFresh();
    state.profile.dailyQuests.metrics.arcadePlay = (state.profile.dailyQuests.metrics.arcadePlay || 0) + 1;
    state.activeGame = game;
    if (game === "g2048") init2048();
    scheduleSave(false);
    updateTopCounters();
    state.route = "arcade";
    renderNav();
    renderView();
    return;
  }
  if (act === "close-game") { stopAllGames(); renderView(); return; }
  if (act === "g2048-move") { move2048(el.dataset.dir); return; }
  if (act === "g2048-cashout" && state.g2048) {
    const sc = state.g2048.score;
    const reward = Math.min(20, Math.floor(sc / 80));
    state.profile.coins = (state.profile.coins || 0) + reward;
    if (!state.profile.arcadeHighScores) state.profile.arcadeHighScores = { coin: 0, g2048: 0, brick: 0 };
    if (sc > (state.profile.arcadeHighScores.g2048 || 0)) state.profile.arcadeHighScores.g2048 = sc;
    stopAllGames();
    scheduleSave(true);
    updateTopCounters();
    toast("2048 结算得分 " + sc + "，返还 +" + reward + " 金币！", "gold");
    renderView();
    return;
  }
  if (act === "draw-box") {
    if ((state.profile.coins || 0) < 20) { toast("金币不足 20 枚", "bad"); return; }
    state.profile.coins -= 20;
    const r = Math.random();
    const pool = r < 0.08 ? FRAMES.filter(f => f.rarity === "传说") : (r < 0.38 ? FRAMES.filter(f => f.rarity === "稀有") : FRAMES.filter(f => f.rarity === "普通"));
    const got = pool[Math.floor(Math.random() * pool.length)];
    if (!Array.isArray(state.profile.ownedFrames)) state.profile.ownedFrames = ["none"];
    let msg;
    if (state.profile.ownedFrames.includes(got.id)) {
      state.profile.coins += 10;
      msg = "抽中重复「" + got.name + "」，自动返还 10 金币！";
    } else {
      state.profile.ownedFrames.push(got.id);
      state.profile.avatarFrame = got.id;
      msg = "恭喜获得" + got.rarity + "头像框：「" + got.name + "」并已装备！";
    }
    playSfx("coin");
    scheduleSave(true);
    updateTopCounters();
    renderView();
    openModal("🎁 盲盒开启！", `<div class="text-center py-2">
      <div class="avatar-chip avatar-lg mx-auto mb-3 ${got.css}">${esc(state.profile.avatar || "🦊")}</div>
      <div class="text-lg font-black mb-1">${esc(got.name)}（${got.rarity}）</div>
      <div class="text-sm font-bold text-[#5C6475] mb-4">${esc(msg)}</div>
      <button class="qb-btn qb-btn-teal" data-act="close-modal">太棒了！</button>
    </div>`);
    return;
  }
  if (act === "equip-frame") {
    state.profile.avatarFrame = el.dataset.fid;
    scheduleSave(false);
    updateTopCounters();
    toast("已切换头像框！", "ok");
    renderView();
    return;
  }

  // 排行榜与个人中心
  if (act === "lb-subj") { state.lbSubject = el.dataset.subj; subscribeLeaderboard(state.lbSubject); renderView(); return; }
  if (act === "lb-period") { state.lbPeriod = el.dataset.p; renderView(); return; }
  if (act === "lb-scope") { state.lbScope = el.dataset.sc; renderView(); return; }
  if (act === "join-group") {
    const inp = document.getElementById("join-code-input");
    if (inp && inp.value.trim()) await joinGroupByCode(inp.value.trim(), false);
    renderView();
    return;
  }
  if (act === "save-nick") {
    const inp = document.getElementById("nick-input");
    const val = inp ? inp.value.trim() : "";
    if (!val) return;
    state.profile.nickname = val;
    scheduleSave(true);
    toast("昵称已更新！", "ok");
    renderView();
    return;
  }
  if (act === "set-avatar") {
    state.profile.avatar = el.dataset.av;
    scheduleSave(false);
    updateTopCounters();
    toast("头像已更新！", "ok");
    renderView();
    return;
  }
  if (act === "sync-now") { await flushCloudUser(); toast("云端数据同步成功！", "ok"); return; }
  if (act === "copy-uid") { copyText(state.uid || "", "已复制你的 UID！"); return; }
  if (act === "copy-rules") { copyText(FIRESTORE_RULES_TEMPLATE, "已复制最新版 Firestore 安全规则（含 subjects 规则），请粘贴至 Firebase 控制台并发布！"); return; }
  if (act === "export-json") {
    const data = JSON.stringify({ profile: state.profile, subjectProgress: state.subjectProgress, questionStats: state.questionStats }, null, 2);
    downloadTextFile("questboard-backup-" + todayKey() + ".json", data, "application/json", false);
    toast("备份文件已下载！", "ok");
    return;
  }

  // 管理后台交互
  if (act === "admin-tab") { state.adminTab = el.dataset.tab; renderView(); return; }
  if (act === "admin-refresh") { await loadAdminData(); toast("后台云端数据已刷新！", "ok"); return; }

  // 后台：科目与单元
  if (act === "admin-seed-subjects") {
    try {
      const n = await seedSubjectsBatch(DEFAULT_SUBJECTS);
      await logAdminAction("seed_subjects", "subjects", "云端为空", "初始化内置 " + n + " 科");
      toast("已将内置 " + n + " 科写入云端！", "ok");
      renderView();
    } catch (err) { handleFirestoreErr(err, "初始化科目"); }
    return;
  }
  if (act === "admin-subj-new") { openSubjectModal(null); return; }
  if (act === "admin-subj-edit") { const s = getSubjById(el.dataset.sid); if (s) openSubjectModal(s); return; }
  if (act === "pick-subj-color") {
    const cp = document.getElementById("subj-color-picker");
    if (cp) cp.value = el.dataset.color;
    return;
  }
  if (act === "admin-subj-toggle-expand") {
    const sid = el.dataset.sid;
    state.adminExpandedSubjs[sid] = !state.adminExpandedSubjs[sid];
    renderView();
    return;
  }
  if (act === "admin-subj-move") {
    const okInit = await ensureCloudSubjectsInitialized();
    if (!okInit) return;
    const list = allSubjects();
    const idx = list.findIndex(s => s.id === el.dataset.sid);
    const dir = Number(el.dataset.dir);
    const tgt = idx + dir;
    if (idx < 0 || tgt < 0 || tgt >= list.length) return;
    const tmp = list[idx];
    list[idx] = list[tgt];
    list[tgt] = tmp;
    try {
      for (let i = 0; i < list.length; i++) {
        list[i].order = i + 1;
        await saveSubjectDoc(list[i]);
      }
      renderView();
    } catch (err) { handleFirestoreErr(err, "调整科目顺序"); }
    return;
  }
  if (act === "admin-subj-toggle") {
    const s = getSubjById(el.dataset.sid);
    if (!s) return;
    const okInit = await ensureCloudSubjectsInitialized();
    if (!okInit) return;
    const nextActive = s.isActive === false;
    try {
      await saveSubjectDoc(Object.assign({}, s, { isActive: nextActive }));
      await logAdminAction("toggle_subject", s.id, s.isActive === false ? "停用" : "启用", nextActive ? "启用" : "停用");
      toast(nextActive ? "已启用「" + s.name + "」" : "已停用「" + s.name + "」（学生端已隐藏）", "ok");
      renderView();
    } catch (err) { handleFirestoreErr(err, "启停科目"); }
    return;
  }
  if (act === "admin-subj-del") {
    const s = getSubjById(el.dataset.sid);
    if (s) openDeleteSubjectModal(s);
    return;
  }
  if (act === "admin-unit-add") {
    const s = getSubjById(el.dataset.sid);
    const inp = document.getElementById("add-unit-input-" + el.dataset.sid);
    const name = inp ? inp.value.trim() : "";
    if (!s || !name) { toast("请输入新单元名称", "bad"); return; }
    if ((s.units || []).includes(name)) { toast("该单元已存在", "bad"); return; }
    const okInit = await ensureCloudSubjectsInitialized();
    if (!okInit) return;
    try {
      await saveSubjectDoc(Object.assign({}, s, { units: (s.units || []).concat([name]) }));
      await logAdminAction("update_units", s.id, "原 " + (s.units || []).length + " 个", "新增单元：" + name);
      toast("已为「" + s.name + "」添加单元「" + name + "」", "ok");
      renderView();
    } catch (err) { handleFirestoreErr(err, "添加单元"); }
    return;
  }
  if (act === "admin-unit-move") {
    const s = getSubjById(el.dataset.sid);
    if (!s) return;
    const idx = Number(el.dataset.idx);
    const dir = Number(el.dataset.dir);
    const arr = (s.units || []).slice();
    const tgt = idx + dir;
    if (tgt < 0 || tgt >= arr.length) return;
    const tmp = arr[idx];
    arr[idx] = arr[tgt];
    arr[tgt] = tmp;
    const okInit = await ensureCloudSubjectsInitialized();
    if (!okInit) return;
    try {
      await saveSubjectDoc(Object.assign({}, s, { units: arr }));
      renderView();
    } catch (err) { handleFirestoreErr(err, "单元排序"); }
    return;
  }
  if (act === "admin-unit-rename") {
    const s = getSubjById(el.dataset.sid);
    if (s) openRenameUnitModal(s, el.dataset.unit);
    return;
  }
  if (act === "admin-unit-del") {
    const s = getSubjById(el.dataset.sid);
    if (s) openDeleteUnitModal(s, el.dataset.unit);
    return;
  }

  // 后台：委托板管理
  if (act === "admin-seed-quests") {
    try {
      const n = await seedQuestsBatch(DEFAULT_QUEST_TEMPLATES);
      await logAdminAction("seed_quests", "quests", "云端为空", "初始化内置 " + n + " 个委托");
      toast("已将内置 " + n + " 个委托同步至云端！", "ok");
      renderNav();
      renderView();
    } catch (err) { handleFirestoreErr(err, "初始化委托板"); }
    return;
  }
  if (act === "admin-quest-new") { openQuestModal(null); return; }
  if (act === "admin-quest-edit") {
    const qt = allQuests().find(x => x.id === el.dataset.qid);
    if (qt) openQuestModal(qt);
    return;
  }
  if (act === "admin-quest-move") {
    const okInit = await ensureCloudQuestsInitialized();
    if (!okInit) return;
    const list = allQuests();
    const idx = list.findIndex(x => x.id === el.dataset.qid);
    const dir = Number(el.dataset.dir);
    const tgt = idx + dir;
    if (idx < 0 || tgt < 0 || tgt >= list.length) return;
    const tmp = list[idx];
    list[idx] = list[tgt];
    list[tgt] = tmp;
    try {
      for (let i = 0; i < list.length; i++) {
        list[i].order = i + 1;
        await saveQuestDoc(list[i]);
      }
      renderNav();
      renderView();
    } catch (err) { handleFirestoreErr(err, "调整委托顺序"); }
    return;
  }
  if (act === "admin-quest-toggle") {
    const qt = allQuests().find(x => x.id === el.dataset.qid);
    if (!qt) return;
    const okInit = await ensureCloudQuestsInitialized();
    if (!okInit) return;
    const nextActive = qt.isActive === false;
    try {
      await saveQuestDoc(Object.assign({}, qt, { isActive: nextActive }));
      await logAdminAction("toggle_quest", qt.id, qt.isActive === false ? "停用" : "启用", nextActive ? "启用" : "停用");
      toast(nextActive ? "已启用委托「" + qt.title + "」" : "已停用委托「" + qt.title + "」", "ok");
      renderNav();
      renderView();
    } catch (err) { handleFirestoreErr(err, "启停委托"); }
    return;
  }
  if (act === "admin-quest-del") {
    const qt = allQuests().find(x => x.id === el.dataset.qid);
    if (!qt) return;
    confirmModal("删除委托：" + qt.title, `确定永久删除委托任务「<b>${esc(qt.title)}</b>」吗？`, "确认删除", "qb-btn-danger", async () => {
      const okInit = await ensureCloudQuestsInitialized();
      if (!okInit) return;
      try {
        await deleteQuestDoc(qt.id);
        await logAdminAction("delete_quest", qt.id, qt.title, "已删除");
        toast("已删除委托「" + qt.title + "」", "ok");
        renderNav();
        renderView();
      } catch (err) { handleFirestoreErr(err, "删除委托"); }
    });
    return;
  }

  // 后台：题库管理
  if (act === "admin-seed-cloud") {
    try {
      const n = await seedQuestionsBatch(state.questions);
      await logAdminAction("seed_builtin_questions", "questions", "云端为空", "初始化 " + n + " 题");
      toast("已全量同步 " + n + " 道题目至云端！", "ok");
      renderView();
    } catch (err) { handleFirestoreErr(err, "同步题库"); }
    return;
  }
  if (act === "admin-q-new") { openQuestionModal(null); return; }
  if (act === "admin-q-edit") {
    const q = state.questions.find(x => x.id === el.dataset.qid);
    if (q) openQuestionModal(q);
    return;
  }
  if (act === "admin-toggle-q") {
    const q = state.questions.find(x => x.id === el.dataset.qid);
    if (!q) return;
    const okQ = await ensureCloudQuestionsInitialized();
    if (!okQ) return;
    const nextActive = q.isActive === false;
    try {
      await saveFullQuestionDoc(Object.assign({}, q, { isActive: nextActive }));
      await logAdminAction("toggle_question", q.id, q.isActive === false ? "已下架" : "上架中", nextActive ? "上架中" : "已下架");
      toast(nextActive ? "题目已上架" : "题目已下架", "ok");
      renderView();
    } catch (err) { handleFirestoreErr(err, "上下架题目"); }
    return;
  }
  if (act === "admin-q-del") {
    const q = state.questions.find(x => x.id === el.dataset.qid);
    if (!q) return;
    confirmModal("删除题目：" + q.id, `确定永久删除这道题目吗？<div class="mt-2 p-2 rounded-lg bg-[#FAF6EE] text-xs">${esc(q.question)}</div>`, "确认删除", "qb-btn-danger", async () => {
      const okQ = await ensureCloudQuestionsInitialized();
      if (!okQ) return;
      try {
        await batchDeleteQuestions([q.id]);
        await logAdminAction("delete_question", q.id, q.question.slice(0, 30), "已删除");
        toast("题目已删除", "ok");
        renderView();
      } catch (err) { handleFirestoreErr(err, "删除题目"); }
    });
    return;
  }
  if (act === "admin-q-page") { state.adminQPage = Math.max(1, Number(el.dataset.p) || 1); renderView(); return; }

  // 后台：批量导入
  if (act === "admin-dl-tpl") {
    const fmt = el.dataset.fmt;
    if (fmt === "csv") {
      const header = ["id", "subject", "unit", "difficulty", "question", "optionA", "optionB", "optionC", "optionD", "answer", "explanation", "isActive"].join(",");
      const sample1 = ["geo_001", "地理", "世界气候", "2", "赤道附近最典型的气候类型是？", "热带雨林气候", "温带海洋性气候", "地中海气候", "寒带气候", "A", "全年高温多雨，植被茂密。", "true"].map(escapeCsvCell).join(",");
      const sample2 = ["math_ext_001", "数学", "分数加减", "1", "1/4 + 1/4 等于（请选最简分数）", "1/2", "2/8", "1/8", "1/3", "A", "同分母相加得 2/4，约分为 1/2。", "true"].map(escapeCsvCell).join(",");
      downloadTextFile("questboard-import-template.csv", header + "\n" + sample1 + "\n" + sample2, "text/csv;charset=utf-8", true);
    } else {
      const sample = [{
        id: "geo_001",
        subject: "地理",
        unit: "世界气候",
        difficulty: 2,
        question: "赤道附近最典型的气候类型是？",
        options: ["热带雨林气候", "温带海洋性气候", "地中海气候", "寒带气候"],
        answerIndex: 0,
        explanation: "全年高温多雨。",
        isActive: true
      }];
      downloadTextFile("questboard-import-template.json", JSON.stringify(sample, null, 2), "application/json", false);
    }
    toast("模板已开始下载！", "ok");
    return;
  }
  if (act === "admin-clear-import") {
    state.adminImportRaw = "";
    state.adminImportPreview = null;
    renderView();
    return;
  }
  if (act === "admin-parse-import") {
    const ta = document.getElementById("admin-import-text");
    const raw = (ta ? ta.value : state.adminImportRaw).trim();
    state.adminImportRaw = raw;
    if (!raw) { toast("请先粘贴 JSON / CSV 内容或上传文件", "bad"); return; }
    let list = [];
    if (raw.startsWith("[") || raw.startsWith("{")) {
      try {
        const parsed = JSON.parse(raw);
        list = Array.isArray(parsed) ? parsed : [parsed];
      } catch (err) {
        toast("JSON 解析失败：" + err.message, "bad");
        return;
      }
    } else {
      list = parseCsvRfc4180(raw);
    }
    if (!list.length) { toast("未解析到任何数据行，请检查格式或表头", "bad"); return; }
    validateImportRecords(list);
    return;
  }
  if (act === "admin-commit-import") { await commitImportPreview(); return; }

  // 后台：玩家调币、质量统计与日志筛选
  if (act === "admin-add-coins") {
    const uid = el.dataset.uid;
    const delta = Number(el.dataset.delta);
    const pl = state.adminPlayers.find(x => x.uid === uid);
    if (!pl || !fbReady) return;
    const before = pl.coins || 0;
    const after = Math.max(0, before + delta);
    try {
      await fb.updateDoc(fb.doc(db, "users", uid), { coins: after });
      pl.coins = after;
      if (uid === state.uid) { state.profile.coins = after; updateTopCounters(); }
      await logAdminAction("update_coins", uid, before, after);
      toast("已将玩家金币从 " + before + " 调整为 " + after, "ok");
      renderView();
    } catch (err) { handleFirestoreErr(err, "调整金币"); }
    return;
  }
  if (act === "admin-qual-scope") { state.adminQualityScope = el.dataset.sc; renderView(); return; }
  if (act === "admin-aggregate-quality") { await aggregateAllPlayerQuality(); return; }
  if (act === "admin-log-filter") { state.adminLogFilter = el.dataset.f; renderView(); return; }
});

document.addEventListener("input", e => {
  if (e.target.id === "admin-search") {
    state.adminSearch = e.target.value;
    state.adminQPage = 1;
    const v = e.target.selectionStart;
    renderView();
    const ni = document.getElementById("admin-search");
    if (ni) {
      ni.focus();
      try { ni.setSelectionRange(v, v); } catch (err) {}
    }
  } else if (e.target.id === "admin-player-search") {
    state.adminPlayerSearch = e.target.value;
    const v = e.target.selectionStart;
    renderView();
    const ni = document.getElementById("admin-player-search");
    if (ni) {
      ni.focus();
      try { ni.setSelectionRange(v, v); } catch (err) {}
    }
  } else if (e.target.id === "admin-import-text") {
    state.adminImportRaw = e.target.value;
  }
});

document.addEventListener("change", e => {
  if (e.target.id === "admin-q-subj") {
    state.adminQFilterSubj = e.target.value;
    state.adminQFilterUnit = "ALL";
    state.adminQPage = 1;
    renderView();
  } else if (e.target.id === "admin-q-unit") {
    state.adminQFilterUnit = e.target.value;
    state.adminQPage = 1;
    renderView();
  } else if (e.target.id === "admin-q-status") {
    state.adminQFilterStatus = e.target.value;
    state.adminQPage = 1;
    renderView();
  } else if (e.target.id === "admin-qual-subj") {
    state.adminQualitySubj = e.target.value;
    renderView();
  } else if (e.target.id === "imp-auto-create") {
    state.adminImportAutoCreate = e.target.checked;
  } else if (e.target.id === "imp-overwrite") {
    state.adminImportOverwrite = e.target.checked;
  } else if (e.target.id === "admin-import-file") {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      state.adminImportRaw = String(ev.target.result || "");
      state.adminImportExt = file.name.split(".").pop().toLowerCase();
      toast("已载入文件：" + file.name + "，请点击「解析并预览」", "ok");
      renderView();
    };
    reader.readAsText(file, "utf-8");
  }
});

/* 全局键盘快捷键（刷题、考卷与 2048） */
document.addEventListener("keydown", e => {
  if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
  const modalRoot = document.getElementById("modal-root");
  if (!state.profile || (modalRoot && modalRoot.innerHTML !== "")) return;

  if (state.route === "learn" && state.curQ) {
    if (!state.answered && ["1", "2", "3", "4"].includes(e.key)) {
      const idx = Number(e.key) - 1;
      if (idx < state.curQ.options.length) {
        state.selectedIdx = idx;
        playSfx("tap");
        renderView();
      }
    } else if (e.key === "Enter") {
      if (!state.answered && state.selectedIdx !== null) {
        const b = document.querySelector("[data-act='submit-ans']");
        if (b) b.click();
      } else if (state.answered && state.cooldownLeft <= 0) {
        const b = document.querySelector("[data-act='next-q']");
        if (b) b.click();
      }
    }
  } else if (state.route === "exam" && state.examActive && !state.examActive.submitted) {
    const ex = state.examActive;
    const curQ = ex.questions[ex.curIdx];
    if (curQ && ["1", "2", "3", "4"].includes(e.key)) {
      const idx = Number(e.key) - 1;
      if (idx < curQ.options.length) {
        ex.answers[curQ.id] = idx;
        if (ex.skipped && ex.skipped[curQ.id]) delete ex.skipped[curQ.id];
        playSfx("tap");
        renderView();
      }
    } else if (e.key === "ArrowLeft" && ex.curIdx > 0) {
      e.preventDefault();
      ex.curIdx--;
      playSfx("tap");
      renderView();
    } else if (e.key === "ArrowRight" && ex.curIdx < ex.questions.length - 1) {
      e.preventDefault();
      ex.curIdx++;
      playSfx("tap");
      renderView();
    } else if (e.key === "Enter" && curQ) {
      e.preventDefault();
      if (ex.answers[curQ.id] === undefined) {
        const skipBtn = document.querySelector("[data-act='exam-skip']");
        if (skipBtn) skipBtn.click();
      } else if (ex.curIdx < ex.questions.length - 1) {
        ex.curIdx++;
        playSfx("tap");
        renderView();
      }
    }
  } else if (state.route === "arcade" && state.activeGame === "g2048") {
    const map = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
    if (map[e.key]) {
      e.preventDefault();
      move2048(map[e.key]);
    }
  }
});

/* 触屏滑动手势支持（糖果 2048） */
let touchStart = null;
document.addEventListener("touchstart", e => {
  if (state.activeGame === "g2048" && e.target.closest("#g2048-board")) {
    touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }
}, { passive: true });
document.addEventListener("touchend", e => {
  if (!touchStart || state.activeGame !== "g2048") return;
  const dx = e.changedTouches[0].clientX - touchStart.x;
  const dy = e.changedTouches[0].clientY - touchStart.y;
  touchStart = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
  if (Math.abs(dx) > Math.abs(dy)) move2048(dx > 0 ? "right" : "left");
  else move2048(dy > 0 ? "down" : "up");
});

/* =====================================================================
 * 六、应用启动入口
 * ===================================================================== */
function initApp() {
  renderAuthGate();
  if (fbReady) bindCloudAuthObserver();
}
initApp();