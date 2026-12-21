/* =====================================================================
 * QuestBoard 智币棋盘 · game/G-js/town.js
 * 正式版「智币小屋 · QuestTown」云端账号与计时控制器
 * 职责：
 * 1) 复用同一个 Firebase Auth 登录态与 Firestore users/{uid}
 * 2) 管理「花金币买游玩时间」倒计时、暂停/继续、多开标签页防白嫖
 * 3) 通过 window.__TOWN_BRIDGE__ 驱动新版 Pou 风格 8 房间养成界面
 * ===================================================================== */

import { firebaseConfig, FB_SDK_BASE } from "../../js/data.js";
import { PLAYTIME_PACKS } from "./game_data.js";

let fb = null;
let auth = null;
let db = null;

const TAB_ID = "town_" + Math.random().toString(36).slice(2) + "_" + Date.now();
const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("questboard_town_lock") : null;

const cloud = {
  uid: null,
  profile: null,
  playTimeSec: 0,
  paused: true,
  tabLockedOut: false,
  lastTickPerf: 0,
  lastSavePerf: 0,
  dirty: false,
  saveTimer: null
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

function renderNeedLogin() {
  const gate = document.getElementById("town-gate");
  if (!gate) return;
  gate.classList.remove("hidden");
  gate.innerHTML = `
    <div class="cloud-gate-card">
      <div style="font-size:46px;margin-bottom:8px">🔒</div>
      <div style="font-size:18px;font-weight:900;margin-bottom:6px">请先登录 QuestBoard 账号</div>
      <div style="font-size:12px;font-weight:700;opacity:0.78;margin-bottom:16px">智币小屋会同步你的专属宠物、服装与星露存档，登录后即可进入。</div>
      <a href="../index.html#/learn" class="cloud-btn gold" style="width:100%;min-height:40px;font-size:13px">返回主站登录 →</a>
    </div>
  `;
}

function updateCloudHud() {
  const timerVal = document.getElementById("town-timer-val");
  const timerPill = document.getElementById("town-timer-pill");
  const coinVal = document.getElementById("town-coin-val");
  const pauseBtn = document.getElementById("town-pause-btn");
  const lockOverlay = document.getElementById("town-lock-overlay");

  if (timerVal) timerVal.textContent = formatTime(cloud.playTimeSec);
  if (timerPill) timerPill.classList.toggle("low", cloud.playTimeSec > 0 && cloud.playTimeSec <= 60);
  if (coinVal) coinVal.textContent = String(Math.max(0, Math.floor((cloud.profile && cloud.profile.coins) || 0)));
  if (pauseBtn) {
    pauseBtn.textContent = cloud.paused ? "▶ 继续" : "⏸ 暂停";
    pauseBtn.disabled = cloud.playTimeSec <= 0 || cloud.tabLockedOut;
  }

  const locked = cloud.tabLockedOut || cloud.playTimeSec <= 0 || cloud.paused;
  window.__TOWN_PAUSED__ = locked;
  if (lockOverlay) {
    lockOverlay.classList.toggle("active", locked);
    const icon = document.getElementById("lock-icon");
    const title = document.getElementById("lock-title");
    const desc = document.getElementById("lock-desc");
    const resumeBtn = document.getElementById("lock-resume-btn");
    const packsEl = document.getElementById("lock-packs");
    const coins = (cloud.profile && cloud.profile.coins) || 0;

    if (cloud.tabLockedOut) {
      if (icon) icon.textContent = "🪟";
      if (title) title.textContent = "已在其他标签页打开";
      if (desc) desc.textContent = "同一时间只能在一个页面陪伴宠物，刷新当前页可重新接管。";
      if (resumeBtn) resumeBtn.style.display = "none";
      if (packsEl) packsEl.innerHTML = "";
    } else if (cloud.playTimeSec <= 0) {
      if (icon) icon.textContent = "⏳";
      if (title) title.textContent = "游玩时间已用完";
      if (desc) desc.textContent = "用做题赚到的金币兑换时长，即可继续陪伴宠物和种花！";
      if (resumeBtn) resumeBtn.style.display = "none";
      if (packsEl) {
        packsEl.innerHTML = PLAYTIME_PACKS.map(p => `
          <button type="button" class="cloud-pack-btn" data-town-act="buy-pack" data-pid="${p.id}" ${coins < p.coins ? "disabled" : ""}>
            <span style="font-size:10px;opacity:0.75">${esc(p.badge)}</span>
            <span style="font-size:13px">+${p.minutes}分</span>
            <span style="font-size:11px">🪙 ${p.coins}</span>
          </button>
        `).join("");
      }
    } else if (cloud.paused) {
      if (icon) icon.textContent = "⏸";
      if (title) title.textContent = "已暂停计时";
      if (desc) desc.textContent = `当前剩余 ${formatTime(cloud.playTimeSec)}，点击「继续游玩」开始陪伴宠物！`;
      if (resumeBtn) resumeBtn.style.display = "inline-flex";
      if (packsEl) packsEl.innerHTML = "";
    }
  }
}

async function saveToCloud(force = false) {
  if (!fb || !db || !cloud.uid) return;
  if (!force && !cloud.dirty) return;
  cloud.dirty = false;
  cloud.lastSavePerf = performance.now();
  const bridgeState = window.__TOWN_BRIDGE__ ? window.__TOWN_BRIDGE__.getState() : null;
  const payload = {
    coins: Math.max(0, Math.floor((cloud.profile && cloud.profile.coins) || 0)),
    playTimeSec: Math.max(0, Math.floor(cloud.playTimeSec)),
    lastActiveAt: fb.serverTimestamp()
  };
  if (bridgeState && typeof bridgeState === "object") {
    payload.town = Object.assign({}, bridgeState, { updatedAt: Date.now() });
  }
  try {
    await fb.setDoc(fb.doc(db, "users", cloud.uid), payload, { merge: true });
  } catch (err) {
    console.warn("[Town save failed]", err && err.code);
    cloud.dirty = true;
  }
}

function scheduleCloudSave() {
  cloud.dirty = true;
  clearTimeout(cloud.saveTimer);
  cloud.saveTimer = setTimeout(() => saveToCloud(false), 1200);
}

window.__TOWN_CLOUD_SAVE__ = () => scheduleCloudSave();

async function buyPlaytimePack(packId) {
  const pack = PLAYTIME_PACKS.find(p => p.id === packId);
  if (!pack || !cloud.profile) return;
  if ((cloud.profile.coins || 0) < pack.coins) {
    toast(`金币不足！需要 ${pack.coins} 金币，先回主站刷题赚币吧。`, "bad");
    return;
  }
  cloud.profile.coins -= pack.coins;
  cloud.playTimeSec += pack.seconds;
  cloud.dirty = true;
  await saveToCloud(true);
  closeModal();
  toast(`✅ 已兑换「${pack.label}」+${pack.minutes} 分钟！`, "ok");
  updateCloudHud();
}

function openTopupModal() {
  const root = document.getElementById("modal-root");
  if (!root) return;
  const coins = (cloud.profile && cloud.profile.coins) || 0;
  root.innerHTML = `
    <div class="cloud-modal-overlay" data-town-act="close-modal-bg">
      <div class="cloud-gate-card" style="background:#FFFDF9;text-align:left;max-width:380px">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
          <h3 style="margin:0;font-size:16px;font-weight:900">⏳ 兑换游玩时间</h3>
          <button type="button" class="cloud-btn" data-town-act="close-modal">关闭</button>
        </div>
        <div style="font-size:12px;font-weight:700;opacity:0.8">
          当前金币：<b>🪙 ${coins}</b> · 剩余时间：<b>${formatTime(cloud.playTimeSec)}</b>
        </div>
        <div class="cloud-packs">
          ${PLAYTIME_PACKS.map(p => `
            <button type="button" class="cloud-pack-btn" data-town-act="buy-pack" data-pid="${p.id}" ${coins < p.coins ? "disabled" : ""}>
              <span style="font-size:10px;opacity:0.75">${esc(p.badge)}</span>
              <span style="font-size:13px">+${p.minutes}分钟</span>
              <span style="font-size:11px">🪙 ${p.coins}</span>
            </button>
          `).join("")}
        </div>
        <a href="../index.html#/learn" class="cloud-btn teal" style="width:100%;min-height:38px;font-size:13px">去主站做题赚金币 →</a>
      </div>
    </div>
  `;
}

function closeModal() {
  const root = document.getElementById("modal-root");
  if (root) root.innerHTML = "";
}

function startTickLoop() {
  if (tickTimer) clearInterval(tickTimer);
  cloud.lastTickPerf = performance.now();
  tickTimer = setInterval(() => {
    const now = performance.now();
    const dtSec = Math.max(0, (now - cloud.lastTickPerf) / 1000);
    cloud.lastTickPerf = now;

    if (!cloud.paused && !cloud.tabLockedOut && cloud.playTimeSec > 0) {
      cloud.playTimeSec = Math.max(0, cloud.playTimeSec - dtSec);
      cloud.dirty = true;
      if (cloud.playTimeSec <= 0) {
        cloud.paused = true;
        saveToCloud(true);
        toast("⏳ 游玩时间已用完，快去赚金币续时吧！", "gold");
      }
      updateCloudHud();
    }

    if (cloud.dirty && now - cloud.lastSavePerf >= 15000) {
      saveToCloud(false);
    }
  }, 1000);
}

function bindEvents() {
  document.getElementById("town-pause-btn")?.addEventListener("click", () => {
    if (cloud.playTimeSec <= 0 || cloud.tabLockedOut) return;
    cloud.paused = !cloud.paused;
    cloud.lastTickPerf = performance.now();
    updateCloudHud();
    if (cloud.paused) saveToCloud(true);
    else if (window.__TOWN_BRIDGE__) window.__TOWN_BRIDGE__.maybeAutoTour();
  });

  document.getElementById("lock-resume-btn")?.addEventListener("click", () => {
    if (cloud.playTimeSec <= 0 || cloud.tabLockedOut) return;
    cloud.paused = false;
    cloud.lastTickPerf = performance.now();
    updateCloudHud();
    if (window.__TOWN_BRIDGE__) window.__TOWN_BRIDGE__.maybeAutoTour();
  });

  document.getElementById("town-topup-btn")?.addEventListener("click", () => openTopupModal());

  document.addEventListener("click", ev => {
    const el = ev.target.closest("[data-town-act]");
    if (!el) return;
    const act = el.dataset.townAct;
    if (act === "close-modal") closeModal();
    else if (act === "close-modal-bg" && ev.target === el) closeModal();
    else if (act === "buy-pack") buyPlaytimePack(el.dataset.pid);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) saveToCloud(true);
    else cloud.lastTickPerf = performance.now();
  });
  window.addEventListener("pagehide", () => saveToCloud(true));

  if (bc) {
    bc.addEventListener("message", ev => {
      if (ev.data && ev.data.type === "claim" && ev.data.tabId !== TAB_ID) {
        cloud.tabLockedOut = true;
        saveToCloud(true);
        updateCloudHud();
      }
    });
  }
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
      cloud.uid = fbUser.uid;
      try {
        const snap = await fb.getDoc(fb.doc(db, "users", fbUser.uid));
        const data = snap.exists()
          ? snap.data()
          : { nickname: fbUser.displayName || "探险家", avatar: "🦊", coins: 50, playTimeSec: 0 };
        cloud.profile = data;
        cloud.playTimeSec = Math.max(0, Math.floor(data.playTimeSec || 0));

        const params = new URLSearchParams(window.location.search);
        const wantAutoStart = params.get("autostart") === "1";
        cloud.paused = !(wantAutoStart && cloud.playTimeSec > 0);
        cloud.lastTickPerf = performance.now();

        document.getElementById("town-gate")?.classList.add("hidden");
        if (bc) bc.postMessage({ type: "claim", tabId: TAB_ID });

        updateCloudHud();
        if (window.__TOWN_BRIDGE__) {
          window.__TOWN_BRIDGE__.hydrateState(data.town, data.avatar);
        }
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
