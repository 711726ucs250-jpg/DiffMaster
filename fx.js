/* DiffMaster UX effects: synthesized sounds (Web Audio, no audio files) and animation triggers. */
(function () {
  "use strict";
  var KEY = "diffmaster-sound", ctx = null, master = null, on = true;
  try { on = localStorage.getItem(KEY) !== "off"; } catch (_e) {}

  function audio() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.4; master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  function tone(freq, dur, type, vol, delay, endFreq) {
    if (!on) return;
    var c = audio(); if (!c) return;
    var t = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain();
    o.type = type || "sine"; o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  var sfx = {
    tick: function () { tone(880, 0.05, "triangle", 0.12); },
    press: function () { tone(520, 0.09, "sine", 0.2, 0, 380); },
    whoosh: function () { tone(300, 0.22, "sine", 0.14, 0, 900); },
    success: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.22, "sine", 0.17, i * 0.07); }); },
    good: function () { tone(660, 0.12, "sine", 0.2); tone(990, 0.2, "sine", 0.2, 0.09); },
    bad: function () { tone(200, 0.22, "sawtooth", 0.12, 0, 120); },
    match: function () { tone(740, 0.1, "triangle", 0.18); tone(1110, 0.16, "triangle", 0.16, 0.07); },
    error: function () { tone(180, 0.18, "square", 0.08); tone(150, 0.22, "square", 0.08, 0.14); }
  };
  window.DiffFx = sfx;

  function restart(el, cls) {
    if (!el) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
  }

  // Clicks
  document.addEventListener("click", function (e) {
    var t = e.target.closest("button, .nav-link, .history-item, .upload-button, summary");
    if (!t || t.disabled || t.id === "fx-sound-toggle") return;
    if (t.hasAttribute("data-view-link")) sfx.whoosh();
    else if (t.id === "differentiate-button") sfx.press();
    else if (t.classList.contains("answer-button") || t.classList.contains("match-card")) return;
    else sfx.tick();
  }, true);

  // Sliders: pitch follows the value
  var lastTick = 0;
  document.addEventListener("input", function (e) {
    var r = e.target;
    if (!r || r.type !== "range") return;
    var now = performance.now(); if (now - lastTick < 55) return; lastTick = now;
    var min = +r.min || 0, max = +r.max || 100, f = (r.value - min) / ((max - min) || 1);
    tone(380 + f * 520, 0.05, "triangle", 0.09);
  });

  // Result and error reveals
  function watchResult() {
    var out = document.getElementById("derivative-output"), err = document.getElementById("error-message");
    if (out) {
      var timer = null;
      new MutationObserver(function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          if (!out.textContent.trim()) return;
          sfx.success();
          restart(document.querySelector(".result-equation"), "fx-pop");
          restart(document.getElementById("verification-card"), "fx-slide");
        }, 60);
      }).observe(out, { childList: true });
    }
    if (err) new MutationObserver(function () { if (!err.hidden) sfx.error(); }).observe(err, { attributes: true, attributeFilter: ["hidden"] });
  }

  // Game feedback and radial wheel
  new MutationObserver(function (list) {
    list.forEach(function (m) {
      var t = m.target, now = t.classList, was = " " + (m.oldValue || "") + " ";
      function added(c) { return now.contains(c) && was.indexOf(" " + c + " ") < 0; }
      if (added("is-correct")) sfx.good();
      else if (added("is-matched")) sfx.match();
      else if (added("is-wrong")) sfx.bad();
      else if (added("is-selected")) sfx.tick();
      else if (added("is-active") && t.classList.contains("radial-sector")) sfx.tick();
    });
  }).observe(document.body, { attributes: true, attributeFilter: ["class"], attributeOldValue: true, subtree: true });

  // Sound toggle in the header
  var SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/>';
  var ICON_ON = SVG + '<path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
  var ICON_OFF = SVG + '<path d="m16 9 5 6m0-6-5 6"/></svg>';
  function addToggle() {
    var theme = document.getElementById("theme-toggle"); if (!theme) return;
    var b = document.createElement("button");
    b.id = "fx-sound-toggle"; b.type = "button"; b.className = "icon-button";
    function paint() {
      b.innerHTML = on ? ICON_ON : ICON_OFF;
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", on ? "Mute sound effects" : "Turn on sound effects");
      b.title = b.getAttribute("aria-label");
    }
    b.addEventListener("click", function () {
      on = !on; try { localStorage.setItem(KEY, on ? "on" : "off"); } catch (_e) {}
      paint(); if (on) sfx.tick();
    });
    paint(); theme.parentNode.insertBefore(b, theme);
  }

  function init() { addToggle(); watchResult(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
