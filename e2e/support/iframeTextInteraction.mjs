// Pure QA helpers. Importing performs no I/O or browser allocation.
const requireValue = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };
const finite = value => typeof value === 'number' && Number.isFinite(value);

// Playwright's exact label engine includes a textarea's initial text in an
// implicit label. Verify its own human label separately from its live value.
export function readingEditorIdentity(node) {
  const view = node.ownerDocument.defaultView;
  return { tag: node.tagName, maximum: node.maxLength, readOnly: node.readOnly, disabled: node.disabled,
    labels: [...(node.labels || [])].map(label => [...label.childNodes]
      .filter(child => child.nodeType === view.Node.TEXT_NODE).map(child => child.textContent || '').join('').trim()) };
}

export function iframeInputGeometry(node) {
  const view = node.ownerDocument.defaultView, style = view.getComputedStyle(node), rect = node.getBoundingClientRect();
  const transforms = [];
  for (let current = node, depth = 0; current; current = current.parentElement, depth++) {
    const css = view.getComputedStyle(current), value = { depth, transform: css.transform || 'none',
      scale: css.scale || 'none', rotate: css.rotate || 'none', zoom: css.zoom || '1', perspective: css.perspective || 'none' };
    if (value.transform !== 'none' || value.scale !== 'none' || value.rotate !== 'none'
      || !['1', 'normal'].includes(value.zoom) || value.perspective !== 'none') transforms.push(value);
  }
  return { connected: node.isConnected, width: rect.width, height: rect.height,
    visible: style.display !== 'none' && style.visibility === 'visible' && Number(style.opacity) > 0,
    borderLeft: parseFloat(style.borderLeftWidth) || 0, borderTop: parseFloat(style.borderTopWidth) || 0,
    borderRight: parseFloat(style.borderRightWidth) || 0, borderBottom: parseFloat(style.borderBottomWidth) || 0, transforms };
}

function translationOnly(value) {
  if (value === 'none') return true;
  const match = typeof value === 'string' && value.match(/^matrix(3d)?\(([^)]+)\)$/u);
  if (!match) return false;
  const values = match[2].split(',').map(Number);
  if (!values.every(finite)) return false;
  if (!match[1]) return values.length === 6 && values[0] === 1 && values[1] === 0 && values[2] === 0 && values[3] === 1;
  return values.length === 16 && values.every((number, index) => [12, 13, 14].includes(index)
    || number === ([0, 5, 10, 15].includes(index) ? 1 : 0));
}
function supportedTransforms(geometry) {
  return Array.isArray(geometry.transforms) && geometry.transforms.every(value => translationOnly(value.transform)
    && (value.scale === 'none' || typeof value.scale === 'string' && value.scale.trim().split(/\s+/u).every(item => Number(item) === 1))
    && (value.rotate === 'none' || /^0(?:deg|rad|grad|turn)$/u.test(value.rotate))
    && ['1', 'normal'].includes(value.zoom) && value.perspective === 'none');
}

export function iframeTrustedPoint(box, viewport, geometry) {
  requireValue(box && viewport && geometry?.connected && geometry.visible
    && ['x', 'y', 'width', 'height'].every(key => finite(box[key]))
    && [viewport.width, viewport.height, geometry.width, geometry.height, geometry.borderLeft, geometry.borderTop].every(finite)
    && box.width > 0 && box.height > 0 && viewport.width > 0 && viewport.height > 0
    && geometry.width > 0 && geometry.height > 0 && geometry.borderLeft >= 0 && geometry.borderTop >= 0,
  'IFRAME_UI_FRAME_GEOMETRY');
  // A later DOM rectangle can differ while H5P auto-resizes. Only actual CSS
  // evidence, never a cross-time dimension difference, identifies a transform.
  requireValue(supportedTransforms(geometry), 'IFRAME_UI_FRAME_TRANSFORM');
  const left = Math.max(0, box.x + geometry.borderLeft), top = Math.max(0, box.y + geometry.borderTop);
  const right = Math.min(viewport.width, box.x + box.width), bottom = Math.min(viewport.height, box.y + box.height);
  requireValue(right - left > 4 && bottom - top > 4, 'IFRAME_UI_FRAME_OFFSCREEN');
  const x = (left + right) / 2, y = (top + bottom) / 2;
  return { x, y, position: { x: x - box.x - geometry.borderLeft, y: y - box.y - geometry.borderTop } };
}

export function iframePointHit(node, position) {
  const style = node.ownerDocument.defaultView.getComputedStyle(node), rect = node.getBoundingClientRect();
  const x = rect.left + (parseFloat(style.borderLeftWidth) || 0) + position.x;
  const y = rect.top + (parseFloat(style.borderTopWidth) || 0) + position.y;
  return node.isConnected && node.ownerDocument.elementFromPoint(x, y) === node;
}

export function sameIframeBox(left, right) {
  return !!left && !!right && ['x', 'y', 'width', 'height'].every(key => finite(left[key]) && finite(right[key])
    && Math.abs(left[key] - right[key]) <= 0.5);
}

const sameGeometry = (left, right) => !!left && !!right
  && ['connected', 'visible', 'width', 'height', 'borderLeft', 'borderTop', 'borderRight', 'borderBottom']
    .every(key => left[key] === right[key]) && JSON.stringify(left.transforms) === JSON.stringify(right.transforms);

/** Paired cross-process observations establish that asynchronous native
 * resize has settled. They neither alter layout nor widen coordinate bounds. */
export async function readStableIFrameMeasurement(target) {
  const rejectedPairs = [];
  for (let attempt = 1; attempt <= 20; attempt++) {
    const beforeBox = await target.boundingBox(), beforeGeometry = await target.evaluate(iframeInputGeometry);
    const box = await target.boundingBox(), geometry = await target.evaluate(iframeInputGeometry);
    if (sameIframeBox(beforeBox, box) && sameGeometry(beforeGeometry, geometry)) return { box, geometry, attempt, rejectedPairs };
    rejectedPairs.push({ beforeBox, beforeGeometry, box, geometry });
    if (attempt < 20) await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw Object.assign(new Error('IFRAME_UI_FRAME_GEOMETRY_UNSTABLE'), { code: 'IFRAME_UI_FRAME_GEOMETRY_UNSTABLE' });
}

/** Reveal from the enabled top document before asking an offscreen nested
 * document to wait for RAF-based actionability. This performs no activation. */
export async function revealIFrameTextPreview({ page, target }) {
  requireValue(target, 'IFRAME_UI_PREVIEW_FRAME_MISSING');
  await target.scrollIntoViewIfNeeded({ timeout: 5000 });
  const measurement = await readStableIFrameMeasurement(target), { box, geometry } = measurement;
  const point = iframeTrustedPoint(box, page.viewportSize(), geometry);
  requireValue(await target.evaluate(iframePointHit, point.position), 'IFRAME_UI_PREVIEW_FRAME_HIT_TARGET');
  return { box, point, measurement, topDocument: true, parentHitVerified: true, pointerActivation: false };
}

/** The target is the iframe element in its script-enabled native parent,
 * never a locator action inside the deliberately script-disabled TXT document. */
export async function focusIFrameText({ page, target }) {
  requireValue(target, 'IFRAME_UI_FRAME_MISSING');
  await target.scrollIntoViewIfNeeded({ timeout: 5000 });
  for (let attempt = 1; attempt <= 3; attempt++) {
    const measurement = await readStableIFrameMeasurement(target), { box, geometry } = measurement;
    const point = iframeTrustedPoint(box, page.viewportSize(), geometry);
    // Native Playwright checks target and ancestor hit regions in the parent.
    // Trial performs no pointer activation, and does not enter the TXT frame.
    await target.click({ trial: true, position: point.position, timeout: 5000 });
    const after = await target.boundingBox();
    if (!sameIframeBox(box, after)) continue;
    requireValue(await target.evaluate(iframePointHit, point.position), 'IFRAME_UI_FRAME_HIT_TARGET');
    await page.mouse.move(point.x, point.y);
    await page.mouse.click(point.x, point.y);
    return { attempt, box, point, measurement, input: 'page.mouse.click', parentHitVerified: true };
  }
  throw Object.assign(new Error('IFRAME_UI_FRAME_MOVED'), { code: 'IFRAME_UI_FRAME_MOVED' });
}

export function iframeWheelPoint(box, viewport, geometry, ancestorBox, ancestorGeometry) {
  iframeTrustedPoint(box, viewport, geometry);
  iframeTrustedPoint(ancestorBox, viewport, ancestorGeometry);
  requireValue([geometry.borderRight, geometry.borderBottom, ancestorGeometry.borderRight, ancestorGeometry.borderBottom]
    .every(value => finite(value) && value >= 0), 'IFRAME_UI_WHEEL_GEOMETRY');
  const left = Math.max(0, box.x + geometry.borderLeft, ancestorBox.x + ancestorGeometry.borderLeft);
  const top = Math.max(0, box.y + geometry.borderTop, ancestorBox.y + ancestorGeometry.borderTop);
  const right = Math.min(viewport.width, box.x + box.width - geometry.borderRight,
    ancestorBox.x + ancestorBox.width - ancestorGeometry.borderRight);
  const bottom = Math.min(viewport.height, box.y + box.height - geometry.borderBottom,
    ancestorBox.y + ancestorBox.height - ancestorGeometry.borderBottom);
  requireValue(right - left > 4 && bottom - top > 4, 'IFRAME_UI_WHEEL_CLIPPED');
  const x = (left + right) / 2, y = (top + bottom) / 2;
  return { x, y, position: { x: x - box.x - geometry.borderLeft, y: y - box.y - geometry.borderTop },
    ancestorPosition: { x: x - ancestorBox.x - ancestorGeometry.borderLeft, y: y - ancestorBox.y - ancestorGeometry.borderTop } };
}

/** Wheel routing needs a fresh hit-tested point, not another focus action.
 * Read-only Node polling lets actual layout settle without scrolling, trial
 * click auto-scroll, refocusing, in-document RAF, or a DOM scroll assignment. */
export async function prepareIFrameTextWheelPoint({ page, target, ancestor }) {
  requireValue(target && ancestor, 'IFRAME_UI_WHEEL_FRAME_MISSING');
  for (let attempt = 1; attempt <= 20; attempt++) {
    const before = await target.boundingBox(), parentBefore = await ancestor.boundingBox();
    await new Promise(resolve => setTimeout(resolve, 50));
    const box = await target.boundingBox(), ancestorBox = await ancestor.boundingBox();
    if (!sameIframeBox(before, box) || !sameIframeBox(parentBefore, ancestorBox)) continue;
    const geometry = await target.evaluate(iframeInputGeometry), ancestorGeometry = await ancestor.evaluate(iframeInputGeometry);
    const point = iframeWheelPoint(box, page.viewportSize(), geometry, ancestorBox, ancestorGeometry);
    requireValue(await ancestor.evaluate(iframePointHit, point.ancestorPosition)
      && await target.evaluate(iframePointHit, point.position), 'IFRAME_UI_WHEEL_HIT_TARGET');
    if (!sameIframeBox(box, await target.boundingBox()) || !sameIframeBox(ancestorBox, await ancestor.boundingBox())) continue;
    return { attempt, box, ancestorBox, point, readOnly: true, ancestorHitVerified: true, childHitVerified: true };
  }
  throw Object.assign(new Error('IFRAME_UI_WHEEL_FRAME_MOVED'), { code: 'IFRAME_UI_WHEEL_FRAME_MOVED' });
}

export function nativeReadingScrollMetrics() {
  const element = document.scrollingElement;
  return { element: element?.tagName, top: element?.scrollTop, height: element?.scrollHeight, client: element?.clientHeight,
    windowY: window.scrollY, windowInnerHeight: window.innerHeight,
    htmlHeight: document.documentElement.scrollHeight, bodyHeight: document.body.scrollHeight };
}

export function nativeReadingEnd(metrics) {
  return !!metrics && [metrics.top, metrics.height, metrics.client].every(finite)
    && metrics.top >= 0 && metrics.client > 0 && metrics.height > 0
    && metrics.top + metrics.client >= metrics.height - 3;
}
