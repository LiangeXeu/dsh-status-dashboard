const View = window.DshView;
const orb = document.getElementById('orb');
const tooltip = document.getElementById('tooltip');
const tooltipStatus = document.getElementById('tooltip-status');
const tooltipUptime = document.getElementById('tooltip-uptime');
const tooltipHeat = document.getElementById('tooltip-heat');
const tooltipCounts = document.getElementById('tooltip-counts');
const statusDot = document.getElementById('status-dot');
let hideTimer = 0;
let tooltipOpen = false;
let loading = false;
let opening = false;
let lastLoadedAt = 0;
let summary = null;
let heat = null;
let summaryError = '';
let heatError = '';
let pressPoint = null;
let dragging = false;
let dragFrame = 0;
let dragDelta = { x: 0, y: 0 };

function flushDrag() {
  dragFrame = 0;
  if (!dragging || (!dragDelta.x && !dragDelta.y)) return;
  window.companion.moveDrag(dragDelta.x, dragDelta.y);
  dragDelta = { x: 0, y: 0 };
}

function rectOf(element) {
  const rect = element.getBoundingClientRect();
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

function publishHitRegions() {
  const regions = [rectOf(orb)];
  if (tooltipOpen) regions.push(rectOf(tooltip));
  window.companion.setHitRegions(regions);
}

function render() {
  if (!summary && !summaryError) {
    orb.dataset.state = 'idle';
    statusDot.dataset.state = 'idle';
    tooltipStatus.dataset.tone = 'idle';
    tooltipStatus.textContent = '连接中';
    tooltipCounts.textContent = '正在读取状态';
    return;
  }
  if (!summary) {
    orb.dataset.state = 'bad';
    statusDot.dataset.state = 'bad';
    tooltipStatus.dataset.tone = 'bad';
    tooltipStatus.textContent = '状态读取失败';
    tooltipCounts.textContent = summaryError || '点击打开仪表盘重试';
    tooltip.title = summaryError || '状态读取失败';
    return;
  }
  const model = View.summaryModel(summary, heat);
  orb.dataset.state = model.status.tone;
  statusDot.dataset.state = model.status.tone;
  tooltipStatus.dataset.tone = model.status.tone;
  tooltipStatus.textContent = model.status.label;
  tooltip.title = '';
  tooltipUptime.textContent = model.uptime == null ? '—' : model.uptime.toFixed(2) + '%';
  tooltipHeat.textContent = model.heat == null ? '—' : String(Math.round(model.heat));
  tooltipHeat.title = heatError ? '热度读取失败：' + heatError : (model.heatLabel || '热度指数');
  tooltipCounts.textContent = model.total ? model.online + ' / ' + model.total + ' 组件在线' : '组件状态未知';
}

async function loadData(force = false) {
  if (loading || (!force && Date.now() - lastLoadedAt < 30_000)) return;
  loading = true;
  const jobs = [
    window.companion.fetchData('/summary').then((result) => {
      if (result.ok) {
        summary = result.data;
        summaryError = '';
      } else {
        summaryError = (result.code ? '[' + result.code + '] ' : '') + String(result.error || '状态读取失败');
      }
      render();
    }),
    window.companion.fetchData('/heat').then((result) => {
      if (result.ok) {
        heat = result.data;
        heatError = '';
      } else {
        heatError = (result.code ? '[' + result.code + '] ' : '') + String(result.error || '热度读取失败');
      }
      render();
    }),
  ];
  await Promise.allSettled(jobs);
  lastLoadedAt = Date.now();
  loading = false;
  render();
}

function openTooltip() {
  clearTimeout(hideTimer);
  tooltipOpen = true;
  tooltip.dataset.open = 'true';
  publishHitRegions();
  loadData(false);
}

function closeTooltip() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    tooltipOpen = false;
    tooltip.dataset.open = 'false';
    publishHitRegions();
  }, 180);
}

orb.addEventListener('mouseenter', openTooltip);
orb.addEventListener('mouseleave', closeTooltip);
tooltip.addEventListener('mouseenter', openTooltip);
tooltip.addEventListener('mouseleave', closeTooltip);
orb.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || dragging) return;
  pressPoint = { x: event.screenX, y: event.screenY };
  dragDelta = { x: 0, y: 0 };
  dragging = true;
  orb.setPointerCapture(event.pointerId);
  window.companion.beginDrag();
});
orb.addEventListener('pointermove', (event) => {
  if (!dragging || !pressPoint) return;
  dragDelta = { x: event.screenX - pressPoint.x, y: event.screenY - pressPoint.y };
  if (!dragFrame) dragFrame = requestAnimationFrame(flushDrag);
});
orb.addEventListener('pointerup', (event) => {
  if (event.button !== 0) return;
  if (pressPoint) dragDelta = { x: event.screenX - pressPoint.x, y: event.screenY - pressPoint.y };
  flushDrag();
  dragging = false;
  window.companion.endDrag();
  if (orb.hasPointerCapture(event.pointerId)) orb.releasePointerCapture(event.pointerId);
});
orb.addEventListener('pointercancel', () => {
  if (dragFrame) cancelAnimationFrame(dragFrame);
  dragFrame = 0;
  dragging = false;
  window.companion.endDrag();
});
orb.addEventListener('lostpointercapture', () => {
  if (!dragging) return;
  if (dragFrame) cancelAnimationFrame(dragFrame);
  dragFrame = 0;
  dragging = false;
  window.companion.endDrag();
});
orb.addEventListener('click', (event) => {
  if (pressPoint && Math.hypot(event.screenX - pressPoint.x, event.screenY - pressPoint.y) > 8) return;
  if (opening) return;
  opening = true;
  orb.setAttribute('aria-busy', 'true');
  window.companion.openWindow('dashboard').catch((error) => {
    tooltipCounts.textContent = '打开失败 · ' + String(error.message || error);
  }).finally(() => {
    opening = false;
    orb.removeAttribute('aria-busy');
  });
});
orb.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  window.companion.showMenu(event.screenX, event.screenY);
});
window.addEventListener('resize', publishHitRegions);

publishHitRegions();
render();
loadData(true);
setInterval(() => loadData(false), 2 * 60_000);
