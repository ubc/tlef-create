// Image Juxtaposition 1.5 renders labels as HTML but concatenates the saved
// HTML-escaped labels into the separator's accessible name as plain text.
// Match the rendered label and alt text without changing authored parameters,
// slider position, its native keyboard handlers, or xAPI behavior.
export function installImageJuxtapositionAccessibilitySupport() {
  var Constructor = window.H5P && window.H5P.ImageJuxtaposition;
  if (!Constructor || !Constructor.prototype || typeof Constructor.prototype.registerDomElements !== 'function'
    || window.__createImageJuxtapositionAccessibilityInstalled || !window.MutationObserver) return;
  window.__createImageJuxtapositionAccessibilityInstalled = true;
  var nativeRegister = Constructor.prototype.registerDomElements;
  Constructor.prototype.registerDomElements = function() {
    var result = nativeRegister.apply(this, arguments);
    var slider = this.slider;
    var handle = slider && slider.handle;
    var controller = handle && handle.controller;
    if (!controller || !handle.params) return result;
    if (this.createAccessibleLabelObserver) this.createAccessibleLabelObserver.disconnect();
    var prefixes = [
      { image: slider.firstImage, native: handle.params.ariaValueTextBefore },
      { image: slider.secondImage, native: handle.params.ariaValueTextAfter }
    ].map(function(item) {
      var element = item.image && item.image.getDOM();
      var label = element && element.querySelector('.h5p-image-juxtaposition-label');
      var image = element && element.querySelector('img');
      var text = label ? label.textContent : '';
      var alt = image ? image.getAttribute('alt') || '' : '';
      return { native: item.native, rendered: text ? text + '. ' + alt : alt };
    });
    function alignAccessibleName() {
      var name = controller.getAttribute('aria-label');
      if (!name) return;
      for (var index = 0; index < prefixes.length; index += 1) {
        var prefix = prefixes[index];
        if (typeof prefix.native !== 'string' || prefix.native === prefix.rendered) continue;
        var boundary = prefix.native + '. ';
        if (name.indexOf(boundary) === 0) {
          controller.setAttribute('aria-label', prefix.rendered + name.slice(prefix.native.length));
          return;
        }
      }
    }
    this.createAccessibleLabelObserver = new window.MutationObserver(alignAccessibleName);
    this.createAccessibleLabelObserver.observe(controller, { attributes: true, attributeFilter: ['aria-label'] });
    alignAccessibleName();
    return result;
  };
}

export const imageJuxtapositionAccessibilitySupportScript = library => library === 'H5P.ImageJuxtaposition 1.5'
  ? `(${installImageJuxtapositionAccessibilitySupport.toString()})();` : '';
