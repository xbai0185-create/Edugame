/**
 * QuestBoard 苹果风可拖动果冻胶囊导航控制器（支持横/竖双轴 · 跨重渲染续接动效）
 *
 * 自动接管：
 * 1) 桌面端顶栏 #desktop-nav（横向）
 * 2) 移动端底部 #mobile-dock（横向）
 * 3) 管理后台侧栏 #admin-nav / .admin-sidebar（>960px 竖直，<=960px 横向）
 */
(() => {
  const navMemory = new Map();

  function getOvershootLimit(el) {
    const raw = getComputedStyle(el || document.documentElement)
      .getPropertyValue('--nav-overshoot')
      .trim();
    const parsed = parseFloat(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 15;
  }

  function rubberBand(val, min, max, limit) {
    if (limit <= 0) return Math.max(min, Math.min(max, val));
    const softDist = 52;
    if (val < min) return min - limit * Math.tanh((min - val) / softDist);
    if (val > max) return max + limit * Math.tanh((val - max) / softDist);
    return val;
  }

  function getBtnKey(btn, idx) {
    if (!btn) return String(idx);
    return btn.dataset.tab || btn.dataset.route || String(idx);
  }

  function attachDraggableNav(config) {
    const {
      trackEl,
      btnSelector,
      thumbClass,
      addTrackClass = false,
      forceAxis = null, // 'x' | 'y' | null（按 flex-direction 自动判断）
      setBoxSize = false, // 后台双轴滑块由 JS 显式控制 width + height + translate3d(x, y, 0)
      memoryKey = null
    } = config;

    if (!trackEl || trackEl.dataset.qbDragInit === '1') return null;
    trackEl.dataset.qbDragInit = '1';

    if (addTrackClass) {
      trackEl.classList.add('nav-track');
    }

    let thumbEl = trackEl.querySelector(`.${thumbClass}`);
    if (!thumbEl) {
      thumbEl = document.createElement('div');
      thumbEl.className = thumbClass;
      thumbEl.setAttribute('aria-hidden', 'true');
      trackEl.prepend(thumbEl);
    }

    let destroyed = false;
    let isDown = false;
    let dragging = false;
    let pointerId = null;
    let currentAxis = 'x';
    let startPos = 0;
    let thumbStartPos = 0;
    let lastPos = 0;
    let lastClientX = 0;
    let lastClientY = 0;
    let lastTime = 0;
    let smoothVel = 0;
    let activeIndex = 0;
    let needsScroll = false;

    let curX = 0, curY = 0, curW = 0, curH = 0, curSx = 1, curSy = 1;
    let tgtX = 0, tgtY = 0, tgtW = 0, tgtH = 0, tgtSx = 1, tgtSy = 1;
    let rafId = null;

    let suppressNativeClick = false;
    let suppressTimer = null;
    let programmaticClick = false;

    function triggerClick(btn) {
      programmaticClick = true;
      try {
        btn.click();
      } finally {
        programmaticClick = false;
      }
    }

    function onClickCapture(e) {
      if (!programmaticClick && suppressNativeClick) {
        e.preventDefault();
        e.stopPropagation();
        suppressNativeClick = false;
        if (suppressTimer) {
          clearTimeout(suppressTimer);
          suppressTimer = null;
        }
      }
    }

    function getAxis() {
      if (forceAxis) return forceAxis;
      const dir = getComputedStyle(trackEl).flexDirection;
      return dir === 'column' || dir === 'column-reverse' ? 'y' : 'x';
    }

    function getButtons() {
      return Array.from(trackEl.querySelectorAll(btnSelector)).filter(
        (el) => !el.classList.contains('hidden') && el.offsetParent !== null
      );
    }

    function markButtons() {
      getButtons().forEach((b) => b.classList.add('in-drag-track'));
    }

    function measure(axis) {
      return getButtons().map((el) => {
        const x = el.offsetLeft;
        const y = el.offsetTop;
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        return axis === 'y'
          ? { el, x, y, w, h, pos: y, size: h, center: y + h / 2 }
          : { el, x, y, w, h, pos: x, size: w, center: x + w / 2 };
      });
    }

    function getLocalCoord(e, axis) {
      const rect = trackEl.getBoundingClientRect();
      if (axis === 'y') {
        return e.clientY - rect.top - trackEl.clientTop + trackEl.scrollTop;
      }
      return e.clientX - rect.left - trackEl.clientLeft + trackEl.scrollLeft;
    }

    function updateOverflowState(axis, metrics) {
      if (!setBoxSize) {
        needsScroll = false;
        return false;
      }
      if (!metrics.length) {
        trackEl.classList.remove('needs-scroll');
        needsScroll = false;
        return false;
      }
      const last = metrics[metrics.length - 1];
      const cs = getComputedStyle(trackEl);
      const padEnd =
        axis === 'y'
          ? parseFloat(cs.paddingBottom) || 0
          : parseFloat(cs.paddingRight) || 0;
      const contentEnd = last.pos + last.size + padEnd;
      const viewportSize = axis === 'y' ? trackEl.clientHeight : trackEl.clientWidth;
      const isOverflow = viewportSize > 0 && contentEnd > viewportSize + 2;
      if (axis === 'y') {
        trackEl.classList.toggle('needs-scroll', isOverflow);
      } else {
        trackEl.classList.remove('needs-scroll');
      }
      needsScroll = isOverflow;
      return isOverflow;
    }

    function ensureVisible(m, axis) {
      if (!setBoxSize || !needsScroll) return;
      const viewSize = axis === 'y' ? trackEl.clientHeight : trackEl.clientWidth;
      const scrollPos = axis === 'y' ? trackEl.scrollTop : trackEl.scrollLeft;
      const pad = 10;
      let nextScroll = scrollPos;
      if (m.pos - pad < scrollPos) {
        nextScroll = Math.max(0, m.pos - pad);
      } else if (m.pos + m.size + pad > scrollPos + viewSize) {
        nextScroll = m.pos + m.size + pad - viewSize;
      }
      if (nextScroll !== scrollPos) {
        if (axis === 'y') trackEl.scrollTo({ top: nextScroll, behavior: 'smooth' });
        else trackEl.scrollTo({ left: nextScroll, behavior: 'smooth' });
      }
    }

    function saveMemory(axis, x, y, w, h, sx, sy, activeKey, leftAdmin = false) {
      if (!memoryKey) return;
      navMemory.set(memoryKey, { axis, x, y, w, h, sx, sy, activeKey, leftAdmin, ts: Date.now() });
    }

    function writeThumbStyle(x, y, w, h, sx, sy) {
      thumbEl.style.width = `${w}px`;
      if (setBoxSize) {
        thumbEl.style.height = `${h}px`;
        thumbEl.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${sx}, ${sy})`;
      } else {
        thumbEl.style.transform = `translate3d(${x}px, 0, 0) scale(${sx}, ${sy})`;
      }
    }

    function applyThumb(x, y, w, h, sx = 1, sy = 1, animate = false, activeKey = null) {
      curX = tgtX = x;
      curY = tgtY = y;
      curW = tgtW = w;
      curH = tgtH = h;
      curSx = tgtSx = sx;
      curSy = tgtSy = sy;
      if (animate) {
        const props = setBoxSize
          ? 'transform 0.36s cubic-bezier(0.34, 1.42, 0.56, 1), width 0.36s cubic-bezier(0.34, 1.42, 0.56, 1), height 0.36s cubic-bezier(0.34, 1.42, 0.56, 1), box-shadow 0.18s ease'
          : 'transform 0.36s cubic-bezier(0.34, 1.42, 0.56, 1), width 0.36s cubic-bezier(0.34, 1.42, 0.56, 1), box-shadow 0.18s ease';
        thumbEl.style.transition = props;
      } else {
        thumbEl.style.transition = 'none';
      }
      writeThumbStyle(x, y, w, h, sx, sy);
      if (activeKey !== null) {
        saveMemory(currentAxis, x, y, w, h, sx, sy, activeKey, false);
      }
    }

    function findNearest(centerVal, metrics) {
      let best = 0;
      let bestDist = Infinity;
      metrics.forEach((m, i) => {
        const d = Math.abs(m.center - centerVal);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      });
      return best;
    }

    function updateDragTarget(localCoord, metrics, axis) {
      const minPos = metrics[0].pos;
      const lastM = metrics[metrics.length - 1];
      const hoverIdx = findNearest(localCoord, metrics);
      const hoverM = metrics[hoverIdx];
      const rawPos = dragging ? thumbStartPos + (localCoord - startPos) : hoverM.pos;
      const clampedMax = Math.max(minPos, lastM.pos + lastM.size - hoverM.size);
      const outOfBounds = rawPos < minPos || rawPos > clampedMax;

      const baseLimit = getOvershootLimit(trackEl);
      const limit = needsScroll ? Math.min(8, baseLimit) : baseLimit;
      const dampedPos = rubberBand(rawPos, minPos, clampedMax, limit);

      metrics.forEach((m, i) => m.el.classList.toggle('hovered', i === hoverIdx));

      let stretch = 0;
      if (outOfBounds) {
        const overPx = rawPos < minPos ? minPos - rawPos : rawPos - clampedMax;
        stretch = Math.min(0.055, Math.tanh(overPx / 70) * 0.055);
      } else {
        stretch = Math.min(0.11, Math.abs(smoothVel) * 0.09);
      }

      tgtW = hoverM.w;
      tgtH = hoverM.h;
      if (axis === 'y') {
        tgtX = hoverM.x;
        tgtY = dampedPos;
        tgtSx = 1.015 - stretch * 0.35;
        tgtSy = 1.04 + stretch;
      } else {
        tgtX = dampedPos;
        tgtY = hoverM.y;
        tgtSx = 1.05 + stretch;
        tgtSy = 1.06 - stretch * 0.4;
      }
    }

    function stopRaf() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function startRaf() {
      stopRaf();
      thumbEl.style.transition = 'none';
      function tick() {
        if (!isDown || destroyed || !trackEl.isConnected) {
          rafId = null;
          return;
        }

        // 溢出滚动模式下，拖拽靠近边缘时自动滚屏
        if (dragging && needsScroll) {
          const rect = trackEl.getBoundingClientRect();
          const edgeZone = 36;
          let scrollDelta = 0;
          if (currentAxis === 'y') {
            const topDist = lastClientY - rect.top;
            const botDist = rect.bottom - lastClientY;
            if (topDist < edgeZone) scrollDelta = -Math.ceil((1 - Math.max(0, topDist) / edgeZone) * 8);
            else if (botDist < edgeZone) scrollDelta = Math.ceil((1 - Math.max(0, botDist) / edgeZone) * 8);
            if (scrollDelta !== 0) {
              const prevScroll = trackEl.scrollTop;
              trackEl.scrollTop += scrollDelta;
              if (trackEl.scrollTop !== prevScroll) {
                const metrics = measure('y');
                if (metrics.length) {
                  updateDragTarget(lastClientY - rect.top - trackEl.clientTop + trackEl.scrollTop, metrics, 'y');
                }
              }
            }
          } else {
            const leftDist = lastClientX - rect.left;
            const rightDist = rect.right - lastClientX;
            if (leftDist < edgeZone) scrollDelta = -Math.ceil((1 - Math.max(0, leftDist) / edgeZone) * 8);
            else if (rightDist < edgeZone) scrollDelta = Math.ceil((1 - Math.max(0, rightDist) / edgeZone) * 8);
            if (scrollDelta !== 0) {
              const prevScroll = trackEl.scrollLeft;
              trackEl.scrollLeft += scrollDelta;
              if (trackEl.scrollLeft !== prevScroll) {
                const metrics = measure('x');
                if (metrics.length) {
                  updateDragTarget(lastClientX - rect.left - trackEl.clientLeft + trackEl.scrollLeft, metrics, 'x');
                }
              }
            }
          }
        }

        curX += (tgtX - curX) * 0.28;
        curY += (tgtY - curY) * 0.28;
        curW += (tgtW - curW) * 0.28;
        curH += (tgtH - curH) * 0.28;
        curSx += (tgtSx - curSx) * 0.2;
        curSy += (tgtSy - curSy) * 0.2;
        smoothVel *= 0.82;

        writeThumbStyle(curX, curY, curW, curH, curSx, curSy);
        rafId = requestAnimationFrame(tick);
      }
      rafId = requestAnimationFrame(tick);
    }

    function syncToActive(animate = true, allowCrossMountAnim = false) {
      if (destroyed || !trackEl.isConnected) return;
      markButtons();
      const buttons = getButtons();
      if (!buttons.length) {
        thumbEl.style.opacity = '0';
        return;
      }
      if (trackEl.offsetWidth === 0 || trackEl.offsetHeight === 0) return;

      const axis = getAxis();
      currentAxis = axis;
      const metrics = measure(axis);
      updateOverflowState(axis, metrics);

      const idx = buttons.findIndex((b) => b.classList.contains('active'));
      if (idx === -1) {
        thumbEl.style.opacity = '0';
        return;
      }
      thumbEl.style.opacity = '1';
      activeIndex = idx;

      const m = metrics[idx];
      if (!m) return;
      const activeKey = getBtnKey(m.el, idx);

      // 后台侧栏重建后，从上一次坐标/拖拽位置无缝弹向新激活项
      if (allowCrossMountAnim && memoryKey) {
        const saved = navMemory.get(memoryKey);
        if (saved && !saved.leftAdmin && saved.axis === axis && saved.activeKey !== activeKey) {
          applyThumb(saved.x, saved.y, saved.w, saved.h, saved.sx, saved.sy, false, null);
          void thumbEl.offsetWidth;
          applyThumb(m.x, m.y, m.w, m.h, 1, 1, true, activeKey);
          ensureVisible(m, axis);
          return;
        }
      }

      if (
        animate &&
        Math.abs(m.x - tgtX) < 0.5 &&
        Math.abs(m.y - tgtY) < 0.5 &&
        Math.abs(m.w - tgtW) < 0.5 &&
        Math.abs(m.h - tgtH) < 0.5 &&
        Math.abs(tgtSx - 1) < 0.01 &&
        Math.abs(tgtSy - 1) < 0.01
      ) {
        saveMemory(axis, m.x, m.y, m.w, m.h, 1, 1, activeKey, false);
        return;
      }

      applyThumb(m.x, m.y, m.w, m.h, 1, 1, animate, activeKey);
      ensureVisible(m, axis);
    }

    function onPointerDown(e) {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const axis = getAxis();
      currentAxis = axis;
      const metrics = measure(axis);
      if (!metrics.length) return;
      updateOverflowState(axis, metrics);

      const localCoord = getLocalCoord(e, axis);
      const firstM = metrics[0];
      const lastM = metrics[metrics.length - 1];
      // 忽略落在侧栏留白处的点击，防止误切最后一个分页
      if (!e.target.closest(btnSelector) && (localCoord < firstM.pos - 12 || localCoord > lastM.pos + lastM.size + 12)) {
        return;
      }

      isDown = true;
      dragging = false;
      pointerId = e.pointerId;
      startPos = localCoord;
      lastPos = localCoord;
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      lastTime = performance.now();
      smoothVel = 0;

      const activeM = metrics[activeIndex] || metrics[0];
      const onThumb =
        localCoord >= activeM.pos - 4 && localCoord <= activeM.pos + activeM.size + 4;
      thumbStartPos = onThumb
        ? activeM.pos
        : Math.max(
            firstM.pos,
            Math.min(localCoord - activeM.size / 2, lastM.pos + lastM.size - activeM.size)
          );

      try {
        trackEl.setPointerCapture(pointerId);
      } catch (_) {}
      trackEl.classList.add('dragging');

      curX = tgtX = activeM.x;
      curY = tgtY = activeM.y;
      curW = tgtW = activeM.w;
      curH = tgtH = activeM.h;
      if (axis === 'y') {
        tgtSx = 1.015;
        tgtSy = 1.04;
      } else {
        tgtSx = 1.05;
        tgtSy = 1.06;
      }
      startRaf();
    }

    function onPointerMove(e) {
      if (!isDown || e.pointerId !== pointerId) return;
      const metrics = measure(currentAxis);
      if (!metrics.length) return;

      lastClientX = e.clientX;
      lastClientY = e.clientY;
      const localCoord = getLocalCoord(e, currentAxis);
      if (Math.abs(localCoord - startPos) > 4) dragging = true;

      const now = performance.now();
      const dt = Math.max(12, now - lastTime);
      const instVel = Math.max(-1.6, Math.min(1.6, (localCoord - lastPos) / dt));
      smoothVel = smoothVel * 0.72 + instVel * 0.28;
      lastPos = localCoord;
      lastTime = now;

      updateDragTarget(localCoord, metrics, currentAxis);
    }

    function finishPointer(e, isCancel = false) {
      if (!isDown || (e && e.pointerId !== pointerId)) return;
      const axis = currentAxis;
      const metrics = measure(axis);
      const localCoord = e ? getLocalCoord(e, axis) : lastPos;

      let targetIdx = activeIndex;
      if (!isCancel && metrics.length) {
        if (dragging) {
          const projectedCenter =
            axis === 'y'
              ? curY + curH / 2 + smoothVel * 50
              : curX + curW / 2 + smoothVel * 50;
          targetIdx = findNearest(projectedCenter, metrics);
        } else {
          targetIdx = findNearest(localCoord, metrics);
        }
      }

      const prevBtn = metrics[activeIndex]?.el;
      const prevKey = getBtnKey(prevBtn, activeIndex);
      const targetM = metrics[targetIdx];
      const targetBtn = targetM?.el;

      isDown = false;
      dragging = false;
      stopRaf();
      trackEl.classList.remove('dragging');
      metrics.forEach((m) => m.el.classList.remove('hovered'));

      if (pointerId !== null) {
        try {
          trackEl.releasePointerCapture(pointerId);
        } catch (_) {}
        pointerId = null;
      }

      // 防止 setPointerCapture 释放后紧跟着的原生 click 重复触发
      suppressNativeClick = true;
      if (suppressTimer) clearTimeout(suppressTimer);
      suppressTimer = setTimeout(() => {
        suppressNativeClick = false;
        suppressTimer = null;
      }, 120);

      if (isCancel || !targetBtn || !targetM) {
        const backM = metrics[activeIndex];
        if (backM) applyThumb(backM.x, backM.y, backM.w, backM.h, 1, 1, true, prevKey);
        return;
      }

      if (memoryKey) {
        saveMemory(axis, curX, curY, curW, curH, curSx, curSy, prevKey, false);
      }

      const isMoreTrigger = targetBtn.dataset.act === 'open-more';
      if (isMoreTrigger) {
        triggerClick(targetBtn);
        // “更多”仅弹出抽屉、不切换路由，松手后滑块弹回当前真实激活项
        const backM = metrics[activeIndex];
        if (trackEl.isConnected && backM) {
          applyThumb(backM.x, backM.y, backM.w, backM.h, 1, 1, true, prevKey);
        }
        return;
      }

      if (!targetBtn.classList.contains('active')) {
        triggerClick(targetBtn);
      }

      // 若点击未销毁当前 DOM（如顶栏/底栏），立即在当前容器内弹回目标项
      if (trackEl.isConnected) {
        activeIndex = targetIdx;
        applyThumb(targetM.x, targetM.y, targetM.w, targetM.h, 1, 1, true, getBtnKey(targetBtn, targetIdx));
        ensureVisible(targetM, axis);
      }
    }

    const onPointerUp = (e) => finishPointer(e, false);
    const onPointerCancel = (e) => finishPointer(e, true);
    const onWinResize = () => {
      if (!isDown) syncToActive(false);
    };

    trackEl.addEventListener('click', onClickCapture, true);
    trackEl.addEventListener('pointerdown', onPointerDown);
    trackEl.addEventListener('pointermove', onPointerMove);
    trackEl.addEventListener('pointerup', onPointerUp);
    trackEl.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('resize', onWinResize);

    // 监听导航按钮动态增删或 .active 变更
    const btnObserver = new MutationObserver(() => {
      if (destroyed || isDown) return;
      if (!trackEl.contains(thumbEl)) {
        trackEl.prepend(thumbEl);
      }
      requestAnimationFrame(() => syncToActive(true));
    });
    btnObserver.observe(trackEl, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class']
    });

    // 监听尺寸变化（如跨 960px 断点自动切换横/竖轴）
    let resizeObserver = null;
    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(() => {
        if (!destroyed && !isDown) syncToActive(false);
      });
      resizeObserver.observe(trackEl);
    }

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (!destroyed && trackEl.isConnected && !isDown) syncToActive(false);
      });
    }

    // 初始化首帧（若为后台重渲染挂载，允许从上一分页位置弹向新项）
    syncToActive(false, Boolean(memoryKey));

    return {
      el: trackEl,
      destroy() {
        destroyed = true;
        stopRaf();
        if (suppressTimer) {
          clearTimeout(suppressTimer);
          suppressTimer = null;
        }
        btnObserver.disconnect();
        if (resizeObserver) resizeObserver.disconnect();
        trackEl.removeEventListener('click', onClickCapture, true);
        trackEl.removeEventListener('pointerdown', onPointerDown);
        trackEl.removeEventListener('pointermove', onPointerMove);
        trackEl.removeEventListener('pointerup', onPointerUp);
        trackEl.removeEventListener('pointercancel', onPointerCancel);
        window.removeEventListener('resize', onWinResize);
      }
    };
  }

  let adminHandle = null;

  function syncAdminInstance() {
    const el =
      document.getElementById('admin-nav') ||
      document.querySelector('#view-root .admin-sidebar');

    if (!el) {
      if (adminHandle) {
        adminHandle.destroy();
        adminHandle = null;
      }
      const saved = navMemory.get('admin-nav');
      if (saved) saved.leftAdmin = true;
      return;
    }

    if (adminHandle && adminHandle.el === el) return;
    if (adminHandle) {
      adminHandle.destroy();
      adminHandle = null;
    }

    adminHandle = attachDraggableNav({
      trackEl: el,
      btnSelector: '.admin-nav-btn',
      thumbClass: 'admin-thumb',
      addTrackClass: false,
      forceAxis: null,
      setBoxSize: true,
      memoryKey: 'admin-nav'
    });
  }

  function initAll() {
    attachDraggableNav({
      trackEl: document.getElementById('desktop-nav'),
      btnSelector: '.nav-btn',
      thumbClass: 'nav-thumb',
      addTrackClass: true,
      forceAxis: 'x',
      setBoxSize: false
    });

    attachDraggableNav({
      trackEl: document.getElementById('mobile-dock'),
      btnSelector: '.dock-btn',
      thumbClass: 'dock-thumb',
      addTrackClass: false,
      forceAxis: 'x',
      setBoxSize: false
    });

    syncAdminInstance();

    const viewRoot = document.getElementById('view-root');
    if (viewRoot) {
      const viewObserver = new MutationObserver(syncAdminInstance);
      viewObserver.observe(viewRoot, { childList: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
})();