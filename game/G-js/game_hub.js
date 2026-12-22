/* =====================================================================
 * QuestBoard 智币棋盘 · G-js/game_hub.js
 * 独立游戏大厅逻辑（对齐 index.html 手机端 Dock 切换 + .qb-scroll 结构）：
 * 1) 延续主站 Firebase Auth 登录态与 Firestore users/{uid}
 * 2) 大厅内兑换游玩时间只累加 playTimeSec，绝对不开始倒计时
 * 3) 点击「开始游戏」才带着 ?autostart=1 进入对应游戏页开始计时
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
  busy: false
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
  setTimeout(() => el.remove(), 3000);
}

function switchHubTab(tab) {
  hubState.tab = tab;
  document.getElementById("sec-games")?.classList.toggle("is-active", tab === "games");
  document.getElementById("sec-packs")?.classList.toggle("is-active", tab === "packs");
  document.querySelectorAll("[data-hub-tab]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.hubTab === tab);
  });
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
  document.addEventListener("click", ev => {
    const tabBtn = ev.target.closest("[data-hub-tab]");
    if (tabBtn) {
      switchHubTab(tabBtn.dataset.hubTab);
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
      document.getElementById("sec-packs")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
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
        hubState.playTimeSec = Math.max(0, Math.floor(Number(data.playTimeSec) || 0));

        document.getElementById("hub-gate").classList.add("hidden");
        document.getElementById("hub-shell").classList.remove("hidden");
        switchHubTab(hubState.tab);
        renderHub();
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
