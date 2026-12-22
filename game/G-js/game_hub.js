/* =====================================================================
 * QuestBoard 智币棋盘 · G-js/game_hub.js
 * 游戏大厅 + 内嵌「管理」小分页（不新增 HTML 文件，不与 index.html 混合）：
 * 1) 桌面端与手机端统一按小分页切换：选游戏 / 兑时间 / 管理（仅管理员可见）
 * 2) 延续主站 Firebase Auth 登录态与 Firestore users/{uid}
 * 3) 大厅内兑换游玩时间只累加 playTimeSec，绝对不开始倒计时
 * 4) 仅 role === "admin" 可进入管理分页：增减数值 & 双重确认重置资料
 * ===================================================================== */

import { firebaseConfig, FB_SDK_BASE } from "../../js/data.js";
import { GAME_CATALOG, PLAYTIME_PACKS } from "./game_data.js";

let fb = null;
let auth = null;
let db = null;

const hubState = {
  uid: null,
  profile: null,
  playTimeSec: 0,
  tab: "games",
  busy: false,
  isAdmin: false,
  adminUsers: [],
  adminSearch: "",
  adminTargetUid: null,
  adminLoading: false,
  adminBusy: false,
  resetModal: null // { type: "town" | "time", step: 1 | 2, uid, label }
};

function esc(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0");
}

function toast(msg, kind = "info") {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const el = document.createElement("div");
  el.className = "toast-msg";
  if (kind === "gold") el.style.background = "#FFF6DC";
  if (kind === "ok") el.style.background = "#ECF7F2";
  if (kind === "bad") el.style.background = "#FDECE7";
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function freshTownState(avatar) {
  return {
    petId: "fox",
    petName: "小智",
    petEmoji: avatar || "🦊",
    hat: "crown",
    ownedOutfits: ["crown", "bow", "glasses"],
    petColor: "fox",
    outfitColor: "amber",
    wardrobeTab: "outfit",
    wardrobeCat: "all",
    ballId: "soccer",
    roomIdx: 0,
    dew: 50,
    lv: 1,
    exp: 0,
    hunger: 75,
    clean: 75,
    mood: 80,
    energy: 85,
    sleeping: false,
    soundOn: true,
    mgBest: 0,
    bubbles: 0,
    selectedSeed: "daisy",
    pots: [
      { seed: "daisy", plantedAt: Date.now(), readyAt: Date.now() + 30000, watered: false },
      { seed: null, plantedAt: 0, readyAt: 0, watered: false }
    ],
    lastSeenAt: Date.now(),
    tourDone: false,
    updatedAt: Date.now()
  };
}

function switchHubTab(tab) {
  if (tab === "admin" && !hubState.isAdmin) tab = "games";
  hubState.tab = tab;
  document.getElementById("sec-games")?.classList.toggle("is-active", tab === "games");
  document.getElementById("sec-packs")?.classList.toggle("is-active", tab === "packs");
  document.getElementById("sec-admin")?.classList.toggle("is-active", tab === "admin");
  document.querySelectorAll("[data-hub-tab]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.hubTab === tab);
  });
  if (tab === "admin" && hubState.isAdmin && !hubState.adminUsers.length) {
    loadAdminUsers();
  }
}

function syncAdminChrome() {
  const desktopNav = document.getElementById("desktop-nav");
  const dock = document.getElementById("mobile-dock");
  let desktopAdminTab = document.getElementById("desktop-admin-tab");
  let dockAdmin = document.getElementById("dock-admin-btn");

  if (hubState.isAdmin) {
    if (desktopNav && !desktopAdminTab) {
      desktopAdminTab = document.createElement("button");
      desktopAdminTab.type = "button";
      desktopAdminTab.id = "desktop-admin-tab";
      desktopAdminTab.className = "nav-btn" + (hubState.tab === "admin" ? " active" : "");
      desktopAdminTab.dataset.hubTab = "admin";
      desktopAdminTab.textContent = "管理";
      desktopNav.appendChild(desktopAdminTab);
    }
    if (dock && !dockAdmin) {
      dockAdmin = document.createElement("button");
      dockAdmin.type = "button";
      dockAdmin.id = "dock-admin-btn";
      dockAdmin.className = "dock-btn" + (hubState.tab === "admin" ? " active" : "");
      dockAdmin.dataset.tab = "admin";
      dockAdmin.dataset.hubTab = "admin";
      dockAdmin.innerHTML = `<span class="text-lg leading-none">🛠️</span><span class="dock-label">管理</span>`;
      const backBtn = dock.querySelector('[data-tab="back"]');
      dock.insertBefore(dockAdmin, backBtn || null);
    }
    dock?.classList.add("is-admin");
  } else {
    desktopAdminTab?.remove();
    dockAdmin?.remove();
    dock?.classList.remove("is-admin");
  }
}

function renderNeedLogin() {
  const gate = document.getElementById("hub-gate");
  const shell = document.getElementById("hub-shell");
  if (shell) shell.classList.add("hidden");
  if (!gate) return;
  gate.classList.remove("hidden");
  gate.innerHTML = `<div class="qb-card p-6 text-center max-w-sm w-full bg-[#FFFDF9] space-y-3">
    <div class="text-4xl">🔐</div>
    <div class="text-lg font-black">请先登录你的 QuestBoard 账号</div>
    <div class="text-xs font-bold text-[#5C6475]">游戏大厅会延续主站登录态，确保每位玩家的金币、游玩时间和游戏存档互不干扰。</div>
    <a href="../index.html#/learn" class="qb-btn qb-btn-teal w-full no-underline">返回主站登录 →</a>
  </div>`;
}

function renderHub() {
  const p = hubState.profile;
  if (!p) return;
  const coins = Math.max(0, Math.floor(Number(p.coins) || 0));
  const timeText = formatTime(hubState.playTimeSec);

  const coinEl = document.getElementById("hub-coin-val");
  const timeEl = document.getElementById("hub-time-val");
  const timeBadge = document.getElementById("hub-time-badge");
  const nickEl = document.getElementById("hub-nickname");
  const avEl = document.getElementById("hub-avatar");
  const avSmEl = document.getElementById("hub-avatar-sm");

  if (coinEl) coinEl.textContent = String(coins);
  if (timeEl) timeEl.textContent = timeText;
  if (timeBadge) timeBadge.textContent = timeText;
  if (nickEl) nickEl.textContent = p.nickname || "探险家";
  if (avEl) avEl.textContent = p.avatar || "🦊";
  if (avSmEl) avSmEl.textContent = p.avatar || "🦊";

  const packsEl = document.getElementById("hub-packs");
  if (packsEl) {
    packsEl.innerHTML = PLAYTIME_PACKS.map(pack => {
      const canBuy = coins >= pack.coins && !hubState.busy;
      return `<button type="button" class="qb-btn hub-pack-btn flex-col items-stretch p-3 text-left ${canBuy ? "qb-btn-gold" : "qb-btn-sand"}" data-hub-act="buy-pack" data-pid="${esc(pack.id)}" ${!canBuy ? "disabled" : ""}>
        <div class="flex items-center justify-between w-full gap-2">
          <span class="font-black text-sm">${esc(pack.label)}</span>
          <span class="qb-tag bg-white/80 text-[10px] shrink-0">${esc(pack.badge)}</span>
        </div>
        <div class="flex items-center justify-between w-full mt-2">
          <span class="font-black text-base">+${pack.minutes} 分钟</span>
          <span class="font-black text-sm">🪙 ${pack.coins}</span>
        </div>
      </button>`;
    }).join("");
  }

  const gamesEl = document.getElementById("hub-games");
  if (gamesEl) {
    gamesEl.innerHTML = GAME_CATALOG.map(g => {
      const hasTime = hubState.playTimeSec > 0;
      return `<div class="qb-card p-4 sm:p-5 flex flex-col justify-between gap-3" style="background:${esc(g.bg || "#FFFDF9")}">
        <div class="flex items-start gap-3">
          <div class="p-2.5 rounded-2xl border-2 border-[#1E2433] bg-white text-2xl shrink-0" style="box-shadow:3px 3px 0 #1E2433">${esc(g.icon)}</div>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-black text-base">${esc(g.name)}</span>
              <span class="qb-tag bg-white text-[11px]">${esc(g.badge)}</span>
            </div>
            <div class="text-xs font-bold text-[#5C6475] mt-1 leading-relaxed">${esc(g.desc)}</div>
          </div>
        </div>
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
          ${g.available
            ? `<span class="text-xs font-bold text-[#5C6475]">${hasTime ? `可用 ${timeText}` : "需先兑换时间"}</span>
               <button type="button" class="qb-btn qb-btn-sm hub-start-btn w-full sm:w-auto ${hasTime ? "qb-btn-teal" : "qb-btn-gold"}" data-hub-act="${hasTime ? "start-game" : "go-packs"}" data-url="${esc(g.url)}">
                 ${hasTime ? "▶ 开始游戏（开始计时）" : "⏱️ 去兑换游玩时间"}
               </button>`
            : `<span class="text-xs font-bold text-[#5C6475]">敬请期待</span>
               <button type="button" class="qb-btn qb-btn-sm hub-start-btn w-full sm:w-auto qb-btn-sand" disabled>暂未开放</button>`}
        </div>
      </div>`;
    }).join("");
  }

  if (hubState.isAdmin) renderAdminPanel();
}

// ---------------------------------------------------------------------------
// 内嵌「管理」小分页（仅 role === "admin" 可见）
// ---------------------------------------------------------------------------
async function loadAdminUsers() {
  if (!hubState.isAdmin || !fb || !db) return;
  hubState.adminLoading = true;
  renderAdminPanel();
  try {
    const snap = await fb.getDocs(fb.collection(db, "users"));
    const list = [];
    snap.forEach(d => list.push(Object.assign({ uid: d.id }, d.data())));
    list.sort((a, b) => {
      if (a.uid === hubState.uid) return -1;
      if (b.uid === hubState.uid) return 1;
      return String(a.nickname || "").localeCompare(String(b.nickname || ""), "zh-CN");
    });
    hubState.adminUsers = list;
    if (!hubState.adminTargetUid || !list.some(u => u.uid === hubState.adminTargetUid)) {
      hubState.adminTargetUid = hubState.uid || (list[0] && list[0].uid) || null;
    }
  } catch (err) {
    console.warn("[Admin load users err]", err);
    toast("读取玩家列表失败（请确认 Firestore 管理员权限）", "bad");
  } finally {
    hubState.adminLoading = false;
    renderAdminPanel();
  }
}

function getSelectedAdminUser() {
  return hubState.adminUsers.find(u => u.uid === hubState.adminTargetUid) || null;
}

function renderAdminPanel() {
  const root = document.getElementById("hub-admin-body");
  if (!root || !hubState.isAdmin) return;
  if (hubState.adminLoading) {
    root.innerHTML = `<div class="text-xs font-bold text-[#5C6475] py-4 text-center">正在读取玩家游戏数据…</div>`;
    return;
  }

  const q = hubState.adminSearch.trim().toLowerCase();
  const filtered = hubState.adminUsers.filter(u => {
    if (!q) return true;
    return [u.nickname, u.email, u.uid].some(v => String(v || "").toLowerCase().includes(q));
  });
  const target = getSelectedAdminUser();
  const tTown = (target && target.town && typeof target.town === "object") ? target.town : {};
  const tCoins = target ? Math.max(0, Math.floor(Number(target.coins) || 0)) : 0;
  const tTime = target ? Math.max(0, Math.floor(Number(target.playTimeSec) || 0)) : 0;
  const tDew = Math.max(0, Math.floor(Number(tTown.dew) || 0));
  const tLv = Math.max(1, Math.floor(Number(tTown.lv) || 1));
  const tHunger = Math.round(Number(tTown.hunger ?? 0));
  const tClean = Math.round(Number(tTown.clean ?? 0));
  const tMood = Math.round(Number(tTown.mood ?? 0));
  const tEnergy = Math.round(Number(tTown.energy ?? 0));

  root.innerHTML = `
    <div class="flex flex-col gap-2">
      <input id="admin-search-input" type="text" class="qb-input" placeholder="搜索玩家昵称 / 邮箱 / UID…" value="${esc(hubState.adminSearch)}" />
      <div class="flex gap-2 overflow-x-auto pb-1 qb-scroll-x">
        ${filtered.length
          ? filtered.map(u => `
            <button type="button" class="admin-player-chip ${u.uid === hubState.adminTargetUid ? "active" : ""}" data-admin-act="select-user" data-uid="${esc(u.uid)}">
              <span>${esc(u.avatar || "🦊")}</span>
              <span>${esc(u.nickname || "未命名")}</span>
              ${u.role === "admin" ? `<span class="text-[10px]">👑</span>` : ""}
            </button>
          `).join("")
          : `<span class="text-xs font-bold text-[#5C6475] py-1">没有匹配的玩家</span>`}
      </div>
    </div>

    ${!target ? `<div class="text-xs font-bold text-[#5C6475] py-2">请选择一名玩家进行操作。</div>` : `
      <div class="qb-card p-3 bg-white flex flex-col gap-3">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#F3EAD8] pb-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="text-2xl">${esc(target.avatar || "🦊")}</span>
            <div class="min-w-0">
              <div class="text-sm font-black truncate">${esc(target.nickname || "探险家")} ${target.role === "admin" ? `<span class="qb-tag text-[10px]">管理员</span>` : ""}</div>
              <div class="text-[11px] font-bold text-[#5C6475] truncate">${esc(target.email || target.uid)}</div>
            </div>
          </div>
          <div class="flex flex-wrap gap-1.5 text-[11px] font-black">
            <span class="qb-pill pill-gold">🪙 ${tCoins}</span>
            <span class="qb-pill pill-teal">⏱️ ${formatTime(tTime)}</span>
            <span class="qb-pill pill-plum">💧 ${tDew}</span>
            <span class="qb-pill bg-[#F3EAD8]">Lv.${tLv}</span>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div class="p-2.5 rounded-xl border-2 border-[#1E2433] bg-[#FFF6DC] flex flex-col gap-2">
            <div class="text-xs font-black">🪙 金币调整（当前：${tCoins}）</div>
            <div class="flex flex-wrap gap-1.5">
              ${[-50, -10, 10, 50, 100].map(d => `<button type="button" class="qb-btn qb-btn-xs ${d > 0 ? "qb-btn-gold" : "qb-btn-sand"}" data-admin-act="delta-coins" data-delta="${d}" ${hubState.adminBusy ? "disabled" : ""}>${d > 0 ? "+" + d : d}</button>`).join("")}
            </div>
            <div class="flex gap-1.5">
              <input id="admin-input-coins" type="number" class="qb-input !py-1.5 !text-xs" placeholder="输入增减值（如 200 或 -50）" />
              <button type="button" class="qb-btn qb-btn-xs qb-btn-teal shrink-0" data-admin-act="apply-custom-coins" ${hubState.adminBusy ? "disabled" : ""}>应用</button>
            </div>
          </div>

          <div class="p-2.5 rounded-xl border-2 border-[#1E2433] bg-[#E5F5F2] flex flex-col gap-2">
            <div class="text-xs font-black">⏱️ 游玩时间（当前：${formatTime(tTime)}）</div>
            <div class="flex flex-wrap gap-1.5">
              ${[-10, -5, 5, 10, 30].map(m => `<button type="button" class="qb-btn qb-btn-xs ${m > 0 ? "qb-btn-teal" : "qb-btn-sand"}" data-admin-act="delta-time" data-min="${m}" ${hubState.adminBusy ? "disabled" : ""}>${m > 0 ? "+" + m : m}分</button>`).join("")}
            </div>
            <div class="flex gap-1.5">
              <input id="admin-input-time" type="number" class="qb-input !py-1.5 !text-xs" placeholder="输入增减分钟（如 15 或 -5）" />
              <button type="button" class="qb-btn qb-btn-xs qb-btn-teal shrink-0" data-admin-act="apply-custom-time" ${hubState.adminBusy ? "disabled" : ""}>应用</button>
            </div>
          </div>

          <div class="p-2.5 rounded-xl border-2 border-[#1E2433] bg-[#F0EAFA] flex flex-col gap-2">
            <div class="text-xs font-black">💧 星露调整（当前：${tDew}）</div>
            <div class="flex flex-wrap gap-1.5">
              ${[-50, -10, 50, 100, 500].map(d => `<button type="button" class="qb-btn qb-btn-xs ${d > 0 ? "qb-btn-plum" : "qb-btn-sand"}" data-admin-act="delta-dew" data-delta="${d}" ${hubState.adminBusy ? "disabled" : ""}>${d > 0 ? "+" + d : d}</button>`).join("")}
            </div>
            <div class="flex gap-1.5">
              <input id="admin-input-dew" type="number" class="qb-input !py-1.5 !text-xs" placeholder="输入增减值（如 100 或 -30）" />
              <button type="button" class="qb-btn qb-btn-xs qb-btn-plum shrink-0" data-admin-act="apply-custom-dew" ${hubState.adminBusy ? "disabled" : ""}>应用</button>
            </div>
          </div>

          <div class="p-2.5 rounded-xl border-2 border-[#1E2433] bg-[#FDECE7] flex flex-col gap-2">
            <div class="text-xs font-black">⭐ 等级 Lv.${tLv} · 四维（饿${tHunger}/净${tClean}/心${tMood}/力${tEnergy}）</div>
            <div class="flex flex-wrap gap-1.5">
              <button type="button" class="qb-btn qb-btn-xs qb-btn-sand" data-admin-act="delta-lv" data-delta="-1" ${hubState.adminBusy ? "disabled" : ""}>等级 -1</button>
              <button type="button" class="qb-btn qb-btn-xs qb-btn-gold" data-admin-act="delta-lv" data-delta="1" ${hubState.adminBusy ? "disabled" : ""}>等级 +1</button>
              <button type="button" class="qb-btn qb-btn-xs qb-btn-teal" data-admin-act="set-stats" data-val="100" ${hubState.adminBusy ? "disabled" : ""}>四维拉满 100%</button>
              <button type="button" class="qb-btn qb-btn-xs qb-btn-terra" data-admin-act="set-stats" data-val="20" ${hubState.adminBusy ? "disabled" : ""}>四维降至 20%</button>
            </div>
          </div>
        </div>

        <div class="p-2.5 rounded-xl border-2 border-dashed border-[#D64545] bg-[#FDEAEA] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div class="text-xs font-black text-[#8C1F1F]">⚠️ 危险操作：重置将无法撤销，需经过双重确认</div>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="qb-btn qb-btn-xs qb-btn-danger" data-admin-act="open-reset" data-type="time" ${hubState.adminBusy ? "disabled" : ""}>清空游玩时间</button>
            <button type="button" class="qb-btn qb-btn-xs qb-btn-danger" data-admin-act="open-reset" data-type="town" ${hubState.adminBusy ? "disabled" : ""}>重置小屋存档</button>
          </div>
        </div>
      </div>
    `}
  `;
}

async function applyAdminUpdate(patchFn, successMsg) {
  const target = getSelectedAdminUser();
  if (!target || hubState.adminBusy || !fb || !db) return;
  hubState.adminBusy = true;
  renderAdminPanel();
  try {
    const payload = patchFn(target);
    payload.lastActiveAt = fb.serverTimestamp();
    await fb.setDoc(fb.doc(db, "users", target.uid), payload, { merge: true });

    if (payload.coins !== undefined) target.coins = payload.coins;
    if (payload.playTimeSec !== undefined) target.playTimeSec = payload.playTimeSec;
    if (payload.town !== undefined) target.town = payload.town;

    if (target.uid === hubState.uid) {
      if (payload.coins !== undefined) hubState.profile.coins = payload.coins;
      if (payload.playTimeSec !== undefined) hubState.playTimeSec = payload.playTimeSec;
      if (payload.town !== undefined) hubState.profile.town = payload.town;
    }
    toast(successMsg, "ok");
  } catch (err) {
    console.warn("[Admin update err]", err);
    toast("保存失败，请检查网络或 Firestore 管理员权限", "bad");
  } finally {
    hubState.adminBusy = false;
    renderHub();
  }
}

let resetCountdownTimer = null;

function clearResetCountdown() {
  if (resetCountdownTimer) {
    clearInterval(resetCountdownTimer);
    resetCountdownTimer = null;
  }
}

function renderResetModal() {
  clearResetCountdown();
  const root = document.getElementById("admin-modal-root");
  if (!root) return;
  const m = hubState.resetModal;
  if (!m) { root.innerHTML = ""; return; }

  const desc = m.type === "town"
    ? "将重置该玩家的智币小屋（宠物、四维状态、服装、花盆、星露、等级、引导进度全部恢复初始），保留主站金币与游玩时间。"
    : "将该玩家的剩余游玩时间直接清零（00:00）。";

  if (m.step === 1) {
    let left = 4;
    root.innerHTML = `
      <div class="fixed inset-0 z-[180] bg-[#1E2433]/60 flex items-center justify-center p-4" data-admin-act="close-reset-bg">
        <div class="qb-card p-5 max-w-sm w-full bg-[#FFFDF9] space-y-3">
          <div class="text-lg font-black text-[#8C1F1F]">⚠️ 第一次确认：${m.type === "town" ? "重置小屋存档" : "清空游玩时间"}</div>
          <div class="text-xs font-bold text-[#5C6475] leading-relaxed">
            目标玩家：<b class="text-[#1E2433]">${esc(m.label)}</b><br />${desc}
          </div>
          <div class="flex gap-2">
            <button type="button" class="qb-btn qb-btn-sm qb-btn-sand flex-1" data-admin-act="close-reset">取消</button>
            <button type="button" id="admin-reset-next-btn" class="qb-btn qb-btn-sm qb-btn-danger flex-1" data-admin-act="reset-next-step" disabled>下一步（${left}s）</button>
          </div>
        </div>
      </div>
    `;
    const nextBtn = document.getElementById("admin-reset-next-btn");
    resetCountdownTimer = setInterval(() => {
      left -= 1;
      if (!nextBtn || !document.body.contains(nextBtn)) {
        clearResetCountdown();
        return;
      }
      if (left <= 0) {
        clearResetCountdown();
        nextBtn.disabled = false;
        nextBtn.textContent = "下一步（二次确认）";
      } else {
        nextBtn.textContent = `下一步（${left}s）`;
      }
    }, 1000);
  } else {
    root.innerHTML = `
      <div class="fixed inset-0 z-[180] bg-[#1E2433]/70 flex items-center justify-center p-4" data-admin-act="close-reset-bg">
        <div class="qb-card p-5 max-w-sm w-full bg-[#FDEAEA] space-y-3">
          <div class="text-lg font-black text-[#8C1F1F]">🛑 第二次确认：操作不可恢复</div>
          <div class="text-xs font-bold text-[#5C6475] leading-relaxed">
            请在下方输入 <b>重置</b> 或 <b>RESET</b>，以确认对 <b class="text-[#1E2433]">${esc(m.label)}</b> 执行永久重置：
          </div>
          <input id="admin-reset-confirm-input" type="text" class="qb-input" placeholder="输入 重置 或 RESET" autocomplete="off" />
          <div class="flex gap-2">
            <button type="button" class="qb-btn qb-btn-sm qb-btn-sand flex-1" data-admin-act="close-reset">取消</button>
            <button type="button" id="admin-reset-final-btn" class="qb-btn qb-btn-sm qb-btn-danger flex-1" data-admin-act="reset-confirm-final" disabled>确认永久重置</button>
          </div>
        </div>
      </div>
    `;
    const input = document.getElementById("admin-reset-confirm-input");
    const finalBtn = document.getElementById("admin-reset-final-btn");
    input?.addEventListener("input", () => {
      const v = input.value.trim().toUpperCase();
      if (finalBtn) finalBtn.disabled = !(v === "RESET" || input.value.trim() === "重置");
    });
    input?.focus();
  }
}

async function buyPack(packId) {
  if (hubState.busy || !hubState.profile || !hubState.uid) return;
  const pack = PLAYTIME_PACKS.find(p => p.id === packId);
  if (!pack) return;
  const coins = Math.max(0, Math.floor(Number(hubState.profile.coins) || 0));
  if (coins < pack.coins) {
    toast(`金币不足！兑换「${pack.label}」需要 ${pack.coins} 金币。`, "bad");
    return;
  }

  hubState.busy = true;
  renderHub();
  try {
    const nextCoins = coins - pack.coins;
    const nextSec = Math.max(0, Math.floor(hubState.playTimeSec)) + pack.seconds;
    await fb.setDoc(fb.doc(db, "users", hubState.uid), {
      coins: nextCoins,
      playTimeSec: nextSec,
      lastActiveAt: fb.serverTimestamp()
    }, { merge: true });

    hubState.profile.coins = nextCoins;
    hubState.playTimeSec = nextSec;
    toast(`✅ 已兑换「${pack.label}」+${pack.minutes} 分钟（尚未开始计时）`, "ok");
  } catch (err) {
    console.warn("[Hub buy failed]", err);
    toast("兑换失败，请检查网络后重试", "bad");
  } finally {
    hubState.busy = false;
    renderHub();
  }
}

function bindEvents() {
  document.addEventListener("input", ev => {
    if (ev.target && ev.target.id === "admin-search-input") {
      hubState.adminSearch = ev.target.value;
      const pos = ev.target.selectionStart;
      renderAdminPanel();
      const el = document.getElementById("admin-search-input");
      if (el) { el.focus(); el.setSelectionRange(pos, pos); }
    }
  });

  document.addEventListener("click", async ev => {
    const tabBtn = ev.target.closest("[data-hub-tab]");
    if (tabBtn) {
      switchHubTab(tabBtn.dataset.hubTab);
      return;
    }

    const adminBtn = ev.target.closest("[data-admin-act]");
    if (adminBtn && hubState.isAdmin) {
      const a = adminBtn.dataset.adminAct;
      if (a === "reload-users") {
        loadAdminUsers();
      } else if (a === "select-user") {
        hubState.adminTargetUid = adminBtn.dataset.uid;
        renderAdminPanel();
      } else if (a === "delta-coins") {
        const d = parseInt(adminBtn.dataset.delta, 10) || 0;
        await applyAdminUpdate(u => ({ coins: Math.max(0, Math.floor(Number(u.coins) || 0) + d) }), `✅ 已调整金币 (${d > 0 ? "+" + d : d})`);
      } else if (a === "apply-custom-coins") {
        const d = parseInt(document.getElementById("admin-input-coins")?.value, 10);
        if (!Number.isFinite(d) || d === 0) { toast("请输入有效的增减数值", "bad"); return; }
        await applyAdminUpdate(u => ({ coins: Math.max(0, Math.floor(Number(u.coins) || 0) + d) }), `✅ 已调整金币 (${d > 0 ? "+" + d : d})`);
      } else if (a === "delta-time") {
        const m = parseInt(adminBtn.dataset.min, 10) || 0;
        await applyAdminUpdate(u => ({ playTimeSec: Math.max(0, Math.floor(Number(u.playTimeSec) || 0) + m * 60) }), `✅ 已调整游玩时间 (${m > 0 ? "+" + m : m}分钟)`);
      } else if (a === "apply-custom-time") {
        const m = parseInt(document.getElementById("admin-input-time")?.value, 10);
        if (!Number.isFinite(m) || m === 0) { toast("请输入有效的分钟数", "bad"); return; }
        await applyAdminUpdate(u => ({ playTimeSec: Math.max(0, Math.floor(Number(u.playTimeSec) || 0) + m * 60) }), `✅ 已调整游玩时间 (${m > 0 ? "+" + m : m}分钟)`);
      } else if (a === "delta-dew") {
        const d = parseInt(adminBtn.dataset.delta, 10) || 0;
        await applyAdminUpdate(u => {
          const base = Object.assign(freshTownState(u.avatar), u.town || {});
          base.dew = Math.max(0, Math.floor(Number(base.dew) || 0) + d);
          base.updatedAt = Date.now();
          return { town: base };
        }, `✅ 已调整星露 (${d > 0 ? "+" + d : d})`);
      } else if (a === "apply-custom-dew") {
        const d = parseInt(document.getElementById("admin-input-dew")?.value, 10);
        if (!Number.isFinite(d) || d === 0) { toast("请输入有效的增减数值", "bad"); return; }
        await applyAdminUpdate(u => {
          const base = Object.assign(freshTownState(u.avatar), u.town || {});
          base.dew = Math.max(0, Math.floor(Number(base.dew) || 0) + d);
          base.updatedAt = Date.now();
          return { town: base };
        }, `✅ 已调整星露 (${d > 0 ? "+" + d : d})`);
      } else if (a === "delta-lv") {
        const d = parseInt(adminBtn.dataset.delta, 10) || 0;
        await applyAdminUpdate(u => {
          const base = Object.assign(freshTownState(u.avatar), u.town || {});
          base.lv = Math.max(1, Math.floor(Number(base.lv) || 1) + d);
          base.updatedAt = Date.now();
          return { town: base };
        }, `✅ 已调整等级 (${d > 0 ? "+" + d : d})`);
      } else if (a === "set-stats") {
        const val = Math.max(0, Math.min(100, parseInt(adminBtn.dataset.val, 10) || 0));
        await applyAdminUpdate(u => {
          const base = Object.assign(freshTownState(u.avatar), u.town || {});
          base.hunger = val;
          base.clean = val;
          base.mood = val;
          base.energy = val;
          base.updatedAt = Date.now();
          return { town: base };
        }, `✅ 已将四维状态设为 ${val}%`);
      } else if (a === "open-reset") {
        const target = getSelectedAdminUser();
        if (!target) return;
        hubState.resetModal = {
          type: adminBtn.dataset.type,
          step: 1,
          uid: target.uid,
          label: target.nickname || target.email || target.uid
        };
        renderResetModal();
      } else if (a === "close-reset" || (a === "close-reset-bg" && ev.target === adminBtn)) {
        hubState.resetModal = null;
        renderResetModal();
      } else if (a === "reset-next-step") {
        if (hubState.resetModal) {
          hubState.resetModal.step = 2;
          renderResetModal();
        }
      } else if (a === "reset-confirm-final") {
        const m = hubState.resetModal;
        if (!m) return;
        const inputVal = (document.getElementById("admin-reset-confirm-input")?.value || "").trim();
        if (inputVal !== "重置" && inputVal.toUpperCase() !== "RESET") {
          toast("请先输入 重置 或 RESET", "bad");
          return;
        }
        hubState.resetModal = null;
        renderResetModal();
        if (m.type === "town") {
          await applyAdminUpdate(u => ({ town: freshTownState(u.avatar) }), `✅ 已重置「${m.label}」的小屋存档`);
        } else {
          await applyAdminUpdate(() => ({ playTimeSec: 0 }), `✅ 已清空「${m.label}」的游玩时间`);
        }
      }
      return;
    }

    const btn = ev.target.closest("[data-hub-act]");
    if (!btn) return;
    const act = btn.dataset.hubAct;
    if (act === "go-home") {
      window.location.href = "../index.html#/arcade";
    } else if (act === "buy-pack") {
      buyPack(btn.dataset.pid);
    } else if (act === "go-packs") {
      switchHubTab("packs");
      toast("先用金币兑换时间，再回来点击开始游戏！", "gold");
    } else if (act === "start-game") {
      if (hubState.playTimeSec <= 0) {
        switchHubTab("packs");
        toast("还没有可用游玩时间，请先兑换哦！", "bad");
        return;
      }
      const url = btn.dataset.url;
      if (!url) return;
      const sep = url.includes("?") ? "&" : "?";
      window.location.href = url + sep + "autostart=1";
    }
  });
}

async function initHub() {
  bindEvents();
  try {
    const [appMod, authMod, fsMod] = await Promise.all([
      import(FB_SDK_BASE + "firebase-app.js"),
      import(FB_SDK_BASE + "firebase-auth.js"),
      import(FB_SDK_BASE + "firebase-firestore.js")
    ]);
    fb = Object.assign({}, appMod, authMod, fsMod);
    const app = fb.initializeApp(firebaseConfig);
    auth = fb.getAuth(app);
    db = fb.getFirestore(app);

    fb.onAuthStateChanged(auth, async fbUser => {
      if (!fbUser) {
        renderNeedLogin();
        return;
      }
      hubState.uid = fbUser.uid;
      try {
        const snap = await fb.getDoc(fb.doc(db, "users", fbUser.uid));
        const data = snap.exists()
          ? snap.data()
          : { nickname: fbUser.displayName || "探险家", avatar: "🦊", coins: 50, playTimeSec: 0 };
        hubState.profile = data;
        hubState.isAdmin = data.role === "admin";
        hubState.playTimeSec = Math.max(0, Math.floor(Number(data.playTimeSec) || 0));

        document.getElementById("hub-gate").classList.add("hidden");
        document.getElementById("hub-shell").classList.remove("hidden");
        syncAdminChrome();
        switchHubTab(hubState.tab);
        renderHub();
        if (hubState.isAdmin) loadAdminUsers();
        // 确保底部果冻胶囊滑块在 #hub-shell 显示后立即完成尺寸测量并显现
        requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
        setTimeout(() => window.dispatchEvent(new Event("resize")), 120);
      } catch (err) {
        console.warn("[Hub load err]", err);
        toast("读取账号存档失败，请刷新重试", "bad");
      }
    });
  } catch (err) {
    console.warn("[Hub Firebase err]", err);
    renderNeedLogin();
  }
}

initHub();
