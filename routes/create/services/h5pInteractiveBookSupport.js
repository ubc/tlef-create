// Embedded Books must keep chapter fragments inside their player. A same-origin
// iframe can listen to top.hashchange without having permission to navigate top.
export function installInteractiveBookNavigationSupport() {
  var runtime = window.H5P;
  if (!runtime || typeof runtime.newRunnable !== 'function' || window.__createInteractiveBookNavigationInstalled) return;
  window.__createInteractiveBookNavigationInstalled = true;
  var nativeFactory = runtime.newRunnable;
  runtime.newRunnable = function() {
    var instance = nativeFactory.apply(this, arguments);
    var runnable = arguments[0];
    if (instance && /^H5P\.InteractiveBook 1\.(?:11|13)$/.test(String(runnable && runnable.library))
      && instance.hashWindow !== window && typeof instance.addHashListener === 'function') {
      instance.addHashListener(window);
    }
    return instance;
  };
}

export const interactiveBookNavigationSupportScript = () => `(${installInteractiveBookNavigationSupport.toString()})();`;
