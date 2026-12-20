/* =====================================================================
 * QuestBoard 智币棋盘 · js/firebase.js
 * 职责：非阻塞动态加载 Firebase v13.5.1 SDK，管理 Auth 登录态监听、
 *       错误翻译、Firestore 读写、实时排行榜订阅、防残缺初始化保护、
 *       管理日志写入与学习小组加入。
 * ===================================================================== */

import {
  firebaseConfig,
  FB_SDK_BASE,
  DEFAULT_SUBJECTS,
  DEFAULT_QUEST_TEMPLATES,
  DEFAULT_QUESTIONS,
  DEFAULT_GROUP,
  AVATARS
} from "./data.js";

import { renderAuthGate, renderView } from "./views.js";

import {
  state,
  updateTopCounters,
  enterApp,
  cleanupSession,
  ensureValidSelection,
  ensureDailyFresh,
  ensureWeekFresh,
  stageInfo,
  normalizeSubject,
  normalizeQuest,
  cloneDefaultSubjects,
  cloneDefaultQuests,
  emptySubjectProgress,
  makeNewProfile,
  weekKey,
  toast,
  showFbBanner,
  openModal
} from "./main.js";

/* --- Firebase 实例与实时绑定状态（供其他模块只读访问） --- */
export let fb = null;
export let fbApp = null;
export let auth = null;
export let db = null;
export let googleProvider = null;
export let fbReady = false;
export let fbStatus = "loading"; // "loading" | "ready" | "error"

let fbAuthBound = false;
let unsubLB = null;
let cloudSaveTimer = null;

/** 并行动态加载 Firebase App / Auth / Firestore，完成后按需开启 Analytics */
export const fbInitPromise = Promise.all([
  import(FB_SDK_BASE + "firebase-app.js"),
  import(FB_SDK_BASE + "firebase-auth.js"),
  import(FB_SDK_BASE + "firebase-firestore.js")
]).then(([appMod, authMod, fsMod]) => {
  fb = Object.assign({}, appMod, authMod, fsMod);
  fbApp = fb.initializeApp(firebaseConfig);
  auth = fb.getAuth(fbApp);
  db = fb.getFirestore(fbApp);
  googleProvider = new fb.GoogleAuthProvider();
  fbReady = true;
  fbStatus = "ready";

  // Analytics 在受支持环境中静默启用，避免拦截插件引发异常
  import(FB_SDK_BASE + "firebase-analytics.js").then(anMod => {
    if (anMod && typeof anMod.isSupported === "function") {
      anMod.isSupported().then(ok => {
        if (ok) {
          try { anMod.getAnalytics(fbApp); } catch (e) {}
        }
      }).catch(() => {});
    }
  }).catch(() => {});

  bindCloudAuthObserver();
  if (!state.profile) renderAuthGate();
  return true;
}).catch(err => {
  console.warn("Firebase CDN unavailable:", err);
  fbReady = false;
  fbStatus = "error";
  if (!state.profile) renderAuthGate();
  return false;
});

/** 绑定 Firebase 登录状态监听器（防重复绑定） */
export function bindCloudAuthObserver() {
  if (fbAuthBound || !fbReady || !auth || !fb) return;
  fbAuthBound = true;
  fb.onAuthStateChanged(auth, async fbUser => {
    if (fbUser) {
      await loadCloudSession(fbUser);
    } else {
      if (state.uid) {
        cleanupSession();
        state.uid = null;
        state.profile = null;
      }
      renderAuthGate();
    }
  });
}

/** 将 Firebase Auth 错误码映射为面向学生的中文提示 */
export function mapAuthError(err) {
  const c = (err && err.code) || "";
  const host = window.location.hostname || "localhost";
  const dict = {
    "auth/email-already-in-use": "该邮箱已被注册，请直接登录或找回密码。",
    "auth/invalid-credential": "邮箱或密码不正确，请检查后再试。",
    "auth/user-not-found": "未找到该账号，请切换到「注册新学生」。",
    "auth/wrong-password": "密码不正确，请重试。",
    "auth/weak-password": "密码太短，请至少输入 6 位字符。",
    "auth/invalid-email": "邮箱格式不正确。",
    "auth/popup-closed-by-user": "你已关闭 Google 登录窗口。",
    "auth/unauthorized-domain": "当前域名（" + host + "）未加入白名单：请在 Firebase 控制台 → Authentication → Settings → Authorized domains 添加。",
    "auth/operation-not-allowed": "尚未启用该登录方式：请在 Firebase 控制台 → Authentication → Sign-in method 开启对应方式。",
    "auth/network-request-failed": "网络连接失败，请检查网络后重试。"
  };
  return dict[c] || ("操作失败：" + (c || (err && err.message) || "未知错误"));
}

/** 统一处理 Firestore 异常并在权限不足或缺少索引时弹出顶部横幅 */
export function handleFirestoreErr(err, label) {
  const c = (err && err.code) || "";
  console.warn("[Firestore " + label + "]", c, err);
  if (c === "permission-denied") {
    showFbBanner("Cloud Firestore 权限被拒绝：请前往 Firebase 控制台 → Firestore Database → Rules 更新新版安全规则并发布（含 subjects 规则，可在个人中心一键复制）。");
  } else if (c === "not-found" || c === "failed-precondition") {
    showFbBanner("尚未检测到 Cloud Firestore 数据库或缺少索引：请检查 Firebase 控制台 → Firestore Database 状态。");
  }
}

/** 节流保存用户档案（immediate=true 时立即落盘） */
export function scheduleSave(immediate) {
  if (!state.uid || !state.profile) return;
  state.profile.lastActiveAt = Date.now();
  clearTimeout(cloudSaveTimer);
  if (immediate) flushCloudUser();
  else cloudSaveTimer = setTimeout(flushCloudUser, 550);
}

/** 立即取消未执行的延时保存定时器 */
export function clearCloudSaveTimer() {
  clearTimeout(cloudSaveTimer);
  cloudSaveTimer = null;
}

/** 取消排行榜实时订阅监听 */
export function cleanupLeaderboardListener() {
  if (unsubLB) {
    try { unsubLB(); } catch (e) {}
    unsubLB = null;
  }
}

/** 将用户档案与当前科目进度写入云端（移除 role 防止普通用户越权修改） */
export async function flushCloudUser() {
  if (!state.uid || !db || !fbReady) return;
  state.syncStatus = "syncing";
  updateTopCounters();
  try {
    const payload = Object.assign({}, state.profile);
    delete payload.role;
    payload.lastActiveAt = fb.serverTimestamp();
    await fb.setDoc(fb.doc(db, "users", state.uid), payload, { merge: true });

    const sp = state.subjectProgress[state.subject];
    if (sp) {
      await fb.setDoc(fb.doc(db, "users", state.uid, "subjectProgress", state.subject), sp, { merge: true });
      await syncCloudLeaderboardEntry(state.subject);
    }
    state.syncStatus = "synced";
  } catch (err) {
    state.syncStatus = "offline";
    handleFirestoreErr(err, "保存档案");
  }
  updateTopCounters();
}

/** 同步当前用户在指定科目排行榜中的条目 */
export async function syncCloudLeaderboardEntry(subjId) {
  if (!state.uid || !db || !fbReady || !subjId) return;
  const sp = state.subjectProgress[subjId];
  if (!sp) return;
  ensureWeekFresh(sp);
  const acc = sp.attemptCount ? Math.round((sp.correctCount / sp.attemptCount) * 100) : 0;
  try {
    await fb.setDoc(fb.doc(db, "leaderboards", subjId, "entries", state.uid), {
      nickname: state.profile.nickname,
      avatar: state.profile.avatar || "🦊",
      avatarFrame: state.profile.avatarFrame || "none",
      xp: sp.xp || 0,
      stage: stageInfo(sp.xp || 0).lv,
      unitsCleared: sp.unitsCleared || 0,
      accuracy: acc,
      weeklyCorrect: sp.weeklyCorrect || 0,
      weekKey: weekKey(),
      groupIds: state.profile.groupIds || [],
      updatedAt: Date.now()
    }, { merge: true });
  } catch (err) {
    console.warn("LB sync skip:", err && err.code);
  }
}

/** 保存单道题目的作答统计与下次复习时间 */
export async function saveQuestionStatRemote(qid, st) {
  if (!db || !state.uid || !fbReady) return;
  try {
    await fb.setDoc(fb.doc(db, "users", state.uid, "questionStats", qid), st, { merge: true });
  } catch (err) {
    console.warn("qStat skip:", err && err.code);
  }
}

/** 实时监听指定科目的排行榜集合 */
export function subscribeLeaderboard(subjId) {
  cleanupLeaderboardListener();
  if (!subjId) {
    state.leaderboardRows = [];
    return;
  }
  if (!db || !state.uid || !fbReady) return;
  try {
    unsubLB = fb.onSnapshot(fb.collection(db, "leaderboards", subjId, "entries"), snap => {
      const wk = weekKey();
      state.leaderboardRows = snap.docs.map(d => {
        const x = d.data();
        return Object.assign({ uid: d.id }, x, { weeklyCorrect: x.weekKey === wk ? (x.weeklyCorrect || 0) : 0 });
      });
      if (state.route === "ranking") renderView();
    }, err => handleFirestoreErr(err, "排行榜监听"));
  } catch (err) {
    handleFirestoreErr(err, "订阅排行榜");
  }
}

/** 登录后加载全量云端会话数据（档案、科目、统计、委托、题库、小组） */
export async function loadCloudSession(fbUser) {
  state.uid = fbUser.uid;
  state.email = fbUser.email || "";
  const pending = state.pendingReg;
  state.pendingReg = null;
  let profile = null;

  try {
    const uRef = fb.doc(db, "users", fbUser.uid);
    const uSnap = await fb.getDoc(uRef);
    if (uSnap.exists()) {
      profile = uSnap.data();
      if (!Array.isArray(profile.ownedFrames)) profile.ownedFrames = ["none"];
      if (!profile.arcadeHighScores) profile.arcadeHighScores = { coin: 0, g2048: 0, brick: 0 };
      if (!Array.isArray(profile.groupIds)) profile.groupIds = [DEFAULT_GROUP.id];
      if (!Array.isArray(profile.recentQueue)) profile.recentQueue = [];
      if (!Array.isArray(profile.examHistory)) profile.examHistory = [];
    } else {
      const nick = (pending && pending.nickname) || fbUser.displayName || (fbUser.email || "").split("@")[0] || "新学生";
      const av = (pending && pending.avatar) || AVATARS[Math.floor(Math.random() * AVATARS.length)];
      profile = makeNewProfile(nick, "player", av, fbUser.email || "");
      await fb.setDoc(uRef, Object.assign({}, profile, { createdAt: fb.serverTimestamp(), lastActiveAt: fb.serverTimestamp() }));
      if (pending && pending.inviteCode) {
        await joinGroupByCode(pending.inviteCode, true);
      }
    }
  } catch (err) {
    handleFirestoreErr(err, "读取用户档案");
    profile = makeNewProfile(fbUser.displayName || (fbUser.email || "").split("@")[0] || "新学生", "player", "🦊", fbUser.email || "");
  }

  state.profile = profile;
  ensureDailyFresh();

  // 加载科目列表（云端为空时回退内置 4 科）
  try {
    const sCol = fb.collection(db, "subjects");
    const sQ = profile.role === "admin" ? sCol : fb.query(sCol, fb.where("isActive", "==", true));
    const sSnap = await fb.getDocs(sQ);
    if (sSnap.empty) {
      state.subjectsCloudEmpty = true;
      state.subjects = cloneDefaultSubjects();
    } else {
      state.subjectsCloudEmpty = false;
      state.subjects = sSnap.docs.map((d, i) => normalizeSubject(Object.assign({ id: d.id }, d.data()), i + 1));
    }
  } catch (err) {
    console.warn("Subjects load fallback:", err && err.code);
    state.subjects = cloneDefaultSubjects();
    if (err && err.code === "permission-denied" && profile.role === "admin") {
      handleFirestoreErr(err, "读取科目");
    }
  }

  // 加载个人做题记录与各科进度
  state.questionStats = {};
  state.subjectProgress = emptySubjectProgress();
  try {
    const qsSnap = await fb.getDocs(fb.collection(db, "users", fbUser.uid, "questionStats"));
    qsSnap.forEach(d => { state.questionStats[d.id] = d.data(); });
    const spSnap = await fb.getDocs(fb.collection(db, "users", fbUser.uid, "subjectProgress"));
    spSnap.forEach(d => {
      state.subjectProgress[d.id] = Object.assign({}, state.subjectProgress[d.id], d.data());
    });
  } catch (err) {
    console.warn("Subcol warn:", err && err.code);
  }

  // 加载委托任务列表（云端为空时回退内置 8 个）
  try {
    const qtCol = fb.collection(db, "quests");
    const qtQ = profile.role === "admin" ? qtCol : fb.query(qtCol, fb.where("isActive", "==", true));
    const qtSnap = await fb.getDocs(qtQ);
    if (qtSnap.empty) {
      state.questsCloudEmpty = true;
      state.quests = cloneDefaultQuests();
    } else {
      state.questsCloudEmpty = false;
      state.quests = qtSnap.docs.map((d, i) => normalizeQuest(Object.assign({ id: d.id }, d.data()), i + 1));
    }
  } catch (err) {
    console.warn("Quests load fallback:", err && err.code);
    state.quests = cloneDefaultQuests();
  }

  // 加载题库（云端为空时回退内置 64 题）
  try {
    const qCol = fb.collection(db, "questions");
    const qQ = profile.role === "admin" ? qCol : fb.query(qCol, fb.where("isActive", "==", true));
    const qSnap = await fb.getDocs(qQ);
    if (qSnap.empty) {
      state.questionsCloudEmpty = true;
      state.questions = DEFAULT_QUESTIONS.map(q => Object.assign({}, q, { options: q.options.slice() }));
    } else {
      state.questionsCloudEmpty = false;
      state.questions = qSnap.docs.map(d => Object.assign({ id: d.id }, d.data()));
    }
  } catch (err) {
    state.questions = DEFAULT_QUESTIONS.map(q => Object.assign({}, q, { options: q.options.slice() }));
  }

  // 加载学习小组
  try {
    const gSnap = await fb.getDocs(fb.collection(db, "groups"));
    const gs = gSnap.docs.map(d => Object.assign({ id: d.id }, d.data()));
    state.groups = gs.length ? gs : [DEFAULT_GROUP];
  } catch (err) {
    state.groups = [DEFAULT_GROUP];
  }

  ensureValidSelection();
  state.syncStatus = "synced";
  subscribeLeaderboard(state.lbSubject);
  enterApp();
}

/* --- 云端批量写入与空集合防残缺保护 --- */

/** 批量写入科目列表（按 400 条分片符合 Firestore writeBatch 限制） */
export async function seedSubjectsBatch(list) {
  let written = 0;
  for (let i = 0; i < list.length; i += 400) {
    const batch = fb.writeBatch(db);
    const slice = list.slice(i, i + 400);
    slice.forEach((raw, j) => {
      const s = normalizeSubject(raw, raw.order || (i + j + 1));
      s.updatedAt = Date.now();
      s.updatedBy = state.uid || "admin";
      batch.set(fb.doc(db, "subjects", s.id), s, { merge: true });
    });
    await batch.commit();
    written += slice.length;
  }
  state.subjectsCloudEmpty = false;
  return written;
}

/** 首次修改科目时弹窗引导同步内置 4 科，避免刷新后默认科目丢失 */
export async function ensureCloudSubjectsInitialized() {
  if (!state.subjectsCloudEmpty) return true;
  return new Promise(resolve => {
    window.__qbModalCancelCb = () => resolve(false);
    window.__qbModalConfirmCb = async () => {
      try {
        await seedSubjectsBatch(DEFAULT_SUBJECTS);
        await logAdminAction("seed_subjects", "subjects", "云端为空", "初始化内置 " + DEFAULT_SUBJECTS.length + " 科");
        toast("已自动将内置 4 科同步至云端！", "ok");
        resolve(true);
      } catch (err) {
        handleFirestoreErr(err, "初始化默认科目");
        resolve(false);
      }
    };
    openModal("首次修改科目：需先初始化云端", `<div class="space-y-3 text-sm font-bold">
      <p class="m-0">检测到云端 <code>subjects</code> 集合为空（当前使用内置 4 科回退显示）。</p>
      <p class="m-0 text-[#9B2727]">若直接写入单个科目，刷新后默认 4 科将会消失。请先一键同步全量内置 4 科，再执行本次操作。</p>
      <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
        <button class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
        <button class="qb-btn qb-btn-sm qb-btn-teal" data-act="modal-confirm-ok">同步 4 科并继续</button>
      </div>
    </div>`);
  });
}

/** 首次修改题库时弹窗引导全量同步，避免产生仅含 isActive 的残缺文档 */
export async function ensureCloudQuestionsInitialized() {
  if (!state.questionsCloudEmpty) return true;
  return new Promise(resolve => {
    window.__qbModalCancelCb = () => resolve(false);
    window.__qbModalConfirmCb = async () => {
      try {
        const n = await seedQuestionsBatch(state.questions);
        await logAdminAction("seed_builtin_questions", "questions", "云端为空", "初始化 " + n + " 题");
        toast("已自动将 " + n + " 道题库同步至云端！", "ok");
        resolve(true);
      } catch (err) {
        handleFirestoreErr(err, "初始化题库");
        resolve(false);
      }
    };
    openModal("首次修改题库：需先全量同步", `<div class="space-y-3 text-sm font-bold">
      <p class="m-0">检测到云端 <code>questions</code> 集合为空（当前使用内置 64 题回退显示）。</p>
      <p class="m-0 text-[#9B2727]">为避免生成仅含 <code>isActive</code> 的残缺文档导致刷新后题库丢失，请先全量同步当前 ${state.questions.length} 道题目至云端。</p>
      <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
        <button class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
        <button class="qb-btn qb-btn-sm qb-btn-teal" data-act="modal-confirm-ok">全量同步并继续</button>
      </div>
    </div>`);
  });
}

/** 批量写入题库列表（按 400 条分片） */
export async function seedQuestionsBatch(list) {
  let written = 0;
  for (let i = 0; i < list.length; i += 400) {
    const batch = fb.writeBatch(db);
    const slice = list.slice(i, i + 400);
    slice.forEach(q => {
      const docData = Object.assign({}, q, { updatedBy: state.uid || "admin", updatedAt: Date.now() });
      if (docData.isActive === undefined) docData.isActive = true;
      batch.set(fb.doc(db, "questions", q.id), docData, { merge: true });
    });
    await batch.commit();
    written += slice.length;
  }
  state.questionsCloudEmpty = false;
  return written;
}

/** 批量写入委托任务列表（按 400 条分片） */
export async function seedQuestsBatch(list) {
  let written = 0;
  for (let i = 0; i < list.length; i += 400) {
    const batch = fb.writeBatch(db);
    const slice = list.slice(i, i + 400);
    slice.forEach((raw, j) => {
      const qt = normalizeQuest(raw, raw.order || (i + j + 1));
      qt.updatedAt = Date.now();
      qt.updatedBy = state.uid || "admin";
      batch.set(fb.doc(db, "quests", qt.id), qt, { merge: true });
    });
    await batch.commit();
    written += slice.length;
  }
  state.questsCloudEmpty = false;
  return written;
}

/** 首次修改委托板时弹窗引导同步内置 8 个委托 */
export async function ensureCloudQuestsInitialized() {
  if (!state.questsCloudEmpty) return true;
  return new Promise(resolve => {
    window.__qbModalCancelCb = () => resolve(false);
    window.__qbModalConfirmCb = async () => {
      try {
        const n = await seedQuestsBatch(DEFAULT_QUEST_TEMPLATES);
        await logAdminAction("seed_quests", "quests", "云端为空", "初始化内置 " + n + " 个委托");
        toast("已自动将内置 " + n + " 个委托同步至云端！", "ok");
        resolve(true);
      } catch (err) {
        handleFirestoreErr(err, "初始化默认委托");
        resolve(false);
      }
    };
    openModal("首次修改委托板：需先初始化云端", `<div class="space-y-3 text-sm font-bold">
      <p class="m-0">检测到云端 <code>quests</code> 集合为空（当前使用内置 8 个循环委托回退显示）。</p>
      <p class="m-0 text-[#9B2727]">若直接写入单个委托，刷新后内置 8 个任务将会消失。请先一键同步全量内置委托，再执行本次操作。</p>
      <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
        <button class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
        <button class="qb-btn qb-btn-sm qb-btn-teal" data-act="modal-confirm-ok">同步 8 个委托并继续</button>
      </div>
    </div>`);
  });
}

/** 保存单条委托任务文档并同步本地 state */
export async function saveQuestDoc(quest) {
  const clean = normalizeQuest(quest, quest.order || 99);
  clean.updatedAt = Date.now();
  clean.updatedBy = state.uid || "admin";
  const idx = state.quests.findIndex(x => x.id === clean.id);
  if (idx >= 0) state.quests[idx] = clean;
  else state.quests.push(clean);
  await fb.setDoc(fb.doc(db, "quests", clean.id), clean, { merge: true });
  state.questsCloudEmpty = false;
}

/** 删除单条委托任务文档并同步本地 state */
export async function deleteQuestDoc(questId) {
  state.quests = state.quests.filter(x => x.id !== questId);
  await fb.deleteDoc(fb.doc(db, "quests", questId));
}

/** 保存单科文档并刷新当前有效选择 */
export async function saveSubjectDoc(subj) {
  const clean = normalizeSubject(subj, subj.order || 99);
  clean.updatedAt = Date.now();
  clean.updatedBy = state.uid || "admin";
  const idx = state.subjects.findIndex(x => x.id === clean.id);
  if (idx >= 0) state.subjects[idx] = clean;
  else state.subjects.push(clean);
  await fb.setDoc(fb.doc(db, "subjects", clean.id), clean, { merge: true });
  state.subjectsCloudEmpty = false;
  ensureValidSelection();
}

/** 删除单科文档并刷新当前有效选择 */
export async function deleteSubjectDoc(subjId) {
  state.subjects = state.subjects.filter(x => x.id !== subjId);
  await fb.deleteDoc(fb.doc(db, "subjects", subjId));
  ensureValidSelection();
}

/** 保存完整题目文档（包含全部字段，防止覆盖成残缺文档） */
export async function saveFullQuestionDoc(q) {
  const full = Object.assign({}, q, {
    options: q.options.slice(),
    isActive: q.isActive !== false,
    updatedAt: Date.now(),
    updatedBy: state.uid || "admin"
  });
  const idx = state.questions.findIndex(x => x.id === full.id);
  if (idx >= 0) state.questions[idx] = full;
  else state.questions.push(full);
  await fb.setDoc(fb.doc(db, "questions", full.id), full, { merge: true });
  state.questionsCloudEmpty = false;
}

/** 批量新增或更新题目（按 400 条分片） */
export async function batchUpdateQuestions(items) {
  if (!items.length) return;
  items.forEach(q => {
    const idx = state.questions.findIndex(x => x.id === q.id);
    if (idx >= 0) state.questions[idx] = Object.assign({}, q);
  });
  for (let i = 0; i < items.length; i += 400) {
    const batch = fb.writeBatch(db);
    items.slice(i, i + 400).forEach(q => {
      batch.set(fb.doc(db, "questions", q.id), Object.assign({}, q, { updatedAt: Date.now(), updatedBy: state.uid || "admin" }), { merge: true });
    });
    await batch.commit();
  }
}

/** 批量删除指定 ID 的题目（按 400 条分片） */
export async function batchDeleteQuestions(ids) {
  if (!ids.length) return;
  const set = new Set(ids);
  state.questions = state.questions.filter(q => !set.has(q.id));
  for (let i = 0; i < ids.length; i += 400) {
    const batch = fb.writeBatch(db);
    ids.slice(i, i + 400).forEach(id => batch.delete(fb.doc(db, "questions", id)));
    await batch.commit();
  }
}

/** 写入管理操作审计日志 */
export async function logAdminAction(action, targetUserId, beforeVal, afterVal) {
  const entry = {
    adminId: state.uid || "admin",
    targetUserId: String(targetUserId || "-"),
    action,
    before: beforeVal,
    after: afterVal,
    createdAt: Date.now()
  };
  try {
    const ref = await fb.addDoc(fb.collection(db, "adminLogs"), entry);
    state.adminLogs.unshift(Object.assign({ id: ref.id }, entry));
  } catch (err) {
    console.warn("Log write skip:", err);
  }
}

/** 通过邀请码加入或创建学习小组 */
export async function joinGroupByCode(rawCode, silent) {
  const code = String(rawCode || "").trim().toUpperCase();
  if (!code || !fbReady) return;
  try {
    const qSnap = await fb.getDocs(fb.query(fb.collection(db, "groups"), fb.where("inviteCode", "==", code)));
    let gid;
    if (qSnap.empty) {
      const ref = await fb.addDoc(fb.collection(db, "groups"), {
        name: "学习小组 " + code,
        inviteCode: code,
        memberIds: [state.uid],
        createdBy: state.uid,
        createdAt: Date.now()
      });
      gid = ref.id;
    } else {
      gid = qSnap.docs[0].id;
      await fb.updateDoc(qSnap.docs[0].ref, { memberIds: fb.arrayUnion(state.uid) });
    }
    if (!state.profile.groupIds.includes(gid)) state.profile.groupIds.push(gid);
    await flushCloudUser();
    if (!silent) toast("已成功加入小组（" + code + "）！", "ok");
  } catch (err) {
    if (!silent) handleFirestoreErr(err, "加入小组");
  }
}