// Observe the public factory without changing native classes or their scoring.
// Summary has a public resetTask contract but no learner Retry control.
export function installSummaryRetrySupport() {
  var runtime = window.H5P;
  if (!runtime || typeof runtime.newRunnable !== 'function' || window.__createSummaryRetryInstalled) return;
  window.__createSummaryRetryInstalled = true;
  var nativeFactory = runtime.newRunnable;
  runtime.newRunnable = function() {
    var instance = nativeFactory.apply(this, arguments);
    var runnable = arguments[0];
    if (!instance || !/^H5P\.Summary 1\.10$/.test(String(runnable && runnable.library))
      || typeof instance.resetTask !== 'function' || typeof instance.attach !== 'function') return instance;
    var nativeAttach = instance.attach;
    var nativeReset = instance.resetTask;
    var container;
    function addRetry() {
      if (!container || container.querySelector('.create-h5p-summary-retry')) return;
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'create-h5p-summary-retry';
      button.textContent = 'Retry summary';
      button.style.cssText = 'margin:12px 0;padding:8px 16px;border:1px solid #2563eb;border-radius:6px;background:white;color:#1e40af;cursor:pointer;';
      button.addEventListener('click', function() {
        instance.resetTask();
        var first = container.querySelector('[role="radiogroup"] [role="radio"]');
        if (first) first.focus();
      });
      container.appendChild(button);
    }
    instance.attach = function(target) {
      var result = nativeAttach.apply(this, arguments);
      container = target && (target[0] || target);
      addRetry();
      return result;
    };
    instance.resetTask = function() {
      var result = nativeReset.apply(this, arguments);
      addRetry();
      if (typeof instance.trigger === 'function') instance.trigger('resize');
      return result;
    };
    // newRunnable can attach before returning (Standalone) or callers can
    // attach later (Column/Interactive Book). Cover both public lifecycles.
    var target = arguments[2];
    if (target) { container = target[0] || target; addRetry(); }
    return instance;
  };
}
export const summaryRetrySupportScript = () => `(${installSummaryRetrySupport.toString()})();`;
