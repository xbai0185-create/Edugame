/* =====================================================================
 * QuestBoard 智币棋盘 · js/town.js
 * 独立养成类游戏「智币小屋 · QuestTown」引擎
 * 特性：
 * 1) 复用同一个 Firebase Auth 登录态与 Firestore users/{uid}，玩家存档完全隔离
 * 2) 严格遵循「花金币买游玩时间」机制，归零自动锁定并提示续时或返回刷题
 * 3) 使用 performance.now() 单调计时，防修改系统时间；切后台/关闭自动停表存盘
 * 4) 使用 BroadcastChannel 防止同一浏览器多开标签页白嫖时间
 * ===================================================================== */

import {
  firebaseConfig,
  FB_SDK_BASE,
  AVATARS
} from "../../js/data.js";
import {
  PLAYTIME_PACKS,
  TOWN_SEEDS,
  TOWN_DECOR_ITEMS
} from "./game_data.js";

let fb = null;
let auth = null;
let db = null;

const TAB_ID = "town_" + Math.random().toString(36).slice(2) + "_" + Date.now();
const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("questboard_town_lock") : null;

const townState = {
  uid: null,
  profile: null,
  town: null,
  playTimeSec: 0,
  tab: "care",
  selectedSeed: "daisy",
  paused: true,
  tabLockedOut: false,
  petCooldownUntil: 0,
  lastTickPerf: 0,
  lastSavePerf: 0,
  dirty: false,
  speechTimer: null
};

let tickTimer = null;

function esc(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toast(msg, kind = "info") {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const el = document.createElement("div");
  el.className = "toast-msg";
  if (kind === "gold") el.style.background = "#FFF6DC";
  else if (kind === "ok") el.style.background = "#E5F5F2";
  else if (kind === "bad") el.style.background = "#FDEAEA";
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0");
}

function expForLevel(lv) {
  return 60 + (lv - 1) * 40;
}

function defaultTown(avatar) {
  return {
    petEmoji: avatar || "🦊",
    petName: "小智",
    hunger: 75,
    mood: 80,
    energy: 85,
    dew: 25,
    lv: 1,
    exp: 0,
    ownedDecor: [],
    placedDecor: [],
    plots: [null, null, null, null],
    updatedAt: Date.now()
  };
}

function normalizeTown(raw, avatar) {
  const base = defaultTown(avatar);
  if (!raw || typeof raw !== "object") return base;
  return {
    petEmoji: raw.petEmoji || base.petEmoji,
    petName: raw.petName || base.petName,
    hunger: typeof raw.hunger === "number" ? Math.max(0, Math.min(100, raw.hunger)) : base.hunger,
    mood: typeof raw.mood === "number" ? Math.max(0, Math.min(100, raw.mood)) : base.mood,
    energy: typeof raw.energy === "number" ? Math.max(0, Math.min(100, raw.energy)) : base.energy,
    dew: typeof raw.dew === "number" ? Math.max(0, Math.floor(raw.dew)) : base.dew,
    lv: typeof raw.lv === "number" ? Math.max(1, Math.floor(raw.lv)) : base.lv,
    exp: typeof raw.exp === "number" ? Math.max(0, Math.floor(raw.exp)) : base.exp,
    ownedDecor: Array.isArray(raw.ownedDecor) ? raw.ownedDecor : [],
    placedDecor: Array.isArray(raw.placedDecor) ? raw.placedDecor : [],
    plots: Array.isArray(raw.plots) && raw.plots.length === 4 ? raw.plots : [null, null, null, null],
    updatedAt: raw.updatedAt || Date.now()
  };
}

function hasDecor(id) {
  return townState.town && townState.town.placedDecor.includes(id);
}

function bonusMultiplier() {
  let dewMult = 1;
  let expMult = 1;
  if (townState.town.mood >= 80) dewMult += 0.15;
  if (hasDecor("lamp")) dewMult += 0.05;
  if (hasDecor("art")) dewMult += 0.08;
  if (hasDecor("bookshelf")) expMult += 0.05;
  if (hasDecor("sofa")) { dewMult += 0.10; expMult += 0.10; }
  return { dewMult, expMult };
}

function gainExp(amount) {
  const t = townState.town;
  const { expMult } = bonusMultiplier();
  t.exp += Math.round(amount * expMult);
  let leveled = false;
  while (t.exp >= expForLevel(t.lv)) {
    t.exp -= expForLevel(t.lv);
    t.lv += 1;
    t.dew += 20;
    leveled = true;
  }
  if (leveled) {
    toast(`🎉 小屋升至 Lv.${t.lv}！奖励 +20 星露`, "gold");
    spawnFx("🎉 Lv." + t.lv);
  }
}

function spawnFx(text) {
  const layer = document.getElementById("town-fx-layer");
  if (!layer) return;
  const el = document.createElement("div");
  el.className = "float-fx";
  el.textContent = text;
  const jitter = (Math.random() - 0.5) * 60;
  el.style.left = `calc(50% + ${jitter}px)`;
  el.style.bottom = "110px";
  layer.appendChild(el);
  setTimeout(() => el.remove(), 920);
}

function say(text) {
  const el = document.getElementById("town-speech");
  if (!el) return;
  el.textContent = text;
  clearTimeout(townState.speechTimer);
  townState.speechTimer = setTimeout(() => {
    if (townState.town) {
      el.textContent = townState.town.mood >= 80 ? "今天心情超棒，快去种花吧！" : "陪我玩一会或投喂点小零食吧～";
    }
  }, 3200);
}

function bouncePet() {
  const btn = document.getElementById("town-pet-btn");
  if (!btn) return;
  btn.classList.remove("bounce");
  void btn.offsetWidth;
  btn.classList.add("bounce");
}

async function saveToCloud(force = false) {
  if (!fb || !db || !townState.uid || !townState.town) return;
  if (!force && !townState.dirty) return;
  townState.dirty = false;
  townState.lastSavePerf = performance.now();
  townState.town.updatedAt = Date.now();
  try {
    await fb.setDoc(fb.doc(db, "users", townState.uid), {
      coins: Math.max(0, Math.floor(townState.profile.coins || 0)),
      playTimeSec: Math.max(0, Math.floor(townState.playTimeSec)),
      town: townState.town,
      lastActiveAt: fb.serverTimestamp()
    }, { merge: true });
  } catch (err) {
    console.warn("[Town save failed]", err && err.code);
    townState.dirty = true;
  }
}

async function buyPlaytimePack(packId) {
  const pack = PLAYTIME_PACKS.find(p => p.id === packId);
  if (!pack || !townState.profile) return;
  if ((townState.profile.coins || 0) < pack.coins) {
    toast(`金币不足！需要 ${pack.coins} 金币，先回主站刷题赚币吧。`, "bad");
    return;
  }
  townState.profile.coins -= pack.coins;
  townState.playTimeSec += pack.seconds;
  townState.dirty = true;
  await saveToCloud(true);
  closeModal();
  toast(`✅ 已兑换「${pack.label}」+${pack.minutes} 分钟！${townState.paused ? "点击开始/继续后才会计时" : ""}`, "ok");
  renderAll();
}

function openTopupModal() {
  const root = document.getElementById("modal-root");
  if (!root) return;
  const coins = townState.profile ? (townState.profile.coins || 0) : 0;
  root.innerHTML = `<div class="qb-modal-overlay fixed inset-0 z-[100] bg-[#1E2433]/55 flex items-center justify-center p-3 sm:p-4" data-town-act="close-modal-bg">
    <div class="qb-card qb-modal-card w-full max-w-md flex flex-col bg-[#FFFDF9] overflow-hidden">
      <div class="qb-sheet-handle" aria-hidden="true"></div>
      <div class="flex items-center justify-between px-5 py-3.5 border-b-2 border-[#F3EAD8]">
        <h3 class="text-base font-black m-0">⏳ 兑换游玩时间</h3>
        <button type="button" class="qb-btn qb-btn-xs qb-btn-sand" data-town-act="close-modal">关闭</button>
      </div>
      <div class="p-4 space-y-3">
        <div class="text-xs font-bold text-[#5C6475]">当前金币：<b class="text-[#1E2433]">🪙 ${coins}</b> · 剩余时间：<b class="text-[#1E2433]">${formatTime(townState.playTimeSec)}</b></div>
        <div class="grid grid-cols-3 gap-2">
          ${PLAYTIME_PACKS.map(p => `<button type="button" class="qb-btn flex-col py-3 px-2 ${coins >= p.coins ? "qb-btn-gold" : "qb-btn-sand"}" data-town-act="buy-pack" data-pid="${p.id}" ${coins < p.coins ? "disabled" : ""}>
            <span class="text-[10px] opacity-80">${esc(p.badge)}</span>
            <span class="text-sm font-black">+${p.minutes}分钟</span>
            <span class="text-xs">🪙 ${p.coins}</span>
          </button>`).join("")}
        </div>
        <a href="../index.html#/learn" class="qb-btn qb-btn-sm qb-btn-teal w-full no-underline">去主站做题赚金币 →</a>
      </div>
    </div>
  </div>`;
}

function closeModal() {
  const root = document.getElementById("modal-root");
  if (root) root.innerHTML = "";
}

function updateHud() {
  const timerVal = document.getElementById("town-timer-val");
  const timerPill = document.getElementById("town-timer-pill");
  const coinVal = document.getElementById("town-coin-val");
  const dewVal = document.getElementById("town-dew-val");
  const dewInline = document.getElementById("town-dew-inline");
  const lvEl = document.getElementById("town-lv");
  const expEl = document.getElementById("town-exp-text");
  const pauseBtn = document.getElementById("town-pause-btn");
  const moodBadge = document.getElementById("town-mood-badge");

  if (timerVal) timerVal.textContent = formatTime(townState.playTimeSec);
  if (timerPill) timerPill.classList.toggle("low", townState.playTimeSec > 0 && townState.playTimeSec <= 30);
  if (coinVal && townState.profile) coinVal.textContent = String(Math.floor(townState.profile.coins || 0));
  if (dewVal && townState.town) dewVal.textContent = String(townState.town.dew);
  if (dewInline && townState.town) dewInline.textContent = String(townState.town.dew);
  if (lvEl && townState.town) lvEl.textContent = String(townState.town.lv);
  if (expEl && townState.town) expEl.textContent = `${townState.town.exp}/${expForLevel(townState.town.lv)}`;
  if (pauseBtn) pauseBtn.textContent = townState.paused ? "▶ 继续" : "⏸ 暂停";
  if (moodBadge && townState.town) {
    moodBadge.textContent = townState.town.mood >= 80 ? "✨ 好心情 +15% 星露" : "😊 心情良好";
  }

  // 锁定遮罩控制
  const overlay = document.getElementById("town-lock-overlay");
  if (!overlay) return;
  const outOfTime = townState.playTimeSec <= 0;
  const showLock = outOfTime || townState.paused || townState.tabLockedOut;
  overlay.classList.toggle("hidden", !showLock);
  if (!showLock) return;

  const icon = document.getElementById("lock-icon");
  const title = document.getElementById("lock-title");
  const desc = document.getElementById("lock-desc");
  const packsBox = document.getElementById("lock-packs");
  const resumeBtn = document.getElementById("lock-resume-btn");
  const coins = townState.profile ? (townState.profile.coins || 0) : 0;

  if (townState.tabLockedOut) {
    icon.textContent = "🔒";
    title.textContent = "已在另一个标签页打开";
    desc.textContent = "为了避免双倍扣除游玩时间，同一时间只保留一个智币小屋窗口运行。";
    packsBox.innerHTML = "";
    resumeBtn.classList.add("hidden");
  } else if (outOfTime) {
    icon.textContent = "⏳";
    title.textContent = "游玩时间已用完";
    desc.textContent = "花金币兑换时长即可继续陪伴宠物和收获花朵！";
    packsBox.innerHTML = PLAYTIME_PACKS.map(p => `<button type="button" class="qb-btn flex-col py-2.5 px-1.5 ${coins >= p.coins ? "qb-btn-gold" : "qb-btn-sand"}" data-town-act="buy-pack" data-pid="${p.id}" ${coins < p.coins ? "disabled" : ""}>
      <span class="text-xs font-black">+${p.minutes}分</span>
      <span class="text-[11px]">🪙${p.coins}</span>
    </button>`).join("");
    resumeBtn.classList.add("hidden");
  } else {
    icon.textContent = "⏸️";
    title.textContent = "已暂停计时";
    desc.textContent = `当前还剩 ${formatTime(townState.playTimeSec)} 游玩时间，点击继续即可恢复陪伴。`;
    packsBox.innerHTML = "";
    resumeBtn.classList.remove("hidden");
  }
}

function renderRoom() {
  const room = document.getElementById("town-room");
  const sky = document.getElementById("town-sky-icon");
  const petBtn = document.getElementById("town-pet-btn");
  const decorLayer = document.getElementById("town-decor-layer");
  const hr = new Date().getHours();
  const isNight = hr < 6 || hr >= 19;

  if (room) room.classList.toggle("night", isNight);
  if (sky) sky.textContent = isNight ? "🌙" : "☀️";
  if (petBtn && townState.town) petBtn.textContent = townState.town.petEmoji || "🦊";
  if (decorLayer && townState.town) {
    decorLayer.innerHTML = townState.town.placedDecor.map(id => {
      const item = TOWN_DECOR_ITEMS.find(x => x.id === id);
      if (!item) return "";
      return `<div class="decor-slot slot-${esc(id)}" title="${esc(item.name)}">${item.icon}</div>`;
    }).join("");
  }
}

function renderPanel() {
  const body = document.getElementById("town-panel-body");
  if (!body || !townState.town) return;
  const t = townState.town;

  document.querySelectorAll(".town-tab-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.townTab === townState.tab);
  });

  if (townState.tab === "care") {
    body.innerHTML = `<div class="space-y-2.5">
      <div class="grid grid-cols-3 gap-2 text-xs font-bold">
        <div>
          <div class="flex justify-between mb-0.5"><span>🍎 饱食</span><span>${Math.round(t.hunger)}</span></div>
          <div class="prog-track"><div class="prog-fill" style="width:${t.hunger}%;background:#E76F51"></div></div>
        </div>
        <div>
          <div class="flex justify-between mb-0.5"><span>💖 心情</span><span>${Math.round(t.mood)}</span></div>
          <div class="prog-track"><div class="prog-fill" style="width:${t.mood}%;background:#EC4899"></div></div>
        </div>
        <div>
          <div class="flex justify-between mb-0.5"><span>⚡ 活力</span><span>${Math.round(t.energy)}</span></div>
          <div class="prog-track"><div class="prog-fill" style="width:${t.energy}%;background:#2A9D8F"></div></div>
        </div>
      </div>

      <div class="grid grid-cols-3 gap-2">
        <button type="button" class="qb-btn qb-btn-sm qb-btn-gold" data-town-act="pet-head">🖐️ 摸摸头</button>
        <button type="button" class="qb-btn qb-btn-sm qb-btn-terra" data-town-act="feed-pet">🍎 喂零食(-5💧)</button>
        <button type="button" class="qb-btn qb-btn-sm qb-btn-teal" data-town-act="rest-pet">😴 小憩一下</button>
      </div>

      <div class="flex items-center justify-between gap-2 pt-1.5 border-t border-dashed border-[#1E2433]/20">
        <div class="flex items-center gap-1.5 overflow-x-auto qb-scroll-x py-0.5">
          ${AVATARS.slice(0, 8).map(av => `<button type="button" class="w-8 h-8 rounded-lg border-2 border-[#1E2433] shrink-0 text-base ${t.petEmoji === av ? "bg-[#F4B942]" : "bg-[#FFFDF9]"}" data-town-act="switch-pet" data-av="${av}">${av}</button>`).join("")}
        </div>
        <button type="button" class="qb-btn qb-btn-xs qb-btn-sand shrink-0" data-town-act="rename-pet">✏️ ${esc(t.petName)}</button>
      </div>
    </div>`;
  } else if (townState.tab === "garden") {
    const now = Date.now();
    body.innerHTML = `<div class="space-y-2">
      <div class="flex items-center gap-1.5 overflow-x-auto qb-scroll-x pb-1">
        ${TOWN_SEEDS.map(s => `<button type="button" class="qb-btn qb-btn-xs shrink-0 ${townState.selectedSeed === s.id ? "qb-btn-gold" : "qb-btn-sand"}" data-town-act="pick-seed" data-sid="${s.id}">
          ${s.icon} ${esc(s.name)} ${s.cost ? `(-${s.cost}💧)` : "(免费)"}
        </button>`).join("")}
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
        ${t.plots.map((p, idx) => {
          if (!p) {
            const seed = TOWN_SEEDS.find(s => s.id === townState.selectedSeed) || TOWN_SEEDS[0];
            return `<div class="plot-card text-center">
              <div class="text-2xl opacity-60">🟫</div>
              <div class="text-[11px] font-bold text-[#5C6475]">空花圃 #${idx + 1}</div>
              <button type="button" class="qb-btn qb-btn-xs qb-btn-teal w-full" data-town-act="plant" data-idx="${idx}">种 ${seed.icon}</button>
            </div>`;
          }
          const seed = TOWN_SEEDS.find(s => s.id === p.seedId) || TOWN_SEEDS[0];
          const remain = Math.max(0, Math.ceil((p.readyAt - now) / 1000));
          const ready = remain <= 0;
          return `<div class="plot-card text-center ${ready ? "ready" : ""}">
            <div class="text-2xl">${ready ? seed.icon : "🌱"}</div>
            <div class="text-[11px] font-extrabold truncate">${esc(seed.name)}</div>
            ${ready
              ? `<button type="button" class="qb-btn qb-btn-xs qb-btn-gold w-full" data-town-act="harvest" data-idx="${idx}">收获 +${Math.round(seed.dewReward * bonusMultiplier().dewMult)}💧</button>`
              : `<div class="text-[11px] font-bold text-[#5C6475]">${remain}s 后成熟</div>`}
          </div>`;
        }).join("")}
      </div>
    </div>`;
  } else {
    body.innerHTML = `<div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
      ${TOWN_DECOR_ITEMS.map(item => {
        const owned = t.ownedDecor.includes(item.id);
        const placed = t.placedDecor.includes(item.id);
        return `<div class="plot-card">
          <div class="flex items-center gap-2">
            <span class="text-2xl">${item.icon}</span>
            <div class="min-w-0">
              <div class="text-xs font-black truncate">${esc(item.name)}</div>
              <div class="text-[10px] font-bold text-[#2A9D8F]">${esc(item.bonus)}</div>
            </div>
          </div>
          ${owned
            ? `<button type="button" class="qb-btn qb-btn-xs w-full ${placed ? "qb-btn-gold" : "qb-btn-sand"}" data-town-act="toggle-decor" data-did="${item.id}">${placed ? "摆放中（点击收起）" : "摆放到小屋"}</button>`
            : `<button type="button" class="qb-btn qb-btn-xs qb-btn-plum w-full" data-town-act="buy-decor" data-did="${item.id}" ${t.dew < item.cost ? "disabled" : ""}>购买 💧${item.cost}</button>`}
        </div>`;
      }).join("")}
    </div>`;
  }
}

function renderAll() {
  const userName = document.getElementById("town-user-name");
  const userAv = document.getElementById("town-user-avatar");
  if (userName && townState.profile) userName.textContent = townState.profile.nickname || "探险家";
  if (userAv && townState.profile) userAv.textContent = townState.profile.avatar || "🦊";
  updateHud();
  renderRoom();
  renderPanel();
}

function renderNeedLogin() {
  const gate = document.getElementById("town-gate");
  const shell = document.getElementById("town-shell");
  if (shell) shell.classList.add("hidden");
  if (!gate) return;
  gate.classList.remove("hidden");
  gate.innerHTML = `<div class="qb-card p-6 text-center max-w-sm w-full bg-[#FFF6DC]">
    <div class="text-4xl mb-2">🔐</div>
    <h2 class="text-lg font-black m-0 mb-1.5">请先登录 QuestBoard 账号</h2>
    <p class="text-xs font-bold text-[#5C6475] m-0 mb-4">智币小屋会自动继承主站登录状态，每位学生的金币、游玩时间和宠物小屋完全独立，不会混乱。</p>
    <a href="../index.html" class="qb-btn qb-btn-teal w-full no-underline">前往主站登录 →</a>
  </div>`;
}

function startTickLoop() {
  clearInterval(tickTimer);
  townState.lastTickPerf = performance.now();
  townState.lastSavePerf = performance.now();
  let warned30 = false;

  tickTimer = setInterval(() => {
    if (!townState.town) return;
    const nowPerf = performance.now();
    const dt = Math.min(2, (nowPerf - townState.lastTickPerf) / 1000);
    townState.lastTickPerf = nowPerf;

    const canTick = !townState.paused && !townState.tabLockedOut && !document.hidden && townState.playTimeSec > 0;
    if (canTick) {
      townState.playTimeSec = Math.max(0, townState.playTimeSec - dt);
      townState.dirty = true;

      // 非常轻柔的状态消耗（每分钟约 -2）
      townState.town.hunger = Math.max(10, townState.town.hunger - dt * 0.03);
      townState.town.energy = Math.max(10, townState.town.energy - dt * 0.02);

      if (townState.playTimeSec <= 30 && townState.playTimeSec > 0 && !warned30) {
        warned30 = true;
        toast("⏳ 还剩最后 30 秒！记得收获花朵或续时哦。", "gold");
      }
      if (townState.playTimeSec > 30) warned30 = false;

      if (townState.playTimeSec <= 0) {
        saveToCloud(true);
        toast("⏰ 本轮游玩时间已用完！", "bad");
      } else if (nowPerf - townState.lastSavePerf >= 20000) {
        saveToCloud(false);
      }
    }

    updateHud();
    if (townState.tab === "garden") renderPanel();
  }, 500);
}

function bindEvents() {
  document.getElementById("town-pause-btn")?.addEventListener("click", () => {
    if (townState.playTimeSec <= 0) return;
    townState.paused = !townState.paused;
    townState.lastTickPerf = performance.now();
    if (townState.paused) saveToCloud(true);
    updateHud();
  });

  document.getElementById("town-topup-btn")?.addEventListener("click", openTopupModal);
  document.getElementById("lock-resume-btn")?.addEventListener("click", () => {
    townState.paused = false;
    townState.lastTickPerf = performance.now();
    updateHud();
  });
  document.getElementById("town-pet-btn")?.addEventListener("click", doPetHead);

  document.getElementById("back-main-btn")?.addEventListener("click", async e => {
    if (townState.dirty) {
      e.preventDefault();
      await saveToCloud(true);
      location.href = "./games.html";
    }
  });

  document.querySelectorAll(".town-tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      townState.tab = btn.dataset.townTab;
      renderPanel();
    });
  });

  document.addEventListener("click", e => {
    const el = e.target.closest("[data-town-act]");
    if (!el || !townState.town) return;
    const act = el.dataset.townAct;

    if (act === "close-modal" || (act === "close-modal-bg" && e.target === el)) {
      closeModal();
      return;
    }
    if (act === "buy-pack") {
      buyPlaytimePack(el.dataset.pid);
      return;
    }
    if (townState.playTimeSec <= 0 || townState.paused || townState.tabLockedOut) return;

    if (act === "pet-head") doPetHead();
    else if (act === "feed-pet") doFeedPet();
    else if (act === "rest-pet") doRestPet();
    else if (act === "switch-pet") {
      townState.town.petEmoji = el.dataset.av;
      townState.dirty = true;
      bouncePet();
      say("换新造型啦！可爱吗？");
      renderRoom();
      renderPanel();
    } else if (act === "rename-pet") {
      const next = prompt("给你的宠物起个新名字（最多 8 字）", townState.town.petName);
      if (next && next.trim()) {
        townState.town.petName = next.trim().slice(0, 8);
        townState.dirty = true;
        say(`以后我就叫「${townState.town.petName}」啦！`);
        renderPanel();
      }
    } else if (act === "pick-seed") {
      townState.selectedSeed = el.dataset.sid;
      renderPanel();
    } else if (act === "plant") {
      const idx = Number(el.dataset.idx);
      const seed = TOWN_SEEDS.find(s => s.id === townState.selectedSeed) || TOWN_SEEDS[0];
      if (townState.town.dew < seed.cost) {
        toast("星露不足，可以先种免费的太阳雏菊！", "bad");
        return;
      }
      townState.town.dew -= seed.cost;
      townState.town.plots[idx] = { seedId: seed.id, readyAt: Date.now() + seed.growSec * 1000 };
      townState.dirty = true;
      spawnFx("🌱 种下 " + seed.name);
      updateHud();
      renderPanel();
    } else if (act === "harvest") {
      const idx = Number(el.dataset.idx);
      const plot = townState.town.plots[idx];
      if (!plot || Date.now() < plot.readyAt) return;
      const seed = TOWN_SEEDS.find(s => s.id === plot.seedId) || TOWN_SEEDS[0];
      const reward = Math.round(seed.dewReward * bonusMultiplier().dewMult);
      townState.town.dew += reward;
      townState.town.plots[idx] = null;
      gainExp(seed.expReward);
      townState.dirty = true;
      bouncePet();
      spawnFx(`+${reward} 💧`);
      say(`收获了${seed.name}！获得 ${reward} 星露～`);
      updateHud();
      renderPanel();
      saveToCloud(false);
    } else if (act === "buy-decor") {
      const item = TOWN_DECOR_ITEMS.find(x => x.id === el.dataset.did);
      if (!item || townState.town.ownedDecor.includes(item.id)) return;
      if (townState.town.dew < item.cost) {
        toast("星露不足，快去花园收获吧！", "bad");
        return;
      }
      townState.town.dew -= item.cost;
      townState.town.ownedDecor.push(item.id);
      townState.town.placedDecor.push(item.id);
      gainExp(15);
      townState.dirty = true;
      spawnFx(`${item.icon} 已摆好!`);
      say(`好耶！小屋多了「${item.name}」！`);
      toast(`已购买并摆放「${item.name}」`, "ok");
      renderAll();
      saveToCloud(true);
    } else if (act === "toggle-decor") {
      const id = el.dataset.did;
      const arr = townState.town.placedDecor;
      const i = arr.indexOf(id);
      if (i >= 0) arr.splice(i, 1);
      else arr.push(id);
      townState.dirty = true;
      renderRoom();
      renderPanel();
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) saveToCloud(true);
    else townState.lastTickPerf = performance.now();
  });
  window.addEventListener("pagehide", () => saveToCloud(true));

  if (bc) {
    bc.addEventListener("message", ev => {
      if (ev.data && ev.data.type === "claim" && ev.data.tabId !== TAB_ID) {
        townState.tabLockedOut = true;
        saveToCloud(true);
        updateHud();
      }
    });
  }
}

function doPetHead() {
  const now = Date.now();
  if (now < townState.petCooldownUntil) return;
  townState.petCooldownUntil = now + 700;
  townState.town.mood = Math.min(100, townState.town.mood + 6);
  townState.town.dew += 1;
  gainExp(2);
  townState.dirty = true;
  bouncePet();
  spawnFx("💖 +1💧");
  say(["好舒服呀～", "最喜欢和你一起玩！", "刷题辛苦啦，摸摸头！", "蹭蹭你的手心～"][Math.floor(Math.random() * 4)]);
  updateHud();
  if (townState.tab === "care") renderPanel();
}

function doFeedPet() {
  if (townState.town.dew < 5) {
    toast("需要 5 滴星露购买小零食，先去花园收获吧！", "bad");
    return;
  }
  townState.town.dew -= 5;
  townState.town.hunger = Math.min(100, townState.town.hunger + 22);
  townState.town.mood = Math.min(100, townState.town.mood + 8);
  gainExp(6);
  townState.dirty = true;
  bouncePet();
  spawnFx("🍎 +饱食");
  say("啊呜啊呜，小零食真香！");
  updateHud();
  renderPanel();
}

function doRestPet() {
  const boost = hasDecor("pillow") ? 35 : 20;
  townState.town.energy = Math.min(100, townState.town.energy + boost);
  townState.town.mood = Math.min(100, townState.town.mood + 3);
  townState.dirty = true;
  spawnFx(`💤 +${boost}活力`);
  say("伸个懒腰，活力满满啦！");
  updateHud();
  renderPanel();
}

async function initTown() {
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
      townState.uid = fbUser.uid;
      try {
        const snap = await fb.getDoc(fb.doc(db, "users", fbUser.uid));
        const data = snap.exists() ? snap.data() : { nickname: fbUser.displayName || "探险家", avatar: "🦊", coins: 50, playTimeSec: 0 };
        townState.profile = data;
        townState.playTimeSec = Math.max(0, Math.floor(data.playTimeSec || 0));
        townState.town = normalizeTown(data.town, data.avatar);

        document.getElementById("town-gate").classList.add("hidden");
        document.getElementById("town-shell").classList.remove("hidden");

        const params = new URLSearchParams(window.location.search);
        const wantAutoStart = params.get("autostart") === "1";
        townState.paused = !(wantAutoStart && townState.playTimeSec > 0);
        townState.lastTickPerf = performance.now();

        if (bc) bc.postMessage({ type: "claim", tabId: TAB_ID });
        renderAll();
        startTickLoop();
      } catch (err) {
        console.warn("[Town load err]", err);
        toast("读取云端存档失败，请刷新重试", "bad");
      }
    });
  } catch (err) {
    console.warn("[Town Firebase err]", err);
    renderNeedLogin();
  }
}

initTown();
