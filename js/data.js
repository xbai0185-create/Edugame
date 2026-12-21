/* =====================================================================
 * QuestBoard 智币棋盘 · js/data.js
 * 职责：存放 Firebase 配置、配色预设、头像/头像框、经济与周期参数、
 *       默认 4 科、64 道内置种子题、默认 8 个委托、后台菜单与安全规则模板。
 * 提示：以后只改默认题目、奖励数值、配色或头像框，只需编辑本文件。
 * ===================================================================== */

/** Firebase 项目连接配置（edugame-1d205，SDK v13.5.1） */
export const firebaseConfig = {
  apiKey: "AIzaSyDbkn_yol0gxX7L7Wanosamk0-7KXwkKxA",
  authDomain: "edugame-1d205.firebaseapp.com",
  projectId: "edugame-1d205",
  storageBucket: "edugame-1d205.firebasestorage.app",
  messagingSenderId: "214202638191",
  appId: "1:214202638191:web:4583d7af5179fc8e08529a",
  measurementId: "G-SPKHX4LHPY"
};

/** Firebase 官方 ESM CDN 基础路径 */
export const FB_SDK_BASE = "https://www.gstatic.com/firebasejs/13.5.1/";

/** 科目主题色预设（后台新增/编辑科目时供快捷选用） */
export const COLOR_PRESETS = [
  { label: "松石绿", color: "#2A9D8F", soft: "#E5F5F2" },
  { label: "陶土橙", color: "#E76F51", soft: "#FDECE7" },
  { label: "晴空蓝", color: "#3B82F6", soft: "#E8F1FE" },
  { label: "琥珀黄", color: "#D97706", soft: "#FEF3C7" },
  { label: "葡萄紫", color: "#7C5CBF", soft: "#F0EAFA" },
  { label: "莓果粉", color: "#DB2777", soft: "#FCE7F3" },
  { label: "森林青", color: "#059669", soft: "#D1FAE5" },
  { label: "石板灰", color: "#475569", soft: "#E2E8F0" }
];

/** 内置默认 4 科种子数据（当云端 subjects 集合为空时回退使用） */
export const DEFAULT_SUBJECTS = [
  { id: "math", name: "数学", icon: "🧮", color: "#2A9D8F", soft: "#E5F5F2", units: ["分数加减", "几何与面积", "方程与代数", "比例与百分数"], order: 1, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
  { id: "english", name: "英语", icon: "📘", color: "#E76F51", soft: "#FDECE7", units: ["核心词汇", "时态语法", "介词与句型", "日常交际"], order: 2, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
  { id: "science", name: "科学", icon: "🔬", color: "#3B82F6", soft: "#E8F1FE", units: ["宇宙与地球", "物质与能量", "生命世界", "力与光"], order: 3, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
  { id: "history", name: "历史", icon: "🏛️", color: "#D97706", soft: "#FEF3C7", units: ["古代文明", "发明与发现", "文化与名城", "世界近现代"], order: 4, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" }
];

/** 可选学生头像列表 */
export const AVATARS = ["🦊", "🐼", "🐱", "🐸", "🦉", "🦁", "🐧", "🐰", "🐻", "🚀", "🦄", "🐨"];

/** 盲盒头像框图鉴配置 */
export const FRAMES = [
  { id: "none", name: "素面纸框", rarity: "普通", css: "frame-none" },
  { id: "teal", name: "松石徽章框", rarity: "普通", css: "frame-teal" },
  { id: "terra", name: "陶土冒险框", rarity: "普通", css: "frame-terra" },
  { id: "gold", name: "芥末金牌框", rarity: "稀有", css: "frame-gold" },
  { id: "plum", name: "葡萄秘境框", rarity: "稀有", css: "frame-plum" },
  { id: "rainbow", name: "星虹传说框", rarity: "传说", css: "frame-rainbow" }
];

/** 默认学习小组信息 */
export const DEFAULT_GROUP = { id: "grp_study2026", name: "智币冲刺小队", inviteCode: "STUDY2026", memberIds: [] };

/** 题目难度对应的基础金币与经验奖励 */
export const DIFF_REWARD = {
  1: { coins: 10, xp: 15 },
  2: { coins: 15, xp: 25 },
  3: { coins: 25, xp: 40 }
};

/** 独立游戏页「智币小屋」时长兑换包（金币换秒数，主站与小屋共用） */
export const PLAYTIME_PACKS = [
  { id: "p3", label: "体验卡", minutes: 3, seconds: 180, coins: 10, badge: "入门" },
  { id: "p10", label: "畅玩卡", minutes: 10, seconds: 600, coins: 25, badge: "超值" },
  { id: "p20", label: "学霸卡", minutes: 20, seconds: 1200, coins: 45, badge: "最划算" }
];

/** 智币小屋花园种子配置（成长周期贴合 3～10 分钟游玩窗口） */
export const TOWN_SEEDS = [
  { id: "daisy", name: "太阳雏菊", icon: "🌼", cost: 0, growSec: 15, dewReward: 12, expReward: 10, desc: "免费 · 15秒成熟" },
  { id: "tulip", name: "奶油郁金香", icon: "🌷", cost: 8, growSec: 25, dewReward: 26, expReward: 18, desc: "8星露 · 25秒成熟" },
  { id: "berry", name: "莓果小灌木", icon: "🍓", cost: 16, growSec: 35, dewReward: 46, expReward: 28, desc: "16星露 · 35秒成熟" },
  { id: "star", name: "星辰夜兰", icon: "🌟", cost: 28, growSec: 45, dewReward: 78, expReward: 42, desc: "28星露 · 45秒成熟" }
];

/** 智币小屋装饰家具商店配置 */
export const TOWN_DECOR_ITEMS = [
  { id: "plant", name: "盆栽绿萝", icon: "🪴", cost: 20, bonus: "+2 心情上限", desc: "让小院充满生机" },
  { id: "bookshelf", name: "手账书架", icon: "📚", cost: 35, bonus: "+5% 经验", desc: "爱学习的宠物最聪明" },
  { id: "lamp", name: "暖光小台灯", icon: "🪔", cost: 50, bonus: "+5% 星露", desc: "夜晚也能暖烘烘" },
  { id: "pillow", name: "软萌云朵枕", icon: "🧸", cost: 65, bonus: "小憩 +15活力", desc: "抱着睡觉超香甜" },
  { id: "art", name: "彩虹挂画", icon: "🎨", cost: 90, bonus: "+8% 星露", desc: "墙壁立刻变得可爱" },
  { id: "sofa", name: "奶油懒人沙发", icon: "🛋️", cost: 120, bonus: "+10% 全部收益", desc: "小屋镇宅豪华单品" }
];

/** 委托板刷新周期与前台展示上限 */
export const QUEST_CYCLE_HOURS = 6;
export const QUEST_CYCLE_MS = QUEST_CYCLE_HOURS * 3600 * 1000;
export const QUEST_BOARD_LIMIT = 8;

/** 委托任务支持的追踪指标列表 */
export const QUEST_METRICS = [
  { id: "anyAttempt", label: "累计答题（任意科目）" },
  { id: "anyCorrect", label: "答对题目（任意科目）" },
  { id: "mathCorrect", label: "答对数学题" },
  { id: "englishCorrect", label: "答对英语题" },
  { id: "scienceCorrect", label: "答对科学题" },
  { id: "historyCorrect", label: "答对历史题" },
  { id: "revengeHit", label: "错题复仇成功" },
  { id: "examDone", label: "完成综合考卷" },
  { id: "streakBest", label: "本轮最高连对" },
  { id: "arcadePlay", label: "游玩街机小游戏" }
];

/** 内置默认 8 个循环委托任务种子 */
export const DEFAULT_QUEST_TEMPLATES = [
  { id: "q_warm_any", title: "全科探索热身", desc: "本轮累计答题 6 题（任意科目）", reward: 25, target: 6, metric: "anyAttempt", badge: "循环委托", order: 1, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
  { id: "q_math_hit", title: "数学精算委托", desc: "本轮答对 4 道数学题", reward: 30, target: 4, metric: "mathCorrect", badge: "科目委托", order: 2, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
  { id: "q_eng_hit", title: "英语词汇挑战", desc: "本轮答对 3 道英语题", reward: 25, target: 3, metric: "englishCorrect", badge: "科目委托", order: 3, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
  { id: "q_sci_hit", title: "科学实验观察", desc: "本轮答对 3 道科学题", reward: 25, target: 3, metric: "scienceCorrect", badge: "科目委托", order: 4, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
  { id: "q_his_hit", title: "历史时光寻踪", desc: "本轮答对 3 道历史题", reward: 25, target: 3, metric: "historyCorrect", badge: "科目委托", order: 5, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
  { id: "q_streak_3", title: "稳扎稳打连击", desc: "本轮达成 1 次 3 连对", reward: 35, target: 3, metric: "streakBest", badge: "进阶委托", order: 6, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
  { id: "q_revenge", title: "错题复仇悬赏", desc: "攻克 1 道错题池中的题目", reward: 30, target: 1, metric: "revengeHit", badge: "错题悬赏", order: 7, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
  { id: "q_exam", title: "综合副本通关", desc: "完成 1 套自定义综合考卷", reward: 60, target: 1, metric: "examDone", badge: "综合副本", order: 8, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" }
];

/** 管理后台左侧 7 大功能分页菜单 */
export const ADMIN_TABS = [
  { id: "subjects", ic: "🗂️", label: "科目与单元" },
  { id: "questions", ic: "📚", label: "题库管理" },
  { id: "quests", ic: "📌", label: "委托板管理" },
  { id: "import", ic: "📥", label: "批量导入" },
  { id: "players", ic: "👥", label: "玩家数据" },
  { id: "quality", ic: "📊", label: "质量统计" },
  { id: "logs", ic: "🧾", label: "操作日志" }
];

/** 后台操作日志类型显示元数据 */
export const LOG_ACTION_META = {
  seed_subjects: { label: "同步内置科目", cls: "pill-teal" },
  create_subject: { label: "新增科目", cls: "pill-teal" },
  update_subject: { label: "编辑科目", cls: "pill-gold" },
  toggle_subject: { label: "启停科目", cls: "pill-plum" },
  delete_subject: { label: "删除科目", cls: "pill-danger" },
  update_units: { label: "调整单元", cls: "pill-gold" },
  rename_unit: { label: "重命名单元", cls: "pill-gold" },
  delete_unit: { label: "删除单元", cls: "pill-danger" },
  seed_builtin_questions: { label: "同步内置题库", cls: "pill-teal" },
  create_question: { label: "新增单题", cls: "pill-teal" },
  update_question: { label: "编辑题目", cls: "pill-gold" },
  toggle_question: { label: "上下架题目", cls: "pill-plum" },
  delete_question: { label: "删除题目", cls: "pill-danger" },
  batch_import_questions: { label: "批量导入题目", cls: "pill-teal" },
  seed_quests: { label: "同步内置委托", cls: "pill-teal" },
  create_quest: { label: "新增委托", cls: "pill-teal" },
  update_quest: { label: "编辑委托", cls: "pill-gold" },
  toggle_quest: { label: "启停委托", cls: "pill-plum" },
  delete_quest: { label: "删除委托", cls: "pill-danger" },
  update_coins: { label: "调整玩家金币", cls: "pill-terra" }
};

/** 供个人中心一键复制的 Cloud Firestore 安全规则模板 */
export const FIRESTORE_RULES_TEMPLATE = [
  "rules_version = '2';",
  "service cloud.firestore {",
  "  match /databases/{database}/documents {",
  "    function isSignedIn() { return request.auth != null; }",
  "    function isOwner(uid) { return isSignedIn() && request.auth.uid == uid; }",
  "    function isAdmin() {",
  "      return isSignedIn() &&",
  "        get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin';",
  "    }",
  "",
  "    match /subjects/{subjectId} {",
  "      allow read: if isSignedIn() && (resource.data.isActive == true || isAdmin());",
  "      allow write: if isAdmin();",
  "    }",
  "",
  "    match /questions/{questionId} {",
  "      allow read: if isSignedIn() && (resource.data.isActive == true || isAdmin());",
  "      allow write: if isAdmin();",
  "    }",
  "",
  "    match /quests/{questId} {",
  "      allow read: if isSignedIn() && (resource.data.isActive == true || isAdmin());",
  "      allow write: if isAdmin();",
  "    }",
  "",
  "    match /users/{uid} {",
  "      allow read: if isOwner(uid) || isAdmin();",
  "      allow create: if isOwner(uid) && request.resource.data.role == 'player';",
  "      allow update: if isAdmin() || (isOwner(uid) && request.resource.data.role == resource.data.role);",
  "      allow delete: if isAdmin();",
  "      match /questionStats/{qid} { allow read, write: if isOwner(uid) || isAdmin(); }",
  "      match /subjectProgress/{subject} { allow read, write: if isOwner(uid) || isAdmin(); }",
  "    }",
  "",
  "    match /leaderboards/{subject}/entries/{uid} {",
  "      allow read: if isSignedIn();",
  "      allow write: if isOwner(uid) || isAdmin();",
  "    }",
  "",
  "    match /groups/{gid} {",
  "      allow read, create, update: if isSignedIn();",
  "      allow delete: if isAdmin();",
  "    }",
  "",
  "    match /adminLogs/{lid} {",
  "      allow read, write: if isAdmin();",
  "    }",
  "  }",
  "}"
].join("\n");

/** 构造单条默认选择题对象（模块内部辅助函数） */
function qRow(id, subjectId, subject, unit, difficulty, question, options, answerIndex, explanation) {
  return { id, subjectId, subject, unit, difficulty, type: "choice", question, options, answerIndex, explanation, isActive: true };
}

/** 内置 64 道选择题种子（带 subjectId 兼容字段，用于云端为空时的首次初始化） */
export const DEFAULT_QUESTIONS = [
  qRow("math_u1_001", "math", "数学", "分数加减", 2, "1/2 + 1/3 = ?", ["2/5", "5/6", "1/5", "3/6"], 1, "通分后得到 3/6 + 2/6 = 5/6。"),
  qRow("math_u1_002", "math", "数学", "分数加减", 1, "3/4 - 1/2 = ?", ["1/4", "2/2", "1/2", "2/4"], 0, "1/2 通分为 2/4，所以 3/4 - 2/4 = 1/4。"),
  qRow("math_u1_003", "math", "数学", "分数加减", 1, "2/5 + 1/5 = ?", ["3/10", "2/25", "3/5", "1/5"], 2, "同分母分数相加，分母不变分子相加得 3/5。"),
  qRow("math_u1_004", "math", "数学", "分数加减", 3, "5/6 - 1/4 = ?", ["4/2", "7/12", "5/12", "1/3"], 1, "最小公倍数是 12，通分得 10/12 - 3/12 = 7/12。"),
  qRow("math_u2_001", "math", "数学", "几何与面积", 1, "长方形长 8cm、宽 5cm，面积是多少？", ["26 cm²", "40 cm²", "13 cm²", "80 cm²"], 1, "长方形面积 = 长 × 宽 = 8 × 5 = 40 cm²。"),
  qRow("math_u2_002", "math", "数学", "几何与面积", 2, "三角形底 6cm、高 4cm，面积是多少？", ["24 cm²", "10 cm²", "12 cm²", "16 cm²"], 2, "三角形面积 = 底 × 高 ÷ 2 = 6 × 4 ÷ 2 = 12 cm²。"),
  qRow("math_u2_003", "math", "数学", "几何与面积", 1, "正方形边长 7cm，周长是多少？", ["14 cm", "49 cm", "21 cm", "28 cm"], 3, "正方形周长 = 边长 × 4 = 7 × 4 = 28 cm。"),
  qRow("math_u2_004", "math", "数学", "几何与面积", 2, "一个圆的直径是 10cm，半径是多少？", ["5 cm", "20 cm", "3.14 cm", "10 cm"], 0, "半径 = 直径 ÷ 2 = 10 ÷ 2 = 5 cm。"),
  qRow("math_u3_001", "math", "数学", "方程与代数", 1, "若 x + 7 = 15，则 x = ?", ["22", "8", "7", "9"], 1, "两边同时减 7，得到 x = 15 - 7 = 8。"),
  qRow("math_u3_002", "math", "数学", "方程与代数", 1, "若 3x = 24，则 x = ?", ["21", "6", "8", "9"], 2, "两边同时除以 3，得到 x = 8。"),
  qRow("math_u3_003", "math", "数学", "方程与代数", 2, "化简 2a + 3a - a 得到：", ["4a", "5a", "6a", "3a"], 0, "合并同类项：(2 + 3 - 1)a = 4a。"),
  qRow("math_u3_004", "math", "数学", "方程与代数", 3, "若 2x - 5 = 11，则 x = ?", ["3", "6", "9", "8"], 3, "先加 5 得 2x = 16，再除以 2 得 x = 8。"),
  qRow("math_u4_001", "math", "数学", "比例与百分数", 1, "0.75 等于百分之几？", ["7.5%", "75%", "750%", "0.75%"], 1, "小数转百分数向右移两位并加 %，得到 75%。"),
  qRow("math_u4_002", "math", "数学", "比例与百分数", 2, "200 的 20% 是多少？", ["20", "40", "100", "400"], 1, "200 × 0.2 = 40。"),
  qRow("math_u4_003", "math", "数学", "比例与百分数", 2, "原价 100 元的商品打八折后的价格是：", ["20 元", "92 元", "80 元", "88 元"], 2, "八折即原价的 80%，100 × 0.8 = 80 元。"),
  qRow("math_u4_004", "math", "数学", "比例与百分数", 3, "3 : 4 等同于以下哪个比例？", ["6 : 9", "9 : 12", "4 : 3", "12 : 20"], 1, "前项与后项同乘 3 得 9 : 12。"),

  qRow("eng_u1_001", "english", "英语", "核心词汇", 1, '"curious" 的中文意思是？', ["好奇的", "生气的", "疲惫的", "粗心的"], 0, "curious 意为“好奇的、求知欲强的”。"),
  qRow("eng_u1_002", "english", "英语", "核心词汇", 1, '"library" 是指什么地方？', ["实验室", "图书馆", "体育馆", "餐厅"], 1, "library 是“图书馆”；实验室是 laboratory。"),
  qRow("eng_u1_003", "english", "英语", "核心词汇", 3, '"brave"（勇敢的）的反义词通常是？', ["strong", "kind", "cowardly", "fast"], 2, "cowardly 意为“胆怯的、懦弱的”。"),
  qRow("eng_u1_004", "english", "英语", "核心词汇", 2, '"celebrate" 最恰当的意思是？', ["忘记", "收集", "庆祝", "借出"], 2, "celebrate 表示“庆祝、庆贺”。"),
  qRow("eng_u2_001", "english", "英语", "时态语法", 1, "She ___ to school every day.", ["go", "goes", "going", "went"], 1, "一般现在时第三人称单数 She 后动词加 -es，用 goes。"),
  qRow("eng_u2_002", "english", "英语", "时态语法", 1, "They ___ football yesterday afternoon.", ["play", "plays", "played", "are playing"], 2, "yesterday 提示过去时，用 played。"),
  qRow("eng_u2_003", "english", "英语", "时态语法", 2, "Listen! The birds ___ in the tree.", ["sing", "sang", "are singing", "will sing"], 2, "Listen! 提示现在进行时，用 are singing。"),
  qRow("eng_u2_004", "english", "英语", "时态语法", 3, "I have ___ finished my homework.", ["already", "yesterday", "tomorrow", "ago"], 0, "现在完成时常与 already 搭配，表“已经”。"),
  qRow("eng_u3_001", "english", "英语", "介词与句型", 1, "The book is ___ the desk.（在桌子上）", ["in", "on", "under", "at"], 1, "表面接触的“在……上面”使用介词 on。"),
  qRow("eng_u3_002", "english", "英语", "介词与句型", 1, "We usually wake up ___ 7:00 a.m.", ["in", "on", "at", "to"], 2, "具体时刻前面用介词 at。"),
  qRow("eng_u3_003", "english", "英语", "介词与句型", 2, "There ___ two apples in the basket.", ["is", "are", "be", "am"], 1, "two apples 为复数，There be 句型用 are。"),
  qRow("eng_u3_004", "english", "英语", "介词与句型", 2, "This bag is heavier ___ that one.", ["then", "that", "than", "to"], 2, "比较级后使用 than（比）引出比较对象。"),
  qRow("eng_u4_001", "english", "英语", "日常交际", 1, '别人说 "Thank you very much!"，最礼貌的回应是：', ["Sorry.", "You're welcome!", "Goodbye.", "That's bad."], 1, "You're welcome! 意为“不客气”。"),
  qRow("eng_u4_002", "english", "英语", "日常交际", 1, '"How much is this pen?" 是在询问：', ["多少支笔", "笔是什么颜色", "这支笔多少钱", "笔在哪里"], 2, "How much is... 用来询问价格。"),
  qRow("eng_u4_003", "english", "英语", "日常交际", 2, "询问最喜欢的科目，正确说法是：", ["What is your favorite subject?", "Where is your subject?", "Who is your subject?", "When is your subject?"], 0, "询问“什么”使用疑问词 What。"),
  qRow("eng_u4_004", "english", "英语", "日常交际", 2, '"Could you pass me the ruler?" 的意思是：', ["你能借我橡皮吗？", "你能把尺子递给我吗？", "你有铅笔吗？", "这把尺子长吗？"], 1, "ruler 是“尺子”，pass me 是“递给我”。"),

  qRow("sci_u1_001", "science", "科学", "宇宙与地球", 1, "太阳系中体积最大的行星是？", ["地球", "土星", "木星", "火星"], 2, "木星是太阳系最大的气态巨行星。"),
  qRow("sci_u1_002", "science", "科学", "宇宙与地球", 1, "地球自转一周大约需要多长时间？", ["24 小时", "7 天", "30 天", "365 天"], 0, "地球自转一周约为 24 小时，形成昼夜交替。"),
  qRow("sci_u1_003", "science", "科学", "宇宙与地球", 2, "月亮本身会发光吗？", ["会，像太阳一样", "不会，反射太阳光", "只在满月时发光", "只在冬天发光"], 1, "月球本身不发光，我们看到的是它反射的太阳光。"),
  qRow("sci_u1_004", "science", "科学", "宇宙与地球", 3, "地球上引发四季更替的主要原因是：", ["地球自转速度变化", "地轴倾斜并绕太阳公转", "月球引力变化", "太阳大小变化"], 1, "地轴倾斜加上公转使太阳直射点在南北回归线间移动。"),
  qRow("sci_u2_001", "science", "科学", "物质与能量", 1, "标准大气压下，水的沸点是？", ["0℃", "50℃", "100℃", "120℃"], 2, "标准大气压下水 0℃ 结冰、100℃ 沸腾。"),
  qRow("sci_u2_002", "science", "科学", "物质与能量", 2, "冰融化成水的物态变化叫做：", ["凝固", "熔化", "汽化", "液化"], 1, "固态变为液态的过程叫熔化（吸热）。"),
  qRow("sci_u2_003", "science", "科学", "物质与能量", 2, "声音在哪种介质中传播速度最快？", ["真空", "空气", "水", "钢铁"], 3, "声速通常为固体 > 液体 > 气体，真空不能传声。"),
  qRow("sci_u2_004", "science", "科学", "物质与能量", 1, "下列哪种材料通常是电的良导体？", ["铜线", "干燥木头", "塑料", "橡胶"], 0, "金属铜导电性能好，常用于制作电线。"),
  qRow("sci_u3_001", "science", "科学", "生命世界", 2, "植物进行光合作用主要依靠细胞中的什么？", ["叶绿体", "细胞壁", "气孔", "导管"], 0, "叶绿体含有叶绿素，是光合作用的场所。"),
  qRow("sci_u3_002", "science", "科学", "生命世界", 1, "人体血液循环的核心动力器官是？", ["肺", "胃", "心脏", "肝脏"], 2, "心脏像水泵一样不断搏动推动血液循环。"),
  qRow("sci_u3_003", "science", "科学", "生命世界", 1, "植物光合作用会释放出哪种气体？", ["二氧化碳", "氮气", "氧气", "氢气"], 2, "植物吸收二氧化碳和水，产生有机物并释放氧气。"),
  qRow("sci_u3_004", "science", "科学", "生命世界", 2, "在食物链“草 → 兔 → 狐”中，生产者是？", ["草", "兔", "狐", "阳光"], 0, "绿色植物能自己制造有机物，属于生产者。"),
  qRow("sci_u4_001", "science", "科学", "力与光", 2, "彩虹的形成主要是由于光的什么现象？", ["直线传播", "色散（折射）", "磁化", "反射消失"], 1, "阳光进入小水滴发生折射和反射导致色散形成彩虹。"),
  qRow("sci_u4_002", "science", "科学", "力与光", 1, "苹果成熟后会落向地面，这是因为受到：", ["磁力", "浮力", "地球重力", "弹力"], 2, "地球吸引物体产生的力叫做重力，方向竖直向下。"),
  qRow("sci_u4_003", "science", "科学", "力与光", 1, "在同一均匀介质中，光是沿什么路径传播的？", ["曲线", "折线", "直线", "圆周"], 2, "光在同种均匀介质中沿直线传播。"),
  qRow("sci_u4_004", "science", "科学", "力与光", 2, "鞋底带花纹可以增加什么以防滑倒？", ["重力", "摩擦力", "浮力", "推力"], 1, "凹凸花纹增大接触面粗糙程度，从而增大摩擦力。"),

  qRow("his_u1_001", "history", "历史", "古代文明", 1, "古埃及文明的标志性巨型陵墓建筑是？", ["空中花园", "金字塔", "泰姬陵", "斗兽场"], 1, "金字塔是古埃及法老的陵墓。"),
  qRow("his_u1_002", "history", "历史", "古代文明", 2, "古代陆上丝绸之路的起点通常被认为是：", ["长安（今西安）", "洛阳", "北京", "成都"], 0, "西汉张骞通西域后，长安成为丝绸之路的东方起点。"),
  qRow("his_u1_003", "history", "历史", "古代文明", 1, "中国古代四大发明不包括以下哪一项？", ["造纸术", "指南针", "印刷术", "蒸汽机"], 3, "蒸汽机是工业革命时期欧洲改进的动力机械。"),
  qRow("his_u1_004", "history", "历史", "古代文明", 2, "秦始皇统一六国后，统一推行的标准文字是：", ["甲骨文", "小篆", "楷书", "行书"], 1, "秦朝推行“书同文”，以小篆作为全国规范文字。"),
  qRow("his_u2_001", "history", "历史", "发明与发现", 1, "改进造纸术、推动文化传播的东汉人物是？", ["蔡伦", "张衡", "毕昇", "祖冲之"], 0, "东汉蔡伦总结前人经验改进造纸工艺。"),
  qRow("his_u2_002", "history", "历史", "发明与发现", 2, "发明泥活字印刷术的北宋工匠是？", ["沈括", "毕昇", "郭守敬", "李时珍"], 1, "北宋毕昇发明活字印刷术，大幅提高印刷效率。"),
  qRow("his_u2_003", "history", "历史", "发明与发现", 1, "明代主持七下西洋的著名航海家是？", ["鉴真", "玄奘", "郑和", "戚继光"], 2, "明成祖派遣郑和七次下西洋，远达东非海岸。"),
  qRow("his_u2_004", "history", "历史", "发明与发现", 2, "改进实用蒸汽机、推动工业革命的是？", ["瓦特", "牛顿", "爱迪生", "法拉第"], 0, "詹姆斯·瓦特改进了蒸汽机，开启蒸汽时代。"),
  qRow("his_u3_001", "history", "历史", "文化与名城", 2, "《史记》的作者是西汉著名史学家：", ["班固", "司马迁", "司马光", "孔子"], 1, "司马迁撰写了中国第一部纪传体通史《史记》。"),
  qRow("his_u3_002", "history", "历史", "文化与名城", 1, "被誉为“诗仙”的唐代大诗人是？", ["杜甫", "白居易", "李白", "王维"], 2, "李白诗风豪放飘逸，被称为“诗仙”；杜甫是“诗圣”。"),
  qRow("his_u3_003", "history", "历史", "文化与名城", 1, "古代奥林匹克运动会起源于哪个国家？", ["古希腊", "古罗马", "古埃及", "古巴比伦"], 0, "古代奥运会始于公元前 776 年古希腊奥林匹亚。"),
  qRow("his_u3_004", "history", "历史", "文化与名城", 2, "北京故宫（紫禁城）最初大规模兴建于哪个朝代？", ["唐朝", "宋朝", "元朝", "明朝"], 3, "明成祖朱棣于 1406 年下令营造紫禁城。"),
  qRow("his_u4_001", "history", "历史", "世界近现代", 2, "文艺复兴运动最早兴起于欧洲的哪个国家？", ["英国", "法国", "意大利", "德国"], 2, "14 世纪文艺复兴首先在意大利佛罗伦萨等城邦兴起。"),
  qRow("his_u4_002", "history", "历史", "世界近现代", 2, "提出“日心说”的天文学家是？", ["哥白尼", "托勒密", "达尔文", "门捷列夫"], 0, "波兰天文学家哥白尼在《天体运行论》中提出日心说。"),
  qRow("his_u4_003", "history", "历史", "世界近现代", 2, "1969 年人类首次登上月球的是哪个任务？", ["阿波罗 11 号", "东方 1 号", "旅行者 1 号", "嫦娥 1 号"], 0, "阿波罗 11 号宇航员阿姆斯特朗率先踏上月球。"),
  qRow("his_u4_004", "history", "历史", "世界近现代", 1, "1945 年成立的维护世界和平的重要国际组织是？", ["联合国", "欧盟", "国际奥委会", "世界贸易组织"], 0, "1945 年 10 月《联合国宪章》正式生效。")
];