export const isSpeechH5PLibrary = library => /^H5P\.SpeakTheWords(?:Set)?(?: \d+\.\d+)?$/.test(String(library || ''));
export const isSpeechQuestionType = type => ['speak-the-words', 'speak-the-words-set'].includes(type);

// The vendored recognizer only handles results. Recover browser failures without
// changing answers, emitting a score, or retaining the recognized transcript.
export function installSpeechRecognitionRecovery() {
  var recognizer = window.annyang;
  if (!recognizer || window.__createSpeechRecoveryInstalled) return;
  window.__createSpeechRecoveryInstalled = true;
  var receivedResult = false;
  var failed = false;
  var cancelled = false;
  var recovering = false;
  var timer;
  var nativeAbort = recognizer.abort.bind(recognizer);
  recognizer.abort = function() {
    if (!recovering) cancelled = true;
    return nativeAbort();
  };
  var messages = {
    'not-allowed': 'Microphone access was denied. Allow the microphone for this site, then press Push to speak again.',
    'service-not-allowed': 'Speech recognition is unavailable. Check your browser speech settings and connection, then try again.',
    network: 'Speech recognition could not connect. Check your connection, then press Push to speak again.',
    'audio-capture': 'No microphone was available. Check your microphone, then press Push to speak again.',
    'language-not-supported': 'The selected speech language is unavailable in this browser. Choose a supported speech language in the activity editor, then try again.',
    'no-speech': 'No speech was recognized. Check your microphone and selected language, then press Push to speak again.',
    timeout: 'Speech recognition did not return an answer. Check your connection and microphone, then try again.'
  };
  function notice(text, reason) {
    var element = document.getElementById('create-h5p-speech-status');
    if (!element && text) {
      element = document.createElement('p');
      element.id = 'create-h5p-speech-status';
      element.setAttribute('role', 'alert');
      element.setAttribute('aria-live', 'polite');
      element.style.cssText = 'padding:12px;color:#334155;background:#f1f5f9;border-radius:6px;';
      var container = document.getElementById('h5p-native-preview')
        || document.querySelector && document.querySelector('.h5p-content');
      (container || document.body).appendChild(element);
    }
    if (element) { element.textContent = text || ''; element.hidden = !text; element.dataset.speechError = reason || ''; }
  }
  function stop() {
    clearTimeout(timer);
    // Disable annyang's automatic restart before its native end callback returns.
    recognizer.abort();
    (window.H5P && H5P.instances || []).forEach(function(instance) {
      if (typeof instance.stop === 'function') instance.stop();
      (instance.questionInstances || []).forEach(function(child) {
        if (typeof child.stop === 'function') child.stop();
      });
    });
  }
  function recover(reason) {
    if (recovering) return;
    recovering = true;
    failed = true;
    if (reason === 'aborted') cancelled = true;
    stop();
    notice(reason === 'aborted' ? '' : messages[reason] || messages['no-speech'], reason);
    window.setTimeout(function() { recovering = false; }, 0);
  }
  recognizer.addCallback('start', function() {
    receivedResult = false;
    failed = false;
    cancelled = false;
    notice('');
    clearTimeout(timer);
    timer = window.setTimeout(function() { recover('timeout'); }, 30000);
  });
  recognizer.addCallback('result', function() { receivedResult = true; clearTimeout(timer); notice(''); });
  recognizer.addCallback('error', function(error) { recover(error && error.error); });
  recognizer.addCallback('end', function() {
    clearTimeout(timer);
    if (cancelled && !recovering) notice('');
    else if (!receivedResult && !recovering && !failed) recover('no-speech');
  });
  window.addEventListener('pagehide', function() {
    cancelled = true;
    if (!recovering) { recovering = true; stop(); }
  });
  window.addEventListener('pageshow', function() {
    // An abort's end event can arrive after restoration. Keep cancellation
    // until the next recognition start so that stale end cannot show an error.
    recovering = false; failed = false; receivedResult = false;
    notice('');
  });
  document.addEventListener('visibilitychange', function() {
    if (document.hidden) recover('aborted');
  });
}

export const speechRecognitionSupportScript = library => isSpeechH5PLibrary(library)
  ? `(${installSpeechRecognitionRecovery.toString()})();` : '';
