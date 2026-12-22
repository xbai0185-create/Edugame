/* =====================================================================
 * QuestBoard 智币棋盘 · js/views.js
 * 职责：渲染登录注册门户、导航栏、主视图分发以及学生端所有页面
 *       （学习刷题、队列、软木委托板、组卷、游乐厅、排行榜、个人中心）。
 * 提示：以后想改学生端文案、排版或按钮样式，只需打开本文件。
 * ===================================================================== */

import { AVATARS, FRAMES, DIFF_REWARD, QUEST_CYCLE_HOURS } from "./data.js";
import { PLAYTIME_PACKS } from "../game/G-js/game_data.js";
import { fbStatus } from "./firebase.js";
import { mountCoinGame, mountBrickGame } from "./games.js";
import { renderAdmin } from "./admin.js";
import {
  state,
  handleAuthSubmit,
  esc,
  visibleSubjects,
  getSubjById,
  getSubjByQuestion,
  activeQuestions,
  wrongPool,
  claimableQuestCount,
  unitMastery,
  countUnitsCleared,
  stageInfo,
  frameCss,
  ensureValidSelection,
  ensureDailyFresh,
  activeQuestsForBoard,
  questCycleResetAt,
  formatQuestCountdown,
  formatPlayTime,
  isQuestMetricSubjDisabled,
  examPendingIndices,
  syncQuestCountdownTimer,
  clearQuestTimer
} from "./main.js";

/** 渲染云端登录注册门户（视口自适应） */
export function renderAuthGate() {
  document.getElementById("app-shell").classList.add("hidden");
  const gate = document.getElementById("auth-gate");
  gate.classList.remove("hidden");
  const t = state.authTab;
  const cloudLabel = fbStatus === "ready"
    ? "已连接 edugame-1d205"
    : (fbStatus === "loading" ? "正在连接云端…" : "云端连接失败，请刷新重试");
  const msgHtml = state.authMsg
    ? `<div class="mt-2 p-2.5 rounded-xl border-2 border-[#1E2433] text-xs font-bold ${state.authMsg.kind === "ok" ? "bg-[#E5F5F2] text-[#0F574F]" : "bg-[#FDEAEA] text-[#8C1F1F]"}">${esc(state.authMsg.text)}</div>`
    : "";

  gate.innerHTML = `<div class="w-full max-w-4xl max-h-full grid grid-cols-1 md:grid-cols-12 gap-[clamp(10px,1.8vh,20px)] items-stretch overflow-y-auto md:overflow-hidden qb-scroll pr-1 pb-1">
    <section class="md:col-span-5 qb-card p-[clamp(12px,2vh,24px)] bg-[#FFF6DC] flex flex-col justify-between">
      <div>
        <div class="flex items-center gap-2.5">
          <svg class="w-9 h-9 md:w-11 md:h-11 shrink-0" viewBox="0 0 36 36" aria-hidden="true">
            <rect x="2" y="2" width="32" height="32" rx="9" fill="#F4B942" stroke="#1E2433" stroke-width="3" />
            <circle cx="11" cy="11" r="3" fill="#1E2433" />
            <circle cx="25" cy="11" r="3" fill="#1E2433" />
            <circle cx="18" cy="18" r="3" fill="#E76F51" />
            <circle cx="11" cy="25" r="3" fill="#1E2433" />
            <circle cx="25" cy="25" r="3" fill="#1E2433" />
          </svg>
          <div>
            <div class="text-lg md:text-xl font-black tracking-tight">QUESTBOARD</div>
            <div class="text-[11px] font-bold text-[#5C6475]">智币棋盘 · ${esc(cloudLabel)}</div>
          </div>
        </div>
        <h1 class="text-[clamp(18px,3vh,30px)] font-black leading-tight mt-[clamp(8px,1.8vh,20px)] mb-1">做题赚智币，<br />闯关赢街机！</h1>
        <p class="block text-xs sm:text-sm font-bold text-[#5C6475] m-0">每位学生拥有独立账号与云端存档：金币、连击、错题池、每日委托与图鉴完全互不影响。</p>
        <div class="grid grid-cols-2 gap-1.5 sm:gap-2 mt-3 sm:mt-[clamp(10px,1.8vh,20px)] text-xs font-bold">
          <div class="p-2 rounded-xl bg-[#FFFDF9] border-2 border-[#1E2433]">📚 动态多科题库</div>
          <div class="p-2 rounded-xl bg-[#E5F5F2] border-2 border-[#1E2433]">📌 软木委托公告板</div>
          <div class="p-2 rounded-xl bg-[#FDECE7] border-2 border-[#1E2433]">🕹️ 3 款手账街机</div>
          <div class="p-2 rounded-xl bg-[#F0EAFA] border-2 border-[#1E2433]">🏆 实时好友排行</div>
        </div>
      </div>
      <div class="block mt-3 sm:mt-[clamp(8px,1.6vh,20px)] text-xs font-bold text-[#5C6475]">新学生注册即送 <b class="text-[#1E2433]">50 启动金币</b>，先玩一局再开启冒险！</div>
    </section>

    <section class="md:col-span-7 qb-card p-[clamp(12px,2vh,24px)] bg-[#FFFDF9] flex flex-col justify-center min-h-0 max-h-full qb-scroll">
      <div class="grid grid-cols-3 gap-2 mb-[clamp(8px,1.4vh,16px)] shrink-0">
        <button class="qb-btn qb-btn-sm py-1.5 ${t === "login" ? "qb-btn-gold" : "qb-btn-sand"}" data-act="auth-tab" data-tab="login">登录账号</button>
        <button class="qb-btn qb-btn-sm py-1.5 ${t === "register" ? "qb-btn-teal" : "qb-btn-sand"}" data-act="auth-tab" data-tab="register">注册新学生</button>
        <button class="qb-btn qb-btn-sm py-1.5 ${t === "reset" ? "qb-btn-plum" : "qb-btn-sand"}" data-act="auth-tab" data-tab="reset">忘记密码</button>
      </div>

      <form id="auth-form" class="space-y-[clamp(6px,1.1vh,12px)]">
        ${t === "register" ? `
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label class="block text-[11.5px] font-black mb-0.5">学生昵称</label>
              <input class="qb-input py-1.5 text-sm" name="nickname" placeholder="例如：小乐同学" required maxlength="18" />
            </div>
            <div>
              <label class="block text-[11.5px] font-black mb-0.5">邀请码（选填，STUDY2026）</label>
              <input class="qb-input py-1.5 text-sm" name="inviteCode" placeholder="留空或填写邀请码" />
            </div>
          </div>
          <div>
            <label class="block text-[11.5px] font-black mb-0.5">选择头像</label>
            <div class="flex flex-wrap gap-1.5">
              ${AVATARS.slice(0, 8).map(a => `<button type="button" data-act="pick-reg-avatar" data-av="${a}" class="w-8 h-8 rounded-lg border-2 border-[#1E2433] text-base ${state.regAvatar === a ? "bg-[#F4B942]" : "bg-[#FFFDF9]"}">${a}</button>`).join("")}
            </div>
          </div>
        ` : ""}
        <div>
          <label class="block text-[11.5px] font-black mb-0.5">电子邮箱</label>
          <input class="qb-input py-1.5 text-sm" type="email" name="email" placeholder="student@example.com" required autocomplete="email" />
        </div>
        ${t !== "reset" ? `
          <div>
            <label class="block text-[11.5px] font-black mb-0.5">密码（至少 6 位）</label>
            <input class="qb-input py-1.5 text-sm" type="password" name="password" placeholder="••••••" required minlength="6" autocomplete="${t === "login" ? "current-password" : "new-password"}" />
          </div>
        ` : ""}
        <button type="submit" id="auth-submit-btn" class="qb-btn qb-btn-teal w-full py-[clamp(8px,1.3vh,12px)] mt-1">
          ${t === "login" ? "🚀 进入云端智币棋盘" : (t === "register" ? "✨ 创建学生账号（赠 50 币）" : "📧 发送密码重置邮件")}
        </button>
      </form>

      ${msgHtml}

      <div class="flex items-center gap-2 my-[clamp(6px,1.2vh,14px)] text-[11px] font-bold text-[#5C6475]">
        <span class="flex-1 h-[2px] bg-[#F3EAD8]"></span><span>或者</span><span class="flex-1 h-[2px] bg-[#F3EAD8]"></span>
      </div>
      <button class="qb-btn qb-btn-gold w-full py-2 text-xs sm:text-sm" data-act="google-login">🔐 使用 Google 账号一键登录</button>
    </section>
  </div>`;

  const form = document.getElementById("auth-form");
  if (form) form.addEventListener("submit", handleAuthSubmit);
}

/** 同步单个导航容器内的按钮与角标，避免销毁 nav-thumb / dock-thumb */
function syncNavContainer(container, items, selector, buildHtml) {
  if (!container) return;
  const sig = items.map(it => it.id).join("|");
  const buttons = container.querySelectorAll(selector);

  if (container.dataset.navSig !== sig || buttons.length !== items.length) {
    // 保留已有滑块节点，避免重建导致位置跳变
    const thumb = container.querySelector(".nav-thumb, .dock-thumb");
    container.innerHTML = items.map(buildHtml).join("");
    if (thumb) container.prepend(thumb);
    container.dataset.navSig = sig;
    return;
  }

  items.forEach((it, idx) => {
    const btn = buttons[idx];
    const isAct = typeof it.active === "boolean" ? it.active : state.route === it.id;
    btn.classList.toggle("active", isAct);
    let badge = btn.querySelector(".dot-badge");
    if (it.badge) {
      const badgeText = String(it.badge);
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "dot-badge";
        btn.appendChild(badge);
      }
      if (badge.textContent !== badgeText) badge.textContent = badgeText;
    } else if (badge) {
      badge.remove();
    }
  });
}

/** 渲染桌面顶栏导航与移动端底部 Dock */
export function renderNav() {
  const qCnt = claimableQuestCount();
  const isAdmin = state.profile && state.profile.role === "admin";
  const items = [
    { id: "queue", label: "队列" },
    { id: "learn", label: "课程" },
    { id: "quests", label: "委托板", badge: qCnt },
    { id: "exam", label: "组卷" },
    { id: "arcade", label: "游乐厅" },
    { id: "ranking", label: "排行" }
  ];
  if (isAdmin) items.push({ id: "admin", label: "后台" });

  syncNavContainer(
    document.getElementById("desktop-nav"),
    items,
    ".nav-btn",
    it => `<button class="nav-btn ${state.route === it.id ? "active" : ""}" data-act="go" data-route="${it.id}">${it.label}${it.badge ? `<span class="dot-badge">${it.badge}</span>` : ""}</button>`
  );

  // 通过“更多”进入的子页面高亮右侧独立“更多”按钮，不参与滑块拖动
  const moreRoutes = new Set(["queue", "ranking", "profile", "admin"]);
  const dockItems = [
    { id: "learn", ic: "📚", label: "学习", active: state.route === "learn" },
    { id: "quests", ic: "📌", label: "委托板", badge: qCnt, active: state.route === "quests" },
    { id: "exam", ic: "📝", label: "组卷", active: state.route === "exam" },
    { id: "arcade", ic: "🕹️", label: "游乐厅", active: state.route === "arcade" }
  ];

  syncNavContainer(
    document.getElementById("mobile-dock"),
    dockItems,
    ".dock-btn",
    it => `<button class="dock-btn ${it.active ? "active" : ""}" data-act="go" data-route="${it.id}">
      <span class="text-lg leading-none">${it.ic}</span><span class="dock-label">${it.label}</span>
      ${it.badge ? `<span class="dot-badge">${it.badge}</span>` : ""}
    </button>`
  );

  const moreBtn = document.getElementById("mobile-more-btn");
  if (moreBtn) {
    moreBtn.classList.toggle("active", moreRoutes.has(state.route));
  }
}

/** 根据当前路由分发渲染对应主视图，并按需启停计时器与游戏画布 */
export function renderView() {
  const root = document.getElementById("view-root");
  if (!root || !state.profile) return;
  ensureValidSelection();
  if (state.route === "learn") root.innerHTML = renderLearn();
  else if (state.route === "queue") root.innerHTML = renderQueue();
  else if (state.route === "quests") root.innerHTML = renderQuests();
  else if (state.route === "exam") root.innerHTML = renderExam();
  else if (state.route === "arcade") root.innerHTML = renderArcade();
  else if (state.route === "ranking") root.innerHTML = renderRanking();
  else if (state.route === "profile") root.innerHTML = renderProfile();
  else if (state.route === "admin") root.innerHTML = renderAdmin();

  if (state.route === "quests") {
    syncQuestCountdownTimer();
  } else {
    clearQuestTimer();
  }

  if (state.route === "exam") {
    const curChip = document.querySelector("#exam-nav-strip .exam-q-num.current");
    if (curChip && typeof curChip.scrollIntoView === "function") {
      curChip.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }

  if (state.route === "arcade") {
    if (state.activeGame === "coin") mountCoinGame();
    else if (state.activeGame === "brick") mountBrickGame();
  }
}

/** 渲染课程学习页顶部的科目切换条与当前段位徽章 */
export function renderSubjectBar() {
  const vis = visibleSubjects();
  if (!vis.length) return "";
  const sp = state.subjectProgress[state.subject] || { xp: 0 };
  const st = stageInfo(sp.xp || 0);
  return `<div class="shrink-0 flex flex-nowrap items-center gap-2 mb-[clamp(6px,1vh,12px)] pt-1 pr-1.5 pb-1.5 qb-scroll-x">
    ${vis.map(s => {
      const isAct = state.subject === s.id;
      const sty = isAct ? `background:${esc(s.color)};color:#fff;` : "";
      return `<button class="subj-chip ${isAct ? "active" : ""}" style="${sty}" data-act="pick-subj" data-subj="${esc(s.id)}">${esc(s.icon)} ${esc(s.name)}</button>`;
    }).join("")}
    <span class="qb-tag ml-auto shrink-0 whitespace-nowrap">Lv.${st.lv} ${st.title} · ${sp.xp || 0} XP</span>
  </div>`;
}

/** 为特定演示题目生成内置矢量配图 */
export function buildQuestionSvg(q) {
  if (!q) return "";
  if (q.id === "math_u1_001") {
    const top = [0, 1, 2, 3, 4, 5].map(i => `<rect x="${i * 34}" y="0" width="32" height="20" rx="4" fill="${i < 3 ? "#2A9D8F" : "#FFFDF9"}" stroke="#1E2433" stroke-width="2" />`).join("");
    const bot = [0, 1, 2, 3, 4, 5].map(i => `<rect x="${i * 34}" y="0" width="32" height="20" rx="4" fill="${i < 2 ? "#F4B942" : "#FFFDF9"}" stroke="#1E2433" stroke-width="2" />`).join("");
    return `<div class="learn-svg-box my-[clamp(4px,1vh,10px)] p-[clamp(6px,1vh,12px)] bg-[#F3EAD8] border-2 border-dashed border-[#1E2433]/35 rounded-xl flex justify-center">
      <svg width="300" height="68" viewBox="0 0 300 68">
        <text x="4" y="18" font-size="12" font-weight="700" fill="#1E2433">1/2 = 3/6</text>
        <g transform="translate(80,4)">${top}</g>
        <text x="4" y="54" font-size="12" font-weight="700" fill="#1E2433">1/3 = 2/6</text>
        <g transform="translate(80,40)">${bot}</g>
      </svg>
    </div>`;
  }
  if (q.id === "math_u2_001") {
    return `<div class="learn-svg-box my-[clamp(4px,1vh,10px)] p-[clamp(6px,1vh,12px)] bg-[#F3EAD8] border-2 border-dashed border-[#1E2433]/35 rounded-xl flex justify-center">
      <svg width="210" height="82" viewBox="0 0 210 82">
        <rect x="40" y="16" width="116" height="52" rx="6" fill="#E5F5F2" stroke="#1E2433" stroke-width="2.5" />
        <text x="98" y="12" text-anchor="middle" font-size="12" font-weight="800" fill="#1E2433">长 8 cm</text>
        <text x="164" y="46" font-size="12" font-weight="800" fill="#1E2433">宽 5 cm</text>
      </svg>
    </div>`;
  }
  return "";
}

/** 渲染课程学习刷题页 */
export function renderLearn() {
  const vis = visibleSubjects();
  if (!vis.length) {
    return `<div class="view-fit justify-center"><div class="qb-card p-8 text-center max-w-xl mx-auto">
      <div class="text-4xl mb-2">📭</div>
      <h2 class="text-xl font-black m-0 mb-2">暂无启用的学习科目</h2>
      <p class="text-xs sm:text-sm font-bold text-[#5C6475] m-0 mb-4">老师可能正在维护或重新配置课程科目。请稍后再来${state.profile.role === "admin" ? "，或前往管理后台启用科目" : ""}。</p>
      ${state.profile.role === "admin" ? `<button class="qb-btn qb-btn-teal" data-act="go" data-route="admin">前往科目与单元管理</button>` : ""}
    </div></div>`;
  }

  const subj = getSubjById(state.subject) || vis[0];
  const allSubjActiveQs = activeQuestions().filter(x => {
    const s = getSubjByQuestion(x);
    return s && s.id === subj.id;
  });

  const unitList = subj.units.length === 0
    ? `<div class="p-3 rounded-xl border-2 border-dashed border-[#1E2433]/30 text-xs font-bold text-[#5C6475] text-center">该科目暂未配置单元</div>`
    : subj.units.map((u, ui) => {
        const m = unitMastery(subj.id, u);
        const qs = allSubjActiveQs.filter(x => x.unit === u);
        return `<div class="unit-box ${state.unitFilter === u ? "active" : ""}">
          <button class="w-full text-left p-2.5 bg-transparent border-0" data-act="pick-unit" data-unit="${esc(u)}">
            <div class="flex justify-between font-extrabold text-[13px] mb-1"><span>单元 ${ui + 1}：${esc(u)}</span><span>${m.pct}%</span></div>
            <div class="prog-track"><div class="prog-fill" style="width:${m.pct}%"></div></div>
          </button>
          <div class="border-t border-dashed border-[#1E2433]/25 px-2.5 py-1.5 space-y-1">
            ${qs.length === 0 ? `<div class="text-[11px] font-bold text-[#5C6475] py-1">本单元暂无上架题目</div>`
              : qs.map((item, idx) => {
                  const ist = state.questionStats[item.id];
                  const badge = !ist
                    ? `<span class="text-[#B45309]">+${(DIFF_REWARD[item.difficulty] || DIFF_REWARD[1]).coins}</span>`
                    : (ist.lastCorrect === false ? `<span class="text-[#D64545]">悬赏×2</span>` : `<span class="text-[#2A9D8F]">✓</span>`);
                  return `<div class="subtask ${state.curQ && state.curQ.id === item.id ? "cur" : ""}" data-act="jump-q" data-qid="${esc(item.id)}">
                    <span>${ui + 1}.${idx + 1} 难度${"★".repeat(item.difficulty || 1)}</span>${badge}
                  </div>`;
                }).join("")}
          </div>
        </div>`;
      }).join("");

  const q = state.curQ && getSubjByQuestion(state.curQ) && getSubjByQuestion(state.curQ).id === subj.id && state.curQ.isActive !== false ? state.curQ : null;
  let questionCard = "";
  if (!q) {
    const msg = subj.units.length === 0
      ? "该科目尚未配置学习单元，请联系老师添加单元和题目。"
      : (state.unitFilter !== "ALL" && allSubjActiveQs.length > 0
        ? "当前单元「" + state.unitFilter + "」暂无上架题目，你可以切换其他单元或混刷全部单元。"
        : "「" + subj.name + "」科目目前还没有上架题目，先去其他科目冒险吧！");
    questionCard = `<article class="qb-card learn-q-card items-center justify-center text-center">
      <div class="text-4xl mb-2">🧩</div>
      <h3 class="text-lg font-black m-0 mb-2">${esc(subj.icon)} ${esc(subj.name)} · 暂无可刷题目</h3>
      <p class="text-xs sm:text-sm font-bold text-[#5C6475] m-0 mb-4 max-w-md">${esc(msg)}</p>
      <div class="flex flex-wrap justify-center gap-2">
        ${state.unitFilter !== "ALL" && allSubjActiveQs.length > 0 ? `<button class="qb-btn qb-btn-sm qb-btn-gold" data-act="pick-unit" data-unit="ALL">查看全部单元</button>` : ""}
        ${state.profile.role === "admin" ? `<button class="qb-btn qb-btn-sm qb-btn-teal" data-act="go" data-route="admin">去后台录题</button>` : ""}
      </div>
    </article>`;
  } else {
    const st = state.questionStats[q.id];
    const isRevenge = Boolean(st && st.lastCorrect === false);
    const base = DIFF_REWARD[q.difficulty || 1] || DIFF_REWARD[1];
    const mult = state.profile.streak >= 5 ? 2 : (state.profile.streak >= 3 ? 1.5 : 1);
    const roundIdx = Math.min(10, state.sessionHistory.length + 1);
    const optsHtml = q.options.map((opt, idx) => {
      let cls = "";
      if (state.answered) {
        if (idx === q.answerIndex) cls = "correct";
        else if (idx === state.selectedIdx) cls = "wrong";
      } else if (idx === state.selectedIdx) {
        cls = "selected";
      }
      return `<button class="opt-btn ${cls}" data-act="select-opt" data-idx="${idx}" ${state.answered ? "disabled" : ""}>
        <span class="opt-key">${["A", "B", "C", "D", "E", "F"][idx] || (idx + 1)}</span><span>${esc(opt)}</span>
      </button>`;
    }).join("");
    const segHtml = Array.from({ length: 10 }, (_, i) => {
      const r = state.sessionHistory[i];
      if (r === true) return `<div class="seg done-ok"></div>`;
      if (r === false) return `<div class="seg done-bad"></div>`;
      if (i === state.sessionHistory.length) return `<div class="seg cur"></div>`;
      return `<div class="seg"></div>`;
    }).join("");

    questionCard = `<div class="shrink-0 flex flex-wrap items-center justify-between gap-2 mb-[clamp(6px,1vh,10px)]">
      <div class="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-extrabold text-[#5C6475]">
        ${state.chaptersCollapsed ? `<button class="qb-btn qb-btn-xs qb-btn-sand" data-act="toggle-collapse">展开目录</button>` : ""}
        <span>${esc(subj.icon)} ${esc(subj.name)} // ${esc(q.unit)} // 第 ${roundIdx}/10 题</span>
        ${isRevenge ? `<span class="qb-pill pill-danger text-[11px] py-0.5">⚔ 错题复仇 双倍金币</span>` : ""}
      </div>
      <button class="qb-btn qb-btn-sm qb-btn-gold" data-act="go" data-route="arcade">🕹️ 切换至游乐厅</button>
    </div>

    <article class="qb-card learn-q-card qb-scroll">
      <div>
        <div class="flex flex-wrap items-center justify-between gap-1.5 mb-[clamp(6px,1vh,12px)]">
          <div class="flex flex-wrap gap-1.5">
            <span class="qb-tag">${esc(subj.name)} · ${esc(q.unit)}</span>
            <span class="qb-tag">难度 ${"★".repeat(q.difficulty || 1)}</span>
            ${mult > 1 ? `<span class="qb-pill pill-terra text-[11px] py-0.5">🔥 连击 ${mult}×</span>` : ""}
          </div>
        </div>

        <div class="learn-q-stem font-black mb-[clamp(4px,0.9vh,8px)]">${esc(q.question)}</div>
        ${buildQuestionSvg(q)}
        <div class="options-grid">${optsHtml}</div>

        ${state.hintShown ? `<div class="mt-[clamp(6px,1vh,10px)] p-[clamp(7px,1.1vh,12px)] rounded-xl border-2 border-[#1E2433] bg-[#FFF6DC] text-xs sm:text-sm font-bold">💡 锦囊提示：${esc(q.explanation ? q.explanation.slice(0, 18) + "……" : "仔细回想本单元核心定义，排除明显错误项。")}</div>` : ""}
        ${state.answered && state.lastFeedback ? `<div class="mt-[clamp(6px,1vh,10px)] p-[clamp(8px,1.2vh,13px)] rounded-xl border-2 border-[#1E2433] text-xs sm:text-sm font-bold ${state.lastFeedback.ok ? "bg-[#E5F5F2] text-[#0F574F]" : "bg-[#FDEAEA] text-[#8C1F1F]"}">
          <div>${state.lastFeedback.ok ? "✅ 答对了！+" + state.lastFeedback.gainedCoins + " 金币 · +" + state.lastFeedback.gainedXP + " XP " + state.lastFeedback.tags.join(" ") : "❌ 回答有误（不扣金币，已进入错题悬赏池）"}</div>
          <div class="mt-0.5 font-semibold text-[#1E2433]">解析：${esc(q.explanation || "暂无详细解析")}</div>
        </div>` : ""}
      </div>

      <div class="shrink-0">
        <div class="flex flex-wrap items-center justify-between gap-2 mt-[clamp(6px,1.1vh,14px)]">
          <button class="qb-btn qb-btn-sm qb-btn-sand" data-act="buy-hint" ${state.answered || state.hintShown ? "disabled" : ""}>💡 锦囊 (-5 金币)</button>
          ${state.answered
            ? `<button id="next-q-btn" class="qb-btn qb-btn-sm qb-btn-teal" data-act="next-q" ${state.cooldownLeft > 0 ? "disabled" : ""}>${state.cooldownLeft > 0 ? "📖 阅读解析 (" + state.cooldownLeft + "s)" : "下一题 →"}</button>`
            : `<button class="qb-btn qb-btn-sm qb-btn-teal" data-act="submit-ans" ${state.selectedIdx === null ? "disabled" : ""}>提交答案<span class="hide-sm"> (Enter)</span></button>`}
        </div>
        <div class="seg-bar">${segHtml}</div>
        <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-bold text-[#5C6475] mt-1.5">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span class="text-[#B45309]">本轮预计 +${Math.round(base.coins * mult * (isRevenge ? 2 : 1))} 币 · +${base.xp} XP</span>
            <span class="hide-sm">快捷键：数字 1-4 选项，Enter 提交 / 下一题</span>
          </div>
          <span>错题悬赏池：${wrongPool().length} 题</span>
        </div>
      </div>
    </article>`;
  }

  return `<div class="view-fit">
    ${renderSubjectBar()}
    <button class="qb-btn mobile-chapter-btn" data-act="toggle-mobile-ch">
      <span>📂 章节：${state.unitFilter === "ALL" ? "全部单元" : esc(state.unitFilter)}</span>
      <span>${state.mobileChaptersOpen ? "收起 ▲" : "切换 ▾"}</span>
    </button>
    <div class="learn-grid ${state.chaptersCollapsed ? "collapsed" : ""}">
      ${state.chaptersCollapsed ? "" : `<aside class="qb-card chapters-panel ${state.mobileChaptersOpen ? "open-mobile" : ""}">
        <div class="shrink-0">
          <div class="flex items-center justify-between mb-2 text-xs font-black text-[#5C6475]">
            <span>CHAPTERS · ${esc(subj.name)} (${subj.units.length})</span>
          </div>
          <button class="qb-btn qb-btn-sm w-full mb-2 ${state.unitFilter === "ALL" ? "qb-btn-gold" : "qb-btn-sand"}" data-act="pick-unit" data-unit="ALL">✨ 智能混刷全部单元</button>
        </div>
        <div class="flex-1 min-h-0 qb-scroll pr-1">${unitList}</div>
        <div class="shrink-0 pt-2 mt-2 border-t-2 border-dashed border-[#1E2433]/20">
          <button class="qb-btn qb-btn-sm qb-btn-sand w-full" data-act="toggle-collapse">收起目录</button>
        </div>
      </aside>`}
      <section class="learn-stage">${questionCard}</section>
    </div>
  </div>`;
}

/** 渲染学习队列概览页 */
export function renderQueue() {
  const vis = visibleSubjects();
  const curSubj = getSubjById(state.subject) || vis[0] || null;
  const curSp = curSubj ? (state.subjectProgress[curSubj.id] || { xp: 0 }) : { xp: 0 };
  const st = stageInfo(curSp.xp || 0);
  const wCnt = wrongPool().length;
  const qCnt = claimableQuestCount();
  const totalXP = Object.values(state.subjectProgress).reduce((a, b) => a + (b.xp || 0), 0);

  return `<div class="view-fit">
    <div class="view-head flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="text-[clamp(18px,2.5vh,24px)] font-black m-0">📋 ${esc(state.profile.nickname)} 的学习队列</h2>
        <div class="text-xs sm:text-sm font-bold text-[#5C6475]">按顺序完成小步任务，智币与 XP 实时入账。</div>
      </div>
      <span class="qb-pill pill-plum">累计 ${totalXP} XP</span>
    </div>
    <div class="flex-1 min-h-0 overflow-y-auto md:overflow-hidden qb-scroll pr-1.5 pb-1.5">
      <div class="grid grid-cols-1 md:grid-cols-4 md:grid-rows-[minmax(0,1.08fr)_minmax(0,1fr)] gap-[clamp(10px,1.5vh,16px)] md:h-full">
        <div class="qb-card md:col-span-2 p-[clamp(14px,2vh,22px)] bg-[#FFF6DC] flex flex-col justify-between gap-2.5">
          ${curSubj ? `
            <div>
              <span class="qb-tag">下一步推荐</span>
              <h3 class="text-[clamp(16px,2.2vh,21px)] font-black mt-1.5 mb-1">${esc(curSubj.icon)} 继续探索 ${esc(curSubj.name)}（Lv.${st.lv} ${st.title}）</h3>
              <div class="text-xs font-bold text-[#5C6475]">距下一阶段还差 ${Math.max(0, st.nextXP - (curSp.xp || 0))} XP（${st.pct}%）</div>
            </div>
            <div class="prog-track h-3"><div class="prog-fill" style="width:${st.pct}%;background:${esc(curSubj.color)}"></div></div>
          ` : `
            <div>
              <span class="qb-tag">等待课程开放</span>
              <h3 class="text-xl font-black mt-1.5 mb-1">暂无启用的学习科目</h3>
              <div class="text-xs font-bold text-[#5C6475]">请联系管理员在后台启用或新建科目。</div>
            </div>
          `}
          <div class="flex flex-wrap gap-2">
            <button class="qb-btn qb-btn-sm qb-btn-teal" data-act="go" data-route="learn">🚀 开始刷题</button>
            <button class="qb-btn qb-btn-sm qb-btn-plum" data-act="go" data-route="exam">📝 自定义考卷 (+20%)</button>
          </div>
        </div>

        <div class="qb-card p-[clamp(14px,2vh,22px)] bg-[#FDEAEA] flex flex-col justify-between gap-2">
          <div class="font-extrabold text-sm">⚔ 错题复仇池</div>
          <div class="text-[clamp(24px,3.8vh,34px)] font-black leading-none">${wCnt} <span class="text-sm text-[#5C6475]">题</span></div>
          <div class="text-xs font-bold text-[#5C6475]">答对即享双倍金币悬赏！</div>
          <button class="qb-btn qb-btn-sm qb-btn-terra" data-act="start-revenge" ${wCnt === 0 ? "disabled" : ""}>立即复仇</button>
        </div>

        <div class="qb-card p-[clamp(14px,2vh,22px)] bg-[#E5F5F2] flex flex-col justify-between gap-2">
          <div class="font-extrabold text-sm">📌 委托公告板</div>
          <div class="text-[clamp(24px,3.8vh,34px)] font-black leading-none">${qCnt} <span class="text-sm text-[#5C6475]">可领</span></div>
          <div class="text-xs font-bold text-[#5C6475]">盖章领每日大额智币奖励！</div>
          <button class="qb-btn qb-btn-sm qb-btn-teal" data-act="go" data-route="quests">去领奖</button>
        </div>

        <div class="qb-card md:col-span-2 p-[clamp(14px,2vh,20px)] flex flex-col min-h-0 overflow-hidden">
          <div class="shrink-0 font-black text-base mb-2">📚 各科探险进度（${vis.length} 科）</div>
          ${vis.length === 0
            ? `<div class="text-xs font-bold text-[#5C6475]">暂无启用科目。</div>`
            : `<div class="flex-1 min-h-0 qb-scroll pr-1 grid grid-cols-1 sm:grid-cols-2 gap-2 content-start">
                ${vis.map(s => {
                  const sp = state.subjectProgress[s.id] || { xp: 0, unitsCleared: 0 };
                  const si = stageInfo(sp.xp || 0);
                  const cleared = countUnitsCleared(s.id);
                  return `<button class="unit-box p-2.5 text-left m-0" data-act="jump-subj" data-subj="${esc(s.id)}">
                    <div class="flex justify-between font-extrabold text-sm"><span>${esc(s.icon)} ${esc(s.name)}</span><span>Lv.${si.lv}</span></div>
                    <div class="text-[11px] font-bold text-[#5C6475] my-1">已通 ${cleared}/${s.units.length} 单元 · ${sp.xp || 0} XP</div>
                    <div class="prog-track"><div class="prog-fill" style="width:${si.pct}%;background:${esc(s.color)}"></div></div>
                  </button>`;
                }).join("")}
              </div>`}
        </div>

        <div class="qb-card md:col-span-2 p-[clamp(14px,2vh,20px)] bg-[#F0EAFA] flex flex-col justify-between gap-2.5">
          <div>
            <div class="font-black text-base mb-1">🕹️ 街机集市快捷入口</div>
            <div class="text-xs font-bold text-[#5C6475]">当前钱包 ${state.profile.coins} 金币，每局小游戏仅需 10 金币。</div>
          </div>
          <div class="flex flex-wrap gap-2">
            <button class="qb-btn qb-btn-sm qb-btn-teal" data-act="enter-games">🎮 游戏大厅</button>
            <button class="qb-btn qb-btn-sm qb-btn-gold" data-act="play-shortcut" data-game="coin">🪙 金币雨</button>
            <button class="qb-btn qb-btn-sm qb-btn-gold" data-act="play-shortcut" data-game="g2048">🍬 2048</button>
            <button class="qb-btn qb-btn-sm qb-btn-gold" data-act="play-shortcut" data-game="brick">🧱 打砖块</button>
            <button class="qb-btn qb-btn-sm qb-btn-sand" data-act="go" data-route="ranking">🏆 排行榜</button>
          </div>
        </div>
      </div>
    </div>
  </div>`;
}

/** 渲染软木委托公告板页（6 小时循环倒计时） */
export function renderQuests() {
  ensureDailyFresh();
  const dq = state.profile.dailyQuests;
  const boardQuests = activeQuestsForBoard();
  const vanishingSet = new Set(state.vanishingQuestIds || []);
  const visibleNotes = boardQuests.filter(t => !dq.claimed[t.id] || vanishingSet.has(t.id));
  const completedCount = boardQuests.filter(t => Boolean(dq.claimed[t.id])).length;
  const remainMs = Math.max(0, questCycleResetAt(dq.cycle) - Date.now());

  return `<div class="view-fit">
    <div class="view-head flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="text-[clamp(18px,2.5vh,24px)] font-black m-0">📌 委托板（每 ${QUEST_CYCLE_HOURS} 小时刷新 · 可重复）</h2>
        <div class="text-xs sm:text-sm font-bold text-[#5C6475]">完成并领取奖励后委托会自动撕下消失，本轮进度 ${completedCount}/${boardQuests.length}</div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <span class="qb-pill pill-gold text-xs sm:text-sm">⏳ 距下轮刷新 <b id="quest-countdown-text">${formatQuestCountdown(remainMs)}</b></span>
      </div>
    </div>
    <section class="corkboard qb-scroll mr-1 mb-1">
      ${visibleNotes.length === 0
        ? `<div class="my-auto mx-auto max-w-md qb-card p-6 sm:p-8 text-center bg-[#FFFDF9]">
            <div class="text-4xl mb-2">🎉</div>
            <h3 class="text-lg sm:text-xl font-black m-0 mb-1.5">${boardQuests.length === 0 ? "暂无启用的委托任务" : "本轮委托已全部清空！"}</h3>
            <div class="text-xs sm:text-sm font-bold text-[#5C6475] mb-3">${boardQuests.length === 0 ? "管理员可在后台自定义并启用委托任务。" : "所有任务都是可重复的，下个 " + QUEST_CYCLE_HOURS + " 小时周期会自动重新贴满委托板！"}</div>
            <button class="qb-btn qb-btn-sm qb-btn-teal" data-act="go" data-route="learn">继续刷题攒智币 →</button>
          </div>`
        : `<div class="my-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[clamp(10px,1.8vh,16px)] pt-2 pb-1">
            ${visibleNotes.map(t => {
              const cur = Math.min(t.target, dq.metrics[t.metric] || 0);
              const pct = Math.round((cur / t.target) * 100);
              const done = cur >= t.target;
              const vanishing = vanishingSet.has(t.id);
              const subjDisabled = isQuestMetricSubjDisabled(t.metric) && !done;
              return `<div class="quest-note ${vanishing ? "vanishing" : ""}" data-quest-card="${esc(t.id)}">
                ${vanishing ? `<div class="stamp stamp-anim">已领取 ✓</div>` : ""}
                <div>
                  <span class="qb-tag">${esc(t.badge)}</span>
                  <h3 class="text-[clamp(15px,2vh,18px)] font-black mt-1.5 mb-1">${esc(t.title)}</h3>
                  <div class="text-xs font-bold text-[#5C6475]">${esc(t.desc)}${subjDisabled ? "（对应科目当前已停用）" : ""}</div>
                </div>
                <div>
                  <div class="flex justify-between text-xs font-extrabold mb-1">
                    <span>进度 ${cur}/${t.target}</span><span class="text-[#B45309]">+${t.reward} 币</span>
                  </div>
                  <div class="prog-track h-2.5"><div class="prog-fill" style="width:${pct}%;background:${done ? "var(--teal)" : "var(--gold)"}"></div></div>
                </div>
                <button class="qb-btn qb-btn-sm ${vanishing ? "qb-btn-sand" : (done ? "qb-btn-teal" : "qb-btn-sand")}" data-act="claim-quest" data-qid="${esc(t.id)}" ${(!done || vanishing) ? "disabled" : ""}>
                  ${vanishing ? "✨ 已领取" : (done ? "🎉 领取 +" + t.reward + " 金币" : (subjDisabled ? "科目暂未开启" : "进行中…"))}
                </button>
              </div>`;
            }).join("")}
          </div>`}
    </section>
  </div>`;
}

/** 渲染自定义组卷配置页、单题作答模式与交卷结算页 */
export function renderExam() {
  const ex = state.examActive;
  if (ex && !ex.submitted) {
    if (typeof ex.curIdx !== "number" || ex.curIdx < 0 || ex.curIdx >= ex.questions.length) ex.curIdx = 0;
    if (!ex.skipped) ex.skipped = {};
    const exSubj = getSubjById(ex.subject);
    const total = ex.questions.length;
    const qi = ex.curIdx;
    const q = ex.questions[qi];
    const answeredCount = Object.keys(ex.answers).length;
    const { skipped, unanswered } = examPendingIndices(ex);
    const isCurAnswered = ex.answers[q.id] !== undefined;
    const isCurSkipped = !isCurAnswered && Boolean(ex.skipped[q.id]);
    const otherPendingCount = unanswered.filter(i => i !== qi).length;
    const navChips = ex.questions.map((item, idx) => {
      const ans = ex.answers[item.id] !== undefined;
      const skp = !ans && Boolean(ex.skipped[item.id]);
      const cls = ["exam-q-num", ans ? "answered" : "", skp ? "skipped" : "", idx === qi ? "current" : ""].filter(Boolean).join(" ");
      const tip = ans ? "已作答" : (skp ? "已跳过（点击回头作答）" : "未作答");
      return `<button type="button" class="${cls}" data-act="exam-goto" data-idx="${idx}" title="第 ${idx + 1} 题 · ${tip}">
        ${idx + 1}${skp ? `<span class="exam-skip-dot" aria-hidden="true"></span>` : ""}
      </button>`;
    }).join("");

    return `<div class="view-fit max-w-3xl w-full mx-auto">
      <div class="shrink-0 flex flex-wrap items-center justify-between gap-2 mb-2">
        <div class="text-sm font-black">📝 综合考卷 · ${esc(exSubj ? exSubj.name : ex.subjectName)}（${esc(ex.units.join(" + "))}）</div>
        <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="exam-cancel">放弃返回</button>
      </div>

      <div class="shrink-0 qb-card px-3 py-2.5 mb-2 mr-1">
        <div class="flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-bold mb-1.5">
          <div class="flex flex-wrap items-center gap-2">
            <span class="qb-pill pill-teal text-[11px] py-0.5">已答 ${answeredCount}/${total}</span>
            ${skipped.length ? `<span class="qb-pill pill-terra text-[11px] py-0.5">已跳过 ${skipped.length}</span>` : ""}
            <span class="text-[#5C6475]">未答 ${unanswered.length}</span>
          </div>
          <div class="flex items-center gap-2.5 text-[11px] text-[#5C6475]">
            <span class="inline-flex items-center gap-1"><i class="w-2.5 h-2.5 rounded-sm bg-[#E5F5F2] border border-[#2A9D8F] inline-block"></i>已答</span>
            <span class="inline-flex items-center gap-1"><i class="w-2.5 h-2.5 rounded-sm bg-[#FDECE7] border border-dashed border-[#E76F51] inline-block"></i>跳过</span>
            <span class="inline-flex items-center gap-1"><i class="w-2.5 h-2.5 rounded-sm bg-[#FFFDF9] border border-[#1E2433] inline-block"></i>未答</span>
          </div>
        </div>
        <div class="exam-nav-strip" id="exam-nav-strip">${navChips}</div>
      </div>

      <article class="qb-card learn-q-card qb-scroll mr-1 mb-2">
        <div>
          <div class="flex flex-wrap items-center justify-between gap-1.5 mb-[clamp(6px,1vh,12px)]">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="qb-tag">第 ${qi + 1} / ${total} 题</span>
              <span class="qb-tag">${esc(q.unit)}</span>
              <span class="qb-tag">难度 ${"★".repeat(q.difficulty || 1)}</span>
            </div>
            ${isCurAnswered
              ? `<span class="qb-pill pill-teal text-[11px] py-0.5">已作答（可随时修改）</span>`
              : (isCurSkipped ? `<span class="qb-pill pill-terra text-[11px] py-0.5">⏭ 已跳过 · 待回头作答</span>` : `<span class="qb-pill pill-sand text-[11px] py-0.5">未作答</span>`)}
          </div>

          <div class="learn-q-stem font-black mb-[clamp(6px,1vh,10px)]">${esc(q.question)}</div>
          ${buildQuestionSvg(q)}
          <div class="options-grid">
            ${q.options.map((op, oi) => `<button class="opt-btn ${ex.answers[q.id] === oi ? "selected" : ""}" data-act="exam-pick" data-qid="${esc(q.id)}" data-oi="${oi}">
              <span class="opt-key">${["A", "B", "C", "D", "E", "F"][oi] || (oi + 1)}</span><span>${esc(op)}</span>
            </button>`).join("")}
          </div>
        </div>

        <div class="shrink-0 pt-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap gap-2">
              <button class="qb-btn qb-btn-sm qb-btn-sand" data-act="exam-prev" ${qi === 0 ? "disabled" : ""}>← 上一题</button>
              ${!isCurAnswered
                ? `<button class="qb-btn qb-btn-sm qb-btn-terra" data-act="exam-skip">⏭ 先跳过此题</button>`
                : (otherPendingCount > 0 ? `<button class="qb-btn qb-btn-sm qb-btn-gold" data-act="exam-next-pending">↩ 跳到${skipped.length ? "跳过" : "未答"}题 (${otherPendingCount})</button>` : "")}
            </div>
            <div class="flex flex-wrap gap-2">
              ${qi < total - 1
                ? `<button class="qb-btn qb-btn-sm qb-btn-teal" data-act="exam-next">下一题 →</button>`
                : (otherPendingCount > 0
                  ? `<button class="qb-btn qb-btn-sm qb-btn-gold" data-act="exam-next-pending">↩ 回头补答 (${otherPendingCount})</button>`
                  : "")}
            </div>
          </div>
          <div class="text-[11px] font-bold text-[#5C6475] mt-2 flex flex-wrap justify-between gap-1">
            <span class="hide-sm">快捷键：数字 1-4 选择选项，← → 切换题目，Enter 下一题 / 跳过</span>
            <span>点击上方题号可随时回头修改或补答</span>
          </div>
        </div>
      </article>

      <button class="shrink-0 qb-btn qb-btn-plum w-full py-2.5 sm:py-3 text-sm sm:text-base mr-1" data-act="exam-submit">✅ 交卷结算（${answeredCount}/${total} 已作答${skipped.length ? ` · ${skipped.length} 题已跳过` : ""}）</button>
    </div>`;
  }

  if (ex && ex.submitted) {
    const r = ex.result;
    return `<div class="view-fit max-w-3xl w-full mx-auto">
      <div class="shrink-0 qb-card p-4 sm:p-5 bg-[#FFF6DC] mb-2.5 mr-1">
        <h2 class="text-[clamp(18px,2.4vh,24px)] font-black m-0 mb-1.5">🎉 交卷结算：${r.accuracy}% 正确率（${r.correct}/${r.total}）</h2>
        <div class="text-xs sm:text-sm font-bold mb-2">获得 <b>+${r.coins} 金币</b>（含宝箱加成 ${r.chest}） · <b>+${r.xp} XP</b></div>
        <div class="flex flex-wrap gap-1.5 mb-2.5">
          ${Object.entries(r.unitStats).map(([u, s]) => `<span class="qb-pill pill-teal text-xs">${esc(u)}：${s.ok}/${s.tot} (${Math.round((s.ok / s.tot) * 100)}%)</span>`).join("")}
        </div>
        <button class="qb-btn qb-btn-sm qb-btn-teal" data-act="exam-cancel">再组一套考卷</button>
      </div>
      <div class="flex-1 min-h-0 qb-scroll pr-1.5 pb-1.5 space-y-2.5">
        ${ex.questions.map((q, qi) => {
          const pick = ex.answers[q.id];
          const ok = pick === q.answerIndex;
          return `<div class="qb-card p-3.5 ${ok ? "bg-[#E5F5F2]" : "bg-[#FDEAEA]"}">
            <div class="font-black text-sm mb-1">${ok ? "✅" : "❌"} 第 ${qi + 1} 题：${esc(q.question)}</div>
            <div class="text-xs font-bold">你的答案：${pick !== undefined ? esc(q.options[pick]) : "未作答"} ｜ 正确答案：${esc(q.options[q.answerIndex])}</div>
            <div class="text-xs mt-1">${esc(q.explanation || "")}</div>
          </div>`;
        }).join("")}
      </div>
    </div>`;
  }

  const vis = visibleSubjects();
  if (!vis.length) {
    return `<div class="view-fit justify-center"><div class="qb-card p-8 text-center max-w-xl mx-auto">
      <div class="text-4xl mb-2">📝</div>
      <h2 class="text-xl font-black m-0 mb-2">暂无可用科目用于组卷</h2>
      <p class="text-xs font-bold text-[#5C6475] m-0">请先在后台启用或新建科目并录入题目。</p>
    </div></div>`;
  }
  const subj = getSubjById(state.examConfig.subject) || vis[0];
  const avail = activeQuestions().filter(q => {
    const s = getSubjByQuestion(q);
    return s && s.id === subj.id && state.examConfig.units.includes(q.unit);
  }).length;

  return `<div class="view-fit max-w-5xl w-full mx-auto">
    <div class="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-[clamp(10px,1.6vh,16px)] overflow-y-auto md:overflow-hidden qb-scroll pr-1.5 pb-1.5">
      <section class="qb-card p-[clamp(14px,2vh,20px)] flex flex-col min-h-0 md:h-full overflow-hidden">
        <div class="shrink-0">
          <h2 class="text-[clamp(17px,2.2vh,21px)] font-black m-0 mb-1">📝 自定义跨单元综合考卷</h2>
          <div class="text-xs font-bold text-[#5C6475] mb-2.5">勾选 ≥ 2 个单元享 +20% 金币加成；正确率 ≥ 90% 触发宝箱奖励！</div>
          <div class="text-xs font-black text-[#5C6475] mb-1">选择科目（${vis.length} 个可用）</div>
          <div class="flex flex-nowrap gap-1.5 mb-2.5 qb-scroll-x pt-1 pr-1.5 pb-1.5">
            ${vis.map(s => `<button class="qb-btn qb-btn-sm shrink-0 whitespace-nowrap ${subj.id === s.id ? "qb-btn-plum" : "qb-btn-sand"}" data-act="exam-subj" data-subj="${esc(s.id)}">${esc(s.icon)} ${esc(s.name)}</button>`).join("")}
          </div>
          <div class="text-xs font-black text-[#5C6475] mb-1">勾选单元（已选 ${state.examConfig.units.length}/${subj.units.length} · 可用题数 ${avail}）</div>
        </div>
        <div class="flex-1 min-h-0 qb-scroll pr-1 mb-2.5">
          ${subj.units.length === 0
            ? `<div class="p-3 rounded-xl border-2 border-dashed border-[#1E2433]/30 text-xs font-bold text-[#5C6475]">该科目暂未配置单元。</div>`
            : `<div class="grid grid-cols-2 gap-2 content-start">
                ${subj.units.map(u => {
                  const chk = state.examConfig.units.includes(u);
                  return `<button class="qb-btn qb-btn-sm justify-start ${chk ? "bg-[#F0EAFA]" : "bg-[#FFFDF9]"}" data-act="exam-toggle-unit" data-unit="${esc(u)}">${chk ? "☑️" : "⬜"} <span class="truncate">${esc(u)}</span></button>`;
                }).join("")}
              </div>`}
        </div>
        <div class="shrink-0">
          <div class="grid grid-cols-2 gap-2 mb-2.5">
            <select id="exam-count" class="qb-select py-1.5 text-xs sm:text-sm">
              <option value="5" ${state.examConfig.count === "5" ? "selected" : ""}>5 题（迷你热身）</option>
              <option value="8" ${state.examConfig.count === "8" ? "selected" : ""}>8 题（快速测验）</option>
              <option value="10" ${state.examConfig.count === "10" ? "selected" : ""}>10 题（标准卷）</option>
              <option value="16" ${state.examConfig.count === "16" ? "selected" : ""}>16 题（综合挑战）</option>
              <option value="ALL" ${state.examConfig.count === "ALL" ? "selected" : ""}>全部可用题 (${avail} 题)</option>
            </select>
            <select id="exam-strat" class="qb-select py-1.5 text-xs sm:text-sm">
              <option value="balanced" ${state.examConfig.strategy === "balanced" ? "selected" : ""}>均衡抽题</option>
              <option value="weak" ${state.examConfig.strategy === "weak" ? "selected" : ""}>薄弱优先</option>
              <option value="difficulty" ${state.examConfig.strategy === "difficulty" ? "selected" : ""}>按难度 5:3:2</option>
            </select>
          </div>
          <button class="qb-btn qb-btn-plum w-full py-2.5" data-act="exam-start" ${avail === 0 ? "disabled" : ""}>${avail === 0 ? "请先勾选含上架题目的单元" : "生成考卷并开始"}</button>
        </div>
      </section>

      <section class="qb-card p-[clamp(14px,2vh,20px)] flex flex-col min-h-0 md:h-full overflow-hidden">
        <h3 class="shrink-0 text-[clamp(16px,2vh,18px)] font-black m-0 mb-2.5">📜 我的历史考卷记录</h3>
        <div class="flex-1 min-h-0 qb-scroll pr-1">
          ${(state.profile.examHistory || []).length === 0
            ? `<div class="text-xs sm:text-sm font-bold text-[#5C6475]">还没有考卷记录，快生成你的第一张综合试卷吧！</div>`
            : state.profile.examHistory.slice(0, 15).map(h => `<div class="flex items-center justify-between p-2.5 rounded-xl border-2 border-[#1E2433] bg-[#FAF6EE] mb-2">
                <div class="min-w-0 pr-2">
                  <div class="font-extrabold text-xs sm:text-sm truncate">${esc(h.subj)} · ${esc((h.units || []).join("+"))}</div>
                  <div class="text-[11px] font-bold text-[#5C6475]">${esc(h.date)} · ${h.total}题</div>
                </div>
                <span class="qb-pill shrink-0 ${h.accuracy >= 90 ? "pill-gold" : "pill-teal"} text-xs">${h.accuracy}%</span>
              </div>`).join("")}
        </div>
      </section>
    </div>
  </div>`;
}

/** 渲染街机集市大厅、小游戏专注舞台与盲盒图鉴 */
export function renderArcade() {
  const coins = state.profile.coins || 0;
  const hs = state.profile.arcadeHighScores || { coin: 0, g2048: 0, brick: 0 };
  const games = [
    { id: "coin", ic: "🪙", bg: "#F4B942", name: "金币雨大作战", desc: "30 秒接住金币与宝石，躲避炸弹！触屏拖动或 ← →。", best: hs.coin || 0 },
    { id: "g2048", ic: "🍬", bg: "#E76F51", name: "糖果 2048", desc: "滑动合并数字方块，手账风益智经典，得分可返币！", best: hs.g2048 || 0 },
    { id: "brick", ic: "🧱", bg: "#2A9D8F", name: "砖块冲冲冲", desc: "弹球击碎彩色积木，触屏拖动挡板体验解压爽感！", best: hs.brick || 0 }
  ];

  if (state.activeGame) {
    let stage = "";
    if (state.activeGame === "coin") {
      stage = `<div class="qb-card flex-1 min-h-0 flex flex-col p-[clamp(10px,1.5vh,18px)] text-center overflow-hidden mr-1 mb-1">
        <div class="shrink-0 flex flex-wrap items-center justify-between gap-2">
          <b class="text-sm sm:text-lg">🪙 金币雨大作战</b>
          <span id="cg-hud" class="qb-pill pill-gold text-xs sm:text-sm">倒计时 30s · 得分 0</span>
          <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="close-game">退出返回大厅</button>
        </div>
        <div class="game-cv-wrap"><canvas id="coin-cv" class="game-cv" width="480" height="320"></canvas></div>
        <div id="coin-touch-bar" class="game-touch-bar shrink-0" data-hint="← 左右滑动控制接币篮 →"><div class="game-touch-knob" id="coin-touch-knob">⋮⋮</div></div>
        <div class="shrink-0 text-[11px] sm:text-xs font-bold text-[#5C6475]">操作：在下方滑轨/画布拖动，或使用方向键 ← →</div>
      </div>`;
    } else if (state.activeGame === "brick") {
      stage = `<div class="qb-card flex-1 min-h-0 flex flex-col p-[clamp(10px,1.5vh,18px)] text-center overflow-hidden mr-1 mb-1">
        <div class="shrink-0 flex flex-wrap items-center justify-between gap-2">
          <b class="text-sm sm:text-lg">🧱 砖块冲冲冲</b>
          <span id="bk-hud" class="qb-pill pill-teal text-xs sm:text-sm">得分 0 · 剩余 24 块</span>
          <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="close-game">退出返回大厅</button>
        </div>
        <div class="game-cv-wrap"><canvas id="brick-cv" class="game-cv" width="480" height="320"></canvas></div>
        <div id="brick-touch-bar" class="game-touch-bar shrink-0" data-hint="← 左右滑动控制挡板 →"><div class="game-touch-knob" id="brick-touch-knob">⋮⋮</div></div>
        <div class="shrink-0 text-[11px] sm:text-xs font-bold text-[#5C6475]">操作：在下方滑轨/画布拖动，或使用方向键 ← →</div>
      </div>`;
    } else if (state.activeGame === "g2048" && state.g2048) {
      const g = state.g2048;
      const colors = { 0: "#ECE4D6", 2: "#FFFDF9", 4: "#FFF6DC", 8: "#F4B942", 16: "#E76F51", 32: "#D64545", 64: "#7C5CBF", 128: "#2A9D8F", 256: "#3B82F6", 512: "#EC4899" };
      stage = `<div class="qb-card flex-1 min-h-0 flex flex-col p-[clamp(10px,1.5vh,18px)] text-center overflow-hidden mr-1 mb-1">
        <div class="shrink-0 flex flex-wrap items-center justify-between gap-2">
          <b class="text-sm sm:text-lg">🍬 糖果 2048</b>
          <span class="qb-pill pill-terra text-xs sm:text-sm">得分 ${g.score}</span>
          <div class="flex gap-1.5">
            <button class="qb-btn qb-btn-xs qb-btn-gold" data-act="g2048-cashout">结算返币</button>
            <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="close-game">退出</button>
          </div>
        </div>
        <div class="g2048-wrap">
          <div class="g2048" id="g2048-board">
            ${g.board.map(v => `<div class="t2048" style="background:${colors[v] || "#1E2433"};color:${v >= 16 ? "#fff" : "#1E2433"}">${v || ""}</div>`).join("")}
          </div>
        </div>
        <div class="shrink-0 flex justify-center gap-2 flex-wrap">
          <button class="qb-btn qb-btn-sm qb-btn-sand px-4" data-act="g2048-move" data-dir="left">←</button>
          <button class="qb-btn qb-btn-sm qb-btn-sand px-4" data-act="g2048-move" data-dir="up">↑</button>
          <button class="qb-btn qb-btn-sm qb-btn-sand px-4" data-act="g2048-move" data-dir="down">↓</button>
          <button class="qb-btn qb-btn-sm qb-btn-sand px-4" data-act="g2048-move" data-dir="right">→</button>
        </div>
      </div>`;
    }
    return `<div class="view-fit">
      <div class="view-head flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="font-black text-base sm:text-lg">🕹️ 街机专注模式</span>
          <span class="qb-pill pill-gold text-xs">钱包：${coins} 币</span>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${games.map(g => `<button class="qb-btn qb-btn-xs ${state.activeGame === g.id ? "qb-btn-gold" : "qb-btn-sand"}" data-act="start-game" data-game="${g.id}">${g.ic} ${g.name}</button>`).join("")}
        </div>
      </div>
      ${stage}
    </div>`;
  }

  const owned = state.profile.ownedFrames || ["none"];
  return `<div class="view-fit">
    <div class="view-head flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="text-[clamp(18px,2.5vh,24px)] font-black m-0">🕹️ 街机集市 & 盲盒图鉴</h2>
        <div class="text-xs sm:text-sm font-bold text-[#5C6475]">投币 10 金币畅玩一局，最高纪录自动保存！</div>
      </div>
      <span class="qb-pill pill-gold">钱包：${coins} 金币</span>
    </div>
    <div class="flex-1 min-h-0 flex flex-col gap-[clamp(10px,1.5vh,16px)] overflow-y-auto md:overflow-hidden qb-scroll pr-1.5 pb-1.5">
      <section class="qb-card shrink-0 p-[clamp(12px,1.8vh,18px)] bg-[#ECF7F2] flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-start gap-2.5 min-w-0">
          <div class="p-2 rounded-2xl border-2 border-[#1E2433] bg-[#FFF6DC] text-2xl shrink-0" style="box-shadow:3px 3px 0 #1E2433">🎮</div>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-black text-base sm:text-lg">游戏大厅（独立网页）</span>
              <span class="qb-tag bg-[#FFF6DC]">延续账号登录</span>
            </div>
            <div class="text-xs font-bold text-[#5C6475] mt-0.5">进入独立游戏页挑选游戏、用金币兑换时长，点击「开始游戏」后才会开始计时。</div>
          </div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <span class="qb-pill text-xs bg-white">⏱️ 剩余 <b>${formatPlayTime(state.profile.playTimeSec || 0)}</b></span>
          <button class="qb-btn qb-btn-sm qb-btn-teal" data-act="enter-games">前往游戏大厅 →</button>
        </div>
      </section>

      <div class="shrink-0 w-full min-w-0 flex flex-nowrap overflow-x-auto qb-scroll-x snap-x snap-mandatory gap-2.5 pb-2 pr-1.5 md:grid md:grid-cols-3 md:gap-[clamp(8px,1.4vh,14px)] md:overflow-visible md:pb-0 md:pr-0">
        ${games.map(g => `<div class="qb-card min-w-[260px] shrink-0 snap-start md:min-w-0 p-[clamp(12px,1.8vh,18px)] flex flex-col justify-between gap-2.5">
          <div class="flex items-start gap-2.5">
            <div class="p-2 rounded-2xl border-2 border-[#1E2433] text-xl shrink-0" style="background:${g.bg};box-shadow:3px 3px 0 #1E2433">${g.ic}</div>
            <div>
              <div class="font-black text-base">${g.name}</div>
              <div class="text-[11.5px] font-bold text-[#5C6475] mt-0.5 leading-snug">${g.desc}</div>
            </div>
          </div>
          <div class="flex items-center justify-between">
            <span class="qb-tag">最高 ${g.best}</span>
            ${coins >= 10
              ? `<button class="qb-btn qb-btn-sm qb-btn-gold" data-act="start-game" data-game="${g.id}">开始（-10 币）</button>`
              : `<button class="qb-btn qb-btn-sm qb-btn-teal" data-act="go" data-route="learn">去赚币</button>`}
          </div>
        </div>`).join("")}
      </div>

      <section class="qb-card flex-1 min-h-0 flex flex-col p-[clamp(12px,1.8vh,20px)] overflow-hidden">
        <div class="shrink-0 flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div>
            <h3 class="text-[clamp(15px,2vh,18px)] font-black m-0">🎁 盲盒头像框图鉴</h3>
            <div class="text-xs font-bold text-[#5C6475]">已收集 ${owned.length}/${FRAMES.length} · 抽中重复框自动返还 10 金币</div>
          </div>
          <button class="qb-btn qb-btn-sm qb-btn-plum" data-act="draw-box" ${coins < 20 ? "disabled" : ""}>🎲 盲盒单抽（-20 币）</button>
        </div>
        <div class="flex-1 min-h-0 qb-scroll pr-1 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 content-center">
          ${FRAMES.map(f => {
            const has = owned.includes(f.id);
            const eq = state.profile.avatarFrame === f.id;
            return `<div class="p-2.5 rounded-xl border-2 border-[#1E2433] text-center flex flex-col justify-between ${has ? "bg-[#FFFDF9]" : "bg-[#F3EAD8] opacity-60"}">
              <div>
                <div class="avatar-chip mx-auto mb-1.5 ${f.css}">${esc(state.profile.avatar || "🦊")}</div>
                <div class="text-xs font-black">${f.name}</div>
                <div class="text-[10px] font-bold text-[#5C6475] mb-1.5">${f.rarity}</div>
              </div>
              ${has
                ? `<button class="qb-btn qb-btn-xs w-full ${eq ? "qb-btn-gold" : "qb-btn-sand"}" data-act="equip-frame" data-fid="${f.id}">${eq ? "穿戴中" : "装备"}</button>`
                : `<span class="text-[11px] font-bold text-[#5C6475]">未解锁</span>`}
            </div>`;
          }).join("")}
        </div>
      </section>
    </div>
  </div>`;
}

/** 渲染按科目实时排行榜与学习小组入口 */
export function renderRanking() {
  const vis = visibleSubjects();
  const myGroups = state.profile.groupIds || [];
  let rows = state.leaderboardRows.slice();
  if (state.lbScope === "friends") {
    rows = rows.filter(r => r.uid === state.uid || (Array.isArray(r.groupIds) && r.groupIds.some(g => myGroups.includes(g))));
  }
  if (state.lbPeriod === "week") rows.sort((a, b) => (b.weeklyCorrect || 0) - (a.weeklyCorrect || 0));
  else rows.sort((a, b) => (b.xp || 0) - (a.xp || 0));

  const top3 = rows.slice(0, 3);
  return `<div class="view-fit max-w-4xl w-full mx-auto">
    <div class="view-head flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="text-[clamp(18px,2.5vh,24px)] font-black m-0">🏆 实时排行榜（按科目）</h2>
        <div class="text-xs sm:text-sm font-bold text-[#5C6475]">与同班好友比拼 XP 与本周答对题数。</div>
      </div>
      <div class="flex gap-2">
        <button class="qb-btn qb-btn-sm ${state.lbPeriod === "total" ? "qb-btn-gold" : "qb-btn-sand"}" data-act="lb-period" data-p="total">总榜</button>
        <button class="qb-btn qb-btn-sm ${state.lbPeriod === "week" ? "qb-btn-gold" : "qb-btn-sand"}" data-act="lb-period" data-p="week">本周榜</button>
      </div>
    </div>

    <div class="shrink-0 flex flex-wrap items-center justify-between gap-2 mb-2.5">
      <div class="flex flex-nowrap gap-1.5 qb-scroll-x pt-1 pr-1.5 pb-1.5 max-w-full">
        ${vis.map(s => `<button class="qb-btn qb-btn-sm shrink-0 whitespace-nowrap ${state.lbSubject === s.id ? "qb-btn-teal" : "qb-btn-sand"}" data-act="lb-subj" data-subj="${esc(s.id)}">${esc(s.icon)} ${esc(s.name)}</button>`).join("")}
      </div>
      <div class="flex gap-1.5 shrink-0">
        <button class="qb-btn qb-btn-xs ${state.lbScope === "all" ? "qb-btn-plum" : "qb-btn-sand"}" data-act="lb-scope" data-sc="all">全部玩家</button>
        <button class="qb-btn qb-btn-xs ${state.lbScope === "friends" ? "qb-btn-plum" : "qb-btn-sand"}" data-act="lb-scope" data-sc="friends">仅小组好友</button>
      </div>
    </div>

    <div class="flex-1 min-h-0 flex flex-col gap-2.5 overflow-y-auto md:overflow-hidden qb-scroll pr-1.5 pb-1.5">
      ${top3.length ? `<div class="shrink-0 grid grid-cols-3 gap-2">
        ${top3.map((r, i) => `<div class="qb-card p-3 text-center ${i === 0 ? "bg-[#FFF6DC]" : "bg-[#FFFDF9]"}">
          <div class="text-xl">${["🥇", "🥈", "🥉"][i]}</div>
          <div class="avatar-chip mx-auto my-1 ${frameCss(r.avatarFrame)}">${esc(r.avatar || "🦊")}</div>
          <div class="font-black text-xs sm:text-sm truncate">${esc(r.nickname)}</div>
          <div class="text-[11px] font-bold text-[#5C6475]">${state.lbPeriod === "week" ? ("本周 " + (r.weeklyCorrect || 0) + " 题") : ((r.xp || 0) + " XP")}</div>
        </div>`).join("")}
      </div>` : ""}

      <section class="qb-card flex-1 min-h-0 qb-scroll overflow-x-auto">
        <table class="ranking-desktop-table w-full text-left border-collapse text-xs sm:text-sm min-w-[460px]">
          <thead class="bg-[#F3EAD8] border-b-2 border-[#1E2433] sticky top-0 z-10">
            <tr><th class="p-2.5">#</th><th class="p-2.5">玩家</th><th class="p-2.5">段位</th><th class="p-2.5">已通单元</th><th class="p-2.5">正确率</th><th class="p-2.5">${state.lbPeriod === "week" ? "本周答对" : "累计 XP"}</th></tr>
          </thead>
          <tbody>
            ${rows.length === 0 ? `<tr><td colspan="6" class="p-6 text-center font-bold text-[#5C6475]">当前筛选下暂无排行数据，快去刷几题抢占榜首！</td></tr>` : rows.map((r, i) => `<tr class="border-b border-[#F3EAD8] ${r.uid === state.uid ? "bg-[#FFF6DC] font-black" : ""}">
              <td class="p-2.5 font-black">${i + 1}</td>
              <td class="p-2.5"><div class="flex items-center gap-2"><span class="avatar-chip w-7 h-7 text-sm ${frameCss(r.avatarFrame)}">${esc(r.avatar || "🦊")}</span><span>${esc(r.nickname)}${r.uid === state.uid ? " (我)" : ""}</span></div></td>
              <td class="p-2.5">Lv.${r.stage || 1}</td>
              <td class="p-2.5">${r.unitsCleared || 0}</td>
              <td class="p-2.5">${r.accuracy || 0}%</td>
              <td class="p-2.5 font-black">${state.lbPeriod === "week" ? (r.weeklyCorrect || 0) : (r.xp || 0)}</td>
            </tr>`).join("")}
          </tbody>
        </table>
        <div class="ranking-mobile-list">
          ${rows.length === 0 ? `<div class="p-6 text-center text-xs font-bold text-[#5C6475]">当前筛选下暂无排行数据，快去刷几题抢占榜首！</div>` : rows.map((r, i) => `<div class="flex items-center justify-between gap-2.5 p-2.5 rounded-xl border-2 border-[#1E2433] ${r.uid === state.uid ? "bg-[#FFF6DC]" : "bg-[#FAF6EE]"}">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="w-6 text-center font-black text-sm shrink-0">${i + 1}</span>
              <span class="avatar-chip w-8 h-8 text-base shrink-0 ${frameCss(r.avatarFrame)}">${esc(r.avatar || "🦊")}</span>
              <div class="min-w-0">
                <div class="font-black text-sm truncate">${esc(r.nickname)}${r.uid === state.uid ? " (我)" : ""}</div>
                <div class="text-[11px] font-bold text-[#5C6475]">Lv.${r.stage || 1} · 通关 ${r.unitsCleared || 0} · 正确率 ${r.accuracy || 0}%</div>
              </div>
            </div>
            <div class="text-right shrink-0">
              <div class="font-black text-sm text-[#1E2433]">${state.lbPeriod === "week" ? (r.weeklyCorrect || 0) : (r.xp || 0)}</div>
              <div class="text-[10px] font-bold text-[#5C6475]">${state.lbPeriod === "week" ? "本周答对" : "XP"}</div>
            </div>
          </div>`).join("")}
        </div>
      </section>

      <section class="shrink-0 qb-card p-3 sm:p-4 bg-[#E5F5F2] flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <div class="font-black text-xs sm:text-sm">👥 学习小组（邀请码：<code>STUDY2026</code>）</div>
          <div class="text-[11px] font-bold text-[#5C6475]">当前已加入 ${(state.profile.groupIds || []).length} 个小组，输入口令与同学同榜竞技！</div>
        </div>
        <div class="flex gap-2">
          <input id="join-code-input" class="qb-input w-36 sm:w-44 py-1.5 text-xs sm:text-sm" placeholder="输入小组邀请码" />
          <button class="qb-btn qb-btn-sm qb-btn-teal" data-act="join-group">加入小组</button>
        </div>
      </section>
    </div>
  </div>`;
}

/** 渲染个人中心页（形象装扮、云端同步、规则复制与导出备份） */
export function renderProfile() {
  const p = state.profile;
  const totalXP = Object.values(state.subjectProgress).reduce((a, b) => a + (b.xp || 0), 0);
  return `<div class="view-fit max-w-4xl w-full mx-auto">
    <div class="flex-1 min-h-0 flex flex-col gap-[clamp(10px,1.5vh,14px)] overflow-y-auto md:overflow-hidden qb-scroll pr-1.5 pb-1.5">
      <div class="shrink-0 qb-card p-[clamp(14px,2vh,22px)] bg-[#FFF6DC] flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3.5 min-w-0">
          <div class="avatar-chip avatar-lg ${frameCss(p.avatarFrame)}">${esc(p.avatar || "🦊")}</div>
          <div class="min-w-0">
            <div class="text-lg sm:text-xl font-black truncate">${esc(p.nickname)} <span class="qb-tag ml-1">${p.role === "admin" ? "👑 管理员" : "🎒 学生"}</span></div>
            <div class="text-xs font-bold text-[#5C6475] truncate">${esc(state.email || "未绑定邮箱")} · ☁️ edugame-1d205</div>
            <div class="text-xs font-bold mt-1">🪙 ${p.coins} 金币 · ✨ ${totalXP} XP · 🔥 连对 ${p.streak || 0}</div>
          </div>
        </div>
        <div class="flex flex-wrap gap-2">
          <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="copy-uid">复制 UID</button>
          <button class="qb-btn qb-btn-xs qb-btn-terra" data-act="logout">退出登录</button>
        </div>
      </div>

      <div class="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-[clamp(10px,1.5vh,14px)]">
        <div class="qb-card p-[clamp(14px,2vh,20px)] flex flex-col justify-between gap-3 qb-scroll">
          <div>
            <h3 class="text-base font-black m-0 mb-2">✏️ 昵称与形象装扮</h3>
            <div class="flex gap-2 mb-3">
              <input id="nick-input" class="qb-input py-1.5 text-sm" value="${esc(p.nickname)}" maxlength="18" />
              <button class="qb-btn qb-btn-sm qb-btn-teal shrink-0" data-act="save-nick">保存</button>
            </div>
            <div class="text-xs font-bold text-[#5C6475] mb-1.5">更换头像</div>
            <div class="flex flex-wrap gap-1.5 mb-3">
              ${AVATARS.map(a => `<button class="w-9 h-9 rounded-xl border-2 border-[#1E2433] text-lg ${p.avatar === a ? "bg-[#F4B942]" : "bg-[#FFFDF9]"}" data-act="set-avatar" data-av="${a}">${a}</button>`).join("")}
            </div>
          </div>
          <div>
            <div class="text-xs font-bold text-[#5C6475] mb-1.5">切换已解锁头像框</div>
            <div class="flex flex-wrap gap-1.5">
              ${(p.ownedFrames || ["none"]).map(fid => {
                const f = FRAMES.find(x => x.id === fid) || FRAMES[0];
                return `<button class="qb-btn qb-btn-xs ${p.avatarFrame === fid ? "qb-btn-gold" : "qb-btn-sand"}" data-act="equip-frame" data-fid="${fid}">${f.name}</button>`;
              }).join("")}
            </div>
          </div>
        </div>

        <div class="qb-card p-[clamp(14px,2vh,20px)] flex flex-col justify-between gap-3 qb-scroll">
          <div>
            <h3 class="text-base font-black m-0 mb-1.5">☁️ 云端数据与规则</h3>
            <div class="text-xs font-bold text-[#5C6475] mb-3">
              UID：<code>${esc(state.uid)}</code><br />
              若需开启后台，请在 Firestore 中将你的 <code>users/{uid}.role</code> 改为 <code>"admin"</code>。
            </div>
          </div>
          <div class="flex flex-wrap gap-2">
            <button class="qb-btn qb-btn-sm qb-btn-teal" data-act="sync-now">立即同步云端</button>
            <button class="qb-btn qb-btn-sm qb-btn-sand" data-act="copy-rules">复制安全规则</button>
            <button class="qb-btn qb-btn-sm qb-btn-sand" data-act="export-json">导出备份 JSON</button>
          </div>
        </div>
      </div>
    </div>
  </div>`;
}
