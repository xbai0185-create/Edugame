/**
 * QuestBoard 苹果风可拖动果冻胶囊导航控制器（15px 渐近限位 · rAF 平滑防抖版）
 *
 * 使用方式：
 * 1. 将本文件放到项目根目录或 js/ 目录
 * 2. 在 index.html 的 </body> 前加入：
 *    <script src="./nav-drag.js" defer></script>
 * 无需修改 js/views.js 或 js/main.js，会自动监听导航重渲染并同步滑块位置。
 */
(() => {
  function getOvershootLimit() {
    const raw = getComputedStyle(document.documentElement)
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

  function attachDraggableNav(trackEl, btnSelector, thumbClass, isDock) {
    if (!trackEl || trackEl.dataset.qbDragInit === '1') return;
    trackEl.dataset.qbDragInit = '1';

    if (!isDock) {
      trackEl.classList.add('nav-track');
    }

    let thumbEl = trackEl.querySelector(`.${thumbClass}`);
    if (!thumbEl) {
      thumbEl = document.createElement('div');
      thumbEl.className = thumbClass;
      thumbEl.setAttribute('aria-hidden', 'true');
      trackEl.prepend(thumbEl);
    }

    let isDown = false;
    let dragging = false;
    let pointerId = null;
    let startX = 0;
    let thumbStartLeft = 0;
    let lastX = 0;
    let lastTime = 0;
    let smoothVel = 0;
    let activeIndex = 0;

    let curLeft = 0, curWidth = 0, curSx = 1, curSy = 1;
    let tgtLeft = 0, tgtWidth = 0, tgtSx = 1, tgtSy = 1;
    let rafId = null;

    function getButtons() {
      return Array.from(trackEl.querySelectorAll(btnSelector));
    }

    function markButtons() {
      getButtons().forEach((b) => b.classList.add('in-drag-track'));
    }

    function measure() {
      return getButtons().map((el) => ({
        el,
        left: el.offsetLeft,
        width: el.offsetWidth,
        center: el.offsetLeft + el.offsetWidth / 2
      }));
    }

    function applyThumb(left, width, sx = 1, sy = 1, animate = false) {
      curLeft = tgtLeft = left;
      curWidth = tgtWidth = width;
      curSx = tgtSx = sx;
      curSy = tgtSy = sy;
      if (animate) {
        thumbEl.style.transition =
          'transform 0.36s cubic-bezier(0.34, 1.42, 0.56, 1), width 0.36s cubic-bezier(0.34, 1.42, 0.56, 1), box-shadow 0.18s ease';
      } else {
        thumbEl.style.transition = 'none';
      }
      thumbEl.style.width = `${width}px`;
      thumbEl.style.transform = `translate3d(${left}px, 0, 0) scale(${sx}, ${sy})`;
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
        if (!isDown) {
          rafId = null;
          return;
        }
        curLeft += (tgtLeft - curLeft) * 0.28;
        curWidth += (tgtWidth - curWidth) * 0.28;
        curSx += (tgtSx - curSx) * 0.2;
        curSy += (tgtSy - curSy) * 0.2;
        smoothVel *= 0.82;

        thumbEl.style.width = `${curWidth}px`;
        thumbEl.style.transform = `translate3d(${curLeft}px, 0, 0) scale(${curSx}, ${curSy})`;
        rafId = requestAnimationFrame(tick);
      }
      rafId = requestAnimationFrame(tick);
    }

    function findNearest(centerX, metrics) {
      let best = 0;
      let bestDist = Infinity;
      metrics.forEach((m, i) => {
        const d = Math.abs(m.center - centerX);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      });
      return best;
    }

    function syncToActive(animate = true) {
      markButtons();
      const buttons = getButtons();
      if (!buttons.length) {
        thumbEl.style.opacity = '0';
        return;
      }
      if (trackEl.offsetWidth === 0) return;

      thumbEl.style.opacity = '1';
      let idx = buttons.findIndex((b) => b.classList.contains('active'));
      if (idx === -1) idx = 0;
      activeIndex = idx;

      const metrics = measure();
      const m = metrics[idx];
      if (!m) return;
      if (
        animate &&
        Math.abs(m.left - tgtLeft) < 0.5 &&
        Math.abs(m.width - tgtWidth) < 0.5 &&
        Math.abs(tgtSx - 1) < 0.01 &&
        Math.abs(tgtSy - 1) < 0.01
      ) {
        return;
      }
      applyThumb(m.left, m.width, 1, 1, animate);
    }

    trackEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const metrics = measure();
      if (!metrics.length) return;

      const rect = trackEl.getBoundingClientRect();
      const localX = e.clientX - rect.left + trackEl.scrollLeft;

      isDown = true;
      dragging = false;
      pointerId = e.pointerId;
      startX = localX;
      lastX = localX;
      lastTime = performance.now();
      smoothVel = 0;

      const activeM = metrics[activeIndex] || metrics[0];
      const onThumb =
        localX >= activeM.left - 4 && localX <= activeM.left + activeM.width + 4;
      thumbStartLeft = onThumb
        ? activeM.left
        : Math.max(
            metrics[0].left,
            Math.min(
              localX - activeM.width / 2,
              metrics[metrics.length - 1].left +
                metrics[metrics.length - 1].width -
                activeM.width
            )
          );

      trackEl.setPointerCapture(pointerId);
      trackEl.classList.add('dragging');

      tgtLeft = curLeft = activeM.left;
      tgtWidth = curWidth = activeM.width;
      tgtSx = 1.05;
      tgtSy = 1.06;
      startRaf();
    });

    trackEl.addEventListener('pointermove', (e) => {
      if (!isDown || e.pointerId !== pointerId) return;
      const metrics = measure();
      if (!metrics.length) return;

      const rect = trackEl.getBoundingClientRect();
      const localX = e.clientX - rect.left + trackEl.scrollLeft;
      const dx = localX - startX;

      if (Math.abs(dx) > 4) dragging = true;

      const now = performance.now();
      const dt = Math.max(12, now - lastTime);
      const instVel = Math.max(-1.6, Math.min(1.6, (localX - lastX) / dt));
      smoothVel = smoothVel * 0.72 + instVel * 0.28;
      lastX = localX;
      lastTime = now;

      const minLeft = metrics[0].left;
      const lastM = metrics[metrics.length - 1];
      const hoverIdx = findNearest(localX, metrics);
      const hoverM = metrics[hoverIdx];
      const targetWidth = hoverM.width;
      const rawLeft = dragging ? thumbStartLeft + dx : hoverM.left;
      const clampedMax = lastM.left + lastM.width - targetWidth;
      const outOfBounds = rawLeft < minLeft || rawLeft > clampedMax;

      const limit = getOvershootLimit();
      const dampedLeft = rubberBand(rawLeft, minLeft, clampedMax, limit);

      metrics.forEach((m, i) => m.el.classList.toggle('hovered', i === hoverIdx));

      let stretch = 0;
      if (outOfBounds) {
        const overPx = rawLeft < minLeft ? minLeft - rawLeft : rawLeft - clampedMax;
        stretch = Math.min(0.055, Math.tanh(overPx / 70) * 0.055);
      } else {
        stretch = Math.min(0.11, Math.abs(smoothVel) * 0.09);
      }

      tgtLeft = dampedLeft;
      tgtWidth = targetWidth;
      tgtSx = 1.05 + stretch;
      tgtSy = 1.06 - stretch * 0.4;
    });

    function finishPointer(e) {
      if (!isDown || (e && e.pointerId !== pointerId)) return;
      const metrics = measure();
      const rect = trackEl.getBoundingClientRect();
      const localX = e ? e.clientX - rect.left + trackEl.scrollLeft : lastX;

      let targetIdx = 0;
      if (metrics.length) {
        if (dragging) {
          const projectedCenter = curLeft + curWidth / 2 + smoothVel * 50;
          targetIdx = findNearest(projectedCenter, metrics);
        } else {
          targetIdx = findNearest(localX, metrics);
        }
      }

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

      const targetBtn = metrics[targetIdx]?.el;
      if (targetBtn) {
        // 先让滑块吸过去，再触发原按钮点击路由切换
        activeIndex = targetIdx;
        applyThumb(metrics[targetIdx].left, metrics[targetIdx].width, 1, 1, true);
        if (!targetBtn.classList.contains('active')) {
          targetBtn.click();
        }
      }
    }

    trackEl.addEventListener('pointerup', finishPointer);
    trackEl.addEventListener('pointercancel', finishPointer);

    // 监听 js/views.js 动态重渲染导航或切换 .active 类
    const observer = new MutationObserver(() => {
      if (!isDown) {
        if (!trackEl.contains(thumbEl)) {
          trackEl.prepend(thumbEl);
        }
        requestAnimationFrame(() => syncToActive(true));
      }
    });
    observer.observe(trackEl, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class']
    });

    window.addEventListener('resize', () => {
      if (!isDown) syncToActive(false);
    });

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => syncToActive(false));
    }
    requestAnimationFrame(() => syncToActive(false));
  }

  function initAll() {
    attachDraggableNav(
      document.getElementById('desktop-nav'),
      '.nav-btn',
      'nav-thumb',
      false
    );
    attachDraggableNav(
      document.getElementById('mobile-dock'),
      '.dock-btn',
      'dock-thumb',
      true
    );
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
})();