/* 1. Firebase 配置与非阻塞动态加载（项目：edugame-1d205，SDK v13.5.1） */
    const firebaseConfig = {
      apiKey: "AIzaSyDbkn_yol0gxX7L7Wanosamk0-7KXwkKxA",
      authDomain: "edugame-1d205.firebaseapp.com",
      projectId: "edugame-1d205",
      storageBucket: "edugame-1d205.firebasestorage.app",
      messagingSenderId: "214202638191",
      appId: "1:214202638191:web:4583d7af5179fc8e08529a",
      measurementId: "G-SPKHX4LHPY"
    };

    const FB_SDK_BASE = "https://www.gstatic.com/firebasejs/13.5.1/";
    let fb = null;
    let fbApp = null;
    let auth = null;
    let db = null;
    let googleProvider = null;
    let fbReady = false;
    let fbStatus = "loading"; // "loading" | "ready" | "error"
    let fbAuthBound = false;

    const fbInitPromise = Promise.all([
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

    /* 2. 基础常量、默认科目种子与安全规则模板 */
    const COLOR_PRESETS = [
      { label: "松石绿", color: "#2A9D8F", soft: "#E5F5F2" },
      { label: "陶土橙", color: "#E76F51", soft: "#FDECE7" },
      { label: "晴空蓝", color: "#3B82F6", soft: "#E8F1FE" },
      { label: "琥珀黄", color: "#D97706", soft: "#FEF3C7" },
      { label: "葡萄紫", color: "#7C5CBF", soft: "#F0EAFA" },
      { label: "莓果粉", color: "#DB2777", soft: "#FCE7F3" },
      { label: "森林青", color: "#059669", soft: "#D1FAE5" },
      { label: "石板灰", color: "#475569", soft: "#E2E8F0" }
    ];

    const DEFAULT_SUBJECTS = [
      { id: "math", name: "数学", icon: "🧮", color: "#2A9D8F", soft: "#E5F5F2", units: ["分数加减", "几何与面积", "方程与代数", "比例与百分数"], order: 1, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
      { id: "english", name: "英语", icon: "📘", color: "#E76F51", soft: "#FDECE7", units: ["核心词汇", "时态语法", "介词与句型", "日常交际"], order: 2, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
      { id: "science", name: "科学", icon: "🔬", color: "#3B82F6", soft: "#E8F1FE", units: ["宇宙与地球", "物质与能量", "生命世界", "力与光"], order: 3, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
      { id: "history", name: "历史", icon: "🏛️", color: "#D97706", soft: "#FEF3C7", units: ["古代文明", "发明与发现", "文化与名城", "世界近现代"], order: 4, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" }
    ];

    const AVATARS = ["🦊", "🐼", "🐱", "🐸", "🦉", "🦁", "🐧", "🐰", "🐻", "🚀", "🦄", "🐨"];
    const FRAMES = [
      { id: "none", name: "素面纸框", rarity: "普通", css: "frame-none" },
      { id: "teal", name: "松石徽章框", rarity: "普通", css: "frame-teal" },
      { id: "terra", name: "陶土冒险框", rarity: "普通", css: "frame-terra" },
      { id: "gold", name: "芥末金牌框", rarity: "稀有", css: "frame-gold" },
      { id: "plum", name: "葡萄秘境框", rarity: "稀有", css: "frame-plum" },
      { id: "rainbow", name: "星虹传说框", rarity: "传说", css: "frame-rainbow" }
    ];
    const DEFAULT_GROUP = { id: "grp_study2026", name: "智币冲刺小队", inviteCode: "STUDY2026", memberIds: [] };
    const DIFF_REWARD = { 1: { coins: 10, xp: 15 }, 2: { coins: 15, xp: 25 }, 3: { coins: 25, xp: 40 } };
    const QUEST_CYCLE_HOURS = 6;
    const QUEST_CYCLE_MS = QUEST_CYCLE_HOURS * 3600 * 1000;
    const QUEST_BOARD_LIMIT = 8;
    const QUEST_METRICS = [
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
    const DEFAULT_QUEST_TEMPLATES = [
      { id: "q_warm_any", title: "全科探索热身", desc: "本轮累计答题 6 题（任意科目）", reward: 25, target: 6, metric: "anyAttempt", badge: "循环委托", order: 1, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
      { id: "q_math_hit", title: "数学精算委托", desc: "本轮答对 4 道数学题", reward: 30, target: 4, metric: "mathCorrect", badge: "科目委托", order: 2, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
      { id: "q_eng_hit", title: "英语词汇挑战", desc: "本轮答对 3 道英语题", reward: 25, target: 3, metric: "englishCorrect", badge: "科目委托", order: 3, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
      { id: "q_sci_hit", title: "科学实验观察", desc: "本轮答对 3 道科学题", reward: 25, target: 3, metric: "scienceCorrect", badge: "科目委托", order: 4, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
      { id: "q_his_hit", title: "历史时光寻踪", desc: "本轮答对 3 道历史题", reward: 25, target: 3, metric: "historyCorrect", badge: "科目委托", order: 5, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
      { id: "q_streak_3", title: "稳扎稳打连击", desc: "本轮达成 1 次 3 连对", reward: 35, target: 3, metric: "streakBest", badge: "进阶委托", order: 6, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
      { id: "q_revenge", title: "错题复仇悬赏", desc: "攻克 1 道错题池中的题目", reward: 30, target: 1, metric: "revengeHit", badge: "错题悬赏", order: 7, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" },
      { id: "q_exam", title: "综合副本通关", desc: "完成 1 套自定义综合考卷", reward: 60, target: 1, metric: "examDone", badge: "综合副本", order: 8, isActive: true, updatedAt: 1766200000000, updatedBy: "builtin" }
    ];
    const ADMIN_TABS = [
      { id: "subjects", ic: "🗂️", label: "科目与单元" },
      { id: "questions", ic: "📚", label: "题库管理" },
      { id: "quests", ic: "📌", label: "委托板管理" },
      { id: "import", ic: "📥", label: "批量导入" },
      { id: "players", ic: "👥", label: "玩家数据" },
      { id: "quality", ic: "📊", label: "质量统计" },
      { id: "logs", ic: "🧾", label: "操作日志" }
    ];
    const LOG_ACTION_META = {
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

    const FIRESTORE_RULES_TEMPLATE = [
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

    /* 3. 内置 64 道选择题种子（带 subjectId 兼容字段，用于云端为空时的首次初始化） */
    function qRow(id, subjectId, subject, unit, difficulty, question, options, answerIndex, explanation) {
      return { id, subjectId, subject, unit, difficulty, type: "choice", question, options, answerIndex, explanation, isActive: true };
    }

    const DEFAULT_QUESTIONS = [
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

    /* 4. 全局状态 */
    const state = {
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

    let unsubLB = null;
    let cloudSaveTimer = null;
    let audioCtx = null;

    /* 5. 基础工具函数（安全转义、颜色柔化、动态科目索引、弹窗与音效） */
    function esc(s) {
      return String(s == null ? "" : s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function hexToSoft(hex) {
      const m = String(hex || "").trim().match(/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
      if (!m) return "#F3EAD8";
      const r = Math.round(parseInt(m[1], 16) * 0.14 + 255 * 0.86);
      const g = Math.round(parseInt(m[2], 16) * 0.14 + 255 * 0.86);
      const b = Math.round(parseInt(m[3], 16) * 0.14 + 255 * 0.86);
      return "#" + [r, g, b].map(x => x.toString(16).padStart(2, "0")).join("");
    }

    function tsToMs(val) {
      if (!val) return Date.now();
      if (typeof val === "number") return val;
      if (typeof val.toMillis === "function") return val.toMillis();
      if (typeof val.seconds === "number") return val.seconds * 1000;
      const t = Date.parse(val);
      return isNaN(t) ? Date.now() : t;
    }

    function formatLogSummary(v) {
      if (v === undefined || v === null || v === "") return "-";
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v);
      try {
        const s = JSON.stringify(v);
        return s.length > 120 ? s.slice(0, 120) + "…" : s;
      } catch (e) {
        return String(v);
      }
    }

    function normalizeSubject(raw, fallbackOrder) {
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

    function cloneDefaultSubjects() {
      return DEFAULT_SUBJECTS.map((s, i) => normalizeSubject(Object.assign({}, s, { units: s.units.slice() }), i + 1));
    }

    function allSubjects() {
      return state.subjects.slice().sort((a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name, "zh-CN"));
    }

    function visibleSubjects() {
      return allSubjects().filter(s => s.isActive !== false);
    }

    function getSubjById(id) {
      if (!id) return null;
      return state.subjects.find(s => s.id === id) || null;
    }

    function getSubjByName(name) {
      const target = String(name || "").trim();
      if (!target) return null;
      return state.subjects.find(s => s.name === target) || null;
    }

    function getSubjByQuestion(q) {
      if (!q) return null;
      if (q.subjectId) {
        const byId = getSubjById(q.subjectId);
        if (byId) return byId;
      }
      return getSubjByName(q.subject);
    }

    function ensureValidSelection() {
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

    function todayKey() {
      const d = new Date();
      return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    }

    function weekKey() {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      const t = new Date(d);
      t.setDate(t.getDate() + 4 - (t.getDay() || 7));
      const y0 = new Date(t.getFullYear(), 0, 1);
      const w = Math.ceil((((t - y0) / 86400000) + 1) / 7);
      return t.getFullYear() + "-W" + String(w).padStart(2, "0");
    }

    function stageInfo(xp) {
      const val = xp || 0;
      const lv = Math.min(10, Math.floor(val / 120) + 1);
      const titles = ["新手旅人", "见习学徒", "寻路棋手", "徽章猎手", "破关达人", "智币骑士", "博学导师", "迷宫大师", "传说学者", "棋盘宗师"];
      const base = (lv - 1) * 120;
      const pct = lv >= 10 ? 100 : Math.min(100, Math.round(((val - base) / 120) * 100));
      return { lv, title: titles[lv - 1], pct, nextXP: lv < 10 ? lv * 120 : val };
    }

    function frameCss(frameId) {
      const f = FRAMES.find(x => x.id === frameId) || FRAMES[0];
      return f.css;
    }

    function copyText(text, okMsg) {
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

    function downloadTextFile(filename, content, mime, withBom) {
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

    function toast(msg, kind) {
      const root = document.getElementById("toast-root");
      if (!root) return;
      const el = document.createElement("div");
      const bg = kind === "bad" ? "bg-[#FDEAEA] text-[#8C1F1F]" : (kind === "gold" ? "bg-[#FFF6DC]" : "bg-[#E5F5F2] text-[#0F574F]");
      el.className = "toast-msg " + bg;
      el.textContent = msg;
      root.appendChild(el);
      setTimeout(() => el.remove(), 3400);
    }

    function showFbBanner(msg) {
      const banner = document.getElementById("fb-alert-banner");
      const text = document.getElementById("fb-alert-text");
      if (banner && text) {
        text.textContent = msg;
        banner.classList.remove("hidden");
      }
    }

    function openModal(title, bodyHtml, widthClass) {
      const root = document.getElementById("modal-root");
      if (!root) return;
      root.innerHTML = `<div class="fixed inset-0 z-[100] bg-[#1E2433]/55 flex items-center justify-center p-3 sm:p-4" data-act="modal-bg">
        <div class="qb-card w-full ${widthClass || "max-w-md"} max-h-[90dvh] flex flex-col bg-[#FFFDF9] overflow-hidden">
          <div class="shrink-0 flex items-center justify-between gap-2 px-5 py-3.5 border-b-2 border-[#F3EAD8]">
            <h3 class="text-base sm:text-lg font-black m-0">${esc(title)}</h3>
            <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="close-modal">关闭</button>
          </div>
          <div class="flex-1 min-h-0 qb-scroll p-5 pt-4">${bodyHtml}</div>
        </div>
      </div>`;
    }

    function closeModal() {
      const root = document.getElementById("modal-root");
      if (root) root.innerHTML = "";
    }

    function confirmModal(title, bodyHtml, okLabel, okClass, onConfirm) {
      window.__qbModalConfirmCb = onConfirm;
      openModal(title, `<div class="space-y-4">
        <div class="text-sm font-bold text-[#1E2433]">${bodyHtml}</div>
        <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
          <button class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
          <button class="qb-btn qb-btn-sm ${okClass || "qb-btn-danger"}" data-act="modal-confirm-ok">${esc(okLabel || "确认执行")}</button>
        </div>
      </div>`);
    }

    function playSfx(type) {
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

    function flyCoin(fromEl, text) {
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

    function emptySubjectProgress() {
      const o = {};
      const wk = weekKey();
      allSubjects().forEach(s => {
        o[s.id] = { xp: 0, stage: 1, unitsCleared: 0, correctCount: 0, attemptCount: 0, weeklyCorrect: 0, weekKey: wk, updatedAt: Date.now() };
      });
      return o;
    }

    function currentQuestCycle(ts) {
      return Math.floor((ts || Date.now()) / QUEST_CYCLE_MS);
    }

    function questCycleResetAt(cycle) {
      const c = typeof cycle === "number" ? cycle : currentQuestCycle();
      return (c + 1) * QUEST_CYCLE_MS;
    }

    function formatQuestCountdown(ms) {
      const totalSec = Math.max(0, Math.floor(ms / 1000));
      const h = Math.floor(totalSec / 3600);
      const m = Math.floor((totalSec % 3600) / 60);
      const s = totalSec % 60;
      return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
    }

    function normalizeQuest(raw, fallbackOrder) {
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

    function cloneDefaultQuests() {
      return DEFAULT_QUEST_TEMPLATES.map((q, i) => normalizeQuest(q, i + 1));
    }

    function allQuests() {
      return (state.quests || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.id).localeCompare(String(b.id)));
    }

    function activeQuestsForBoard() {
      return allQuests().filter(q => q.isActive !== false).slice(0, QUEST_BOARD_LIMIT);
    }

    function questMetricLabel(metric) {
      const found = QUEST_METRICS.find(m => m.id === metric);
      return found ? found.label : metric;
    }

    function isQuestMetricSubjDisabled(metric) {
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

    function freshDailyQuests() {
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

    function makeNewProfile(nickname, role, avatar, email) {
      return {
        nickname: nickname || "新探险家",
        email: email || "",
        avatar: avatar || "🦊",
        avatarFrame: "none",
        role: role || "player",
        coins: 50,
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

    function ensureDailyFresh() {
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

    function ensureWeekFresh(sp) {
      const wk = weekKey();
      if (sp.weekKey !== wk) {
        sp.weekKey = wk;
        sp.weeklyCorrect = 0;
      }
    }

    function activeQuestions() {
      return state.questions.filter(q => q && q.isActive !== false);
    }

    function visibleActiveQuestions() {
      const visIds = new Set(visibleSubjects().map(s => s.id));
      return activeQuestions().filter(q => {
        const s = getSubjByQuestion(q);
        return s && visIds.has(s.id);
      });
    }

    function wrongPool() {
      return visibleActiveQuestions().filter(q => state.questionStats[q.id] && state.questionStats[q.id].lastCorrect === false);
    }

    function claimableQuestCount() {
      if (!state.profile) return 0;
      ensureDailyFresh();
      const dq = state.profile.dailyQuests;
      return activeQuestsForBoard().filter(t => (dq.metrics[t.metric] || 0) >= t.target && !dq.claimed[t.id]).length;
    }

    function unitMastery(subjId, unitName) {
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

    function countUnitsCleared(subjId) {
      const subj = getSubjById(subjId);
      if (!subj || !subj.units.length) return 0;
      return subj.units.filter(u => unitMastery(subjId, u).pct >= 75).length;
    }

    function applySubjectTheme() {
      const s = getSubjById(state.subject) || visibleSubjects()[0] || allSubjects()[0];
      if (!s) return;
      document.documentElement.style.setProperty("--accent", s.color);
      document.documentElement.style.setProperty("--accent-soft", s.soft);
    }

    function updateTopCounters() {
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

    /* 6. Firebase Auth & Firestore 云端同步层 */
    function bindCloudAuthObserver() {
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

    function mapAuthError(err) {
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

    function handleFirestoreErr(err, label) {
      const c = (err && err.code) || "";
      console.warn("[Firestore " + label + "]", c, err);
      if (c === "permission-denied") {
        showFbBanner("Cloud Firestore 权限被拒绝：请前往 Firebase 控制台 → Firestore Database → Rules 更新新版安全规则并发布（含 subjects 规则，可在个人中心一键复制）。");
      } else if (c === "not-found" || c === "failed-precondition") {
        showFbBanner("尚未检测到 Cloud Firestore 数据库或缺少索引：请检查 Firebase 控制台 → Firestore Database 状态。");
      }
    }

    function scheduleSave(immediate) {
      if (!state.uid || !state.profile) return;
      state.profile.lastActiveAt = Date.now();
      clearTimeout(cloudSaveTimer);
      if (immediate) flushCloudUser();
      else cloudSaveTimer = setTimeout(flushCloudUser, 550);
    }

    async function flushCloudUser() {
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

    async function syncCloudLeaderboardEntry(subjId) {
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

    async function saveQuestionStatRemote(qid, st) {
      if (!db || !state.uid || !fbReady) return;
      try {
        await fb.setDoc(fb.doc(db, "users", state.uid, "questionStats", qid), st, { merge: true });
      } catch (err) {
        console.warn("qStat skip:", err && err.code);
      }
    }

    function subscribeLeaderboard(subjId) {
      if (unsubLB) {
        try { unsubLB(); } catch (e) {}
        unsubLB = null;
      }
      if (!subjId) { state.leaderboardRows = []; return; }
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

    async function loadCloudSession(fbUser) {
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

    /* 云端批量写入与防残缺文档保护 */
    async function seedSubjectsBatch(list) {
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

    async function ensureCloudSubjectsInitialized() {
      if (!state.subjectsCloudEmpty) return true;
      return new Promise(resolve => {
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

    async function ensureCloudQuestionsInitialized() {
      if (!state.questionsCloudEmpty) return true;
      return new Promise(resolve => {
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

    async function seedQuestionsBatch(list) {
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

    async function seedQuestsBatch(list) {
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

    async function ensureCloudQuestsInitialized() {
      if (!state.questsCloudEmpty) return true;
      return new Promise(resolve => {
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

    async function saveQuestDoc(quest) {
      const clean = normalizeQuest(quest, quest.order || 99);
      clean.updatedAt = Date.now();
      clean.updatedBy = state.uid || "admin";
      const idx = state.quests.findIndex(x => x.id === clean.id);
      if (idx >= 0) state.quests[idx] = clean;
      else state.quests.push(clean);
      await fb.setDoc(fb.doc(db, "quests", clean.id), clean, { merge: true });
      state.questsCloudEmpty = false;
    }

    async function deleteQuestDoc(questId) {
      state.quests = state.quests.filter(x => x.id !== questId);
      await fb.deleteDoc(fb.doc(db, "quests", questId));
    }

    async function saveSubjectDoc(subj) {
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

    async function deleteSubjectDoc(subjId) {
      state.subjects = state.subjects.filter(x => x.id !== subjId);
      await fb.deleteDoc(fb.doc(db, "subjects", subjId));
      ensureValidSelection();
    }

    async function saveFullQuestionDoc(q) {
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

    async function batchUpdateQuestions(items) {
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

    async function batchDeleteQuestions(ids) {
      if (!ids.length) return;
      const set = new Set(ids);
      state.questions = state.questions.filter(q => !set.has(q.id));
      for (let i = 0; i < ids.length; i += 400) {
        const batch = fb.writeBatch(db);
        ids.slice(i, i + 400).forEach(id => batch.delete(fb.doc(db, "questions", id)));
        await batch.commit();
      }
    }

    async function logAdminAction(action, targetUserId, beforeVal, afterVal) {
      const entry = { adminId: state.uid || "admin", targetUserId: String(targetUserId || "-"), action, before: beforeVal, after: afterVal, createdAt: Date.now() };
      try {
        const ref = await fb.addDoc(fb.collection(db, "adminLogs"), entry);
        state.adminLogs.unshift(Object.assign({ id: ref.id }, entry));
      } catch (err) {
        console.warn("Log write skip:", err);
      }
    }

    async function joinGroupByCode(rawCode, silent) {
      const code = String(rawCode || "").trim().toUpperCase();
      if (!code || !fbReady) return;
      try {
        const qSnap = await fb.getDocs(fb.query(fb.collection(db, "groups"), fb.where("inviteCode", "==", code)));
        let gid;
        if (qSnap.empty) {
          const ref = await fb.addDoc(fb.collection(db, "groups"), { name: "学习小组 " + code, inviteCode: code, memberIds: [state.uid], createdBy: state.uid, createdAt: Date.now() });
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

    /* 7. 智能选题与答题结算 */
    function clearCooldown() {
      if (state.cooldownTimer) {
        clearInterval(state.cooldownTimer);
        state.cooldownTimer = null;
      }
      state.cooldownLeft = 0;
    }

    function clearQuestTimer() {
      if (state.questTimer) {
        clearInterval(state.questTimer);
        state.questTimer = null;
      }
    }

    function syncQuestCountdownTimer() {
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

    function pickNextQuestion(forceId) {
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
        if (r <= 0) { chosen = candidates[i]; break; }
      }
      state.curQ = chosen;
      state.selectedIdx = null;
      state.answered = false;
      state.hintShown = false;
      state.lastFeedback = null;
    }

    function recordAnswer(q, isCorrect, sourceEl) {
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

    /* 8. 会话与路由管理 */
    function stopAllGames() {
      if (typeof state.gameCleanup === "function") {
        try { state.gameCleanup(); } catch (e) {}
        state.gameCleanup = null;
      }
      state.activeGame = null;
    }

    function cleanupSession() {
      stopAllGames();
      clearCooldown();
      clearQuestTimer();
      if (unsubLB) {
        try { unsubLB(); } catch (e) {}
        unsubLB = null;
      }
      clearTimeout(cloudSaveTimer);
    }

    function enterApp() {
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

    function goRoute(route) {
      if (route === "admin" && (!state.profile || state.profile.role !== "admin")) {
        toast("仅管理员账号可进入后台", "bad");
        return;
      }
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
      renderView();
      const vr = document.getElementById("view-root");
      if (vr) vr.scrollTop = 0;
    }

    /* 9. 渲染：云端登录注册门户（视口自适应） */
    function renderAuthGate() {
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

    async function handleAuthSubmit(e) {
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

    /* 10. 导航栏与主视图分发 */
    function renderNav() {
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

      document.getElementById("desktop-nav").innerHTML = items.map(it =>
        `<button class="nav-btn ${state.route === it.id ? "active" : ""}" data-act="go" data-route="${it.id}">${it.label}${it.badge ? `<span class="dot-badge">${it.badge}</span>` : ""}</button>`
      ).join("");

      const dockItems = [
        { id: "learn", ic: "📚", label: "学习" },
        { id: "quests", ic: "📌", label: "委托板", badge: qCnt },
        { id: "exam", ic: "📝", label: "组卷" },
        { id: "arcade", ic: "🕹️", label: "游乐厅" },
        { id: "more", ic: "⋯", label: "更多" }
      ];
      document.getElementById("mobile-dock").innerHTML = dockItems.map(it =>
        `<button class="dock-btn ${state.route === it.id ? "active" : ""}" data-act="${it.id === "more" ? "open-more" : "go"}" data-route="${it.id}">
          <span class="text-lg leading-none">${it.ic}</span><span>${it.label}</span>
          ${it.badge ? `<span class="dot-badge">${it.badge}</span>` : ""}
        </button>`
      ).join("");
    }

    function renderView() {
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

      if (state.route === "arcade") {
        if (state.activeGame === "coin") mountCoinGame();
        else if (state.activeGame === "brick") mountBrickGame();
      }
    }

    function renderSubjectBar() {
      const vis = visibleSubjects();
      if (!vis.length) return "";
      const sp = state.subjectProgress[state.subject] || { xp: 0 };
      const st = stageInfo(sp.xp || 0);
      return `<div class="shrink-0 flex flex-nowrap items-center gap-2 mb-[clamp(6px,1vh,12px)] pb-1 qb-scroll-x">
        ${vis.map(s => {
          const isAct = state.subject === s.id;
          const sty = isAct ? `background:${esc(s.color)};color:#fff;` : "";
          return `<button class="subj-chip ${isAct ? "active" : ""}" style="${sty}" data-act="pick-subj" data-subj="${esc(s.id)}">${esc(s.icon)} ${esc(s.name)}</button>`;
        }).join("")}
        <span class="qb-tag ml-auto shrink-0 whitespace-nowrap">Lv.${st.lv} ${st.title} · ${sp.xp || 0} XP</span>
      </div>`;
    }

    function buildQuestionSvg(q) {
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

    /* 11. 课程学习页、队列、委托板、组卷、游乐厅、排行榜、个人中心 */
    function renderLearn() {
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
                : `<button class="qb-btn qb-btn-sm qb-btn-teal" data-act="submit-ans" ${state.selectedIdx === null ? "disabled" : ""}>提交答案 (Enter)</button>`}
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

    function renderQueue() {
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

    function renderQuests() {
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

    function buildExamQuestions() {
      const cfg = state.examConfig;
      const subj = getSubjById(cfg.subject);
      if (!subj) return [];
      let pool = activeQuestions().filter(q => {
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

    /* 考卷单题模式辅助函数：统计跳过/未答、计算下一目标题号与统一交卷结算 */
    function examPendingIndices(ex) {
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

    function examNextTargetIndex(ex, fromIdx, preferPending) {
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

    function examFirstPendingIndex(ex, fromIdx) {
      const { skipped, unanswered } = examPendingIndices(ex);
      const start = typeof fromIdx === "number" ? fromIdx : -1;
      const skipAfter = skipped.find(i => i > start);
      if (skipAfter !== undefined) return skipAfter;
      if (skipped.length) return skipped[0];
      const unAfter = unanswered.find(i => i > start);
      if (unAfter !== undefined) return unAfter;
      return unanswered.length ? unanswered[0] : -1;
    }

    function submitExamNow() {
      const ex = state.examActive;
      if (!ex || ex.submitted) return;
      let correct = 0, baseCoins = 0, totalXP = 0;
      const unitStats = {};
      ex.questions.forEach(q => {
        const ok = ex.answers[q.id] === q.answerIndex;
        if (!unitStats[q.unit]) unitStats[q.unit] = { ok: 0, tot: 0 };
        unitStats[q.unit].tot++;
        if (ok) { correct++; unitStats[q.unit].ok++; baseCoins += (DIFF_REWARD[q.difficulty] || DIFF_REWARD[1]).coins; }
        totalXP += ok ? (DIFF_REWARD[q.difficulty] || DIFF_REWARD[1]).xp : 5;
        const prev = state.questionStats[q.id] || { attempts: 0, correctCount: 0, streak: 0, lastCorrect: true, lastAnsweredAt: 0, nextReviewAt: 0 };
        const nextSt = { attempts: prev.attempts + 1, correctCount: prev.correctCount + (ok ? 1 : 0), streak: ok ? prev.streak + 1 : 0, lastCorrect: ok, lastAnsweredAt: Date.now(), nextReviewAt: ok ? Date.now() + 86400000 : 0 };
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
      sp.xp += totalXP; sp.correctCount += correct; sp.attemptCount += ex.questions.length; sp.weeklyCorrect += correct; sp.stage = stageInfo(sp.xp).lv; sp.unitsCleared = countUnitsCleared(ex.subject);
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

    function renderExam() {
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
            <div class="flex flex-wrap gap-2 pt-1 pb-0.5 px-0.5">${navChips}</div>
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
              <div class="flex flex-nowrap gap-1.5 mb-2.5 qb-scroll-x pb-1">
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

    function renderArcade() {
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
            <div class="shrink-0 text-[11px] sm:text-xs font-bold text-[#5C6475]">操作：手指 / 鼠标在画布内左右拖动，或使用方向键 ← →</div>
          </div>`;
        } else if (state.activeGame === "brick") {
          stage = `<div class="qb-card flex-1 min-h-0 flex flex-col p-[clamp(10px,1.5vh,18px)] text-center overflow-hidden mr-1 mb-1">
            <div class="shrink-0 flex flex-wrap items-center justify-between gap-2">
              <b class="text-sm sm:text-lg">🧱 砖块冲冲冲</b>
              <span id="bk-hud" class="qb-pill pill-teal text-xs sm:text-sm">得分 0 · 剩余 24 块</span>
              <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="close-game">退出返回大厅</button>
            </div>
            <div class="game-cv-wrap"><canvas id="brick-cv" class="game-cv" width="480" height="320"></canvas></div>
            <div class="shrink-0 text-[11px] sm:text-xs font-bold text-[#5C6475]">操作：手指 / 鼠标拖动挡板，或使用方向键 ← →</div>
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

    /* 3 款完整小游戏引擎 */
    function mountCoinGame() {
      const cv = document.getElementById("coin-cv");
      const hud = document.getElementById("cg-hud");
      if (!cv) return;
      const ctx = cv.getContext("2d");
      let px = 210, score = 0, timeLeft = 30, running = true, raf = null, items = [], last = performance.now(), spawn = 0, keys = { l: false, r: false };
      const kd = e => { if (e.key === "ArrowLeft") keys.l = true; if (e.key === "ArrowRight") keys.r = true; };
      const ku = e => { if (e.key === "ArrowLeft") keys.l = false; if (e.key === "ArrowRight") keys.r = false; };
      const moveX = cx => { const r = cv.getBoundingClientRect(); px = Math.max(24, Math.min(456, ((cx - r.left) / r.width) * 480)); };
      const mm = e => { if (e.buttons || e.pointerType === "mouse") moveX(e.clientX); };
      const tm = e => { if (e.touches[0]) { e.preventDefault(); moveX(e.touches[0].clientX); } };
      window.addEventListener("keydown", kd);
      window.addEventListener("keyup", ku);
      cv.addEventListener("pointermove", mm);
      cv.addEventListener("touchmove", tm, { passive: false });

      function endCoinGame() {
        running = false;
        const reward = Math.min(20, Math.floor(score / 25));
        state.profile.coins = (state.profile.coins || 0) + reward;
        if (!state.profile.arcadeHighScores) state.profile.arcadeHighScores = { coin: 0, g2048: 0, brick: 0 };
        if (score > (state.profile.arcadeHighScores.coin || 0)) state.profile.arcadeHighScores.coin = score;
        scheduleSave(true);
        updateTopCounters();
        toast("金币雨结算：得分 " + score + "，返还 +" + reward + " 金币！", "gold");
        ctx.fillStyle = "rgba(30,36,51,0.75)"; ctx.fillRect(0, 0, 480, 320);
        ctx.fillStyle = "#FFFDF9"; ctx.font = "900 26px Fredoka, Noto Sans SC"; ctx.textAlign = "center";
        ctx.fillText("时间到！得分 " + score, 240, 148);
        ctx.font = "700 18px Fredoka, Noto Sans SC"; ctx.fillText("返还 +" + reward + " 金币 🎉", 240, 184);
      }

      function loop(now) {
        if (!running) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        timeLeft = Math.max(0, timeLeft - dt);
        if (keys.l) px = Math.max(24, px - 280 * dt);
        if (keys.r) px = Math.max(24, Math.min(456, px + 280 * dt));
        spawn += dt;
        if (spawn >= 0.42) {
          spawn = 0;
          const r = Math.random();
          items.push({ x: 24 + Math.random() * 432, y: -16, sp: 115 + Math.random() * 110, type: r < 0.16 ? "bomb" : (r < 0.34 ? "gem" : "coin") });
        }
        ctx.fillStyle = "#FFFDF5"; ctx.fillRect(0, 0, 480, 320);
        ctx.fillStyle = "#F4B942"; ctx.strokeStyle = "#1E2433"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.roundRect(px - 28, 274, 56, 26, 8); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#1E2433"; ctx.font = "700 13px sans-serif"; ctx.textAlign = "center"; ctx.fillText("接!", px, 292);
        items = items.filter(it => {
          it.y += it.sp * dt;
          ctx.font = "22px serif"; ctx.fillText(it.type === "bomb" ? "💣" : (it.type === "gem" ? "💎" : "🪙"), it.x, it.y);
          if (Math.abs(it.x - px) < 34 && it.y >= 262 && it.y <= 300) {
            if (it.type === "bomb") { score = Math.max(0, score - 20); playSfx("bad"); }
            else { score += it.type === "gem" ? 30 : 10; playSfx("coin"); }
            return false;
          }
          return it.y < 340;
        });
        if (hud) hud.textContent = "倒计时 " + Math.ceil(timeLeft) + "s · 得分 " + score;
        if (timeLeft <= 0) { endCoinGame(); return; }
        raf = requestAnimationFrame(loop);
      }
      raf = requestAnimationFrame(loop);
      state.gameCleanup = () => {
        running = false; cancelAnimationFrame(raf);
        window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku);
        cv.removeEventListener("pointermove", mm); cv.removeEventListener("touchmove", tm);
      };
    }

    function mountBrickGame() {
      const cv = document.getElementById("brick-cv");
      const hud = document.getElementById("bk-hud");
      if (!cv) return;
      const ctx = cv.getContext("2d");
      let pad = 200, bx = 240, by = 220, vx = 185, vy = -195, score = 0, running = true, raf = null, last = performance.now(), keys = { l: false, r: false };
      const colors = ["#E76F51", "#F4B942", "#2A9D8F", "#7C5CBF"];
      const bricks = [];
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 6; c++) bricks.push({ x: 24 + c * 74, y: 28 + r * 26, w: 66, h: 18, color: colors[r], alive: true });
      }
      const kd = e => { if (e.key === "ArrowLeft") keys.l = true; if (e.key === "ArrowRight") keys.r = true; };
      const ku = e => { if (e.key === "ArrowLeft") keys.l = false; if (e.key === "ArrowRight") keys.r = false; };
      const moveX = cx => { const r = cv.getBoundingClientRect(); pad = Math.max(40, Math.min(440, ((cx - r.left) / r.width) * 480)); };
      const mm = e => { if (e.buttons || e.pointerType === "mouse") moveX(e.clientX); };
      const tm = e => { if (e.touches[0]) { e.preventDefault(); moveX(e.touches[0].clientX); } };
      window.addEventListener("keydown", kd); window.addEventListener("keyup", ku);
      cv.addEventListener("pointermove", mm); cv.addEventListener("touchmove", tm, { passive: false });

      function finish(won) {
        running = false;
        const reward = Math.min(20, Math.floor(score / 15));
        state.profile.coins = (state.profile.coins || 0) + reward;
        if (!state.profile.arcadeHighScores) state.profile.arcadeHighScores = { coin: 0, g2048: 0, brick: 0 };
        if (score > (state.profile.arcadeHighScores.brick || 0)) state.profile.arcadeHighScores.brick = score;
        scheduleSave(true); updateTopCounters();
        toast((won ? "通关！" : "结束！") + " 得分 " + score + "，返还 +" + reward + " 币", "gold");
        ctx.fillStyle = "rgba(30,36,51,0.75)"; ctx.fillRect(0, 0, 480, 320);
        ctx.fillStyle = "#FFFDF9"; ctx.font = "900 24px Fredoka, Noto Sans SC"; ctx.textAlign = "center";
        ctx.fillText((won ? "🎉 全部击碎！" : "球掉出啦！") + " 得分 " + score, 240, 150);
        ctx.font = "700 17px Fredoka, Noto Sans SC"; ctx.fillText("返还 +" + reward + " 金币", 240, 184);
      }

      function loop(now) {
        if (!running) return;
        const dt = Math.min(0.04, (now - last) / 1000); last = now;
        if (keys.l) pad = Math.max(40, pad - 300 * dt);
        if (keys.r) pad = Math.min(440, pad + 300 * dt);
        bx += vx * dt; by += vy * dt;
        if (bx < 10 || bx > 470) vx = -vx;
        if (by < 10) vy = -vy;
        if (by >= 274 && by <= 292 && Math.abs(bx - pad) <= 46 && vy > 0) {
          vy = -Math.abs(vy);
          vx = (bx - pad) * 4.5;
          playSfx("tap");
        }
        let aliveCount = 0;
        bricks.forEach(b => {
          if (!b.alive) return;
          if (bx >= b.x - 6 && bx <= b.x + b.w + 6 && by >= b.y - 6 && by <= b.y + b.h + 6) {
            b.alive = false; vy = -vy; score += 15; playSfx("coin");
          } else aliveCount++;
        });
        ctx.fillStyle = "#FFFDF5"; ctx.fillRect(0, 0, 480, 320);
        ctx.strokeStyle = "#1E2433"; ctx.lineWidth = 2;
        bricks.forEach(b => { if (!b.alive) return; ctx.fillStyle = b.color; ctx.fillRect(b.x, b.y, b.w, b.h); ctx.strokeRect(b.x, b.y, b.w, b.h); });
        ctx.fillStyle = "#1E2433"; ctx.beginPath(); ctx.roundRect(pad - 42, 282, 84, 14, 7); ctx.fill();
        ctx.fillStyle = "#E76F51"; ctx.beginPath(); ctx.arc(bx, by, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (hud) hud.textContent = "得分 " + score + " · 剩余 " + aliveCount + " 块";
        if (aliveCount === 0) { finish(true); return; }
        if (by > 322) { finish(false); return; }
        raf = requestAnimationFrame(loop);
      }
      raf = requestAnimationFrame(loop);
      state.gameCleanup = () => {
        running = false; cancelAnimationFrame(raf);
        window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku);
        cv.removeEventListener("pointermove", mm); cv.removeEventListener("touchmove", tm);
      };
    }

    function init2048() {
      const b = Array(16).fill(0);
      add2048Tile(b); add2048Tile(b);
      state.g2048 = { board: b, score: 0 };
    }
    function add2048Tile(b) {
      const empty = [];
      b.forEach((v, i) => { if (!v) empty.push(i); });
      if (empty.length) b[empty[Math.floor(Math.random() * empty.length)]] = Math.random() < 0.85 ? 2 : 4;
    }
    function move2048(dir) {
      const g = state.g2048; if (!g) return;
      const old = g.board.slice();
      const slide = line => {
        const arr = line.filter(Boolean);
        for (let i = 0; i < arr.length - 1; i++) {
          if (arr[i] === arr[i + 1]) { arr[i] *= 2; g.score += arr[i]; arr.splice(i + 1, 1); }
        }
        while (arr.length < 4) arr.push(0);
        return arr;
      };
      for (let i = 0; i < 4; i++) {
        let line = [];
        for (let j = 0; j < 4; j++) {
          const idx = (dir === "left" || dir === "right") ? i * 4 + j : j * 4 + i;
          line.push(g.board[idx]);
        }
        if (dir === "right" || dir === "down") line.reverse();
        line = slide(line);
        if (dir === "right" || dir === "down") line.reverse();
        for (let j = 0; j < 4; j++) {
          const idx = (dir === "left" || dir === "right") ? i * 4 + j : j * 4 + i;
          g.board[idx] = line[j];
        }
      }
      if (g.board.some((v, i) => v !== old[i])) { add2048Tile(g.board); playSfx("tap"); renderView(); }
    }

    function renderRanking() {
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
          <div class="flex flex-nowrap gap-1.5 qb-scroll-x pb-1 max-w-full">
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
            <table class="w-full text-left border-collapse text-xs sm:text-sm min-w-[460px]">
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

    function renderProfile() {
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

    /* 12. 后台管理系统（6 大模块） */
    async function loadAdminData() {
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

    function countQuestionsForSubj(subj) {
      const all = state.questions.filter(q => (q.subjectId && q.subjectId === subj.id) || q.subject === subj.name);
      return { total: all.length, active: all.filter(q => q.isActive !== false).length };
    }

    function countQuestionsForUnit(subj, unitName) {
      return state.questions.filter(q => ((q.subjectId && q.subjectId === subj.id) || q.subject === subj.name) && q.unit === unitName).length;
    }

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

    function openQuestModal(existingQ) {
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
              <tr><th class="p-2.5">玩家</th><th class="p-2.5">邮箱 / UID</th><th class="p-2.5">角色</th><th class="p-2.5">金币</th><th class="p-2.5">答题数</th><th class="p-2.5">调币</th></tr>
            </thead>
            <tbody>
              ${rows.length === 0 ? `<tr><td colspan="6" class="p-6 text-center font-bold text-[#5C6475]">暂无匹配玩家</td></tr>`
                : rows.map(p => `<tr class="border-b border-[#F3EAD8]">
                  <td class="p-2.5 font-bold whitespace-nowrap">${esc(p.avatar || "🦊")} ${esc(p.nickname)}</td>
                  <td class="p-2.5 text-xs"><div>${esc(p.email || "-")}</div><code class="text-[10px] text-[#5C6475]">${esc((p.uid || "").slice(0, 14))}</code></td>
                  <td class="p-2.5 whitespace-nowrap"><span class="qb-tag">${p.role === "admin" ? "admin" : "player"}</span></td>
                  <td class="p-2.5 font-black whitespace-nowrap">🪙 ${p.coins || 0}</td>
                  <td class="p-2.5 whitespace-nowrap">${p.totalAnswered || 0}</td>
                  <td class="p-2.5 whitespace-nowrap space-x-1">
                    <button class="qb-btn qb-btn-xs qb-btn-teal" data-act="admin-add-coins" data-uid="${esc(p.uid)}" data-delta="50">+50</button>
                    <button class="qb-btn qb-btn-xs qb-btn-gold" data-act="admin-add-coins" data-uid="${esc(p.uid)}" data-delta="200">+200</button>
                    <button class="qb-btn qb-btn-xs qb-btn-terra" data-act="admin-add-coins" data-uid="${esc(p.uid)}" data-delta="-50">-50</button>
                  </td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>`;
    }

    function renderAdminQualityTab() {
      const subjs = allSubjects();
      const useGlobal = state.adminQualityScope === "global" && state.adminQualityAgg;
      const statsMap = useGlobal ? state.adminQualityAgg.byQid : state.questionStats;
      const rows = state.questions.filter(q => {
        if (state.adminQualitySubj === "ALL") return true;
        const s = getSubjByQuestion(q);
        return s && s.id === state.adminQualitySubj;
      }).map(q => {
        const st = statsMap[q.id] || { attempts: 0, correctCount: 0 };
        const att = st.attempts || 0;
        const cor = st.correctCount || 0;
        const acc = att ? Math.round((cor / att) * 100) : null;
        let label = "样本不足";
        let cls = "pill-sand";
        if (att >= 1) {
          if (acc < 30) { label = "偏难 / 疑似歧义"; cls = "pill-danger"; }
          else if (acc > 95 && att >= 2) { label = "偏简单"; cls = "pill-gold"; }
          else { label = "区分度良好"; cls = "pill-teal"; }
        }
        return { q, att, cor, acc, label, cls };
      }).sort((a, b) => (a.acc === null ? 999 : a.acc) - (b.acc === null ? 999 : b.acc) || b.att - a.att);

      const totAtt = rows.reduce((s, r) => s + r.att, 0);
      const totCor = rows.reduce((s, r) => s + r.cor, 0);
      const warnCnt = rows.filter(r => r.label === "偏难 / 疑似歧义").length;

      return `<div class="h-full min-h-0 flex flex-col gap-2.5 overflow-hidden">
        <div class="shrink-0 qb-card p-3 flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <select id="admin-qual-subj" class="qb-select w-auto min-w-[130px] py-1.5 text-xs sm:text-sm">
              <option value="ALL">全部科目</option>
              ${subjs.map(s => `<option value="${esc(s.id)}" ${state.adminQualitySubj === s.id ? "selected" : ""}>${esc(s.icon)} ${esc(s.name)}</option>`).join("")}
            </select>
            <span class="qb-pill pill-teal text-xs">均正确率 ${totAtt ? Math.round((totCor / totAtt) * 100) + "%" : "-"}</span>
            <span class="qb-pill pill-danger text-xs">偏难预警 ${warnCnt}</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button class="qb-btn qb-btn-xs ${!useGlobal ? "qb-btn-gold" : "qb-btn-sand"}" data-act="admin-quality-self">当前账号视角</button>
            <button class="qb-btn qb-btn-xs ${useGlobal ? "qb-btn-plum" : "qb-btn-sand"}" data-act="admin-aggregate-quality">📊 聚合全班数据</button>
          </div>
        </div>
        ${useGlobal ? `<div class="shrink-0 text-[11.5px] font-bold text-[#50368A] px-1">当前展示全班 ${state.adminQualityAgg.playerCount} 位玩家的真实作答聚合结果。</div>` : `<div class="shrink-0 text-[11.5px] font-bold text-[#5C6475] px-1">当前展示你的账号练习记录；点击右上角「聚合全班数据」即可统计所有玩家作答表现。</div>`}
        <div class="qb-card flex-1 min-h-0 qb-scroll overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs sm:text-sm min-w-[660px]">
            <thead class="bg-[#F3EAD8] border-b-2 border-[#1E2433] sticky top-0 z-10">
              <tr><th class="p-2.5">科目 / 单元</th><th class="p-2.5">题干</th><th class="p-2.5">作答</th><th class="p-2.5">正确率</th><th class="p-2.5">诊断建议</th></tr>
            </thead>
            <tbody>
              ${rows.map(r => `<tr class="border-b border-[#F3EAD8]">
                <td class="p-2.5 whitespace-nowrap font-bold">${esc(r.q.subject)}<div class="text-[11px] text-[#5C6475]">${esc(r.q.unit)}</div></td>
                <td class="p-2.5 max-w-[280px] truncate font-bold">${esc(r.q.question)}</td>
                <td class="p-2.5 whitespace-nowrap">${r.cor}/${r.att}</td>
                <td class="p-2.5 font-black whitespace-nowrap">${r.acc === null ? "-" : r.acc + "%"}</td>
                <td class="p-2.5 whitespace-nowrap"><span class="qb-pill text-[11px] py-0.5 ${r.cls}">${r.label}</span></td>
              </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>`;
    }

    function renderAdminLogsTab() {
      const f = state.adminLogFilter || "ALL";
      const rows = state.adminLogs.filter(l => f === "ALL" || l.action === f);
      return `<div class="h-full min-h-0 flex flex-col gap-2.5 overflow-hidden">
        <div class="shrink-0 flex flex-wrap items-center justify-between gap-2">
          <select id="admin-log-filter" class="qb-select w-auto min-w-[160px] py-1.5 text-xs sm:text-sm">
            <option value="ALL">全部操作类型</option>
            ${Object.entries(LOG_ACTION_META).map(([k, v]) => `<option value="${k}" ${f === k ? "selected" : ""}>${esc(v.label)}</option>`).join("")}
          </select>
          <button class="qb-btn qb-btn-xs qb-btn-sand" data-act="admin-refresh-logs">🔄 刷新日志</button>
        </div>
        <div class="qb-card flex-1 min-h-0 qb-scroll overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs sm:text-sm min-w-[660px]">
            <thead class="bg-[#F3EAD8] border-b-2 border-[#1E2433] sticky top-0 z-10">
              <tr><th class="p-2.5">时间</th><th class="p-2.5">操作</th><th class="p-2.5">对象</th><th class="p-2.5">变更前</th><th class="p-2.5">变更后</th></tr>
            </thead>
            <tbody>
              ${rows.length === 0 ? `<tr><td colspan="5" class="p-6 text-center font-bold text-[#5C6475]">暂无操作日志记录</td></tr>`
                : rows.map(l => {
                    const meta = LOG_ACTION_META[l.action] || { label: l.action, cls: "pill-sand" };
                    const dt = new Date(tsToMs(l.createdAt));
                    const ts = dt.toLocaleString("zh-CN", { hour12: false });
                    return `<tr class="border-b border-[#F3EAD8]">
                      <td class="p-2.5 whitespace-nowrap text-xs text-[#5C6475]">${esc(ts)}</td>
                      <td class="p-2.5 whitespace-nowrap"><span class="qb-pill text-[11px] py-0.5 ${meta.cls}">${esc(meta.label)}</span></td>
                      <td class="p-2.5 whitespace-nowrap text-xs"><code>${esc(l.targetUserId || "-")}</code></td>
                      <td class="p-2.5 text-xs max-w-[180px] truncate" title="${esc(formatLogSummary(l.before))}">${esc(formatLogSummary(l.before))}</td>
                      <td class="p-2.5 text-xs max-w-[180px] truncate" title="${esc(formatLogSummary(l.after))}">${esc(formatLogSummary(l.after))}</td>
                    </tr>`;
                  }).join("")}
            </tbody>
          </table>
        </div>
      </div>`;
    }

    function renderAdmin() {
      if (!state.profile || state.profile.role !== "admin") {
        return `<div class="view-fit justify-center"><div class="qb-card p-6 text-center font-black">无访问权限</div></div>`;
      }
      let content = "";
      if (state.adminTab === "subjects") content = renderAdminSubjectsTab();
      else if (state.adminTab === "questions") content = renderAdminQuestionsTab();
      else if (state.adminTab === "quests") content = renderAdminQuestsTab();
      else if (state.adminTab === "import") content = renderAdminImportTab();
      else if (state.adminTab === "players") content = renderAdminPlayersTab();
      else if (state.adminTab === "quality") content = renderAdminQualityTab();
      else content = renderAdminLogsTab();

      return `<div class="view-fit">
        <div class="view-head flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-[clamp(18px,2.4vh,23px)] font-black m-0">🛠️ 管理者后台（Admin）</h2>
            <div class="text-xs font-bold text-[#5C6475]">动态管理科目/单元、题库增删改查、批量 CSV/JSON 导入与玩家数据统计</div>
          </div>
          <span class="qb-pill pill-teal text-xs">☁️ 云端模式 · ${allSubjects().length} 科 · ${state.questions.length} 题</span>
        </div>

        <div class="admin-layout">
          <aside class="qb-card admin-side qb-scroll">
            <div class="admin-side-inner flex flex-col gap-1">
              ${ADMIN_TABS.map(t => `<button class="admin-tab ${state.adminTab === t.id ? "active" : ""}" data-act="admin-tab" data-tab="${t.id}"><span>${t.ic}</span><span>${t.label}</span></button>`).join("")}
            </div>
          </aside>
          <section class="admin-panel">${content}</section>
        </div>
      </div>`;
    }

    /* 13. 后台交互弹窗（新增/编辑科目、单元管理、新增/编辑题目） */
    function openSubjectModal(existingSubj) {
      const isNew = !existingSubj;
      const defColor = isNew ? COLOR_PRESETS[allSubjects().length % COLOR_PRESETS.length].color : existingSubj.color;
      openModal(isNew ? "新增学习科目" : "编辑科目：" + existingSubj.name, `<form id="subj-form" class="space-y-3 text-sm font-bold">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label class="block text-xs mb-1">科目 ID（英文/数字，创建后不可改）</label>
            <input name="id" class="qb-input py-1.5 text-sm" value="${esc(isNew ? "" : existingSubj.id)}" placeholder="如 geography / chinese" ${isNew ? "required" : "readonly"} />
          </div>
          <div>
            <label class="block text-xs mb-1">科目显示名称</label>
            <input name="name" class="qb-input py-1.5 text-sm" value="${esc(isNew ? "" : existingSubj.name)}" placeholder="如 地理 / 语文" required maxlength="14" />
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label class="block text-xs mb-1">图标（Emoji）</label>
            <input name="icon" class="qb-input py-1.5 text-sm" value="${esc(isNew ? "🌍" : existingSubj.icon)}" required maxlength="4" />
          </div>
          <div>
            <label class="block text-xs mb-1">排序权重（数字越小越靠前）</label>
            <input name="order" type="number" class="qb-input py-1.5 text-sm" value="${isNew ? (allSubjects().length + 1) : (existingSubj.order || 1)}" min="1" max="999" />
          </div>
        </div>
        <div>
          <label class="block text-xs mb-1">主题配色</label>
          <div class="flex flex-wrap items-center gap-2 mb-2">
            ${COLOR_PRESETS.map(c => `<button type="button" class="color-dot ${defColor.toLowerCase() === c.color.toLowerCase() ? "active" : ""}" style="background:${c.color}" data-act="pick-subj-color" data-color="${c.color}" title="${c.label}"></button>`).join("")}
            <input id="subj-color-input" name="color" type="color" class="w-9 h-8 border-2 border-[#1E2433] rounded-lg cursor-pointer p-0" value="${esc(defColor)}" />
          </div>
        </div>
        ${isNew ? `<div>
          <label class="block text-xs mb-1">初始单元（可选，用逗号或换行分隔）</label>
          <textarea name="units" class="qb-textarea min-h-[70px] text-xs" placeholder="如：地球与地图，世界气候，大洲与大洋"></textarea>
        </div>` : `<div class="text-xs text-[#5C6475]">提示：修改科目名称后，该科目下关联的 ${countQuestionsForSubj(existingSubj).total} 道题目将自动同步新的科目名称。</div>`}
        <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
          <button type="button" class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
          <button type="submit" class="qb-btn qb-btn-sm qb-btn-teal">${isNew ? "创建科目" : "保存修改"}</button>
        </div>
      </form>`, "max-w-lg");

      document.getElementById("subj-form").addEventListener("submit", async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const rawId = String(fd.get("id") || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_");
        const name = String(fd.get("name") || "").trim();
        const icon = String(fd.get("icon") || "📘").trim() || "📘";
        const color = String(fd.get("color") || "#2A9D8F").trim();
        const order = Number(fd.get("order")) || (allSubjects().length + 1);
        if (!rawId || !name) { toast("请填写合法的科目 ID 与名称", "bad"); return; }
        if (isNew && getSubjById(rawId)) { toast("该科目 ID 已存在，请更换！", "bad"); return; }
        if (allSubjects().some(s => s.name === name && (!existingSubj || s.id !== existingSubj.id))) {
          toast("已存在同名科目「" + name + "」", "bad"); return;
        }
        const okInit = await ensureCloudSubjectsInitialized();
        if (!okInit) return;

        try {
          if (isNew) {
            const unitRaw = String(fd.get("units") || "");
            const units = Array.from(new Set(unitRaw.split(/[,，\n]/).map(x => x.trim()).filter(Boolean)));
            const newDoc = { id: rawId, name, icon, color, soft: hexToSoft(color), units, order, isActive: true };
            await saveSubjectDoc(newDoc);
            state.adminExpandedSubjs[rawId] = true;
            await logAdminAction("create_subject", rawId, "-", name);
            toast("已新增科目「" + name + "」", "ok");
          } else {
            const oldName = existingSubj.name;
            const updated = Object.assign({}, existingSubj, { name, icon, color, soft: hexToSoft(color), order });
            await saveSubjectDoc(updated);
            if (oldName !== name) {
              const affected = state.questions.filter(q => q.subjectId === existingSubj.id || q.subject === oldName);
              if (affected.length) {
                const okQ = await ensureCloudQuestionsInitialized();
                if (okQ) {
                  await batchUpdateQuestions(affected.map(q => Object.assign({}, q, { subjectId: existingSubj.id, subject: name })));
                }
              }
            }
            await logAdminAction("update_subject", existingSubj.id, oldName, name);
            toast("科目已更新", "ok");
          }
          closeModal();
          renderView();
        } catch (err) {
          handleFirestoreErr(err, "保存科目");
        }
      });
    }

    function openDeleteSubjectModal(subj) {
      const cnt = countQuestionsForSubj(subj).total;
      const others = allSubjects().filter(s => s.id !== subj.id);
      const body = cnt === 0
        ? `<div class="space-y-3 text-sm font-bold">
            <p class="m-0">确定要永久删除科目「<b>${esc(subj.icon)} ${esc(subj.name)}</b>」吗？该科目当前下无任何题目。</p>
            <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
              <button class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
              <button class="qb-btn qb-btn-sm qb-btn-danger" data-act="modal-confirm-ok">确认删除</button>
            </div>
          </div>`
        : `<form id="del-subj-form" class="space-y-3 text-sm font-bold">
            <div class="p-2.5 rounded-xl bg-[#FDEAEA] border-2 border-[#1E2433] text-[#8C1F1F] text-xs">
              ⚠️ 科目「${esc(subj.name)}」下仍有 <b>${cnt} 道题目</b>！请选择处理方式：
            </div>
            <label class="flex items-start gap-2 p-2.5 rounded-xl border-2 border-[#1E2433] bg-[#FFFDF9] cursor-pointer">
              <input type="radio" name="delMode" value="disable" checked />
              <span>推荐：仅<b>停用隐藏</b>该科目（前台不显示，题目完整保留，随时可重新启用）</span>
            </label>
            ${others.length ? `<label class="flex items-start gap-2 p-2.5 rounded-xl border-2 border-[#1E2433] bg-[#FFFDF9] cursor-pointer">
              <input type="radio" name="delMode" value="migrate" />
              <div class="flex-1">
                <div><b>迁移题目后删除科目</b></div>
                <select name="targetSubj" class="qb-select mt-1 py-1 text-xs">
                  ${others.map(o => `<option value="${esc(o.id)}">${esc(o.icon)} ${esc(o.name)}</option>`).join("")}
                </select>
              </div>
            </label>` : ""}
            <label class="flex items-start gap-2 p-2.5 rounded-xl border-2 border-[#D64545] bg-[#FDEAEA] cursor-pointer">
              <input type="radio" name="delMode" value="purge" />
              <span class="text-[#8C1F1F]">危险：<b>连同 ${cnt} 道题目一并永久删除</b>（不可恢复）</span>
            </label>
            <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
              <button type="button" class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
              <button type="submit" class="qb-btn qb-btn-sm qb-btn-danger">执行操作</button>
            </div>
          </form>`;

      if (cnt === 0) {
        window.__qbModalConfirmCb = async () => {
          const okS = await ensureCloudSubjectsInitialized();
          if (!okS) return;
          try {
            await deleteSubjectDoc(subj.id);
            await logAdminAction("delete_subject", subj.id, subj.name, "已删除（0题）");
            toast("已删除科目「" + subj.name + "」", "ok");
            renderView();
          } catch (err) { handleFirestoreErr(err, "删除科目"); }
        };
      }
      openModal("删除科目：" + subj.name, body, "max-w-lg");
      const form = document.getElementById("del-subj-form");
      if (form) {
        form.addEventListener("submit", async e => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const mode = fd.get("delMode");
          const okS = await ensureCloudSubjectsInitialized();
          if (!okS) return;
          try {
            if (mode === "disable") {
              await saveSubjectDoc(Object.assign({}, subj, { isActive: false }));
              await logAdminAction("toggle_subject", subj.id, "启用", "停用");
              toast("已停用隐藏「" + subj.name + "」", "ok");
            } else if (mode === "migrate") {
              const target = getSubjById(String(fd.get("targetSubj")));
              if (!target) return;
              const okQ = await ensureCloudQuestionsInitialized();
              if (!okQ) return;
              const affected = state.questions.filter(q => q.subjectId === subj.id || q.subject === subj.name);
              const extraUnits = Array.from(new Set((target.units || []).concat(affected.map(q => q.unit))));
              await saveSubjectDoc(Object.assign({}, target, { units: extraUnits }));
              await batchUpdateQuestions(affected.map(q => Object.assign({}, q, { subjectId: target.id, subject: target.name })));
              await deleteSubjectDoc(subj.id);
              await logAdminAction("delete_subject", subj.id, subj.name + " (" + affected.length + "题)", "迁移至 " + target.name);
              toast("已迁移 " + affected.length + " 题并删除科目", "ok");
            } else {
              const okQ = await ensureCloudQuestionsInitialized();
              if (!okQ) return;
              const ids = state.questions.filter(q => q.subjectId === subj.id || q.subject === subj.name).map(q => q.id);
              await batchDeleteQuestions(ids);
              await deleteSubjectDoc(subj.id);
              await logAdminAction("delete_subject", subj.id, subj.name, "级联删除 " + ids.length + " 题");
              toast("已删除科目及下属 " + ids.length + " 题", "ok");
            }
            closeModal();
            renderView();
          } catch (err) {
            handleFirestoreErr(err, "处理科目删除");
          }
        });
      }
    }

    function openRenameUnitModal(subj, oldUnit) {
      const cnt = countQuestionsForUnit(subj, oldUnit);
      openModal("重命名单元：" + oldUnit, `<form id="ren-unit-form" class="space-y-3 text-sm font-bold">
        <div class="text-xs text-[#5C6475]">所属科目：${esc(subj.icon)} ${esc(subj.name)} · 关联题目 ${cnt} 道（将同步更新这些题目的单元名）</div>
        <input name="newName" class="qb-input py-1.5 text-sm" value="${esc(oldUnit)}" required maxlength="24" />
        <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
          <button type="button" class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
          <button type="submit" class="qb-btn qb-btn-sm qb-btn-teal">保存重命名</button>
        </div>
      </form>`);
      document.getElementById("ren-unit-form").addEventListener("submit", async e => {
        e.preventDefault();
        const newName = String(new FormData(e.target).get("newName") || "").trim();
        if (!newName || newName === oldUnit) { closeModal(); return; }
        if ((subj.units || []).includes(newName)) { toast("该科目下已存在同名单元", "bad"); return; }
        const okS = await ensureCloudSubjectsInitialized();
        if (!okS) return;
        try {
          const units = (subj.units || []).map(u => u === oldUnit ? newName : u);
          await saveSubjectDoc(Object.assign({}, subj, { units }));
          const affected = state.questions.filter(q => ((q.subjectId && q.subjectId === subj.id) || q.subject === subj.name) && q.unit === oldUnit);
          if (affected.length) {
            const okQ = await ensureCloudQuestionsInitialized();
            if (okQ) await batchUpdateQuestions(affected.map(q => Object.assign({}, q, { subjectId: subj.id, subject: subj.name, unit: newName })));
          }
          if (state.unitFilter === oldUnit) state.unitFilter = newName;
          await logAdminAction("rename_unit", subj.id, oldUnit, newName);
          toast("单元已重命名（同步更新 " + affected.length + " 题）", "ok");
          closeModal();
          renderView();
        } catch (err) { handleFirestoreErr(err, "重命名单元"); }
      });
    }

    function openDeleteUnitModal(subj, unitName) {
      const cnt = countQuestionsForUnit(subj, unitName);
      const otherUnits = (subj.units || []).filter(u => u !== unitName);
      if (cnt === 0) {
        confirmModal("删除空单元", `确定从「${esc(subj.name)}」移除空单元「<b>${esc(unitName)}</b>」吗？`, "确认删除", "qb-btn-danger", async () => {
          const okS = await ensureCloudSubjectsInitialized();
          if (!okS) return;
          try {
            await saveSubjectDoc(Object.assign({}, subj, { units: otherUnits }));
            await logAdminAction("delete_unit", subj.id, unitName, "已移除");
            toast("已移除单元", "ok");
            renderView();
          } catch (err) { handleFirestoreErr(err, "删除单元"); }
        });
        return;
      }
      openModal("删除单元：" + unitName, `<form id="del-unit-form" class="space-y-3 text-sm font-bold">
        <div class="p-2.5 rounded-xl bg-[#FDEAEA] border-2 border-[#1E2433] text-[#8C1F1F] text-xs">
          ⚠️ 该单元下有 <b>${cnt} 道题目</b>，请选择迁移或删除方式：
        </div>
        ${otherUnits.length ? `<label class="flex items-start gap-2 p-2.5 rounded-xl border-2 border-[#1E2433] bg-[#FFFDF9] cursor-pointer">
          <input type="radio" name="uMode" value="migrate" checked />
          <div class="flex-1">
            <div>迁移题目至其他单元后删除</div>
            <select name="targetUnit" class="qb-select mt-1 py-1 text-xs">
              ${otherUnits.map(u => `<option value="${esc(u)}">${esc(u)}</option>`).join("")}
            </select>
          </div>
        </label>` : ""}
        <label class="flex items-start gap-2 p-2.5 rounded-xl border-2 border-[#D64545] bg-[#FDEAEA] cursor-pointer">
          <input type="radio" name="uMode" value="purge" ${otherUnits.length ? "" : "checked"} />
          <span class="text-[#8C1F1F]">永久删除该单元及下属 ${cnt} 道题目</span>
        </label>
        <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
          <button type="button" class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
          <button type="submit" class="qb-btn qb-btn-sm qb-btn-danger">确认执行</button>
        </div>
      </form>`);
      document.getElementById("del-unit-form").addEventListener("submit", async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const mode = fd.get("uMode");
        const okS = await ensureCloudSubjectsInitialized();
        if (!okS) return;
        const okQ = await ensureCloudQuestionsInitialized();
        if (!okQ) return;
        try {
          const affected = state.questions.filter(q => ((q.subjectId && q.subjectId === subj.id) || q.subject === subj.name) && q.unit === unitName);
          if (mode === "migrate") {
            const tu = String(fd.get("targetUnit"));
            await batchUpdateQuestions(affected.map(q => Object.assign({}, q, { subjectId: subj.id, subject: subj.name, unit: tu })));
            await saveSubjectDoc(Object.assign({}, subj, { units: otherUnits }));
            await logAdminAction("delete_unit", subj.id, unitName, "迁移" + affected.length + "题→" + tu);
            toast("已迁移题目并删除单元", "ok");
          } else {
            await batchDeleteQuestions(affected.map(q => q.id));
            await saveSubjectDoc(Object.assign({}, subj, { units: otherUnits }));
            await logAdminAction("delete_unit", subj.id, unitName, "连同删除" + affected.length + "题");
            toast("已删除单元及下属题目", "ok");
          }
          closeModal();
          renderView();
        } catch (err) { handleFirestoreErr(err, "删除单元"); }
      });
    }

    function openQuestionModal(existingQ) {
      const isNew = !existingQ;
      const subjs = allSubjects();
      if (!subjs.length) { toast("请先在「科目与单元」中创建至少一个科目！", "bad"); return; }
      const initSubj = existingQ ? (getSubjByQuestion(existingQ) || subjs[0]) : (getSubjById(state.adminQFilterSubj) || subjs[0]);
      const initUnits = Array.from(new Set((initSubj.units || []).concat(existingQ && existingQ.unit ? [existingQ.unit] : [])));
      const opts = existingQ && Array.isArray(existingQ.options) ? existingQ.options : ["", "", "", ""];

      openModal(isNew ? "新增题目" : "编辑题目：" + existingQ.id, `<form id="q-form" class="space-y-3 text-sm font-bold">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label class="block text-xs mb-1">题目 ID（留空自动生成）</label>
            <input name="id" class="qb-input py-1.5 text-sm" value="${esc(isNew ? "" : existingQ.id)}" placeholder="如 math_custom_01" ${isNew ? "" : "readonly"} />
          </div>
          <div>
            <label class="block text-xs mb-1">所属科目</label>
            <select id="qf-subj" name="subjectId" class="qb-select py-1.5 text-sm">
              ${subjs.map(s => `<option value="${esc(s.id)}" ${s.id === initSubj.id ? "selected" : ""}>${esc(s.icon)} ${esc(s.name)}</option>`).join("")}
            </select>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div class="sm:col-span-2">
            <label class="block text-xs mb-1">所属单元（可直接选择或输入新单元名）</label>
            <input id="qf-unit" name="unit" list="qf-unit-list" class="qb-input py-1.5 text-sm" value="${esc(isNew ? (initUnits[0] || "") : existingQ.unit)}" placeholder="选择或输入单元名" required />
            <datalist id="qf-unit-list">${initUnits.map(u => `<option value="${esc(u)}"></option>`).join("")}</datalist>
          </div>
          <div>
            <label class="block text-xs mb-1">难度</label>
            <select name="difficulty" class="qb-select py-1.5 text-sm">
              <option value="1" ${(existingQ ? existingQ.difficulty : 1) === 1 ? "selected" : ""}>★ 简单 (1)</option>
              <option value="2" ${(existingQ ? existingQ.difficulty : 1) === 2 ? "selected" : ""}>★★ 中等 (2)</option>
              <option value="3" ${(existingQ ? existingQ.difficulty : 1) === 3 ? "selected" : ""}>★★★ 挑战 (3)</option>
            </select>
          </div>
        </div>
        <div>
          <label class="block text-xs mb-1">题干内容</label>
          <textarea name="question" class="qb-textarea min-h-[70px] text-sm" required placeholder="输入清晰的选择题题干...">${esc(isNew ? "" : existingQ.question)}</textarea>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          ${[0, 1, 2, 3].map(i => `<div>
            <label class="block text-xs mb-0.5">选项 ${["A", "B", "C", "D"][i]} ${i < 2 ? "*" : "（可留空）"}</label>
            <input name="opt${i}" class="qb-input py-1.5 text-sm" value="${esc(opts[i] || "")}" ${i < 2 ? "required" : ""} />
          </div>`).join("")}
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label class="block text-xs mb-1">正确答案</label>
            <select name="answerIndex" class="qb-select py-1.5 text-sm">
              ${["A", "B", "C", "D"].map((l, i) => `<option value="${i}" ${(existingQ ? existingQ.answerIndex : 0) === i ? "selected" : ""}>选项 ${l}</option>`).join("")}
            </select>
          </div>
          <div class="flex items-end pb-1">
            <label class="inline-flex items-center gap-2 cursor-pointer text-xs">
              <input name="isActive" type="checkbox" ${(!existingQ || existingQ.isActive !== false) ? "checked" : ""} /> 立即上架可见
            </label>
          </div>
        </div>
        <div>
          <label class="block text-xs mb-1">答案解析</label>
          <textarea name="explanation" class="qb-textarea min-h-[60px] text-xs" placeholder="简明解释解题思路...">${esc(isNew ? "" : (existingQ.explanation || ""))}</textarea>
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
          <button type="button" class="qb-btn qb-btn-sm qb-btn-sand" data-act="close-modal">取消</button>
          <button type="submit" class="qb-btn qb-btn-sm qb-btn-teal">${isNew ? "保存新题" : "更新题目"}</button>
        </div>
      </form>`, "max-w-xl");

      const subjSel = document.getElementById("qf-subj");
      if (subjSel) {
        subjSel.addEventListener("change", () => {
          const ns = getSubjById(subjSel.value);
          const dl = document.getElementById("qf-unit-list");
          if (ns && dl) dl.innerHTML = (ns.units || []).map(u => `<option value="${esc(u)}"></option>`).join("");
        });
      }

      document.getElementById("q-form").addEventListener("submit", async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const subj = getSubjById(String(fd.get("subjectId")));
        if (!subj) return;
        const unit = String(fd.get("unit") || "").trim();
        const question = String(fd.get("question") || "").trim();
        const options = [0, 1, 2, 3].map(i => String(fd.get("opt" + i) || "").trim()).filter(Boolean);
        const answerIndex = Number(fd.get("answerIndex")) || 0;
        if (options.length < 2 || answerIndex >= options.length) {
          toast("请确保至少有 2 个选项且正确答案下标有效", "bad"); return;
        }
        const rawId = String(fd.get("id") || "").trim() || (subj.id + "_" + Date.now().toString(36));
        const okQ = await ensureCloudQuestionsInitialized();
        if (!okQ) return;

        try {
          if (!(subj.units || []).includes(unit)) {
            const okS = await ensureCloudSubjectsInitialized();
            if (okS) await saveSubjectDoc(Object.assign({}, subj, { units: (subj.units || []).concat([unit]) }));
          }
          const qObj = {
            id: rawId,
            subjectId: subj.id,
            subject: subj.name,
            unit,
            difficulty: Number(fd.get("difficulty")) || 1,
            type: "choice",
            question,
            options,
            answerIndex,
            explanation: String(fd.get("explanation") || "").trim(),
            isActive: Boolean(fd.get("isActive"))
          };
          await saveFullQuestionDoc(qObj);
          await logAdminAction(isNew ? "create_question" : "update_question", rawId, isNew ? "-" : (existingQ.question || "").slice(0, 24), question.slice(0, 24));
          toast(isNew ? "新题已保存！" : "题目已更新！", "ok");
          closeModal();
          renderView();
        } catch (err) {
          handleFirestoreErr(err, "保存题目");
        }
      });
    }

    /* 14. RFC-4180 安全 CSV 解析与批量导入管线 */
    function parseCsvRfc4180(raw) {
      const text = String(raw || "").replace(/^\uFEFF/, "");
      const rows = [];
      let row = [], cell = "", inQuotes = false;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        const next = text[i + 1];
        if (inQuotes) {
          if (ch === '"' && next === '"') { cell += '"'; i++; }
          else if (ch === '"') inQuotes = false;
          else cell += ch;
        } else {
          if (ch === '"') inQuotes = true;
          else if (ch === ",") { row.push(cell); cell = ""; }
          else if (ch === "\r" && next === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; i++; }
          else if (ch === "\n" || ch === "\r") { row.push(cell); rows.push(row); row = []; cell = ""; }
          else cell += ch;
        }
      }
      if (cell.length > 0 || row.length > 0) { row.push(cell); rows.push(row); }
      return rows.filter(r => r.some(c => String(c || "").trim() !== ""));
    }

    function escapeCsvCell(val) {
      const s = String(val == null ? "" : val);
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }

    function parseBoolLike(v) {
      const s = String(v == null ? "true" : v).trim().toLowerCase();
      if (["false", "0", "no", "n", "否", "下架", "停用"].includes(s)) return false;
      return true;
    }

    function parseAnswerIdx(val, optLen) {
      const s = String(val == null ? "" : val).trim().toUpperCase();
      const letters = { A: 0, B: 1, C: 2, D: 3, E: 4, F: 5 };
      if (s in letters && letters[s] < optLen) return letters[s];
      if (/^\d+$/.test(s)) {
        const n = Number(s);
        if (n >= 0 && n < optLen) return n;
        if (n >= 1 && n <= optLen) return n - 1;
      }
      return -1;
    }

    function validateImportRecords(rawList) {
      const autoCreate = state.adminImportAutoCreate;
      const overwrite = state.adminImportOverwrite;
      const valid = [], errors = [], skipped = [];
      const newSubjSet = new Set();
      const newUnitKeys = new Set();
      const existingIds = new Set(state.questions.map(q => q.id));

      rawList.forEach((r, idx) => {
        const rowNum = r._row || (idx + 1);
        const rawSubjId = String(r.subjectId || "").trim();
        const rawSubjName = String(r.subject || "").trim();
        let matched = rawSubjId ? getSubjById(rawSubjId) : null;
        if (!matched && rawSubjName) matched = getSubjByName(rawSubjName) || getSubjById(rawSubjName.toLowerCase());

        if (!matched && !rawSubjName && !rawSubjId) {
          errors.push({ row: rowNum, msg: "缺少科目字段（subject 或 subjectId）" });
          return;
        }
        let willCreateSubj = false;
        let finalSubjId = matched ? matched.id : (rawSubjId || ("subj_" + rawSubjName.replace(/[^a-zA-Z0-9]/g, "") || ("subj_" + Date.now().toString(36) + idx)));
        let finalSubjName = matched ? matched.name : (rawSubjName || rawSubjId);

        if (!matched) {
          if (!autoCreate) {
            errors.push({ row: rowNum, msg: "科目「" + finalSubjName + "」不存在（可勾选自动创建）" });
            return;
          }
          willCreateSubj = true;
          newSubjSet.add(finalSubjName);
        }

        const unit = String(r.unit || "").trim();
        if (!unit) { errors.push({ row: rowNum, msg: "缺少单元字段（unit）" }); return; }

        let willCreateUnit = false;
        if (matched && !(matched.units || []).includes(unit)) {
          if (!autoCreate) {
            errors.push({ row: rowNum, msg: "单元「" + unit + "」不在科目「" + matched.name + "」下" });
            return;
          }
          willCreateUnit = true;
          newUnitKeys.add(matched.name + " / " + unit);
        } else if (willCreateSubj) {
          newUnitKeys.add(finalSubjName + " / " + unit);
        }

        const question = String(r.question || "").trim();
        if (!question) { errors.push({ row: rowNum, msg: "题干内容为空" }); return; }

        const options = Array.isArray(r.options)
          ? r.options.map(x => String(x || "").trim()).filter(Boolean)
          : [r.optionA, r.optionB, r.optionC, r.optionD].map(x => String(x || "").trim()).filter(Boolean);
        if (options.length < 2) { errors.push({ row: rowNum, msg: "至少需要 2 个有效选项" }); return; }

        const ansRaw = r.answerIndex !== undefined && r.answerIndex !== "" ? r.answerIndex : r.answer;
        const answerIndex = parseAnswerIdx(ansRaw, options.length);
        if (answerIndex < 0) { errors.push({ row: rowNum, msg: "无法识别正确答案：「" + String(ansRaw) + "」（填 A-D 或下标）" }); return; }

        const id = String(r.id || "").trim() || (finalSubjId + "_imp_" + Date.now().toString(36) + "_" + idx);
        if (existingIds.has(id) && !overwrite) {
          skipped.push({ row: rowNum, msg: "ID 已存在：" + id });
          return;
        }
        const diff = Math.max(1, Math.min(3, Number(r.difficulty) || 1));
        valid.push({
          _row: rowNum,
          _willCreateSubj: willCreateSubj,
          _willCreateUnit: willCreateUnit,
          _subjId: finalSubjId,
          _subjName: finalSubjName,
          q: {
            id, subjectId: finalSubjId, subject: finalSubjName, unit, difficulty: diff,
            type: "choice", question, options, answerIndex,
            explanation: String(r.explanation || "").trim(),
            isActive: parseBoolLike(r.isActive)
          }
        });
      });

      state.adminImportPreview = {
        valid, errors, skipped,
        newSubjects: Array.from(newSubjSet),
        newUnits: Array.from(newUnitKeys)
      };
      renderView();
    }

    async function commitImportPreview() {
      const pv = state.adminImportPreview;
      if (!pv || !pv.valid.length) return;
      const okQ = await ensureCloudQuestionsInitialized();
      if (!okQ) return;
      if (pv.newSubjects.length || pv.newUnits.length) {
        const okS = await ensureCloudSubjectsInitialized();
        if (!okS) return;
      }

      try {
        const subjMap = {};
        state.subjects.forEach(s => { subjMap[s.id] = Object.assign({}, s, { units: (s.units || []).slice() }); });
        const touchedSubjIds = new Set();

        pv.valid.forEach(item => {
          let s = subjMap[item._subjId] || Object.values(subjMap).find(x => x.name === item._subjName);
          if (!s) {
            const preset = COLOR_PRESETS[Object.keys(subjMap).length % COLOR_PRESETS.length];
            s = { id: item._subjId, name: item._subjName, icon: "📘", color: preset.color, soft: preset.soft, units: [], order: Object.keys(subjMap).length + 1, isActive: true };
            subjMap[s.id] = s;
            touchedSubjIds.add(s.id);
          }
          if (!s.units.includes(item.q.unit)) {
            s.units.push(item.q.unit);
            touchedSubjIds.add(s.id);
          }
          item.q.subjectId = s.id;
          item.q.subject = s.name;
        });

        for (const sid of touchedSubjIds) {
          await saveSubjectDoc(subjMap[sid]);
        }
        await batchUpdateQuestions(pv.valid.map(x => x.q));
        await logAdminAction("batch_import_questions", "questions", "原有 " + (state.questions.length - pv.valid.length) + " 题", "批量导入 " + pv.valid.length + " 题（新建科 " + pv.newSubjects.length + "）");
        toast("成功导入 " + pv.valid.length + " 道题目！", "ok");
        state.adminImportPreview = null;
        state.adminImportRaw = "";
        renderView();
      } catch (err) {
        handleFirestoreErr(err, "批量导入题目");
      }
    }

    async function aggregateAllPlayerQuality() {
      if (!fbReady) return;
      toast("正在聚合全班学生作答统计…", "gold");
      const byQid = {};
      try {
        const players = state.adminPlayers.length ? state.adminPlayers : (await fb.getDocs(fb.collection(db, "users"))).docs.map(d => ({ uid: d.id }));
        for (const p of players) {
          try {
            const snap = await fb.getDocs(fb.collection(db, "users", p.uid, "questionStats"));
            snap.forEach(d => {
              const st = d.data();
              if (!byQid[d.id]) byQid[d.id] = { attempts: 0, correctCount: 0 };
              byQid[d.id].attempts += (st.attempts || 0);
              byQid[d.id].correctCount += (st.correctCount || 0);
            });
          } catch (e) {}
        }
        state.adminQualityAgg = { playerCount: players.length, byQid };
        state.adminQualityScope = "global";
        toast("已聚合 " + players.length + " 位玩家的作答记录", "ok");
        renderView();
      } catch (err) {
        handleFirestoreErr(err, "聚合质量统计");
      }
    }

    /* 15. 全局事件委托与键盘 / 触控支持 */
    document.addEventListener("click", async e => {
      const el = e.target.closest("[data-act]");
      if (!el) return;
      const act = el.dataset.act;

      if (act === "modal-bg" && e.target !== el) return;
      if (act === "close-modal" || act === "modal-bg") { window.__qbModalConfirmCb = null; closeModal(); return; }
      if (act === "modal-confirm-ok") {
        const cb = window.__qbModalConfirmCb;
        window.__qbModalConfirmCb = null;
        closeModal();
        if (typeof cb === "function") await cb();
        return;
      }
      if (act === "close-fb-banner") { document.getElementById("fb-alert-banner").classList.add("hidden"); return; }

      /* 登录页交互 */
      if (act === "auth-tab") { state.authTab = el.dataset.tab; state.authMsg = null; renderAuthGate(); return; }
      if (act === "pick-reg-avatar") { state.regAvatar = el.dataset.av; renderAuthGate(); return; }
      if (act === "google-login") {
        const ready = fbReady || await fbInitPromise;
        if (!ready) { state.authMsg = { kind: "err", text: "当前环境无法连接 Firebase 云端，请检查网络或刷新页面后重试。" }; renderAuthGate(); return; }
        try { state.authMsg = null; await fb.signInWithPopup(auth, googleProvider); }
        catch (err) { state.authMsg = { kind: "err", text: mapAuthError(err) }; renderAuthGate(); }
        return;
      }

      /* 导航与全局 */
      if (act === "go") { e.preventDefault(); goRoute(el.dataset.route); return; }
      if (act === "toggle-sound") { state.soundOn = !state.soundOn; updateTopCounters(); toast(state.soundOn ? "已开启音效" : "已静音", "ok"); return; }
      if (act === "open-more") {
        const isAdmin = state.profile && state.profile.role === "admin";
        openModal("更多功能", `<div class="grid grid-cols-2 gap-2.5">
          <button class="qb-btn qb-btn-sand" data-act="more-go" data-route="queue">📋 学习队列</button>
          <button class="qb-btn qb-btn-sand" data-act="more-go" data-route="ranking">🏆 排行榜</button>
          <button class="qb-btn qb-btn-sand" data-act="more-go" data-route="profile">👤 个人中心</button>
          <button class="qb-btn qb-btn-sand" data-act="toggle-sound">${state.soundOn ? "🔊 关闭音效" : "🔇 开启音效"}</button>
          ${isAdmin ? `<button class="qb-btn qb-btn-plum col-span-2" data-act="more-go" data-route="admin">🛠️ 管理者后台</button>` : ""}
          <button class="qb-btn qb-btn-terra col-span-2" data-act="logout-from-modal">退出当前账号</button>
        </div>`);
        return;
      }
      if (act === "more-go") { closeModal(); goRoute(el.dataset.route); return; }
      if (act === "logout-from-modal") {
        closeModal();
        cleanupSession();
        if (auth && fbReady) { try { await fb.signOut(auth); } catch (e2) {} }
        state.uid = null; state.profile = null; state.authMsg = null; renderAuthGate(); return;
      }

      /* 学习页与章节 */
      if (act === "pick-subj") { state.subject = el.dataset.subj; state.unitFilter = "ALL"; state.mobileChaptersOpen = false; applySubjectTheme(); pickNextQuestion(); renderView(); return; }
      if (act === "jump-subj") { state.subject = el.dataset.subj; state.unitFilter = "ALL"; applySubjectTheme(); pickNextQuestion(); goRoute("learn"); return; }
      if (act === "pick-unit") { state.unitFilter = el.dataset.unit; state.mobileChaptersOpen = false; pickNextQuestion(); renderView(); return; }
      if (act === "jump-q") { state.mobileChaptersOpen = false; pickNextQuestion(el.dataset.qid); renderView(); return; }
      if (act === "toggle-collapse") {
        if (state.mobileChaptersOpen) state.mobileChaptersOpen = false;
        else state.chaptersCollapsed = !state.chaptersCollapsed;
        renderView();
        return;
      }
      if (act === "toggle-mobile-ch") { state.mobileChaptersOpen = !state.mobileChaptersOpen; renderView(); return; }
      if (act === "select-opt") { if (!state.answered) { state.selectedIdx = Number(el.dataset.idx); playSfx("tap"); renderView(); } return; }
      if (act === "buy-hint") {
        if ((state.profile.coins || 0) < 5) { toast("金币不足（锦囊需 5 金币）", "bad"); return; }
        state.profile.coins -= 5; state.hintShown = true; scheduleSave(false); updateTopCounters(); renderView(); return;
      }
      if (act === "submit-ans") {
        if (state.answered || state.selectedIdx === null || !state.curQ) return;
        const ok = state.selectedIdx === state.curQ.answerIndex;
        state.answered = true;
        const res = recordAnswer(state.curQ, ok, el);
        state.lastFeedback = Object.assign({ ok }, res);
        if (!ok) {
          state.cooldownLeft = 4;
          state.cooldownTimer = setInterval(() => {
            state.cooldownLeft = Math.max(0, state.cooldownLeft - 1);
            const nb = document.getElementById("next-q-btn");
            if (nb) { nb.textContent = state.cooldownLeft > 0 ? "📖 阅读解析 (" + state.cooldownLeft + "s)" : "下一题 →"; nb.disabled = state.cooldownLeft > 0; }
            if (state.cooldownLeft <= 0) clearCooldown();
          }, 1000);
        }
        renderNav(); renderView(); return;
      }
      if (act === "next-q") { if (state.cooldownLeft <= 0) { pickNextQuestion(); renderView(); } return; }
      if (act === "start-revenge") {
        const w = wrongPool();
        if (w.length) {
          const qs = getSubjByQuestion(w[0]);
          if (qs) { state.subject = qs.id; state.unitFilter = "ALL"; applySubjectTheme(); }
          pickNextQuestion(w[0].id);
          goRoute("learn");
        }
        return;
      }

      /* 委托板 */
      if (act === "claim-quest") {
        const qid = el.dataset.qid;
        const tpl = activeQuestsForBoard().find(t => t.id === qid);
        if (!tpl) return;
        ensureDailyFresh();
        if ((state.profile.dailyQuests.metrics[tpl.metric] || 0) < tpl.target || state.profile.dailyQuests.claimed[qid]) return;
        if (state.vanishingQuestIds.includes(qid)) return;
        state.profile.dailyQuests.claimed[qid] = true;
        state.profile.coins = (state.profile.coins || 0) + tpl.reward;
        state.vanishingQuestIds.push(qid);
        playSfx("coin"); flyCoin(el, "+" + tpl.reward);
        scheduleSave(true); updateTopCounters(); renderNav();
        const card = document.querySelector('[data-quest-card="' + qid + '"]');
        if (card) {
          el.disabled = true;
          el.textContent = "✨ 已领取";
          const st = document.createElement("div");
          st.className = "stamp stamp-anim";
          st.textContent = "已领取 ✓";
          card.appendChild(st);
          card.classList.add("vanishing");
        }
        toast("委托完成！已领取 +" + tpl.reward + " 金币 🎉", "gold");
        setTimeout(() => {
          state.vanishingQuestIds = state.vanishingQuestIds.filter(x => x !== qid);
          if (state.route === "quests") renderView();
        }, 560);
        return;
      }

      /* 组卷 */
      if (act === "exam-subj") {
        const s = getSubjById(el.dataset.subj);
        if (!s) return;
        state.examConfig.subject = s.id;
        state.examConfig.units = (s.units || []).slice(0, Math.min(2, (s.units || []).length));
        renderView(); return;
      }
      if (act === "exam-toggle-unit") {
        const u = el.dataset.unit;
        const arr = state.examConfig.units;
        state.examConfig.units = arr.includes(u) ? arr.filter(x => x !== u) : arr.concat([u]);
        renderView(); return;
      }
      if (act === "exam-start") {
        const cEl = document.getElementById("exam-count");
        const sEl = document.getElementById("exam-strat");
        if (cEl) state.examConfig.count = cEl.value;
        if (sEl) state.examConfig.strategy = sEl.value;
        const subj = getSubjById(state.examConfig.subject);
        if (!subj) return;
        const qs = buildExamQuestions();
        if (!qs.length) { toast("所选单元暂无上架题目", "bad"); return; }
        state.examActive = { subject: subj.id, subjectName: subj.name, units: state.examConfig.units.slice(), questions: qs, answers: {}, skipped: {}, curIdx: 0, submitted: false, result: null };
        renderView(); return;
      }
      if (act === "exam-pick") {
        const ex = state.examActive;
        if (ex && !ex.submitted) {
          const qid = el.dataset.qid;
          ex.answers[qid] = Number(el.dataset.oi);
          if (ex.skipped && ex.skipped[qid]) delete ex.skipped[qid];
          playSfx("tap");
          renderView();
        }
        return;
      }
      if (act === "exam-prev") {
        const ex = state.examActive;
        if (ex && !ex.submitted && ex.curIdx > 0) { ex.curIdx -= 1; renderView(); }
        return;
      }
      if (act === "exam-next") {
        const ex = state.examActive;
        if (ex && !ex.submitted) {
          if (ex.curIdx < ex.questions.length - 1) ex.curIdx += 1;
          else {
            const pIdx = examFirstPendingIndex(ex, ex.curIdx);
            if (pIdx >= 0) ex.curIdx = pIdx;
          }
          renderView();
        }
        return;
      }
      if (act === "exam-goto") {
        const ex = state.examActive;
        const idx = Number(el.dataset.idx);
        if (ex && !ex.submitted && !Number.isNaN(idx) && idx >= 0 && idx < ex.questions.length) {
          ex.curIdx = idx;
          playSfx("tap");
          renderView();
        }
        return;
      }
      if (act === "exam-skip") {
        const ex = state.examActive;
        if (ex && !ex.submitted) {
          const q = ex.questions[ex.curIdx];
          if (!ex.skipped) ex.skipped = {};
          if (ex.answers[q.id] === undefined) ex.skipped[q.id] = true;
          const nextIdx = examNextTargetIndex(ex, ex.curIdx, true);
          if (nextIdx !== ex.curIdx) ex.curIdx = nextIdx;
          else toast("已标记为跳过，可随时点击上方题号作答", "gold");
          playSfx("tap");
          renderView();
        }
        return;
      }
      if (act === "exam-next-pending") {
        const ex = state.examActive;
        if (ex && !ex.submitted) {
          const pIdx = examFirstPendingIndex(ex, ex.curIdx);
          if (pIdx >= 0) { ex.curIdx = pIdx; playSfx("tap"); renderView(); }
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
      if (act === "exam-cancel") { state.examActive = null; renderView(); return; }
      if (act === "exam-submit") {
        const ex = state.examActive;
        if (!ex || ex.submitted) return;
        const { skipped, unanswered } = examPendingIndices(ex);
        if (unanswered.length > 0) {
          const skipText = skipped.length
            ? `其中 <b class="text-[#9A3412]">${skipped.length} 题被标记跳过</b>（题号：${skipped.map(i => i + 1).join("、")}）。`
            : "";
          openModal("还有题目未作答", `<div class="space-y-3 text-sm font-bold">
            <p class="m-0">本卷共 <b>${ex.questions.length}</b> 题，还有 <b class="text-[#9A3412]">${unanswered.length} 题未作答</b>。${skipText}</p>
            <p class="m-0 text-xs text-[#5C6475]">未作答的题目在交卷结算时将按答错处理，建议先回头补答！</p>
            <div class="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#F3EAD8]">
              <button class="qb-btn qb-btn-sm qb-btn-gold" data-act="exam-jump-pending">↩ 回头补答（第 ${examFirstPendingIndex(ex, -1) + 1} 题）</button>
              <button class="qb-btn qb-btn-sm qb-btn-plum" data-act="exam-submit-force">确认直接交卷</button>
            </div>
          </div>`);
          return;
        }
        submitExamNow();
        return;
      }

      /* 游乐厅 */
      if (act === "play-shortcut") { goRoute("arcade"); return; }
      if (act === "start-game") {
        const game = el.dataset.game;
        if ((state.profile.coins || 0) < 10) { toast("金币不足 10 币，快去刷题赚币！", "bad"); return; }
        stopAllGames();
        state.profile.coins -= 10;
        ensureDailyFresh();
        state.profile.dailyQuests.metrics.arcadePlay = (state.profile.dailyQuests.metrics.arcadePlay || 0) + 1;
        if (game === "g2048") init2048();
        state.activeGame = game;
        scheduleSave(false); updateTopCounters(); renderView(); return;
      }
      if (act === "close-game") { stopAllGames(); renderView(); return; }
      if (act === "g2048-move") { move2048(el.dataset.dir); return; }
      if (act === "g2048-cashout") {
        const g = state.g2048; if (!g) return;
        const reward = Math.min(20, Math.floor(g.score / 100));
        state.profile.coins = (state.profile.coins || 0) + reward;
        if (!state.profile.arcadeHighScores) state.profile.arcadeHighScores = { coin: 0, g2048: 0, brick: 0 };
        if (g.score > (state.profile.arcadeHighScores.g2048 || 0)) state.profile.arcadeHighScores.g2048 = g.score;
        scheduleSave(true); toast("2048 结算：得分 " + g.score + "，返还 +" + reward + " 币！", "gold");
        stopAllGames(); updateTopCounters(); renderView(); return;
      }
      if (act === "draw-box") {
        if ((state.profile.coins || 0) < 20) { toast("金币不足 20 币", "bad"); return; }
        state.profile.coins -= 20;
        const r = Math.random();
        const pool = r < 0.08 ? FRAMES.filter(f => f.rarity === "传说") : (r < 0.36 ? FRAMES.filter(f => f.rarity === "稀有") : FRAMES.filter(f => f.rarity === "普通"));
        const won = pool[Math.floor(Math.random() * pool.length)];
        if (!Array.isArray(state.profile.ownedFrames)) state.profile.ownedFrames = ["none"];
        let msg = "";
        if (state.profile.ownedFrames.includes(won.id)) {
          state.profile.coins += 10;
          msg = "抽到重复的「" + won.name + "」，已自动返还 10 金币！";
        } else {
          state.profile.ownedFrames.push(won.id);
          state.profile.avatarFrame = won.id;
          msg = "恭喜获得「" + won.name + "」（" + won.rarity + "），已自动穿戴！";
        }
        playSfx("coin"); scheduleSave(true); updateTopCounters(); renderView();
        openModal("🎁 盲盒开启结果", `<div class="text-center py-2">
          <div class="avatar-chip avatar-lg mx-auto mb-3 ${won.css}">${esc(state.profile.avatar || "🦊")}</div>
          <div class="text-base font-black mb-1">${esc(won.name)} · ${won.rarity}</div>
          <div class="text-xs font-bold text-[#5C6475]">${esc(msg)}</div>
        </div>`);
        return;
      }
      if (act === "equip-frame") { state.profile.avatarFrame = el.dataset.fid; scheduleSave(false); updateTopCounters(); renderView(); return; }

      /* 排行与小组 */
      if (act === "lb-subj") { state.lbSubject = el.dataset.subj; subscribeLeaderboard(state.lbSubject); renderView(); return; }
      if (act === "lb-period") { state.lbPeriod = el.dataset.p; renderView(); return; }
      if (act === "lb-scope") { state.lbScope = el.dataset.sc; renderView(); return; }
      if (act === "join-group") {
        const inp = document.getElementById("join-code-input");
        if (inp) await joinGroupByCode(inp.value, false);
        renderView(); return;
      }

      /* 个人中心 */
      if (act === "save-nick") {
        const inp = document.getElementById("nick-input");
        const v = inp ? inp.value.trim() : "";
        if (!v) return;
        state.profile.nickname = v.slice(0, 18);
        scheduleSave(true); renderView(); toast("昵称已更新", "ok"); return;
      }
      if (act === "set-avatar") { state.profile.avatar = el.dataset.av; scheduleSave(false); updateTopCounters(); renderView(); return; }
      if (act === "sync-now") {
        if (!fbReady) { toast("云端服务尚未就绪，请稍后重试", "bad"); return; }
        await flushCloudUser();
        toast("云端同步完成！", "ok");
        return;
      }
      if (act === "copy-rules") { copyText(FIRESTORE_RULES_TEMPLATE, "已复制新版 Firestore 安全规则（含 subjects），快去控制台发布吧！"); return; }
      if (act === "copy-uid") { copyText(state.uid || "", "已复制你的 UID"); return; }
      if (act === "export-json") {
        downloadTextFile("questboard_backup_" + todayKey() + ".json", JSON.stringify({ profile: state.profile, subjectProgress: state.subjectProgress, questionStats: state.questionStats }, null, 2), "application/json");
        return;
      }
      if (act === "logout") {
        cleanupSession();
        if (auth && fbReady) {
          try { await fb.signOut(auth); } catch (err) { console.warn("SignOut warn:", err); }
        }
        state.uid = null; state.profile = null; state.authMsg = null;
        renderAuthGate();
        return;
      }

      /* 后台：切换 Tab */
      if (act === "admin-tab") { state.adminTab = el.dataset.tab; renderView(); return; }

      /* 后台：科目与单元管理 */
      if (act === "admin-seed-subjects") {
        try {
          await seedSubjectsBatch(DEFAULT_SUBJECTS);
          await logAdminAction("seed_subjects", "subjects", "云端为空", "初始化内置 4 科");
          toast("内置 4 科已同步到云端！", "ok");
          renderView();
        } catch (err) { handleFirestoreErr(err, "初始化科目"); }
        return;
      }
      if (act === "admin-subj-new") { openSubjectModal(null); return; }
      if (act === "admin-subj-edit") { const s = getSubjById(el.dataset.sid); if (s) openSubjectModal(s); return; }
      if (act === "pick-subj-color") {
        const inp = document.getElementById("subj-color-input");
        if (inp) inp.value = el.dataset.color;
        document.querySelectorAll(".color-dot").forEach(d => d.classList.remove("active"));
        el.classList.add("active");
        return;
      }
      if (act === "admin-subj-toggle-expand") {
        const sid = el.dataset.sid;
        state.adminExpandedSubjs[sid] = !state.adminExpandedSubjs[sid];
        renderView(); return;
      }
      if (act === "admin-subj-move") {
        const sid = el.dataset.sid;
        const dir = Number(el.dataset.dir);
        const list = allSubjects();
        const idx = list.findIndex(x => x.id === sid);
        const targetIdx = idx + dir;
        if (idx < 0 || targetIdx < 0 || targetIdx >= list.length) return;
        const okS = await ensureCloudSubjectsInitialized();
        if (!okS) return;
        const tmp = list[idx]; list[idx] = list[targetIdx]; list[targetIdx] = tmp;
        try {
          for (let i = 0; i < list.length; i++) {
            await saveSubjectDoc(Object.assign({}, list[i], { order: i + 1 }));
          }
          await logAdminAction("update_subject", sid, "排序 #" + (idx + 1), "排序 #" + (targetIdx + 1));
          renderView();
        } catch (err) { handleFirestoreErr(err, "调整科目顺序"); }
        return;
      }
      if (act === "admin-subj-toggle") {
        const s = getSubjById(el.dataset.sid);
        if (!s) return;
        const okS = await ensureCloudSubjectsInitialized();
        if (!okS) return;
        const nextAct = s.isActive === false;
        try {
          await saveSubjectDoc(Object.assign({}, s, { isActive: nextAct }));
          await logAdminAction("toggle_subject", s.id, nextAct ? "停用" : "启用", nextAct ? "启用" : "停用");
          toast((nextAct ? "已启用「" : "已停用隐藏「") + s.name + "」", "ok");
          renderView();
        } catch (err) { handleFirestoreErr(err, "启停科目"); }
        return;
      }
      if (act === "admin-subj-del") { const s = getSubjById(el.dataset.sid); if (s) openDeleteSubjectModal(s); return; }

      if (act === "admin-unit-add") {
        const sid = el.dataset.sid;
        const s = getSubjById(sid);
        const inp = document.getElementById("add-unit-input-" + sid);
        const name = inp ? inp.value.trim() : "";
        if (!s || !name) { toast("请输入单元名称", "bad"); return; }
        if ((s.units || []).includes(name)) { toast("该单元已存在", "bad"); return; }
        const okS = await ensureCloudSubjectsInitialized();
        if (!okS) return;
        try {
          await saveSubjectDoc(Object.assign({}, s, { units: (s.units || []).concat([name]) }));
          await logAdminAction("update_units", s.id, "单元数 " + (s.units || []).length, "新增：" + name);
          toast("已添加单元「" + name + "」", "ok");
          renderView();
        } catch (err) { handleFirestoreErr(err, "添加单元"); }
        return;
      }
      if (act === "admin-unit-move") {
        const s = getSubjById(el.dataset.sid);
        const idx = Number(el.dataset.idx);
        const dir = Number(el.dataset.dir);
        if (!s || !Array.isArray(s.units)) return;
        const to = idx + dir;
        if (to < 0 || to >= s.units.length) return;
        const okS = await ensureCloudSubjectsInitialized();
        if (!okS) return;
        const units = s.units.slice();
        const t = units[idx]; units[idx] = units[to]; units[to] = t;
        try {
          await saveSubjectDoc(Object.assign({}, s, { units }));
          await logAdminAction("update_units", s.id, "调整顺序", units[idx] + " ⇄ " + units[to]);
          renderView();
        } catch (err) { handleFirestoreErr(err, "排序单元"); }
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

      /* 后台：委托板管理 */
      if (act === "admin-seed-quests") {
        try {
          const n = await seedQuestsBatch(DEFAULT_QUEST_TEMPLATES);
          await logAdminAction("seed_quests", "quests", "云端为空", "初始化内置 " + n + " 个委托");
          toast("内置 " + n + " 个循环委托已同步到云端！", "ok");
          renderNav();
          renderView();
        } catch (err) { handleFirestoreErr(err, "初始化委托"); }
        return;
      }
      if (act === "admin-quest-new") { openQuestModal(null); return; }
      if (act === "admin-quest-edit") { const qt = state.quests.find(x => x.id === el.dataset.qid); if (qt) openQuestModal(qt); return; }
      if (act === "admin-quest-move") {
        const qid = el.dataset.qid;
        const dir = Number(el.dataset.dir);
        const list = allQuests();
        const idx = list.findIndex(x => x.id === qid);
        const to = idx + dir;
        if (idx < 0 || to < 0 || to >= list.length) return;
        const okQ = await ensureCloudQuestsInitialized();
        if (!okQ) return;
        const tmp = list[idx]; list[idx] = list[to]; list[to] = tmp;
        try {
          for (let i = 0; i < list.length; i++) {
            await saveQuestDoc(Object.assign({}, list[i], { order: i + 1 }));
          }
          await logAdminAction("update_quest", qid, "排序 #" + (idx + 1), "排序 #" + (to + 1));
          renderView();
        } catch (err) { handleFirestoreErr(err, "调整委托顺序"); }
        return;
      }
      if (act === "admin-quest-toggle") {
        const qt = state.quests.find(x => x.id === el.dataset.qid);
        if (!qt) return;
        const okQ = await ensureCloudQuestsInitialized();
        if (!okQ) return;
        const nextAct = qt.isActive === false;
        try {
          await saveQuestDoc(Object.assign({}, qt, { isActive: nextAct }));
          await logAdminAction("toggle_quest", qt.id, nextAct ? "停用" : "启用", nextAct ? "启用" : "停用");
          toast((nextAct ? "已启用「" : "已停用「") + qt.title + "」", "ok");
          renderNav();
          renderView();
        } catch (err) { handleFirestoreErr(err, "启停委托"); }
        return;
      }
      if (act === "admin-quest-del") {
        const qt = state.quests.find(x => x.id === el.dataset.qid);
        if (!qt) return;
        confirmModal("删除委托", `确定要永久删除委托「<b>${esc(qt.title)}</b>」吗？`, "确认删除", "qb-btn-danger", async () => {
          const okQ = await ensureCloudQuestsInitialized();
          if (!okQ) return;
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

      /* 后台：题库管理 */
      if (act === "admin-seed-cloud") {
        try {
          const n = await seedQuestionsBatch(state.questions);
          await logAdminAction("seed_builtin_questions", "questions", "云端为空", "同步 " + n + " 题");
          toast("已成功同步 " + n + " 道题目至云端！", "ok");
          renderView();
        } catch (err) { handleFirestoreErr(err, "同步内置题库"); }
        return;
      }
      if (act === "admin-q-new") { openQuestionModal(null); return; }
      if (act === "admin-q-edit") { const q = state.questions.find(x => x.id === el.dataset.qid); if (q) openQuestionModal(q); return; }
      if (act === "admin-q-page") { state.adminQPage = Math.max(1, Number(el.dataset.p) || 1); renderView(); return; }
      if (act === "admin-toggle-q") {
        const q = state.questions.find(x => x.id === el.dataset.qid);
        if (!q) return;
        const okQ = await ensureCloudQuestionsInitialized();
        if (!okQ) return;
        const nextAct = q.isActive === false;
        try {
          await saveFullQuestionDoc(Object.assign({}, q, { isActive: nextAct }));
          await logAdminAction("toggle_question", q.id, nextAct ? "下架" : "上架", nextAct ? "上架" : "下架");
          toast("题目已" + (nextAct ? "重新上架" : "下架"), "ok");
          renderView();
        } catch (err) { handleFirestoreErr(err, "上下架题目"); }
        return;
      }
      if (act === "admin-q-del") {
        const q = state.questions.find(x => x.id === el.dataset.qid);
        if (!q) return;
        confirmModal("删除题目", `确定要永久删除题目 <code>${esc(q.id)}</code> 吗？<br/><span class="text-xs text-[#5C6475]">${esc(q.question)}</span>`, "永久删除", "qb-btn-danger", async () => {
          const okQ = await ensureCloudQuestionsInitialized();
          if (!okQ) return;
          try {
            await batchDeleteQuestions([q.id]);
            await logAdminAction("delete_question", q.id, (q.question || "").slice(0, 30), "已删除");
            toast("题目已删除", "ok");
            renderView();
          } catch (err) { handleFirestoreErr(err, "删除题目"); }
        });
        return;
      }

      /* 后台：批量导入 */
      if (act === "admin-dl-tpl") {
        const fmt = el.dataset.fmt;
        if (fmt === "csv") {
          const header = ["id", "subject", "unit", "difficulty", "question", "optionA", "optionB", "optionC", "optionD", "answer", "explanation", "isActive"];
          const rows = [
            header,
            ["geo_001", "地理", "世界气候", "2", "赤道附近最典型的气候类型是？", "热带雨林气候", "温带季风气候", "寒带气候", "地中海气候", "A", "全年高温多雨，降水丰富。", "true"],
            ["math_demo_01", "数学", "分数加减", "1", "1/5 + 2/5 = ?", "3/5", "3/10", "2/5", "1/5", "A", "同分母分数相加，分子相加分母不变。", "true"]
          ];
          downloadTextFile("questboard_questions_template.csv", rows.map(r => r.map(escapeCsvCell).join(",")).join("\n"), "text/csv;charset=utf-8", true);
        } else {
          const tpl = [
            { id: "geo_001", subject: "地理", unit: "世界气候", difficulty: 2, question: "赤道附近最典型的气候类型是？", options: ["热带雨林气候", "温带季风气候", "寒带气候", "地中海气候"], answerIndex: 0, explanation: "全年高温多雨，降水丰富。", isActive: true }
          ];
          downloadTextFile("questboard_questions_template.json", JSON.stringify(tpl, null, 2), "application/json");
        }
        toast("模板已下载", "ok");
        return;
      }
      if (act === "admin-clear-import") { state.adminImportRaw = ""; state.adminImportPreview = null; renderView(); return; }
      if (act === "admin-parse-import") {
        const ta = document.getElementById("admin-import-text");
        if (ta) state.adminImportRaw = ta.value;
        const autoC = document.getElementById("imp-auto-create");
        const ovw = document.getElementById("imp-overwrite");
        if (autoC) state.adminImportAutoCreate = autoC.checked;
        if (ovw) state.adminImportOverwrite = ovw.checked;
        const raw = (state.adminImportRaw || "").trim();
        if (!raw) { toast("请先粘贴或选择 CSV / JSON 内容", "bad"); return; }
        let records = [];
        try {
          if (raw.startsWith("[") || raw.startsWith("{")) {
            const parsed = JSON.parse(raw);
            records = (Array.isArray(parsed) ? parsed : [parsed]).map((obj, i) => Object.assign({ _row: i + 1 }, obj));
          } else {
            const mat = parseCsvRfc4180(raw);
            if (mat.length < 2) { toast("CSV 至少需要表头行与 1 行数据", "bad"); return; }
            const colMap = {
              "id": "id", "题目id": "id", "编号": "id",
              "subjectid": "subjectId", "科目id": "subjectId",
              "subject": "subject", "科目": "subject",
              "unit": "unit", "单元": "unit", "章节": "unit",
              "difficulty": "difficulty", "难度": "difficulty",
              "question": "question", "题干": "question", "题目": "question",
              "optiona": "optionA", "选项a": "optionA", "a": "optionA",
              "optionb": "optionB", "选项b": "optionB", "b": "optionB",
              "optionc": "optionC", "选项c": "optionC", "c": "optionC",
              "optiond": "optionD", "选项d": "optionD", "d": "optionD",
              "answer": "answer", "answerindex": "answerIndex", "答案": "answer", "正确答案": "answer",
              "explanation": "explanation", "解析": "explanation", "答案解析": "explanation",
              "isactive": "isActive", "状态": "isActive", "上架": "isActive"
            };
            const headers = mat[0].map(h => colMap[String(h || "").trim().toLowerCase()] || String(h || "").trim());
            records = mat.slice(1).map((cols, i) => {
              const obj = { _row: i + 2 };
              headers.forEach((h, ci) => { if (h) obj[h] = cols[ci] !== undefined ? cols[ci] : ""; });
              return obj;
            });
          }
        } catch (err) {
          toast("解析失败，请检查 JSON / CSV 格式：" + err.message, "bad"); return;
        }
        validateImportRecords(records);
        return;
      }
      if (act === "admin-commit-import") { await commitImportPreview(); return; }

      /* 后台：玩家、质量、日志 */
      if (act === "admin-add-coins") {
        const uid = el.dataset.uid;
        const delta = Number(el.dataset.delta);
        const target = state.adminPlayers.find(p => p.uid === uid);
        if (!target) return;
        const beforeC = target.coins || 0;
        const afterC = Math.max(0, beforeC + delta);
        if (!fbReady) { toast("云端服务尚未就绪，请稍后重试", "bad"); return; }
        try {
          await fb.updateDoc(fb.doc(db, "users", uid), { coins: afterC });
          target.coins = afterC;
          if (uid === state.uid) { state.profile.coins = afterC; updateTopCounters(); }
        } catch (err) {
          handleFirestoreErr(err, "调整玩家金币");
          return;
        }
        await logAdminAction("update_coins", uid, beforeC, afterC);
        toast("已调整金币：" + beforeC + " → " + afterC, "ok");
        renderView();
        return;
      }
      if (act === "admin-quality-self") { state.adminQualityScope = "self"; renderView(); return; }
      if (act === "admin-aggregate-quality") { await aggregateAllPlayerQuality(); return; }
      if (act === "admin-refresh-logs") { await loadAdminData(); toast("日志已刷新", "ok"); return; }
    });

    /* 筛选输入与文件导入监听 */
    document.addEventListener("input", e => {
      if (e.target.id === "admin-search") {
        state.adminSearch = e.target.value;
        state.adminQPage = 1;
        renderView();
        const el = document.getElementById("admin-search");
        if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
      } else if (e.target.id === "admin-player-search") {
        state.adminPlayerSearch = e.target.value;
        renderView();
        const el = document.getElementById("admin-player-search");
        if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
      } else if (e.target.id === "admin-import-text") {
        state.adminImportRaw = e.target.value;
      }
    });

    document.addEventListener("change", e => {
      if (e.target.id === "admin-q-subj") { state.adminQFilterSubj = e.target.value; state.adminQFilterUnit = "ALL"; state.adminQPage = 1; renderView(); }
      else if (e.target.id === "admin-q-unit") { state.adminQFilterUnit = e.target.value; state.adminQPage = 1; renderView(); }
      else if (e.target.id === "admin-q-status") { state.adminQFilterStatus = e.target.value; state.adminQPage = 1; renderView(); }
      else if (e.target.id === "admin-qual-subj") { state.adminQualitySubj = e.target.value; renderView(); }
      else if (e.target.id === "admin-log-filter") { state.adminLogFilter = e.target.value; renderView(); }
      else if (e.target.id === "imp-auto-create") { state.adminImportAutoCreate = e.target.checked; }
      else if (e.target.id === "imp-overwrite") { state.adminImportOverwrite = e.target.checked; }
      else if (e.target.id === "admin-import-file") {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = ev => {
          state.adminImportRaw = String(ev.target.result || "");
          state.adminImportExt = file.name.split(".").pop().toLowerCase();
          toast("已读取文件：" + file.name + "，点击「解析并预览」校验数据", "ok");
          renderView();
        };
        reader.readAsText(file, "utf-8");
      }
    });

    /* 全局键盘快捷键（课程刷题 / 考卷单题模式 / 2048） */
    document.addEventListener("keydown", e => {
      if (!state.profile || document.getElementById("modal-root").innerHTML !== "") return;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement && document.activeElement.tagName)) return;
      if (state.route === "learn" && state.curQ) {
        if (["1", "2", "3", "4"].includes(e.key) && !state.answered) {
          const idx = Number(e.key) - 1;
          if (idx < state.curQ.options.length) { state.selectedIdx = idx; playSfx("tap"); renderView(); }
        } else if (e.key === "Enter") {
          if (!state.answered && state.selectedIdx !== null) {
            const btn = document.querySelector('[data-act="submit-ans"]'); if (btn) btn.click();
          } else if (state.answered && state.cooldownLeft <= 0) {
            pickNextQuestion(); renderView();
          }
        }
      } else if (state.route === "exam" && state.examActive && !state.examActive.submitted) {
        const ex = state.examActive;
        const curQ = ex.questions[ex.curIdx];
        if (["1", "2", "3", "4"].includes(e.key) && curQ) {
          const oi = Number(e.key) - 1;
          if (oi < curQ.options.length) {
            ex.answers[curQ.id] = oi;
            if (ex.skipped && ex.skipped[curQ.id]) delete ex.skipped[curQ.id];
            playSfx("tap");
            renderView();
          }
        } else if (e.key === "ArrowLeft" && ex.curIdx > 0) {
          e.preventDefault(); ex.curIdx -= 1; renderView();
        } else if (e.key === "ArrowRight" && ex.curIdx < ex.questions.length - 1) {
          e.preventDefault(); ex.curIdx += 1; renderView();
        } else if (e.key === "Enter" && curQ) {
          e.preventDefault();
          if (ex.answers[curQ.id] === undefined) {
            const sBtn = document.querySelector('[data-act="exam-skip"]'); if (sBtn) sBtn.click();
          } else if (ex.curIdx < ex.questions.length - 1) {
            ex.curIdx += 1; renderView();
          } else {
            const pIdx = examFirstPendingIndex(ex, ex.curIdx);
            if (pIdx >= 0) { ex.curIdx = pIdx; renderView(); }
          }
        }
      } else if (state.route === "arcade" && state.activeGame === "g2048") {
        const map = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
        if (map[e.key]) { e.preventDefault(); move2048(map[e.key]); }
      }
    });

    /* 2048 手机触控滑动 */
    let g2Start = null;
    document.addEventListener("touchstart", e => {
      if (e.target.closest("#g2048-board") && e.touches[0]) g2Start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }, { passive: true });
    document.addEventListener("touchend", e => {
      if (!g2Start || !e.changedTouches[0]) return;
      const dx = e.changedTouches[0].clientX - g2Start.x;
      const dy = e.changedTouches[0].clientY - g2Start.y;
      g2Start = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 24) {
        move2048(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
      }
    }, { passive: true });

    /* 16. 立即启动入口（纯云端 Firebase 模式） */
    function initApp() {
      renderAuthGate();
      fbInitPromise.then(ok => {
        if (ok) bindCloudAuthObserver();
      });
    }
    initApp();