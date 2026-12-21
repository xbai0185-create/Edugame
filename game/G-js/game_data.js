/* =====================================================================
 * QuestBoard 智币棋盘 · js/game_data.js
 * 游戏内容独立配置文件（与主站题库 data.js 完全分开）
 * 以后想改「游戏列表」「买时间价格」「新增花圃种子」「新增小屋家具」只需要改这一个文件！
 * ===================================================================== */

/** 游戏大厅展示的游戏列表（以后新增游戏只需要往这里加一条） */
export const GAME_CATALOG = [
  {
    id: "town",
    name: "智币小屋 · 萌宠养成",
    icon: "🏡",
    url: "./town.html",
    bg: "#ECF7F2",
    badge: "可游玩",
    desc: "摸头喂食、种花收露水、装修专属小屋，自动延续你的账号存档。",
    available: true
  },
  {
    id: "coming-soon-farm",
    name: "更多小游戏筹备中",
    icon: "🧩",
    url: "",
    bg: "#FFF6DC",
    badge: "敬请期待",
    desc: "未来新游戏可直接加在 js/game_data.js 里，共用同一份游玩时间。",
    available: false
  }
];

/** 游玩时长兑换包（金币换秒数，只在游戏大厅与游戏内兑换，购买后不自动扣时间） */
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
