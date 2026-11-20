/** Installed only by the server after full owned AR admission. Native Link
 * parameters and visible labels remain unchanged; privileges apply to its
 * exact validated URLs, not to arbitrary links in reading HTML. */
export function installArScavengerLinkSupport(approvedURLs) {
  const approved = new Set(approvedURLs);
  function nativeLink(anchor) {
    return anchor && anchor.matches('a[target="_blank"]') && anchor.closest('.h5p-link')
      && approved.has(anchor.href);
  }
  function protect(anchor) {
    if (!nativeLink(anchor)) return false;
    if (anchor.getAttribute('rel') !== 'noopener noreferrer') anchor.setAttribute('rel', 'noopener noreferrer');
    if (anchor.getAttribute('referrerpolicy') !== 'no-referrer') anchor.setAttribute('referrerpolicy', 'no-referrer');
    return true;
  }
  function scan() {
    document.querySelectorAll('.h5p-link a[target="_blank"]').forEach(protect);
  }
  // Lazy marker interactions attach after initial load. The observer runs
  // before the next user event; capture also covers an immediate native click.
  const observer = new MutationObserver(scan);
  observer.observe(document.documentElement, { subtree: true, childList: true,
    attributes: true, attributeFilter: ['href', 'target', 'rel', 'referrerpolicy'] });
  for (const type of ['pointerdown', 'contextmenu', 'click', 'auxclick']) {
    document.addEventListener(type, event => {
      const anchor = event.target?.closest?.('a');
      if (!anchor) return;
      const target = (anchor.getAttribute('target') || '').toLowerCase();
      if (!target || ['_self', '_parent', '_top'].includes(target)) return;
      if (!protect(anchor)) { event.preventDefault(); event.stopImmediatePropagation(); }
    }, true);
  }
  scan();
}
export function arScavengerLinkSupportScript(approvedURLs) {
  if (!Array.isArray(approvedURLs) || !approvedURLs.length) return '';
  const urls = JSON.stringify(approvedURLs).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return `(${installArScavengerLinkSupport.toString()})(${urls});`;
}
