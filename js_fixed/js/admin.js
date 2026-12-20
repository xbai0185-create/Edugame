/* =====================================================================
 * QuestBoard 智币棋盘 · js/admin.js
 * 职责：管理后台全部 7 大模块（科目与单元、题库管理、委托板管理、
 *       批量导入、玩家数据、质量统计、操作日志）、增删改查弹窗，
 *       以及 RFC-4180 安全 CSV/JSON 批量导入管线。
 * 提示：以后改后台操作、CSV 导入格式或弹窗表单，只需打开本文件。
 * ===================================================================== */

import {
  COLOR_PRESETS,
  DEFAULT_QUESTIONS,
  QUEST_CYCLE_HOURS,
  QUEST_BOARD_LIMIT,
  QUEST_METRICS,
  ADMIN_TABS,
  LOG_ACTION_META
} from "./data.js";

import {
  fb,
  db,
  fbReady,
  handleFirestoreErr,
  ensureCloudSubjectsInitialized,
  ensureCloudQuestionsInitialized,
  ensureCloudQuestsInitialized,
  saveQuestDoc,
  saveSubjectDoc,
  deleteSubjectDoc,
  saveFullQuestionDoc,
  batchUpdateQuestions,
  batchDeleteQuestions,
  logAdminAction
} from "./firebase.js";

import { renderNav, renderView } from "./views.js";

import {
  state,
  esc,
  hexToSoft,
  tsToMs,
  formatLogSummary,
  normalizeSubject,
  cloneDefaultSubjects,
  allSubjects,
  getSubjById,
  getSubjByName,
  getSubjByQuestion,
  ensureValidSelection,
  toast,
  openModal,
  closeModal,
  confirmModal,
  normalizeQuest,
  cloneDefaultQuests,
  allQuests,
  questMetricLabel
} from "./main.js";

/* --- 后台数据拉取 --- */

/** 拉取管理后台所需的科目、委托、题库、玩家列表与操作日志 */
export async function loadAdminData() {
  if (!state.profile || state.profile.role !== "admin" || !fbReady) return;
  try {
    const sSnap = await fb.getDocs(fb.collection(db, "subjects"));
    if (sSnap.empty) {
      state.subjectsCloudEmpty = true;
      state.subjects = cloneDefaultSubjects();
    } else {
      state.subjectsCloudEmpty = false;
      state.subjects = sSnap.docs.map((d, i) => normalizeSubject(Object.assign({ id: d.id }, d.data()), i + 1));
    }

    try {
      const qtSnap = await fb.getDocs(fb.collection(db, "quests"));
      if (qtSnap.empty) {
        state.questsCloudEmpty = true;
        state.quests = cloneDefaultQuests();
      } else {
        state.questsCloudEmpty = false;
        state.quests = qtSnap.docs.map((d, i) => normalizeQuest(Object.assign({ id: d.id }, d.data()), i + 1));
      }
    } catch (qe) {
      console.warn("Admin quests load warn:", qe);
      state.quests = cloneDefaultQuests();
    }

    const qSnap = await fb.getDocs(fb.collection(db, "questions"));
    if (qSnap.empty) {
      state.questionsCloudEmpty = true;
      state.questions = DEFAULT_QUESTIONS.map(q => Object.assign({}, q, { options: q.options.slice() }));
    } else {
      state.questionsCloudEmpty = false;
      state.questions = qSnap.docs.map(d => Object.assign({ id: d.id }, d.data()));
    }

    const uSnap = await fb.getDocs(fb.collection(db, "users"));
    state.adminPlayers = uSnap.docs.map(d => Object.assign({ uid: d.id }, d.data()));

    try {
      const lSnap = await fb.getDocs(fb.query(fb.collection(db, "adminLogs"), fb.orderBy("createdAt", "desc"), fb.limit(60)));
      state.adminLogs = lSnap.docs.map(d => Object.assign({ id: d.id }, d.data()));
    } catch (e2) {
      const lSnap = await fb.getDocs(fb.collection(db, "adminLogs"));
      state.adminLogs = lSnap.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => tsToMs(b.createdAt) - tsToMs(a.createdAt)).slice(0, 60);
    }
  } catch (err) {
    handleFirestoreErr(err, "加载后台数据");
  }
  ensureValidSelection();
  if (state.route === "admin") renderView();
}

/** 统计指定科目下的题目总数与上架数 */
export function countQuestionsForSubj(subj) {
  const all = state.questions.filter(q => (q.subjectId && q.subjectId === subj.id) || q.subject === subj.name);
  return { total: all.length, active: all.filter(q => q.isActive !== false).length };
}

/** 统计指定科目下某单元的题目总数 */
export function countQuestionsForUnit(subj, unitName) {
  return state.questions.filter(q => ((q.subjectId && q.subjectId === subj.id) || q.subject === subj.name) && q.unit === unitName).length;
}

/* --- 后台 7 个分页视图渲染 --- */

function renderAdminSubjectsTab() {
  const list = allSubjects();
  return `<div class="h-full min-h-0 flex flex-col gap-2.5 overflow-hidden">
    ${state.subjectsCloudEmpty ? `<div class="shrink-0 qb-card p-3 bg-[#FFF6DC] flex flex-wrap items-center justify-between gap-2">
      <span class="text-xs font-bold text-[#9A3412]">⚠️ 云端 <code>subjects</code> 集合当前为空（展示内置 4 科回退）。修改或新增科目之前，请先一键同步默认 4 科到云端！</span>
      <button class="qb-btn qb-btn-xs qb-btn-teal" data-act="admin-seed-subjects">☁️ 一键初始化默认 4 科</button>
    </div>` : ""}

    <div class="shrink-0 flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <span class="qb-pill pill-teal text-xs">共 ${list.length} 科</span>
        <span class="qb-pill pill-sand text-xs">启用 ${list.filter(s => s.isActive !== false).length} 科</span>
        <span class="text-[11px] font-bold text-[#5C6475]">前台导航栏、学习主题色、排行榜与组卷都会实时读取这里的配置。</span>
      </div>
      <button class="qb-btn qb-btn-sm qb-btn-teal" data-act="admin-subj-new">➕ 新增科目</button>
    </div>

    <div class="flex-1 min-h-0 qb-scroll pr-1.5 space-y-2.5 pb-1">
      ${list.length === 0
        ? `<div class="qb-card p-6 text-center text-sm font-bold text-[#5C6475]">暂无科目，点击右上角「新增科目」创建第一个课程吧！</div>`
        : list.map((s, idx) => {
            const cnt = countQuestionsForSubj(s);
            const expanded = Boolean(state.adminExpandedSubjs[s.id]);
            const units = s.units || [];
            return `<div class="qb-card p-3 sm:p-4 ${s.isActive === false ? "opacity-75 bg-[#F3EAD8]" : "bg-[#FFFDF9]"}">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0">
                  <div class="w-10 h-10 rounded-xl border-2 border-[#1E2433] flex items-center justify-center text-xl shrink-0" style="background:${esc(s.soft)};box-shadow:2px 2px 0 #1E2433">${esc(s.icon)}</div>
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="font-black text-base">${esc(s.name)}</span>
                      <span class="inline-block w-3.5 h-3.5 rounded-full border border-[#1E2433]" style="background:${esc(s.color)}" title="主题色 ${esc(s.color)}"></span>
                      <code class="text-[11px] text-[#5C6475]">${esc(s.id)}</code>
                      <span class="qb-tag">${s.isActive === false ? "已停用" : "启用中"}</span>
                    </div>
                    <div class="text-[11.5px] font-bold text-[#5C6475] mt-0.5">排序 #${idx + 1} · ${units.length} 个单元 · 题库 ${cnt.active}/${cnt.total} 题上架</div>
                  </div>
                </div>
                <div class="flex flex-wrap items-center gap-1.5">
                  <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="admin-subj-move" data-sid="${esc(s.id)}" data-dir="-1" ${idx === 0 ? "disabled" : ""} title="上移">↑</button>
                  <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="admin-subj-move" data-sid="${esc(s.id)}" data-dir="1" ${idx === list.length - 1 ? "disabled" : ""} title="下移">↓</button>
                  <button class="qb-btn qb-btn-xs qb-btn-plum" data-act="admin-subj-toggle-expand" data-sid="${esc(s.id)}">${expanded ? "收起单元 ▲" : "管理单元 (" + units.length + ") ▾"}</button>
                  <button class="qb-btn qb-btn-xs qb-btn-gold" data-act="admin-subj-edit" data-sid="${esc(s.id)}">编辑</button>
                  <button class="qb-btn qb-btn-xs ${s.isActive === false ? "qb-btn-teal" : "qb-btn-sand"}" data-act="admin-subj-toggle" data-sid="${esc(s.id)}">${s.isActive === false ? "启用" : "停用"}</button>
                  <button class="qb-btn qb-btn-xs qb-btn-danger" data-act="admin-subj-del" data-sid="${esc(s.id)}">删除</button>
                </div>
              </div>

              ${expanded ? `<div class="mt-3 pt-3 border-t-2 border-dashed border-[#1E2433]/20 space-y-2">
                ${units.length === 0
                  ? `<div class="text-xs font-bold text-[#5C6475]">该科目暂无单元，请在下方输入名称添加。</div>`
                  : `<div class="space-y-1.5">
                      ${units.map((u, ui) => {
                        const uc = countQuestionsForUnit(s, u);
                        return `<div class="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl border-2 border-[#1E2433] bg-[#FAF6EE]">
                          <div class="flex items-center gap-2 text-xs sm:text-sm font-bold min-w-0">
                            <span class="qb-tag shrink-0">#${ui + 1}</span>
                            <span class="truncate">${esc(u)}</span>
                            <span class="text-[11px] text-[#5C6475] shrink-0">(${uc} 题)</span>
                          </div>
                          <div class="flex items-center gap-1 shrink-0">
                            <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="admin-unit-move" data-sid="${esc(s.id)}" data-idx="${ui}" data-dir="-1" ${ui === 0 ? "disabled" : ""}>↑</button>
                            <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="admin-unit-move" data-sid="${esc(s.id)}" data-idx="${ui}" data-dir="1" ${ui === units.length - 1 ? "disabled" : ""}>↓</button>
                            <button class="qb-btn qb-btn-xs qb-btn-gold" data-act="admin-unit-rename" data-sid="${esc(s.id)}" data-unit="${esc(u)}">重命名</button>
                            <button class="qb-btn qb-btn-xs qb-btn-danger" data-act="admin-unit-del" data-sid="${esc(s.id)}" data-unit="${esc(u)}">删除</button>
                          </div>
                        </div>`;
                      }).join("")}
                    </div>`}
                <div class="flex flex-wrap gap-2 pt-1">
                  <input id="add-unit-input-${esc(s.id)}" class="qb-input flex-1 min-w-[180px] py-1.5 text-xs sm:text-sm" placeholder="输入新单元名称，如：三角函数" />
                  <button class="qb-btn qb-btn-sm qb-btn-teal" data-act="admin-unit-add" data-sid="${esc(s.id)}">➕ 添加单元</button>
                </div>
              </div>` : ""}
            </div>`;
          }).join("")}
    </div>
  </div>`;
}

function renderAdminQuestionsTab() {
  const subjs = allSubjects();
  const selSubj = state.adminQFilterSubj !== "ALL" ? getSubjById(state.adminQFilterSubj) : null;
  const unitsForFilter = selSubj
    ? Array.from(new Set((selSubj.units || []).concat(state.questions.filter(q => {
        const s = getSubjByQuestion(q);
        return s && s.id === selSubj.id;
      }).map(q => q.unit))))
    : [];
  const kw = (state.adminSearch || "").trim().toLowerCase();
  const filtered = state.questions.filter(q => {
    if (selSubj) {
      const s = getSubjByQuestion(q);
      if (!(s && s.id === selSubj.id) && q.subject !== selSubj.name) return false;
    }
    if (state.adminQFilterUnit !== "ALL" && q.unit !== state.adminQFilterUnit) return false;
    if (state.adminQFilterStatus === "active" && q.isActive === false) return false;
    if (state.adminQFilterStatus === "inactive" && q.isActive !== false) return false;
    if (kw && !((q.question || "") + " " + (q.unit || "") + " " + (q.id || "") + " " + (q.subject || "")).toLowerCase().includes(kw)) return false;
    return true;
  });
  const perPage = 12;
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  if (state.adminQPage > totalPages) state.adminQPage = totalPages;
  const slice = filtered.slice((state.adminQPage - 1) * perPage, state.adminQPage * perPage);

  return `<div class="h-full min-h-0 flex flex-col gap-2.5 overflow-hidden">
    ${state.questionsCloudEmpty ? `<div class="shrink-0 qb-card p-3 bg-[#FFF6DC] flex flex-wrap items-center justify-between gap-2">
      <span class="text-xs font-bold text-[#9A3412]">⚠️ 云端题库集合当前为空（展示内置 64 题回退）。首次修改前请先一键全量同步到云端！</span>
      <button class="qb-btn qb-btn-xs qb-btn-teal" data-act="admin-seed-cloud">☁️ 一键全量同步 ${state.questions.length} 题</button>
    </div>` : ""}

    <div class="shrink-0 qb-card p-3 flex flex-wrap items-center gap-2">
      <select id="admin-q-subj" class="qb-select w-auto min-w-[130px] py-1.5 text-xs sm:text-sm">
        <option value="ALL">全部科目</option>
        ${subjs.map(s => `<option value="${esc(s.id)}" ${state.adminQFilterSubj === s.id ? "selected" : ""}>${esc(s.icon)} ${esc(s.name)}</option>`).join("")}
      </select>
      <select id="admin-q-unit" class="qb-select w-auto min-w-[130px] py-1.5 text-xs sm:text-sm" ${!selSubj ? "disabled" : ""}>
        <option value="ALL">${selSubj ? "全部单元" : "选科目后筛选单元"}</option>
        ${unitsForFilter.map(u => `<option value="${esc(u)}" ${state.adminQFilterUnit === u ? "selected" : ""}>${esc(u)}</option>`).join("")}
      </select>
      <select id="admin-q-status" class="qb-select w-auto min-w-[100px] py-1.5 text-xs sm:text-sm">
        <option value="ALL" ${state.adminQFilterStatus === "ALL" ? "selected" : ""}>全部状态</option>
        <option value="active" ${state.adminQFilterStatus === "active" ? "selected" : ""}>仅上架</option>
        <option value="inactive" ${state.adminQFilterStatus === "inactive" ? "selected" : ""}>已下架</option>
      </select>
      <input id="admin-search" class="qb-input flex-1 min-w-[160px] py-1.5 text-xs sm:text-sm" placeholder="搜题干 / 单元 / ID..." value="${esc(state.adminSearch)}" />
      <button class="qb-btn qb-btn-sm qb-btn-teal shrink-0" data-act="admin-q-new">➕ 新增单题</button>
    </div>

    <div class="shrink-0 flex items-center justify-between text-xs font-bold text-[#5C6475] px-1">
      <span>筛选结果：${filtered.length} 题（当前第 ${state.adminQPage}/${totalPages} 页）</span>
      <span>题库总量：${state.questions.length} 题</span>
    </div>

    <div class="qb-card flex-1 min-h-0 qb-scroll overflow-x-auto">
      <table class="w-full text-left border-collapse text-xs sm:text-sm min-w-[700px]">
        <thead class="bg-[#F3EAD8] border-b-2 border-[#1E2433] sticky top-0 z-10">
          <tr><th class="p-2.5">科目 / 单元</th><th class="p-2.5">难度</th><th class="p-2.5">题干</th><th class="p-2.5">状态</th><th class="p-2.5">操作</th></tr>
        </thead>
        <tbody>
          ${slice.length === 0 ? `<tr><td colspan="5" class="p-6 text-center font-bold text-[#5C6475]">没有匹配的题目，换个筛选条件试试。</td></tr>`
            : slice.map(q => {
                const s = getSubjByQuestion(q);
                return `<tr class="border-b border-[#F3EAD8]">
                  <td class="p-2.5 whitespace-nowrap">
                    <span class="qb-tag" style="${s ? `background:${esc(s.soft)}` : ""}">${esc(s ? s.icon + " " + s.name : q.subject)}</span>
                    <div class="text-[11px] font-bold text-[#5C6475] mt-0.5">${esc(q.unit)}</div>
                  </td>
                  <td class="p-2.5 whitespace-nowrap">${"★".repeat(q.difficulty || 1)}</td>
                  <td class="p-2.5 max-w-[300px]">
                    <div class="font-bold truncate">${esc(q.question)}</div>
                    <div class="text-[11px] text-[#5C6475]"><code>${esc(q.id)}</code> · 答案 ${["A", "B", "C", "D", "E", "F"][q.answerIndex] || "?"}</div>
                  </td>
                  <td class="p-2.5 whitespace-nowrap"><span class="qb-pill text-[11px] py-0.5 ${q.isActive === false ? "pill-danger" : "pill-teal"}">${q.isActive === false ? "已下架" : "上架中"}</span></td>
                  <td class="p-2.5 whitespace-nowrap space-x-1">
                    <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="admin-toggle-q" data-qid="${esc(q.id)}">${q.isActive === false ? "上架" : "下架"}</button>
                    <button class="qb-btn qb-btn-xs qb-btn-gold" data-act="admin-q-edit" data-qid="${esc(q.id)}">编辑</button>
                    <button class="qb-btn qb-btn-xs qb-btn-danger" data-act="admin-q-del" data-qid="${esc(q.id)}">删</button>
                  </td>
                </tr>`;
              }).join("")}
        </tbody>
      </table>
    </div>

    <div class="shrink-0 flex justify-center items-center gap-2">
      <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="admin-q-page" data-p="${state.adminQPage - 1}" ${state.adminQPage <= 1 ? "disabled" : ""}>上一页</button>
      <span class="text-xs font-black">第 ${state.adminQPage} / ${totalPages} 页</span>
      <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="admin-q-page" data-p="${state.adminQPage + 1}" ${state.adminQPage >= totalPages ? "disabled" : ""}>下一页</button>
    </div>
  </div>`;
}

function renderAdminQuestsTab() {
  const list = allQuests();
  const activeCnt = list.filter(q => q.isActive !== false).length;
  return `<div class="h-full min-h-0 flex flex-col gap-2.5 overflow-hidden">
    ${state.questsCloudEmpty ? `<div class="shrink-0 qb-card p-3 bg-[#FFF6DC] flex flex-wrap items-center justify-between gap-2">
      <span class="text-xs font-bold text-[#9A3412]">⚠️ 云端 <code>quests</code> 集合当前为空（展示内置 8 个循环委托回退）。修改或新增之前，请先一键同步到云端！</span>
      <button class="qb-btn qb-btn-xs qb-btn-teal" data-act="admin-seed-quests">☁️ 一键初始化 8 个委托</button>
    </div>` : ""}

    <div class="shrink-0 flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <span class="qb-pill pill-teal text-xs">共 ${list.length} 个委托</span>
        <span class="qb-pill pill-sand text-xs">启用 ${activeCnt} 个</span>
        <span class="text-[11px] font-bold text-[#5C6475]">前台委托板每 ${QUEST_CYCLE_HOURS} 小时刷新一次，按排序展示前 ${QUEST_BOARD_LIMIT} 个启用任务（可重复完成）。</span>
      </div>
      <button class="qb-btn qb-btn-sm qb-btn-teal" data-act="admin-quest-new">➕ 新增委托</button>
    </div>

    <div class="flex-1 min-h-0 qb-scroll pr-1.5 space-y-2.5 pb-1">
      ${list.length === 0
        ? `<div class="qb-card p-6 text-center text-sm font-bold text-[#5C6475]">暂无委托任务，点击右上角「新增委托」创建第一个吧！</div>`
        : list.map((qt, idx) => {
            const shownOnBoard = qt.isActive !== false && list.filter(x => x.isActive !== false).indexOf(qt) < QUEST_BOARD_LIMIT;
            return `<div class="qb-card p-3 sm:p-4 ${qt.isActive === false ? "opacity-75 bg-[#F3EAD8]" : "bg-[#FFFDF9]"}">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="qb-tag">${esc(qt.badge)}</span>
                    <span class="font-black text-base">${esc(qt.title)}</span>
                    <code class="text-[11px] text-[#5C6475]">${esc(qt.id)}</code>
                    <span class="qb-pill text-[11px] py-0.5 ${qt.isActive === false ? "pill-sand" : (shownOnBoard ? "pill-teal" : "pill-gold")}">${qt.isActive === false ? "已停用" : (shownOnBoard ? "委托板展示中" : "启用（超出前8）")}</span>
                  </div>
                  <div class="text-xs font-bold text-[#5C6475] mt-1">${esc(qt.desc)}</div>
                  <div class="text-[11.5px] font-bold text-[#1E2433] mt-1">排序 #${idx + 1} · 指标：${esc(questMetricLabel(qt.metric))} · 目标：${qt.target} · 奖励：<span class="text-[#B45309]">+${qt.reward} 金币</span></div>
                </div>
                <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="admin-quest-move" data-qid="${esc(qt.id)}" data-dir="-1" ${idx === 0 ? "disabled" : ""} title="上移">↑</button>
                  <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="admin-quest-move" data-qid="${esc(qt.id)}" data-dir="1" ${idx === list.length - 1 ? "disabled" : ""} title="下移">↓</button>
                  <button class="qb-btn qb-btn-xs qb-btn-gold" data-act="admin-quest-edit" data-qid="${esc(qt.id)}">编辑</button>
                  <button class="qb-btn qb-btn-xs ${qt.isActive === false ? "qb-btn-teal" : "qb-btn-sand"}" data-act="admin-quest-toggle" data-qid="${esc(qt.id)}">${qt.isActive === false ? "启用" : "停用"}</button>
                  <button class="qb-btn qb-btn-xs qb-btn-danger" data-act="admin-quest-del" data-qid="${esc(qt.id)}">删除</button>
                </div>
              </div>
            </div>`;
          }).join("")}
    </div>
  </div>`;
}

/** 打开新增/编辑委托弹窗 */
export function openQuestModal(existingQ) {
  const isNew = !existingQ;
  openModal(isNew ? "新增委托板任务" : "编辑委托：" + existingQ.title, `<form id="quest-form" class="space-y-3 text-sm font-bold">
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      <div>
        <label class="block text-xs mb-1">委托 ID（英文/数字，留空自动生成）</label>
        <input name="id" class="qb-input py-1.5 text-sm" value="${esc(isNew ? "" : existingQ.id)}" placeholder="如 q_custom_01" ${isNew ? "" : "readonly"} />
      </div>
      <div>
        <label class="block text-xs mb-1">角标标签</label>
        <input name="badge" class="qb-input py-1.5 text-sm" value="${esc(isNew ? "循环委托" : existingQ.badge)}" placeholder="如 循环委托 / 科目委托" required maxlength="10" />
      </div>
    </div>
    <div>
      <label class="block text-xs mb-1">任务标题</label>
      <input name="title" class="qb-input py-1.5 text-sm" value="${esc(isNew ? "" : existingQ.title)}" placeholder="如 游乐厅放松一局" required maxlength="20" />
    </div>
    <div>
      <label class="block text-xs mb-1">任务描述</label>
      <input name="desc" class="qb-input py-1.5 text-sm" value="${esc(isNew ? "" : existingQ.desc)}" placeholder="如 本轮在游乐厅游玩 1 局小游戏" required maxlength="48" />
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
      <div>
        <label class="block text-xs mb-1">追踪指标</label>
        <select name="metric" class="qb-select py-1.5 text-xs sm:text-sm">
          ${QUEST_METRICS.map(m => `<option value="${esc(m.id)}" ${(existingQ ? existingQ.metric : "anyAttempt") === m.id ? "selected" : ""}>${esc(m.label)}</option>`).join("")}
        </select>
      </div>
      <div>
        <label class="block text-xs mb-1">目标数值</label>
        <input name="target" type="number" class="qb-input py-1.5 text-sm" value="${isNew ? 3 : existingQ.target}" min="1" max="999" required />
      </div>
      <div>
        <label class="block text-xs mb-1">奖励金币</label>
        <input name="reward" type="number" class="qb-input py-1.5 text-sm" value="${isNew ? 30 : existingQ.reward}" min="1" max="9999" required />
      </div>
    </div>
    <div class="grid grid-cols-2 gap-2.5 items-center">
      <div>
        <label class="block text-xs mb-1">排序权重（越小越靠前）</label>
        <input name="order" type="number" class="qb-input py-1.5 text-sm" value="${isNew ? (allQuests().length + 1) : (existingQ.order || 1)}" min="1" max="999" />
      </div>
      <div class="pt-4">
        <label class="inline-flex items-center gap-2 cursor-pointer text-xs">
          <input name="isActive" type="checkbox" ${(!existingQ || existingQ.isActive !== false) ? "checked" : ""} /> 启用该委托（前 ${QUEST_BOARD_LIMIT} 个展示）
        </label>
      </div>
    </div>
    <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
      <button type="button" class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
      <button type="submit" class="qb-btn qb-btn-sm qb-btn-teal">${isNew ? "创建委托" : "保存修改"}</button>
    </div>
  </form>`, "max-w-lg");

  document.getElementById("quest-form").addEventListener("submit", async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const rawId = String(fd.get("id") || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_") || ("q_" + Date.now().toString(36));
    const title = String(fd.get("title") || "").trim();
    const desc = String(fd.get("desc") || "").trim();
    const badge = String(fd.get("badge") || "循环委托").trim() || "循环委托";
    const metric = String(fd.get("metric") || "anyAttempt");
    const target = Math.max(1, Number(fd.get("target")) || 1);
    const reward = Math.max(1, Number(fd.get("reward")) || 20);
    const order = Math.max(1, Number(fd.get("order")) || (allQuests().length + 1));
    const isActive = Boolean(fd.get("isActive"));
    if (!title || !desc) { toast("请填写任务标题和描述", "bad"); return; }
    if (isNew && state.quests.some(q => q.id === rawId)) { toast("该委托 ID 已存在，请更换！", "bad"); return; }
    const okInit = await ensureCloudQuestsInitialized();
    if (!okInit) return;
    try {
      await saveQuestDoc({ id: rawId, title, desc, badge, metric, target, reward, order, isActive });
      await logAdminAction(isNew ? "create_quest" : "update_quest", rawId, isNew ? "-" : existingQ.title, title + " (+" + reward + "币)");
      toast(isNew ? "已新增委托「" + title + "」" : "委托已更新", "ok");
      closeModal();
      renderNav();
      renderView();
    } catch (err) {
      handleFirestoreErr(err, "保存委托");
    }
  });
}

function renderAdminImportTab() {
  const pv = state.adminImportPreview;
  return `<div class="h-full min-h-0 flex flex-col gap-2.5 qb-scroll pr-1.5 pb-1">
    <div class="qb-card p-3 sm:p-4 bg-[#FFF6DC]">
      <div class="font-black text-sm sm:text-base mb-1">📥 批量导入题库（支持 CSV 与 JSON · RFC-4180 安全解析）</div>
      <div class="text-xs font-bold text-[#5C6475] mb-2.5">支持中英文表头、选项内含逗号/双引号与 Excel BOM。导入时按 <code>subjectId</code> 或 <code>subject</code> 名称智能匹配科目；勾选项可自动为不存在的科目或单元建档。</div>
      <div class="flex flex-wrap gap-2">
        <button class="qb-btn qb-btn-xs qb-btn-gold" data-act="admin-dl-tpl" data-fmt="csv">⬇️ 下载 CSV 模板</button>
        <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="admin-dl-tpl" data-fmt="json">⬇️ 下载 JSON 模板</button>
        <label class="qb-btn qb-btn-xs qb-btn-teal cursor-pointer">
          📂 选择本地 CSV / JSON 文件
          <input id="admin-import-file" type="file" accept=".csv,.json,.txt" class="hidden" />
        </label>
      </div>
    </div>

    <div class="qb-card p-3 sm:p-4 space-y-2.5">
      <textarea id="admin-import-text" class="qb-textarea text-xs font-mono min-h-[120px]" placeholder='粘贴 JSON 数组或 CSV 表格内容，例如：
id,subject,unit,difficulty,question,optionA,optionB,optionC,optionD,answer,explanation,isActive
geo_001,地理,世界气候,2,赤道附近主要是什么气候？,热带雨林气候,温带海洋气候,极地气候,地中海气候,A,全年高温多雨。,true'>${esc(state.adminImportRaw)}</textarea>
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
        <div class="flex flex-wrap gap-3">
          <label class="inline-flex items-center gap-1.5 cursor-pointer">
            <input id="imp-auto-create" type="checkbox" ${state.adminImportAutoCreate ? "checked" : ""} /> 自动创建缺失科目与单元
          </label>
          <label class="inline-flex items-center gap-1.5 cursor-pointer">
            <input id="imp-overwrite" type="checkbox" ${state.adminImportOverwrite ? "checked" : ""} /> 同 ID 题目覆盖更新
          </label>
        </div>
        <div class="flex gap-2">
          <button class="qb-btn qb-btn-sm qb-btn-sand" data-act="admin-clear-import">清空</button>
          <button class="qb-btn qb-btn-sm qb-btn-plum" data-act="admin-parse-import">🔍 解析并预览</button>
        </div>
      </div>
    </div>

    ${pv ? `<div class="qb-card p-3 sm:p-4 space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <span class="qb-pill pill-teal text-xs">可导入 ${pv.valid.length} 条</span>
          ${pv.skipped.length ? `<span class="qb-pill pill-sand text-xs">跳过 ${pv.skipped.length} 条</span>` : ""}
          ${pv.errors.length ? `<span class="qb-pill pill-danger text-xs">异常 ${pv.errors.length} 条</span>` : ""}
          ${pv.newSubjects.length ? `<span class="qb-pill pill-plum text-xs">将自动建科：${esc(pv.newSubjects.join("、"))}</span>` : ""}
          ${pv.newUnits.length ? `<span class="qb-pill pill-gold text-xs">将追加 ${pv.newUnits.length} 个新单元</span>` : ""}
        </div>
        <button class="qb-btn qb-btn-sm qb-btn-teal" data-act="admin-commit-import" ${pv.valid.length === 0 ? "disabled" : ""}>🚀 确认批量写入 (${pv.valid.length} 题)</button>
      </div>
      ${pv.errors.length ? `<div class="p-2.5 rounded-xl bg-[#FDEAEA] border-2 border-[#1E2433] text-xs font-bold text-[#8C1F1F] max-h-28 qb-scroll">
        ${pv.errors.map(e => `<div>• 第 ${e.row} 行：${esc(e.msg)}</div>`).join("")}
      </div>` : ""}
      ${pv.valid.length ? `<div class="overflow-x-auto border-2 border-[#1E2433] rounded-xl">
        <table class="w-full text-left text-xs min-w-[600px]">
          <thead class="bg-[#F3EAD8] border-b-2 border-[#1E2433]">
            <tr><th class="p-2">行</th><th class="p-2">ID</th><th class="p-2">科目 / 单元</th><th class="p-2">题干预览</th><th class="p-2">答案</th></tr>
          </thead>
          <tbody>
            ${pv.valid.slice(0, 15).map(item => `<tr class="border-b border-[#F3EAD8]">
              <td class="p-2">${item._row}</td>
              <td class="p-2"><code>${esc(item.q.id)}</code></td>
              <td class="p-2">${esc(item.q.subject)} / ${esc(item.q.unit)}${item._willCreateSubj ? " <span class='text-[#7C5CBF]'>[新科]</span>" : (item._willCreateUnit ? " <span class='text-[#B45309]'>[新单元]</span>" : "")}</td>
              <td class="p-2 truncate max-w-[260px]">${esc(item.q.question)}</td>
              <td class="p-2">${["A", "B", "C", "D", "E", "F"][item.q.answerIndex]}</td>
            </tr>`).join("")}
            ${pv.valid.length > 15 ? `<tr><td colspan="5" class="p-2 text-center text-[#5C6475] font-bold">…… 其余 ${pv.valid.length - 15} 条合法题目已就绪 ……</td></tr>` : ""}
          </tbody>
        </table>
      </div>` : ""}
    </div>` : ""}
  </div>`;
}

function renderAdminPlayersTab() {
  const kw = (state.adminPlayerSearch || "").trim().toLowerCase();
  const rows = state.adminPlayers.filter(p => !kw || ((p.nickname || "") + " " + (p.email || "") + " " + (p.uid || "")).toLowerCase().includes(kw));
  return `<div class="h-full min-h-0 flex flex-col gap-2.5 overflow-hidden">
    <div class="shrink-0 flex flex-wrap items-center justify-between gap-2">
      <input id="admin-player-search" class="qb-input max-w-xs py-1.5 text-xs sm:text-sm" placeholder="搜学生昵称 / 邮箱 / UID..." value="${esc(state.adminPlayerSearch)}" />
      <span class="qb-pill pill-sand text-xs">共 ${rows.length} 位玩家</span>
    </div>
    <div class="qb-card flex-1 min-h-0 qb-scroll overflow-x-auto">
      <table class="w-full text-left border-collapse text-xs sm:text-sm min-w-[640px]">
        <thead class="bg-[#F3EAD8] border-b-2 border-[#1E2433] sticky top-0 z-10">
          <tr><th class="p-2.5">玩家</th><th class="p-2.5">角色</th><th class="p-2.5">答题数</th><th class="p-2.5">连对</th><th class="p-2.5">金币</th><th class="p-2.5">调整金币</th></tr>
        </thead>
        <tbody>
          ${rows.length === 0 ? `<tr><td colspan="6" class="p-6 text-center font-bold text-[#5C6475]">暂无匹配玩家</td></tr>`
            : rows.map(p => `<tr class="border-b border-[#F3EAD8]">
                <td class="p-2.5 font-bold">${esc(p.avatar || "🦊")} ${esc(p.nickname || "玩家")}<div class="text-[11px] text-[#5C6475]">${esc(p.email || p.uid)}</div></td>
                <td class="p-2.5"><span class="qb-tag">${p.role === "admin" ? "管理员" : "学生"}</span></td>
                <td class="p-2.5">${p.totalAnswered || 0}</td>
                <td class="p-2.5">${p.streak || 0}</td>
                <td class="p-2.5 font-black text-[#B45309]">${p.coins || 0}</td>
                <td class="p-2.5 space-x-1 whitespace-nowrap">
                  <button class="qb-btn qb-btn-xs qb-btn-teal" data-act="admin-add-coins" data-uid="${esc(p.uid)}" data-delta="50">+50</button>
                  <button class="qb-btn qb-btn-xs qb-btn-terra" data-act="admin-add-coins" data-uid="${esc(p.uid)}" data-delta="-20">-20</button>
                </td>
              </tr>`).join("")}
        </tbody>
      </table>
    </div>
  </div>`;
}

function renderAdminQualityTab() {
  const subjs = allSubjects();
  const selSubj = state.adminQualitySubj !== "ALL" ? getSubjById(state.adminQualitySubj) : null;
  const rows = [];

  state.questions.forEach(q => {
    if (selSubj) {
      const s = getSubjByQuestion(q);
      if (!(s && s.id === selSubj.id) && q.subject !== selSubj.name) return;
    }
    let att = 0;
    let cor = 0;
    if (state.adminQualityScope === "all" && state.adminQualityAgg && state.adminQualityAgg[q.id]) {
      att = state.adminQualityAgg[q.id].att;
      cor = state.adminQualityAgg[q.id].cor;
    } else if (state.adminQualityScope === "self") {
      const st = state.questionStats[q.id];
      if (st) {
        att = st.attempts || 0;
        cor = st.correctCount || 0;
      }
    }
    const rate = att ? Math.round((cor / att) * 100) : null;
    rows.push({ q, att, cor, rate });
  });

  rows.sort((a, b) => {
    const ra = a.rate === null ? 999 : a.rate;
    const rb = b.rate === null ? 999 : b.rate;
    return ra - rb || b.att - a.att;
  });

  const lowCount = rows.filter(r => r.rate !== null && r.att >= 1 && r.rate < 50).length;
  const unattempted = rows.filter(r => r.att === 0).length;

  return `<div class="h-full min-h-0 flex flex-col gap-2.5 overflow-hidden">
    <div class="shrink-0 qb-card p-3 flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <select id="admin-qual-subj" class="qb-select w-auto min-w-[130px] py-1.5 text-xs sm:text-sm">
          <option value="ALL">全部科目</option>
          ${subjs.map(s => `<option value="${esc(s.id)}" ${state.adminQualitySubj === s.id ? "selected" : ""}>${esc(s.icon)} ${esc(s.name)}</option>`).join("")}
        </select>
        <button class="qb-btn qb-btn-xs ${state.adminQualityScope === "self" ? "qb-btn-gold" : "qb-btn-sand"}" data-act="admin-qual-scope" data-sc="self">本人作答</button>
        <button class="qb-btn qb-btn-xs ${state.adminQualityScope === "all" ? "qb-btn-teal" : "qb-btn-sand"}" data-act="admin-aggregate-quality">📊 统计全部玩家</button>
      </div>
      <div class="flex flex-wrap gap-1.5">
        <span class="qb-pill pill-danger text-[11px] py-0.5">低正确率(&lt;50%)：${lowCount} 题</span>
        <span class="qb-pill pill-sand text-[11px] py-0.5">暂无人答：${unattempted} 题</span>
      </div>
    </div>

    <div class="qb-card flex-1 min-h-0 qb-scroll overflow-x-auto">
      <table class="w-full text-left border-collapse text-xs sm:text-sm min-w-[660px]">
        <thead class="bg-[#F3EAD8] border-b-2 border-[#1E2433] sticky top-0 z-10">
          <tr><th class="p-2.5">科目 / 单元</th><th class="p-2.5">题干</th><th class="p-2.5">作答次数</th><th class="p-2.5">答对</th><th class="p-2.5">正确率</th><th class="p-2.5">快捷修正</th></tr>
        </thead>
        <tbody>
          ${rows.map(({ q, att, cor, rate }) => {
            const flag = rate === null ? "" : (rate < 40 ? "bg-[#FDEAEA]" : (rate < 65 ? "bg-[#FFF6DC]" : ""));
            return `<tr class="border-b border-[#F3EAD8] ${flag}">
              <td class="p-2.5 whitespace-nowrap"><b>${esc(q.subject)}</b><div class="text-[11px] text-[#5C6475]">${esc(q.unit)}</div></td>
              <td class="p-2.5 max-w-[280px] truncate">${esc(q.question)}</td>
              <td class="p-2.5">${att}</td>
              <td class="p-2.5">${cor}</td>
              <td class="p-2.5 font-black">${rate === null ? `<span class="text-[#5C6475]">暂无</span>` : `<span class="${rate < 50 ? "text-[#9B2727]" : "text-[#0F574F]"}">${rate}%</span>`}</td>
              <td class="p-2.5 whitespace-nowrap"><button class="qb-btn qb-btn-xs qb-btn-gold" data-act="admin-q-edit" data-qid="${esc(q.id)}">编辑题目</button></td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    </div>
  </div>`;
}

function renderAdminLogsTab() {
  const f = state.adminLogFilter;
  const rows = state.adminLogs.filter(l => {
    if (f === "ALL") return true;
    if (f === "subjects") return /subject|unit/.test(l.action || "");
    if (f === "questions") return /question|import/.test(l.action || "");
    if (f === "quests") return /quest/.test(l.action || "");
    if (f === "players") return /coins/.test(l.action || "");
    return true;
  });
  return `<div class="h-full min-h-0 flex flex-col gap-2.5 overflow-hidden">
    <div class="shrink-0 flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap gap-1.5">
        <button class="qb-btn qb-btn-xs ${f === "ALL" ? "qb-btn-gold" : "qb-btn-sand"}" data-act="admin-log-filter" data-f="ALL">全部</button>
        <button class="qb-btn qb-btn-xs ${f === "subjects" ? "qb-btn-gold" : "qb-btn-sand"}" data-act="admin-log-filter" data-f="subjects">科目/单元</button>
        <button class="qb-btn qb-btn-xs ${f === "questions" ? "qb-btn-gold" : "qb-btn-sand"}" data-act="admin-log-filter" data-f="questions">题库/导入</button>
        <button class="qb-btn qb-btn-xs ${f === "quests" ? "qb-btn-gold" : "qb-btn-sand"}" data-act="admin-log-filter" data-f="quests">委托板</button>
        <button class="qb-btn qb-btn-xs ${f === "players" ? "qb-btn-gold" : "qb-btn-sand"}" data-act="admin-log-filter" data-f="players">玩家调币</button>
      </div>
      <span class="text-xs font-bold text-[#5C6475]">最近 ${rows.length} 条记录</span>
    </div>
    <div class="qb-card flex-1 min-h-0 qb-scroll overflow-x-auto">
      <table class="w-full text-left border-collapse text-xs min-w-[660px]">
        <thead class="bg-[#F3EAD8] border-b-2 border-[#1E2433] sticky top-0 z-10">
          <tr><th class="p-2.5">时间</th><th class="p-2.5">操作类型</th><th class="p-2.5">对象</th><th class="p-2.5">变更前</th><th class="p-2.5">变更后</th></tr>
        </thead>
        <tbody>
          ${rows.length === 0 ? `<tr><td colspan="5" class="p-6 text-center font-bold text-[#5C6475]">暂无操作日志</td></tr>`
            : rows.map(l => {
                const meta = LOG_ACTION_META[l.action] || { label: l.action || "未知操作", cls: "pill-sand" };
                return `<tr class="border-b border-[#F3EAD8]">
                  <td class="p-2.5 whitespace-nowrap font-bold">${new Date(tsToMs(l.createdAt)).toLocaleString()}</td>
                  <td class="p-2.5 whitespace-nowrap"><span class="qb-pill ${meta.cls} text-[11px] py-0.5">${esc(meta.label)}</span></td>
                  <td class="p-2.5"><code>${esc(l.targetUserId || "-")}</code></td>
                  <td class="p-2.5 max-w-[200px] truncate" title="${esc(formatLogSummary(l.before))}">${esc(formatLogSummary(l.before))}</td>
                  <td class="p-2.5 max-w-[220px] truncate" title="${esc(formatLogSummary(l.after))}">${esc(formatLogSummary(l.after))}</td>
                </tr>`;
              }).join("")}
        </tbody>
      </table>
    </div>
  </div>`;
}

/** 渲染管理后台整体壳体与当前激活分页 */
export function renderAdmin() {
  if (!state.profile || state.profile.role !== "admin") {
    return `<div class="view-fit justify-center"><div class="qb-card p-8 text-center max-w-lg mx-auto">
      <h2 class="text-xl font-black m-0 mb-2">🚫 无权限访问后台</h2>
      <p class="text-sm font-bold text-[#5C6475] m-0">请先在 Cloud Firestore 中将你的用户文档 <code>role</code> 字段设为 <code>"admin"</code>。</p>
    </div></div>`;
  }

  let tabHtml = "";
  if (state.adminTab === "subjects") tabHtml = renderAdminSubjectsTab();
  else if (state.adminTab === "questions") tabHtml = renderAdminQuestionsTab();
  else if (state.adminTab === "quests") tabHtml = renderAdminQuestsTab();
  else if (state.adminTab === "import") tabHtml = renderAdminImportTab();
  else if (state.adminTab === "players") tabHtml = renderAdminPlayersTab();
  else if (state.adminTab === "quality") tabHtml = renderAdminQualityTab();
  else if (state.adminTab === "logs") tabHtml = renderAdminLogsTab();

  return `<div class="view-fit max-w-7xl w-full mx-auto">
    <div class="view-head flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="text-[clamp(18px,2.4vh,24px)] font-black m-0">🛠️ QuestBoard 后台管理控制台</h2>
        <div class="text-xs font-bold text-[#5C6475]">实时同步云端 · ${allSubjects().length} 科 · ${state.questions.length} 题 · ${state.adminPlayers.length} 位玩家</div>
      </div>
      <div class="flex flex-wrap gap-1.5">
        <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="admin-refresh">🔄 刷新云端数据</button>
        <button class="qb-btn qb-btn-xs qb-btn-gold" data-act="go" data-route="learn">← 返回前台学习</button>
      </div>
    </div>

    <div class="admin-layout">
      <aside class="qb-card admin-sidebar">
        ${ADMIN_TABS.map(t => `<button class="admin-nav-btn ${state.adminTab === t.id ? "active" : ""}" data-act="admin-tab" data-tab="${t.id}">
          <span>${t.ic}</span><span>${t.label}</span>
        </button>`).join("")}
      </aside>
      <section class="admin-panel">${tabHtml}</section>
    </div>
  </div>`;
}

/* --- 后台弹窗：科目 / 单元 / 题目增删改 --- */

/** 打开新增或编辑科目弹窗 */
export function openSubjectModal(existingSubj) {
  const isNew = !existingSubj;
  const curColor = existingSubj ? existingSubj.color : COLOR_PRESETS[0].color;
  const curUnitsText = existingSubj ? (existingSubj.units || []).join("\n") : "";

  openModal(isNew ? "新增学习科目" : "编辑科目：" + existingSubj.name, `<form id="subj-form" class="space-y-3 text-sm font-bold">
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      <div>
        <label class="block text-xs mb-1">科目 ID（英文/数字，留空自动生成）</label>
        <input name="id" class="qb-input py-1.5 text-sm" value="${esc(isNew ? "" : existingSubj.id)}" placeholder="如 geography" ${isNew ? "" : "readonly"} />
      </div>
      <div>
        <label class="block text-xs mb-1">科目图标（Emoji）</label>
        <input name="icon" class="qb-input py-1.5 text-sm" value="${esc(isNew ? "🌍" : existingSubj.icon)}" maxlength="8" required />
      </div>
    </div>
    <div>
      <label class="block text-xs mb-1">科目名称</label>
      <input name="name" class="qb-input py-1.5 text-sm" value="${esc(isNew ? "" : existingSubj.name)}" placeholder="如 地理 / 语文 / 编程" required maxlength="16" />
    </div>
    <div>
      <label class="block text-xs mb-1">主题配色（点击预设或自定义取色）</label>
      <div class="flex flex-wrap items-center gap-2 mb-2">
        ${COLOR_PRESETS.map(p => `<button type="button" class="w-7 h-7 rounded-lg border-2 border-[#1E2433]" style="background:${p.color}" title="${p.label}" data-act="pick-subj-color" data-color="${p.color}"></button>`).join("")}
        <input id="subj-color-picker" name="color" type="color" value="${esc(curColor)}" class="w-9 h-7 p-0 border-2 border-[#1E2433] rounded-lg cursor-pointer bg-transparent" />
      </div>
    </div>
    ${isNew ? `<div>
      <label class="block text-xs mb-1">初始单元（每行一个，可选，之后也可随时添加）</label>
      <textarea name="units" class="qb-textarea py-1.5 text-xs min-h-[70px]" placeholder="世界地图&#10;中国气候&#10;自然资源">${esc(curUnitsText)}</textarea>
    </div>` : ""}
    <div class="grid grid-cols-2 gap-2.5 items-center">
      <div>
        <label class="block text-xs mb-1">排序权重（越小越靠前）</label>
        <input name="order" type="number" class="qb-input py-1.5 text-sm" value="${isNew ? (allSubjects().length + 1) : (existingSubj.order || 1)}" min="1" max="999" />
      </div>
      <div class="pt-4">
        <label class="inline-flex items-center gap-2 cursor-pointer text-xs">
          <input name="isActive" type="checkbox" ${(!existingSubj || existingSubj.isActive !== false) ? "checked" : ""} /> 前台启用该科目
        </label>
      </div>
    </div>
    ${!isNew ? `<div class="text-[11px] font-bold text-[#5C6475] p-2 rounded-xl bg-[#FAF6EE] border border-[#1E2433]/20">提示：若修改科目名称，系统将自动同步更新该科目下 ${countQuestionsForSubj(existingSubj).total} 道题目的 <code>subject</code> 字段以保持一致。</div>` : ""}
    <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
      <button type="button" class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
      <button type="submit" class="qb-btn qb-btn-sm qb-btn-teal">${isNew ? "创建科目" : "保存修改"}</button>
    </div>
  </form>`, "max-w-lg");

  document.getElementById("subj-form").addEventListener("submit", async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const rawId = String(fd.get("id") || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_") || ("subj_" + Date.now().toString(36));
    const name = String(fd.get("name") || "").trim();
    const icon = String(fd.get("icon") || "📘").trim() || "📘";
    const color = String(fd.get("color") || "#2A9D8F").trim();
    const order = Math.max(1, Number(fd.get("order")) || (allSubjects().length + 1));
    const isActive = Boolean(fd.get("isActive"));
    if (!name) { toast("请输入科目名称", "bad"); return; }

    if (isNew && getSubjById(rawId)) {
      toast("该科目 ID 已存在，请更换一个！", "bad");
      return;
    }
    const dupName = state.subjects.find(s => s.name === name && s.id !== (isNew ? rawId : existingSubj.id));
    if (dupName) {
      toast("已存在同名科目「" + name + "」", "bad");
      return;
    }

    const okInit = await ensureCloudSubjectsInitialized();
    if (!okInit) return;

    const units = isNew
      ? Array.from(new Set(String(fd.get("units") || "").split(/\r?\n|,|，/).map(x => x.trim()).filter(Boolean)))
      : (existingSubj.units || []).slice();
    const newSubj = { id: isNew ? rawId : existingSubj.id, name, icon, color, soft: hexToSoft(color), units, order, isActive };

    try {
      await saveSubjectDoc(newSubj);
      // 科目改名时同步更新关联题目的 subject 字段
      if (!isNew && existingSubj.name !== name) {
        const affected = state.questions.filter(q => q.subjectId === existingSubj.id || q.subject === existingSubj.name)
          .map(q => Object.assign({}, q, { subjectId: existingSubj.id, subject: name }));
        if (affected.length) {
          const qReady = await ensureCloudQuestionsInitialized();
          if (qReady) await batchUpdateQuestions(affected);
        }
      }
      await logAdminAction(isNew ? "create_subject" : "update_subject", newSubj.id, isNew ? "-" : existingSubj.name, name + " (" + color + ")");
      toast(isNew ? "已新增科目「" + name + "」！" : "科目「" + name + "」已更新", "ok");
      closeModal();
      renderView();
    } catch (err) {
      handleFirestoreErr(err, "保存科目");
    }
  });
}

/** 打开删除科目弹窗（支持迁移题目至其他科目或一并删除） */
export function openDeleteSubjectModal(subj) {
  const relQs = state.questions.filter(q => (q.subjectId && q.subjectId === subj.id) || q.subject === subj.name);
  const others = allSubjects().filter(s => s.id !== subj.id);

  if (!relQs.length) {
    confirmModal("删除科目：" + subj.name, `确定永久删除科目「<b>${esc(subj.icon)} ${esc(subj.name)}</b>」吗？该科目下暂无题目，可安全移除。`, "确认删除", "qb-btn-danger", async () => {
      const okInit = await ensureCloudSubjectsInitialized();
      if (!okInit) return;
      try {
        await deleteSubjectDoc(subj.id);
        await logAdminAction("delete_subject", subj.id, subj.name, "已删除（无关联题）");
        toast("已删除科目「" + subj.name + "」", "ok");
        renderView();
      } catch (err) {
        handleFirestoreErr(err, "删除科目");
      }
    });
    return;
  }

  openModal("删除科目（含 " + relQs.length + " 道题目）", `<div class="space-y-3 text-sm font-bold">
    <p class="m-0">科目「<b>${esc(subj.icon)} ${esc(subj.name)}</b>」下还有 <b>${relQs.length} 道题目</b>。请选择处理方式：</p>
    <label class="flex items-start gap-2 p-2.5 rounded-xl border-2 border-[#1E2433] bg-[#E5F5F2] cursor-pointer">
      <input type="radio" name="del-subj-mode" value="migrate" ${others.length ? "checked" : "disabled"} class="mt-1" />
      <div class="flex-1">
        <div>迁移这 ${relQs.length} 道题到其他科目（推荐）</div>
        <select id="del-subj-target" class="qb-select py-1 text-xs mt-1.5" ${others.length ? "" : "disabled"}>
          ${others.length ? others.map(o => `<option value="${esc(o.id)}">${esc(o.icon)} ${esc(o.name)}</option>`).join("") : `<option>暂无其他科目可迁移</option>`}
        </select>
      </div>
    </label>
    <label class="flex items-start gap-2 p-2.5 rounded-xl border-2 border-[#1E2433] bg-[#FDEAEA] cursor-pointer">
      <input type="radio" name="del-subj-mode" value="cascade" ${others.length ? "" : "checked"} class="mt-1" />
      <div>同时永久删除这 ${relQs.length} 道题目（不可恢复）</div>
    </label>
    <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
      <button class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
      <button class="qb-btn qb-btn-sm qb-btn-danger" data-act="modal-confirm-ok">确认执行</button>
    </div>
  </div>`);

  window.__qbModalConfirmCb = async () => {
    const modeEl = document.querySelector("input[name='del-subj-mode']:checked");
    const mode = modeEl ? modeEl.value : "cascade";
    const okSubj = await ensureCloudSubjectsInitialized();
    if (!okSubj) return;
    const okQ = await ensureCloudQuestionsInitialized();
    if (!okQ) return;
    try {
      if (mode === "migrate") {
        const tid = document.getElementById("del-subj-target").value;
        const target = getSubjById(tid);
        if (!target) { toast("未选择有效目标科目", "bad"); return; }
        const mergedUnits = Array.from(new Set((target.units || []).concat(relQs.map(q => q.unit).filter(Boolean))));
        await saveSubjectDoc(Object.assign({}, target, { units: mergedUnits }));
        const updatedQs = relQs.map(q => Object.assign({}, q, { subjectId: target.id, subject: target.name }));
        await batchUpdateQuestions(updatedQs);
        await deleteSubjectDoc(subj.id);
        await logAdminAction("delete_subject", subj.id, subj.name, "删除并迁移 " + relQs.length + " 题至 " + target.name);
        toast("已迁移 " + relQs.length + " 题至「" + target.name + "」并删除旧科目", "ok");
      } else {
        await batchDeleteQuestions(relQs.map(q => q.id));
        await deleteSubjectDoc(subj.id);
        await logAdminAction("delete_subject", subj.id, subj.name, "级联删除 " + relQs.length + " 题");
        toast("已删除科目及其下 " + relQs.length + " 道题目", "ok");
      }
      renderView();
    } catch (err) {
      handleFirestoreErr(err, "删除科目");
    }
  };
}

/** 打开单元重命名弹窗并联动更新关联题目 */
export function openRenameUnitModal(subj, oldUnit) {
  const uc = countQuestionsForUnit(subj, oldUnit);
  openModal("重命名单元：" + oldUnit, `<form id="rename-unit-form" class="space-y-3 text-sm font-bold">
    <div class="text-xs text-[#5C6475]">新名称将自动同步至该单元下的 <b>${uc} 道题目</b>。</div>
    <input name="newName" class="qb-input py-1.5 text-sm" value="${esc(oldUnit)}" required maxlength="24" />
    <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
      <button type="button" class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
      <button type="submit" class="qb-btn qb-btn-sm qb-btn-teal">确认重命名</button>
    </div>
  </form>`);
  document.getElementById("rename-unit-form").addEventListener("submit", async e => {
    e.preventDefault();
    const newName = String(new FormData(e.target).get("newName") || "").trim();
    if (!newName || newName === oldUnit) { closeModal(); return; }
    if ((subj.units || []).includes(newName)) { toast("该科目下已存在同名单元", "bad"); return; }
    const okSubj = await ensureCloudSubjectsInitialized();
    if (!okSubj) return;
    try {
      const nextUnits = (subj.units || []).map(u => u === oldUnit ? newName : u);
      await saveSubjectDoc(Object.assign({}, subj, { units: nextUnits }));
      const affected = state.questions.filter(q => ((q.subjectId && q.subjectId === subj.id) || q.subject === subj.name) && q.unit === oldUnit)
        .map(q => Object.assign({}, q, { subjectId: subj.id, subject: subj.name, unit: newName }));
      if (affected.length) {
        const okQ = await ensureCloudQuestionsInitialized();
        if (okQ) await batchUpdateQuestions(affected);
      }
      await logAdminAction("rename_unit", subj.id, oldUnit, newName + " (" + affected.length + " 题同步)");
      toast("单元已重命名为「" + newName + "」", "ok");
      closeModal();
      renderView();
    } catch (err) {
      handleFirestoreErr(err, "重命名单元");
    }
  });
}

/** 打开删除单元弹窗（支持题目迁移或级联删除） */
export function openDeleteUnitModal(subj, unitName) {
  const relQs = state.questions.filter(q => ((q.subjectId && q.subjectId === subj.id) || q.subject === subj.name) && q.unit === unitName);
  const otherUnits = (subj.units || []).filter(u => u !== unitName);

  if (!relQs.length) {
    confirmModal("删除单元：" + unitName, `确定从「${esc(subj.name)}」中移除单元「<b>${esc(unitName)}</b>」吗？该单元下暂无题目。`, "确认移除", "qb-btn-danger", async () => {
      const okSubj = await ensureCloudSubjectsInitialized();
      if (!okSubj) return;
      try {
        await saveSubjectDoc(Object.assign({}, subj, { units: otherUnits }));
        await logAdminAction("delete_unit", subj.id, unitName, "已删除（无关联题）");
        toast("已删除单元「" + unitName + "」", "ok");
        renderView();
      } catch (err) {
        handleFirestoreErr(err, "删除单元");
      }
    });
    return;
  }

  openModal("删除单元（含 " + relQs.length + " 道题目）", `<div class="space-y-3 text-sm font-bold">
    <p class="m-0">单元「<b>${esc(unitName)}</b>」下还有 <b>${relQs.length} 道题目</b>：</p>
    <label class="flex items-start gap-2 p-2.5 rounded-xl border-2 border-[#1E2433] bg-[#E5F5F2] cursor-pointer">
      <input type="radio" name="del-u-mode" value="migrate" ${otherUnits.length ? "checked" : "disabled"} class="mt-1" />
      <div class="flex-1">
        <div>迁移这 ${relQs.length} 道题到同科其他单元（推荐）</div>
        <select id="del-u-target" class="qb-select py-1 text-xs mt-1.5" ${otherUnits.length ? "" : "disabled"}>
          ${otherUnits.length ? otherUnits.map(u => `<option value="${esc(u)}">${esc(u)}</option>`).join("") : `<option>无其他单元</option>`}
        </select>
      </div>
    </label>
    <label class="flex items-start gap-2 p-2.5 rounded-xl border-2 border-[#1E2433] bg-[#FDEAEA] cursor-pointer">
      <input type="radio" name="del-u-mode" value="cascade" ${otherUnits.length ? "" : "checked"} class="mt-1" />
      <div>同时永久删除这 ${relQs.length} 道题目</div>
    </label>
    <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
      <button class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
      <button class="qb-btn qb-btn-sm qb-btn-danger" data-act="modal-confirm-ok">确认执行</button>
    </div>
  </div>`);

  window.__qbModalConfirmCb = async () => {
    const mode = (document.querySelector("input[name='del-u-mode']:checked") || {}).value || "cascade";
    const okSubj = await ensureCloudSubjectsInitialized();
    if (!okSubj) return;
    const okQ = await ensureCloudQuestionsInitialized();
    if (!okQ) return;
    try {
      if (mode === "migrate") {
        const tgt = document.getElementById("del-u-target").value;
        await batchUpdateQuestions(relQs.map(q => Object.assign({}, q, { subjectId: subj.id, subject: subj.name, unit: tgt })));
        await saveSubjectDoc(Object.assign({}, subj, { units: otherUnits }));
        await logAdminAction("delete_unit", subj.id, unitName, "迁移 " + relQs.length + " 题至 " + tgt);
        toast("已迁移题目至「" + tgt + "」并移除旧单元", "ok");
      } else {
        await batchDeleteQuestions(relQs.map(q => q.id));
        await saveSubjectDoc(Object.assign({}, subj, { units: otherUnits }));
        await logAdminAction("delete_unit", subj.id, unitName, "级联删除 " + relQs.length + " 题");
        toast("已删除单元及其下 " + relQs.length + " 道题目", "ok");
      }
      renderView();
    } catch (err) {
      handleFirestoreErr(err, "删除单元");
    }
  };
}

/** 打开新增或编辑单道题目弹窗 */
export function openQuestionModal(existingQ) {
  const isNew = !existingQ;
  const subjs = allSubjects();
  if (!subjs.length) {
    toast("请先创建至少一个科目后再录题！", "bad");
    return;
  }
  const curSubj = existingQ ? (getSubjByQuestion(existingQ) || subjs[0]) : subjs[0];
  const curUnit = existingQ ? existingQ.unit : (curSubj.units[0] || "");
  const opts = existingQ && Array.isArray(existingQ.options) ? existingQ.options : ["", "", "", ""];

  openModal(isNew ? "新增单道题目" : "编辑题目：" + existingQ.id, `<form id="q-form" class="space-y-3 text-xs sm:text-sm font-bold">
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      <div>
        <label class="block text-xs mb-1">题目 ID（留空自动生成）</label>
        <input name="id" class="qb-input py-1.5 text-xs" value="${esc(isNew ? "" : existingQ.id)}" placeholder="如 geo_u1_001" ${isNew ? "" : "readonly"} />
      </div>
      <div>
        <label class="block text-xs mb-1">难度与状态</label>
        <div class="flex gap-2 items-center">
          <select name="difficulty" class="qb-select py-1.5 text-xs">
            <option value="1" ${(existingQ && existingQ.difficulty === 1) ? "selected" : ""}>★ 简单 (10币)</option>
            <option value="2" ${(!existingQ || existingQ.difficulty === 2) ? "selected" : ""}>★★ 适中 (15币)</option>
            <option value="3" ${(existingQ && existingQ.difficulty === 3) ? "selected" : ""}>★★★ 挑战 (25币)</option>
          </select>
          <label class="inline-flex items-center gap-1 whitespace-nowrap text-xs"><input name="isActive" type="checkbox" ${(!existingQ || existingQ.isActive !== false) ? "checked" : ""} /> 上架</label>
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      <div>
        <label class="block text-xs mb-1">所属科目</label>
        <select id="qf-subj" name="subjectId" class="qb-select py-1.5 text-xs">
          ${subjs.map(s => `<option value="${esc(s.id)}" ${s.id === curSubj.id ? "selected" : ""}>${esc(s.icon)} ${esc(s.name)}${s.isActive === false ? " (停用)" : ""}</option>`).join("")}
        </select>
      </div>
      <div>
        <label class="block text-xs mb-1">所属单元（可选现有或直接输入新建）</label>
        <input id="qf-unit" name="unit" list="qf-unit-list" class="qb-input py-1.5 text-xs" value="${esc(curUnit)}" placeholder="输入或选择单元" required />
        <datalist id="qf-unit-list">
          ${(curSubj.units || []).map(u => `<option value="${esc(u)}"></option>`).join("")}
        </datalist>
      </div>
    </div>

    <div>
      <label class="block text-xs mb-1">题干内容</label>
      <textarea name="question" class="qb-textarea py-1.5 text-xs min-h-[64px]" required>${esc(existingQ ? existingQ.question : "")}</textarea>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
      ${["A", "B", "C", "D"].map((k, i) => `<div>
        <label class="block text-xs mb-0.5">选项 ${k}</label>
        <input name="opt${i}" class="qb-input py-1.5 text-xs" value="${esc(opts[i] || "")}" required />
      </div>`).join("")}
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-start">
      <div>
        <label class="block text-xs mb-1">正确答案</label>
        <select name="answerIndex" class="qb-select py-1.5 text-xs">
          ${["A", "B", "C", "D"].map((k, i) => `<option value="${i}" ${(existingQ && existingQ.answerIndex === i) ? "selected" : ""}>选项 ${k}</option>`).join("")}
        </select>
      </div>
      <div class="sm:col-span-2">
        <label class="block text-xs mb-1">答案解析</label>
        <input name="explanation" class="qb-input py-1.5 text-xs" value="${esc(existingQ ? (existingQ.explanation || "") : "")}" placeholder="答对/答错后展示给学生" />
      </div>
    </div>

    <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
      <button type="button" class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
      <button type="submit" class="qb-btn qb-btn-sm qb-btn-teal">${isNew ? "保存并上架" : "保存修改"}</button>
    </div>
  </form>`, "max-w-xl");

  document.getElementById("qf-subj").addEventListener("change", e => {
    const s = getSubjById(e.target.value);
    const dl = document.getElementById("qf-unit-list");
    if (s && dl) dl.innerHTML = (s.units || []).map(u => `<option value="${esc(u)}"></option>`).join("");
  });

  document.getElementById("q-form").addEventListener("submit", async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const subj = getSubjById(String(fd.get("subjectId")));
    if (!subj) { toast("请选择有效科目", "bad"); return; }
    const unit = String(fd.get("unit") || "").trim();
    const question = String(fd.get("question") || "").trim();
    const optionsArr = [0, 1, 2, 3].map(i => String(fd.get("opt" + i) || "").trim());
    if (!unit || !question || optionsArr.some(x => !x)) { toast("请完整填写单元、题干与 4 个选项", "bad"); return; }
    const qid = String(fd.get("id") || "").trim() || (subj.id + "_" + Date.now().toString(36));

    const okQ = await ensureCloudQuestionsInitialized();
    if (!okQ) return;

    // 若输入了新单元名称，自动追加到该科目单元列表
    if (!(subj.units || []).includes(unit)) {
      const okSubj = await ensureCloudSubjectsInitialized();
      if (okSubj) await saveSubjectDoc(Object.assign({}, subj, { units: (subj.units || []).concat([unit]) }));
    }

    const qObj = {
      id: qid,
      subjectId: subj.id,
      subject: subj.name,
      unit,
      difficulty: Number(fd.get("difficulty")) || 1,
      type: "choice",
      question,
      options: optionsArr,
      answerIndex: Number(fd.get("answerIndex")) || 0,
      explanation: String(fd.get("explanation") || "").trim(),
      isActive: Boolean(fd.get("isActive"))
    };

    try {
      await saveFullQuestionDoc(qObj);
      await logAdminAction(isNew ? "create_question" : "update_question", qid, isNew ? "-" : existingQ.question.slice(0, 30), qObj.subject + "/" + qObj.unit + "：" + qObj.question.slice(0, 30));
      toast(isNew ? "已新增题目！" : "题目修改已保存！", "ok");
      closeModal();
      renderView();
    } catch (err) {
      handleFirestoreErr(err, "保存题目");
    }
  });
}

/* --- RFC-4180 安全 CSV 解析与批量导入管线 --- */

/** 按 RFC-4180 规范解析 CSV 字符串（兼容引号内逗号、换行与转义双引号） */
export function parseCsvRfc4180(raw) {
  const text = String(raw || "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r") {
        if (text[i + 1] === "\n") i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else if (ch === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const cleanRows = rows.filter(r => r.some(cell => String(cell).trim() !== ""));
  if (cleanRows.length < 2) return [];
  const headers = cleanRows[0].map(h => String(h).trim().replace(/^"|"$/g, ""));
  return cleanRows.slice(1).map((r, ri) => {
    const obj = { _row: ri + 2 };
    headers.forEach((h, hi) => { obj[h] = r[hi] !== undefined ? String(r[hi]).trim() : ""; });
    return obj;
  });
}

/** 对 CSV 单元格执行安全转义 */
export function escapeCsvCell(val) {
  const s = String(val == null ? "" : val);
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

/** 解析布尔型文本（支持 是/否/启用/停用/true/false/1/0） */
export function parseBoolLike(v) {
  if (v === undefined || v === null || v === "") return true;
  if (typeof v === "boolean") return v;
  const s = String(v).trim().toLowerCase();
  return !(s === "false" || s === "0" || s === "no" || s === "否" || s === "下架" || s === "停用");
}

/** 解析答案字段（支持 A-F 字母或 0-3/1-4 数字） */
export function parseAnswerIdx(val, optLen) {
  if (val === undefined || val === null || val === "") return -1;
  if (typeof val === "number" && Number.isInteger(val)) return val >= 0 && val < optLen ? val : -1;
  const s = String(val).trim().toUpperCase();
  if (/^[A-F]$/.test(s)) {
    const idx = s.charCodeAt(0) - 65;
    return idx < optLen ? idx : -1;
  }
  const n = Number(s);
  if (Number.isInteger(n)) {
    if (n >= 0 && n < optLen) return n;
    if (n >= 1 && n <= optLen) return n - 1;
  }
  return -1;
}

/** 校验待导入记录并生成预览报告（缺失科目/单元预警与行级错误明细） */
export function validateImportRecords(rawList) {
  const autoCreate = state.adminImportAutoCreate;
  const overwrite = state.adminImportOverwrite;
  const existingIds = new Set(state.questions.map(q => q.id));
  const valid = [];
  const skipped = [];
  const errors = [];
  const newSubjSet = new Set();
  const newUnitSet = new Set();

  rawList.forEach((raw, idx) => {
    const rowNo = raw._row || (idx + 1);
    const pick = keys => {
      for (const k of keys) {
        if (raw[k] !== undefined && String(raw[k]).trim() !== "") return raw[k];
      }
      return "";
    };

    const rawSubjId = String(pick(["subjectId", "subject_id", "科目ID"])).trim();
    const rawSubjName = String(pick(["subject", "科目"])).trim();
    const unit = String(pick(["unit", "单元"])).trim();
    const question = String(pick(["question", "stem", "题干", "题目"])).trim();
    const explanation = String(pick(["explanation", "analysis", "解析"])).trim();
    const diffRaw = Number(pick(["difficulty", "diff", "难度"]) || 1);
    const difficulty = [1, 2, 3].includes(diffRaw) ? diffRaw : 1;
    const isActive = parseBoolLike(pick(["isActive", "is_active", "status", "状态"]));

    let options = [];
    if (Array.isArray(raw.options)) {
      options = raw.options.map(x => String(x == null ? "" : x).trim()).filter(Boolean);
    } else {
      options = [
        pick(["optionA", "optA", "A", "选项A"]),
        pick(["optionB", "optB", "B", "选项B"]),
        pick(["optionC", "optC", "C", "选项C"]),
        pick(["optionD", "optD", "D", "选项D"])
      ].map(x => String(x || "").trim()).filter(Boolean);
    }

    const ansRaw = raw.answerIndex !== undefined ? raw.answerIndex : pick(["answer", "ans", "答案", "answer_index"]);
    const answerIndex = parseAnswerIdx(ansRaw, options.length);

    if (!rawSubjId && !rawSubjName) { errors.push({ row: rowNo, msg: "缺少科目（subject 或 subjectId）" }); return; }
    if (!unit) { errors.push({ row: rowNo, msg: "缺少单元名称（unit）" }); return; }
    if (!question) { errors.push({ row: rowNo, msg: "缺少题干（question）" }); return; }
    if (options.length < 2) { errors.push({ row: rowNo, msg: "至少需要 2 个有效选项" }); return; }
    if (answerIndex < 0) { errors.push({ row: rowNo, msg: "答案字段无法解析或越界（" + ansRaw + "）" }); return; }

    let subj = (rawSubjId && getSubjById(rawSubjId)) || (rawSubjName && getSubjByName(rawSubjName)) || null;
    let willCreateSubj = false;
    let willCreateUnit = false;
    if (!subj) {
      if (!autoCreate) {
        errors.push({ row: rowNo, msg: "找不到科目「" + (rawSubjName || rawSubjId) + "」（可勾选自动创建）" });
        return;
      }
      willCreateSubj = true;
      newSubjSet.add(rawSubjName || rawSubjId);
    } else if (!(subj.units || []).includes(unit)) {
      if (!autoCreate) {
        errors.push({ row: rowNo, msg: "科目「" + subj.name + "」下不存在单元「" + unit + "」" });
        return;
      }
      willCreateUnit = true;
      newUnitSet.add(subj.name + "/" + unit);
    }

    const baseId = rawSubjId || (subj ? subj.id : "imp_" + rowNo);
    const id = String(pick(["id", "qid", "题目ID"])).trim() || (baseId + "_" + Date.now().toString(36) + "_" + rowNo);

    if (existingIds.has(id) && !overwrite) {
      skipped.push({ row: rowNo, id });
      return;
    }

    valid.push({
      _row: rowNo,
      _willCreateSubj: willCreateSubj,
      _willCreateUnit: willCreateUnit,
      _subjKey: subj ? subj.id : (rawSubjId || ("subj_" + (rawSubjName || rowNo))),
      _subjName: subj ? subj.name : (rawSubjName || rawSubjId),
      q: {
        id,
        subjectId: subj ? subj.id : (rawSubjId || ""),
        subject: subj ? subj.name : (rawSubjName || rawSubjId),
        unit,
        difficulty,
        type: "choice",
        question,
        options,
        answerIndex,
        explanation,
        isActive
      }
    });
  });

  state.adminImportPreview = {
    valid,
    skipped,
    errors,
    newSubjects: Array.from(newSubjSet),
    newUnits: Array.from(newUnitSet)
  };
  renderView();
}

/** 将预览校验通过的题目批量写入云端（必要时自动建科/追加单元） */
export async function commitImportPreview() {
  const pv = state.adminImportPreview;
  if (!pv || !pv.valid.length) return;
  const okQ = await ensureCloudQuestionsInitialized();
  if (!okQ) return;
  if (pv.newSubjects.length || pv.newUnits.length) {
    const okSubj = await ensureCloudSubjectsInitialized();
    if (!okSubj) return;
  }

  try {
    // 1. 先创建缺失科目或追加新单元
    const subjCache = new Map();
    const touchedSubjs = new Set();
    let presetIdx = state.subjects.length;

    for (const item of pv.valid) {
      let s = (item.q.subjectId && getSubjById(item.q.subjectId)) || getSubjByName(item.q.subject) || subjCache.get(item._subjName);
      if (!s) {
        const preset = COLOR_PRESETS[presetIdx % COLOR_PRESETS.length];
        presetIdx++;
        const cleanId = (item.q.subjectId || ("subj_" + Date.now().toString(36) + "_" + presetIdx)).toLowerCase().replace(/[^a-z0-9_-]/g, "_");
        s = {
          id: cleanId,
          name: item._subjName,
          icon: "📘",
          color: preset.color,
          soft: preset.soft,
          units: [item.q.unit],
          order: allSubjects().length + touchedSubjs.size + 1,
          isActive: true
        };
        subjCache.set(item._subjName, s);
        touchedSubjs.add(s);
      } else if (!(s.units || []).includes(item.q.unit)) {
        s.units = (s.units || []).concat([item.q.unit]);
        touchedSubjs.add(s);
      }
      item.q.subjectId = s.id;
      item.q.subject = s.name;
    }

    for (const s of touchedSubjs) {
      await saveSubjectDoc(s);
    }

    // 2. 批量写入题目
    const itemsToWrite = pv.valid.map(x => x.q);
    await batchUpdateQuestions(itemsToWrite);

    await logAdminAction(
      "batch_import_questions",
      "questions",
      "导入前 " + (state.questions.length - itemsToWrite.length) + " 题",
      "批量写入 " + itemsToWrite.length + " 题（自动建科 " + pv.newSubjects.length + "，新单元 " + pv.newUnits.length + "）"
    );
    toast("成功批量导入 " + itemsToWrite.length + " 道题目！", "ok");
    state.adminImportPreview = null;
    state.adminImportRaw = "";
    state.adminTab = "questions";
    renderView();
  } catch (err) {
    handleFirestoreErr(err, "批量导入题库");
  }
}

/** 聚合所有玩家的 questionStats 计算全服正确率 */
export async function aggregateAllPlayerQuality() {
  if (!fbReady) return;
  toast("正在汇总所有玩家答题记录…", "gold");
  const agg = {};
  try {
    let players = state.adminPlayers;
    if (!players.length) {
      const uSnap = await fb.getDocs(fb.collection(db, "users"));
      players = uSnap.docs.map(d => Object.assign({ uid: d.id }, d.data()));
      state.adminPlayers = players;
    }
    for (const p of players) {
      try {
        const snap = await fb.getDocs(fb.collection(db, "users", p.uid, "questionStats"));
        snap.forEach(d => {
          const st = d.data();
          if (!agg[d.id]) agg[d.id] = { att: 0, cor: 0 };
          agg[d.id].att += st.attempts || 0;
          agg[d.id].cor += st.correctCount || 0;
        });
      } catch (e) {}
    }
    state.adminQualityAgg = agg;
    state.adminQualityScope = "all";
    toast("已完成 " + players.length + " 位玩家的答题质量聚合！", "ok");
    renderView();
  } catch (err) {
    handleFirestoreErr(err, "全服质量统计");
  }
}