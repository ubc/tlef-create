// AR-only QA observations and pure geometry checks. No DOM or native state writes.
const finite = value => typeof value === 'number' && Number.isFinite(value);
const requireValue = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };
export const arVisibleText = text => text.replace(/\s+/gu, ' ').trim();
const rectValid = value => value && ['left', 'right', 'top', 'bottom', 'width', 'height'].every(key => finite(value[key]))
  && value.width > 0 && value.height > 0;
export function sameARReadingGeometry(left, right) {
  return !!left && !!right && left.markerId === right.markerId && left.cameraMode === right.cameraMode
    && left.narrow === right.narrow && JSON.stringify(left.classes) === JSON.stringify(right.classes)
    && ['panel', 'action', 'camera', 'body', 'clip'].every(key => ['left', 'right', 'top', 'bottom', 'width', 'height']
      .every(field => finite(left[key]?.[field]) && finite(right[key]?.[field]) && Math.abs(left[key][field] - right[key][field]) <= 0.75));
}
export function assertARReadingGeometry(value, expectedText) {
  requireValue(value?.owned && value.connected && value.visible && value.markerId === 0 && value.library === 'H5P.AdvancedText 1.1', 'AR_UI_READING_IDENTITY');
  requireValue(value.cameraMode === false, 'AR_UI_READING_MODE');
  requireValue(arVisibleText(value.text) === arVisibleText(expectedText), 'AR_UI_READING_TEXT');
  requireValue(['panel', 'action', 'body', 'clip'].every(key => rectValid(value[key])) && Array.isArray(value.lines) && value.lines.length > 0
    && value.lines.every(rectValid), 'AR_UI_READING_GEOMETRY');
  requireValue(value.clientWidth > 0 && value.scrollWidth <= value.clientWidth + 1, 'AR_UI_READING_HORIZONTAL_OVERFLOW');
  requireValue(value.lines.every(line => line.left >= value.clip.left - 1 && line.right <= value.clip.right + 1), 'AR_UI_READING_HORIZONTAL_CLIP');
  if (value.narrow) requireValue(value.camera.width <= 1 && value.action.width >= value.panel.width - 2, 'AR_UI_READING_NARROW_LAYOUT');
  requireValue(Array.isArray(value.tail) && value.tail.length > 0 && value.tail.every(rectValid), 'AR_UI_READING_TAIL_MISSING');
  return value.tail.every(line => line.left >= value.clip.left - 1 && line.right <= value.clip.right + 1
    && line.top >= value.clip.top - 1 && line.bottom <= value.clip.bottom + 1);
}

// Serialized into the actual AR frame. All coordinates include real ancestor
// frame/pane clipping in the top viewport; text is never inferred from params.
export function readARReadingGeometry() {
  const roots = window.H5P?.instances?.filter(value => value.libraryInfo?.machineName === 'H5P.ARScavenger') || [];
  if (roots.length !== 1) return { owned: false };
  const root = roots[0], content = root.content, raw = content.instanceDOMs[0], body = raw?.jquery ? raw.get(0) : raw;
  if (!body?.isConnected) return { owned: false };
  const action = body.closest('.h5p-ar-scavenger-content-action-container'), panel = action?.closest('.h5p-ar-scavenger-panel');
  const camera = panel?.querySelector('.h5p-ar-scavenger-content-camera-container');
  if (!action || !panel || !camera) return { owned: false };
  const rect = node => { const r = node.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
  const clips = [], localViewport = { left: 0, top: 0, right: innerWidth, bottom: innerHeight, x: true, y: true };
  clips.push(localViewport);
  const ancestors = (node, view, offsetX, offsetY) => {
    for (let current = node; current; current = current.parentElement) {
      const css = view.getComputedStyle(current), r = current.getBoundingClientRect();
      const x = /^(?:auto|scroll|hidden|clip)$/u.test(css.overflowX), y = /^(?:auto|scroll|hidden|clip)$/u.test(css.overflowY);
      if (x || y) clips.push({ left: r.left + current.clientLeft + offsetX, right: r.left + current.clientLeft + current.clientWidth + offsetX,
        top: r.top + current.clientTop + offsetY, bottom: r.top + current.clientTop + current.clientHeight + offsetY, x, y });
    }
  };
  ancestors(body, window, 0, 0);
  let view = window, offsetX = 0, offsetY = 0;
  while (view !== view.parent) {
    const element = view.frameElement, parent = view.parent, r = element.getBoundingClientRect();
    const dx = r.left + element.clientLeft, dy = r.top + element.clientTop;
    // Translate all previously collected child-space clips into this parent.
    for (const clip of clips) { clip.left += dx; clip.right += dx; clip.top += dy; clip.bottom += dy; }
    offsetX += dx; offsetY += dy;
    ancestors(element, parent, 0, 0);
    clips.push({ left: 0, top: 0, right: parent.innerWidth, bottom: parent.innerHeight, x: true, y: true });
    view = parent;
  }
  const moved = r => ({ width: r.width, height: r.height, left: r.left + offsetX, right: r.right + offsetX, top: r.top + offsetY, bottom: r.bottom + offsetY });
  const clip = { left: Math.max(...clips.filter(v => v.x).map(v => v.left)), right: Math.min(...clips.filter(v => v.x).map(v => v.right)),
    top: Math.max(...clips.filter(v => v.y).map(v => v.top)), bottom: Math.min(...clips.filter(v => v.y).map(v => v.bottom)) };
  clip.width = clip.right - clip.left; clip.height = clip.bottom - clip.top;
  const lines = [], walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT), nodes = []; let node;
  while ((node = walker.nextNode())) if (node.textContent.trim()) { nodes.push(node); const range = document.createRange(); range.selectNodeContents(node);
    for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) lines.push(moved(r)); }
  const last = nodes.at(-1), tail = [];
  if (last) { const range = document.createRange(); range.selectNodeContents(last); for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) tail.push(moved(r)); }
  const css = getComputedStyle(body), bodyRect = moved(rect(body)), actionRect = moved(rect(action));
  const point = { x: (Math.max(bodyRect.left, clip.left) + Math.min(bodyRect.right, clip.right)) / 2,
    y: (Math.max(bodyRect.top, clip.top) + Math.min(bodyRect.bottom, clip.bottom)) / 2 };
  const hit = view.document.elementFromPoint(point.x, point.y);
  // The hit in the top document must be this frame's real ancestor element.
  let topElement = body, currentView = window;
  while (currentView !== currentView.parent) { topElement = currentView.frameElement; currentView = currentView.parent; }
  const localHit = document.elementFromPoint(point.x - offsetX, point.y - offsetY);
  return { owned: body.classList.contains('h5p-advanced-text') && panel.contains(body), connected: body.isConnected,
    markerId: content.currentInstanceId, library: content.instances[0]?.libraryInfo?.versionedName, cameraMode: content.isCameraMode,
    narrow: content.isNarrowScreen, text: body.innerText, rawHTML: content.params.markers[0].interaction.interaction.params.text,
    visible: css.display !== 'none' && css.visibility === 'visible' && Number(css.opacity) > 0,
    classes: [action.className, camera.className], panel: moved(rect(panel)), action: actionRect, camera: moved(rect(camera)), body: bodyRect,
    clip, lines, tail, tailText: last?.textContent, clientWidth: body.clientWidth, scrollWidth: body.scrollWidth,
    capturedAt: performance.now(), wheelPoint: { ...point, hit: !!hit && (hit === topElement || topElement.contains(hit))
      && !!localHit && (localHit === body || body.contains(localHit)) } };
}

export function arCameraNavigationDecision(value, target, clicks) {
  requireValue(Number.isInteger(target) && target >= 0 && Number.isInteger(clicks) && clicks >= 0, 'AR_UI_CAMERA_NAVIGATION');
  requireValue(typeof value?.cameraMode === 'boolean' && (value.markerId === undefined || Number.isInteger(value.markerId)), 'AR_UI_CAMERA_STATE');
  if (value.markerId === target) return 'target';
  if (!value.cameraMode) { requireValue(clicks < 4, 'AR_UI_CAMERA_SWITCH_LIMIT'); return 'switch'; }
  return 'wait';
}
