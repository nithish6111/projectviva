/* ProjectViva voice answer (viva page). Uses the browser's Web Speech API only: no packages,
   and ProjectViva never uploads or stores audio. Speech goes into the answer box as text, so the
   student can edit it before submitting. Works in Chrome, Edge and Safari; Firefox has no support. */
(function () {
  'use strict';
  var box = document.getElementById('voice'), ta = document.getElementById('answer');
  if (!box || !ta) return;
  var btn = document.getElementById('mic'), label = btn.querySelector('.mic-label'), icon = btn.querySelector('use');
  var status = document.getElementById('voice-status'), msg = document.getElementById('voice-msg'), note = document.getElementById('voice-note');
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var rec = null, listening = false, base = '', finals = '';
  box.hidden = false;

  function say(text) { msg.textContent = text || ''; msg.hidden = !text; }

  /* One place for the visual state. Exposed as PV.voice.setState so the states can be previewed without a mic. */
  function setState(on) {
    listening = !!on;
    btn.classList.toggle('is-rec', listening);
    btn.setAttribute('aria-pressed', listening ? 'true' : 'false');
    label.textContent = listening ? 'Stop' : 'Speak your answer';
    icon.setAttribute('href', listening ? '#i-square' : '#i-mic');
    status.hidden = !listening;
    ta.classList.toggle('is-listening', listening);
  }
  (window.PV = window.PV || {}).voice = { setState: setState };

  /* Unsupported browser (e.g. Firefox): keep the button visible but disabled, with a tooltip. */
  if (!SR) {
    btn.disabled = true;
    btn.title = 'Voice input is not supported in this browser. Try Chrome, Edge or Safari, or type your answer.';
    say('Voice input is not available in this browser. You can type your answer instead.');
    return;
  }
  note.hidden = false;

  /* Write the box: what was there before + confirmed words + the interim guess. */
  function paint(interim) {
    var gap = base && !/\s$/.test(base) ? ' ' : '';
    ta.value = base + gap + finals + interim;
    ta.dispatchEvent(new Event('input', { bubbles: true }));   // keeps the character hint and meter in step
  }

  function start() {
    say('');
    rec = new SR();
    rec.lang = 'en-IN';            // English with an Indian accent; Tanglish is read as English words
    rec.interimResults = true;     // words stream into the box while speaking
    rec.continuous = true;
    base = ta.value; finals = '';
    rec.onresult = function (e) {
      var interim = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        var t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finals += t.trim() + ' '; else interim += t;
      }
      paint(interim);
    };
    rec.onerror = function (e) {
      var m = {
        'not-allowed': 'Microphone permission was blocked. Allow the microphone for this site in your browser, or type your answer.',
        'service-not-allowed': 'Microphone permission was blocked. Allow the microphone for this site in your browser, or type your answer.',
        'audio-capture': 'No microphone was found. Plug one in, or type your answer.',
        'no-speech': 'We did not hear anything. Tap the mic and try again.',
        'network': 'The browser speech service could not be reached. Check your internet, or type your answer.'
      }[e.error];
      if (e.error !== 'aborted') say(m || 'Voice input stopped (' + e.error + '). You can type your answer instead.');
    };
    rec.onend = function () { setState(false); paint(''); ta.focus(); };
    try { rec.start(); setState(true); } catch (err) { setState(false); say('Could not start the microphone. Try again.'); }
  }

  btn.addEventListener('click', function () {
    if (listening) { rec.stop(); } else { start(); }
  });
  /* Typing while listening ends the recording so the student's edits are not overwritten. */
  ta.addEventListener('keydown', function (e) { if (listening && e.key.length === 1 && !e.ctrlKey && !e.metaKey) rec.stop(); });
})();
