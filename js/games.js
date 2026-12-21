/* =====================================================================
 * QuestBoard 智币棋盘 · js/games.js（移动端优化版）
 * 职责：集中管理游乐厅的 3 款小游戏引擎：
 *       1) 金币雨大作战 (mountCoinGame) — 支持 DPR 高清缩放 + 防遮挡滑轨
 *       2) 砖块冲冲冲 (mountBrickGame) — 支持 DPR 高清缩放 + 防遮挡滑轨
 *       3) 糖果 2048 (init2048 / add2048Tile / move2048)
 * ===================================================================== */

import { scheduleSave } from "./firebase.js";
import { renderView } from "./views.js";
import { state, updateTopCounters, toast, playSfx } from "./main.js";

/** 按设备 DPR 缩放 Canvas 内部分辨率，避免高分屏手机文字/描边发糊 */
function setupHiDpiCanvas(cv, logicalW, logicalH) {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  cv.width = Math.round(logicalW * dpr);
  cv.height = Math.round(logicalH * dpr);
  const ctx = cv.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

/** 同步底部防遮挡滑轨的滑块位置 */
function syncTouchKnob(knobEl, val, minVal, maxVal) {
  if (!knobEl) return;
  const pct = (val - minVal) / (maxVal - minVal);
  const clamped = Math.max(0, Math.min(1, pct));
  // 留出滑块宽度边距，避免贴出轨道
  knobEl.style.left = `calc(${(clamped * 100).toFixed(2)}% + ${(0.5 - clamped) * 68}px)`;
}

/** 为 Canvas 与底部触控滑轨绑定统一的 Pointer Events 拖动控制 */
function bindHorizontalControl(cv, bar, knob, minX, maxX, logicalW, onSetX) {
  const mapClientX = (el, clientX) => {
    const r = el.getBoundingClientRect();
    const ratio = r.width > 0 ? (clientX - r.left) / r.width : 0.5;
    return Math.max(minX, Math.min(maxX, ratio * logicalW));
  };
  const mapBarClientX = (el, clientX) => {
    const r = el.getBoundingClientRect();
    const ratio = r.width > 0 ? (clientX - r.left) / r.width : 0.5;
    return Math.max(minX, Math.min(maxX, minX + ratio * (maxX - minX)));
  };

  let cvDragging = false;
  const onCvDown = e => {
    cvDragging = true;
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    onSetX(mapClientX(cv, e.clientX));
  };
  const onCvMove = e => {
    if (cvDragging || e.pointerType === "mouse") {
      onSetX(mapClientX(cv, e.clientX));
    }
  };
  const onCvUp = () => { cvDragging = false; };

  cv.addEventListener("pointerdown", onCvDown);
  cv.addEventListener("pointermove", onCvMove);
  cv.addEventListener("pointerup", onCvUp);
  cv.addEventListener("pointercancel", onCvUp);

  let barDragging = false;
  const onBarDown = e => {
    barDragging = true;
    if (bar) {
      try { bar.setPointerCapture(e.pointerId); } catch (_) {}
      onSetX(mapBarClientX(bar, e.clientX));
    }
  };
  const onBarMove = e => {
    if (barDragging && bar) {
      onSetX(mapBarClientX(bar, e.clientX));
    }
  };
  const onBarUp = () => { barDragging = false; };

  if (bar) {
    bar.addEventListener("pointerdown", onBarDown);
    bar.addEventListener("pointermove", onBarMove);
    bar.addEventListener("pointerup", onBarUp);
    bar.addEventListener("pointercancel", onBarUp);
  }

  return () => {
    cv.removeEventListener("pointerdown", onCvDown);
    cv.removeEventListener("pointermove", onCvMove);
    cv.removeEventListener("pointerup", onCvUp);
    cv.removeEventListener("pointercancel", onCvUp);
    if (bar) {
      bar.removeEventListener("pointerdown", onBarDown);
      bar.removeEventListener("pointermove", onBarMove);
      bar.removeEventListener("pointerup", onBarUp);
      bar.removeEventListener("pointercancel", onBarUp);
    }
  };
}

/** 启动「金币雨大作战」Canvas 循环并注册清理回调 */
export function mountCoinGame() {
  const cv = document.getElementById("coin-cv");
  const hud = document.getElementById("cg-hud");
  const bar = document.getElementById("coin-touch-bar");
  const knob = document.getElementById("coin-touch-knob");
  if (!cv) return;
  const ctx = setupHiDpiCanvas(cv, 480, 320);

  let px = 240;
  let score = 0;
  let timeLeft = 30;
  let running = true;
  let raf = null;
  let items = [];
  let last = performance.now();
  let spawn = 0;
  const keys = { l: false, r: false };

  syncTouchKnob(knob, px, 28, 452);

  const kd = e => {
    if (e.key === "ArrowLeft") keys.l = true;
    if (e.key === "ArrowRight") keys.r = true;
  };
  const ku = e => {
    if (e.key === "ArrowLeft") keys.l = false;
    if (e.key === "ArrowRight") keys.r = false;
  };

  window.addEventListener("keydown", kd);
  window.addEventListener("keyup", ku);
  const unbindCtrl = bindHorizontalControl(cv, bar, knob, 28, 452, 480, nextX => {
    px = nextX;
    syncTouchKnob(knob, px, 28, 452);
  });

  function endCoinGame() {
    running = false;
    const reward = Math.min(20, Math.floor(score / 25));
    state.profile.coins = (state.profile.coins || 0) + reward;
    if (!state.profile.arcadeHighScores) state.profile.arcadeHighScores = { coin: 0, g2048: 0, brick: 0 };
    if (score > (state.profile.arcadeHighScores.coin || 0)) state.profile.arcadeHighScores.coin = score;
    scheduleSave(true);
    updateTopCounters();
    toast("金币雨结算：得分 " + score + "，返还 +" + reward + " 金币！", "gold");

    ctx.fillStyle = "rgba(30,36,51,0.75)";
    ctx.fillRect(0, 0, 480, 320);
    ctx.fillStyle = "#FFFDF9";
    ctx.font = "900 26px Fredoka, Noto Sans SC";
    ctx.textAlign = "center";
    ctx.fillText("时间到！得分 " + score, 240, 148);
    ctx.font = "700 18px Fredoka, Noto Sans SC";
    ctx.fillText("返还 +" + reward + " 金币 🎉", 240, 184);
  }

  function loop(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    timeLeft = Math.max(0, timeLeft - dt);
    if (keys.l) {
      px = Math.max(28, px - 280 * dt);
      syncTouchKnob(knob, px, 28, 452);
    }
    if (keys.r) {
      px = Math.min(452, px + 280 * dt);
      syncTouchKnob(knob, px, 28, 452);
    }

    spawn += dt;
    if (spawn >= 0.42) {
      spawn = 0;
      const r = Math.random();
      items.push({
        x: 24 + Math.random() * 432,
        y: -16,
        sp: 115 + Math.random() * 110,
        type: r < 0.16 ? "bomb" : (r < 0.34 ? "gem" : "coin")
      });
    }

    // 绘制背景与接币篮
    ctx.fillStyle = "#FFFDF5";
    ctx.fillRect(0, 0, 480, 320);
    ctx.fillStyle = "#F4B942";
    ctx.strokeStyle = "#1E2433";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(px - 28, 274, 56, 26, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1E2433";
    ctx.font = "700 13px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("接!", px, 292);

    // 更新并绘制掉落物与碰撞判定
    items = items.filter(it => {
      it.y += it.sp * dt;
      ctx.font = "22px serif";
      ctx.fillText(it.type === "bomb" ? "💣" : (it.type === "gem" ? "💎" : "🪙"), it.x, it.y);
      if (Math.abs(it.x - px) < 34 && it.y >= 262 && it.y <= 300) {
        if (it.type === "bomb") {
          score = Math.max(0, score - 20);
          playSfx("bad");
        } else {
          score += it.type === "gem" ? 30 : 10;
          playSfx("coin");
        }
        return false;
      }
      return it.y < 340;
    });

    if (hud) hud.textContent = "倒计时 " + Math.ceil(timeLeft) + "s · 得分 " + score;
    if (timeLeft <= 0) {
      endCoinGame();
      return;
    }
    raf = requestAnimationFrame(loop);
  }

  raf = requestAnimationFrame(loop);
  state.gameCleanup = () => {
    running = false;
    cancelAnimationFrame(raf);
    window.removeEventListener("keydown", kd);
    window.removeEventListener("keyup", ku);
    unbindCtrl();
  };
}

/** 启动「砖块冲冲冲」Canvas 循环并注册清理回调 */
export function mountBrickGame() {
  const cv = document.getElementById("brick-cv");
  const hud = document.getElementById("bk-hud");
  const bar = document.getElementById("brick-touch-bar");
  const knob = document.getElementById("brick-touch-knob");
  if (!cv) return;
  const ctx = setupHiDpiCanvas(cv, 480, 320);

  let pad = 240;
  let bx = 240;
  let by = 220;
  let vx = 185;
  let vy = -195;
  let score = 0;
  let running = true;
  let raf = null;
  let last = performance.now();
  const keys = { l: false, r: false };

  syncTouchKnob(knob, pad, 42, 438);

  const colors = ["#E76F51", "#F4B942", "#2A9D8F", "#7C5CBF"];
  const bricks = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 6; c++) {
      bricks.push({ x: 24 + c * 74, y: 28 + r * 26, w: 66, h: 18, color: colors[r], alive: true });
    }
  }

  const kd = e => {
    if (e.key === "ArrowLeft") keys.l = true;
    if (e.key === "ArrowRight") keys.r = true;
  };
  const ku = e => {
    if (e.key === "ArrowLeft") keys.l = false;
    if (e.key === "ArrowRight") keys.r = false;
  };

  window.addEventListener("keydown", kd);
  window.addEventListener("keyup", ku);
  const unbindCtrl = bindHorizontalControl(cv, bar, knob, 42, 438, 480, nextX => {
    pad = nextX;
    syncTouchKnob(knob, pad, 42, 438);
  });

  function finish(won) {
    running = false;
    const reward = Math.min(20, Math.floor(score / 15));
    state.profile.coins = (state.profile.coins || 0) + reward;
    if (!state.profile.arcadeHighScores) state.profile.arcadeHighScores = { coin: 0, g2048: 0, brick: 0 };
    if (score > (state.profile.arcadeHighScores.brick || 0)) state.profile.arcadeHighScores.brick = score;
    scheduleSave(true);
    updateTopCounters();
    toast((won ? "通关！" : "结束！") + " 得分 " + score + "，返还 +" + reward + " 币", "gold");

    ctx.fillStyle = "rgba(30,36,51,0.75)";
    ctx.fillRect(0, 0, 480, 320);
    ctx.fillStyle = "#FFFDF9";
    ctx.font = "900 24px Fredoka, Noto Sans SC";
    ctx.textAlign = "center";
    ctx.fillText((won ? "🎉 全部击碎！" : "球掉出啦！") + " 得分 " + score, 240, 150);
    ctx.font = "700 17px Fredoka, Noto Sans SC";
    ctx.fillText("返还 +" + reward + " 金币", 240, 184);
  }

  function loop(now) {
    if (!running) return;
    const dt = Math.min(0.04, (now - last) / 1000);
    last = now;
    if (keys.l) {
      pad = Math.max(42, pad - 300 * dt);
      syncTouchKnob(knob, pad, 42, 438);
    }
    if (keys.r) {
      pad = Math.min(438, pad + 300 * dt);
      syncTouchKnob(knob, pad, 42, 438);
    }

    bx += vx * dt;
    by += vy * dt;
    if (bx < 10 || bx > 470) vx = -vx;
    if (by < 10) vy = -vy;

    // 挡板反弹与角度偏移
    if (by >= 274 && by <= 292 && Math.abs(bx - pad) <= 46 && vy > 0) {
      vy = -Math.abs(vy);
      vx = (bx - pad) * 4.5;
      playSfx("tap");
    }

    // 砖块碰撞检测
    let aliveCount = 0;
    bricks.forEach(b => {
      if (!b.alive) return;
      if (bx >= b.x - 6 && bx <= b.x + b.w + 6 && by >= b.y - 6 && by <= b.y + b.h + 6) {
        b.alive = false;
        vy = -vy;
        score += 15;
        playSfx("coin");
      } else {
        aliveCount++;
      }
    });

    ctx.fillStyle = "#FFFDF5";
    ctx.fillRect(0, 0, 480, 320);
    ctx.strokeStyle = "#1E2433";
    ctx.lineWidth = 2;
    bricks.forEach(b => {
      if (!b.alive) return;
      ctx.fillStyle = b.color;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    });
    ctx.fillStyle = "#1E2433";
    ctx.beginPath();
    ctx.roundRect(pad - 42, 282, 84, 14, 7);
    ctx.fill();
    ctx.fillStyle = "#E76F51";
    ctx.beginPath();
    ctx.arc(bx, by, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (hud) hud.textContent = "得分 " + score + " · 剩余 " + aliveCount + " 块";
    if (aliveCount === 0) {
      finish(true);
      return;
    }
    if (by > 322) {
      finish(false);
      return;
    }
    raf = requestAnimationFrame(loop);
  }

  raf = requestAnimationFrame(loop);
  state.gameCleanup = () => {
    running = false;
    cancelAnimationFrame(raf);
    window.removeEventListener("keydown", kd);
    window.removeEventListener("keyup", ku);
    unbindCtrl();
  };
}

/** 初始化 4×4 糖果 2048 棋盘 */
export function init2048() {
  const b = Array(16).fill(0);
  add2048Tile(b);
  add2048Tile(b);
  state.g2048 = { board: b, score: 0 };
}

/** 在空位随机生成一个 2（85%）或 4（15%）方块 */
export function add2048Tile(b) {
  const empty = [];
  b.forEach((v, i) => {
    if (!v) empty.push(i);
  });
  if (empty.length) {
    b[empty[Math.floor(Math.random() * empty.length)]] = Math.random() < 0.85 ? 2 : 4;
  }
}

/** 执行一次指定方向的 2048 滑动合并 */
export function move2048(dir) {
  const g = state.g2048;
  if (!g) return;
  const old = g.board.slice();
  const slide = line => {
    const arr = line.filter(Boolean);
    for (let i = 0; i < arr.length - 1; i++) {
      if (arr[i] === arr[i + 1]) {
        arr[i] *= 2;
        g.score += arr[i];
        arr.splice(i + 1, 1);
      }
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
  if (g.board.some((v, i) => v !== old[i])) {
    add2048Tile(g.board);
    playSfx("tap");
    renderView();
  }
}
