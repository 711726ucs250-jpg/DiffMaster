(function (global) {
  "use strict";

  const field = document.getElementById("expression-input");
  const inputFields = [field, document.getElementById("parametric-x-input"), document.getElementById("parametric-y-input")].filter(Boolean);
  const toggle = document.getElementById("keyboard-toggle");
  if (!field || !toggle || !global.mathVirtualKeyboard) return;

  function key(label, insert) {
    return { label: label, insert: insert };
  }

  const layouts = [
    "numeric",
    "symbols",
    "alphabetic",
    "greek",
    {
      label: "Calculus",
      tooltip: "Derivative notation and evaluation templates",
      rows: [
        [
          key("d/dx", "\\frac{d}{dx}"),
          key("d²/dx²", "\\frac{d^2}{dx^2}"),
          key("dⁿ/dxⁿ", "\\frac{d^n}{dx^n}"),
          key("∂/∂x", "\\frac{\\partial}{\\partial x}"),
          key("f′(x)", "f'(#0)"),
          key("f″(x)", "f''(#0)")
        ],
        [
          key("dy/dx", "\\frac{dy}{dx}"),
          key("dy/dt", "\\frac{dy}{dt}"),
          key("dx/dt", "\\frac{dx}{dt}"),
          key("differentiate at x = a", "\\left.\\frac{d}{dx}\\left(#0\\right)\\right|_{x=a}")
        ]
      ]
    },
    {
      label: "Rules",
      tooltip: "Insert-ready differentiation rule templates",
      rows: [
        [
          key("Chain", "\\frac{d}{dx}f(g(#0))=f'(g(#0))g'(#0)"),
          key("Product", "\\frac{d}{dx}(#0\\cdot #?)=#0'\\cdot #?+#0\\cdot #?'"),
          key("Quotient", "\\frac{d}{dx}\\left(\\frac{#0}{#?}\\right)=\\frac{#0'\\,#?-#0\\,#?'}{(#?)^2}")
        ],
        [
          key("Implicit", "F(x,y)=0,\\quad \\frac{d}{dx}F(x,y(x))=0"),
          key("Parametric", "\\frac{dy}{dx}=\\frac{dy/dt}{dx/dt}"),
          key("Logarithmic", "\\frac{y'}{y}=\\frac{d}{dx}\\ln|f(x)|")
        ]
      ]
    },
    {
      label: "Functions",
      tooltip: "Additional trigonometric, hyperbolic, inverse and composed functions",
      rows: [
        [
          key("sec", "\\sec(#0)"), key("csc", "\\csc(#0)"), key("cot", "\\cot(#0)"),
          key("sinh", "\\sinh(#0)"), key("cosh", "\\cosh(#0)"), key("tanh", "\\tanh(#0)"),
          key("coth", "\\coth(#0)"), key("sech", "\\operatorname{sech}(#0)"), key("csch", "\\operatorname{csch}(#0)")
        ],
        [
          key("sin⁻¹", "\\arcsin(#0)"), key("cos⁻¹", "\\arccos(#0)"), key("tan⁻¹", "\\arctan(#0)"),
          key("sec⁻¹", "\\operatorname{arcsec}(#0)"), key("csc⁻¹", "\\operatorname{arccsc}(#0)"),
          key("aˣ", "#0^{#?}"), key("logₐx", "\\log_{#?}(#0)"),
          key("ⁿ√x", "\\sqrt[#?]{#0}")
        ]
      ]
    },
    {
      label: "Symbols",
      tooltip: "Limit notation and named function templates",
      rows: [
        [
          key("±", "\\pm"),
          key("Δ", "\\Delta"),
          key("Σ", "\\Sigma"),
          key("x → a", "x\\to a"),
          key("f(x)", "f(#0)"),
          key("g(x)", "g(#0)"),
          key("h(x)", "h(#0)")
        ]
      ]
    }
  ];

  let panelObserver = null;
  let hostObserver = null;
  let visibilityObserver = null;
  let dragState = null;
  let activeField = field;

  function savedPosition() {
    try {
      const position = JSON.parse(localStorage.getItem("diffmaster-keyboard-position") || "null");
      if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) return position;
    } catch (error) {
      console.warn("Unable to read the saved keyboard position.", error);
    }
    return null;
  }

  function savePosition(x, y) {
    try {
      localStorage.setItem("diffmaster-keyboard-position", JSON.stringify({ x: x, y: y }));
    } catch (error) {
      console.warn("Unable to save the keyboard position.", error);
    }
  }

  function bounds(panel, x, y) {
    const rect = panel.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(global.innerWidth - rect.width, x)),
      y: Math.max(0, Math.min(global.innerHeight - rect.height, y))
    };
  }

  function positionPanel(panel, x, y, persist) {
    const point = bounds(panel, x, y);
    panel.style.setProperty("left", point.x + "px", "important");
    panel.style.setProperty("top", point.y + "px", "important");
    panel.style.setProperty("right", "auto", "important");
    panel.style.setProperty("bottom", "auto", "important");
    if (persist) savePosition(point.x, point.y);
  }

  function updateToggle(isOpen) {
    toggle.setAttribute("aria-expanded", String(isOpen));
    toggle.setAttribute("aria-label", isOpen ? "Close math keyboard" : "Open math keyboard");
    toggle.title = isOpen ? "Close math keyboard" : "Open math keyboard";
  }

  function setSize(panel, expanded, persistPosition) {
    panel.classList.toggle("diff-kbd-expanded", expanded);
    panel.classList.toggle("diff-kbd-compact", !expanded);
    const sizeButton = panel.querySelector("[data-kbd-action='size']");
    if (sizeButton) {
      sizeButton.textContent = expanded ? "Compact" : "Expand";
      sizeButton.setAttribute("aria-label", expanded ? "Use compact keyboard" : "Use expanded keyboard");
    }
    try {
      localStorage.setItem("diffmaster-keyboard-size", expanded ? "expanded" : "compact");
    } catch (error) {
      console.warn("Unable to save the keyboard size preference.", error);
    }
    const rect = panel.getBoundingClientRect();
    positionPanel(panel, rect.left, rect.top, Boolean(persistPosition));
  }

  function activateHeaderButton(button) {
    const panel = button.closest(".MLK__plate");
    if (!panel) return;
    const action = button.dataset.kbdAction;
    if (action === "close") {
      global.mathVirtualKeyboard.hide();
      updateToggle(false);
    }
    if (action === "minimize") {
      panel.classList.toggle("diff-kbd-minimized");
      button.textContent = panel.classList.contains("diff-kbd-minimized") ? "+" : "−";
      button.setAttribute("aria-label", panel.classList.contains("diff-kbd-minimized") ? "Restore keyboard" : "Minimize keyboard");
      const rect = panel.getBoundingClientRect();
      positionPanel(panel, rect.left, rect.top, true);
    }
    if (action === "size") setSize(panel, panel.classList.contains("diff-kbd-compact"), true);
  }

  function attachHeader(panel) {
    if (panel.querySelector(".diff-kbd-header")) return;
    const header = document.createElement("div");
    header.className = "diff-kbd-header";
    header.innerHTML =
      '<span class="diff-kbd-grip" aria-hidden="true">⠿</span>' +
      '<strong class="diff-kbd-title">DiffMaster keyboard</strong>' +
      '<button type="button" data-kbd-action="size"></button>' +
      '<button type="button" data-kbd-action="minimize" aria-label="Minimize keyboard" title="Minimize">−</button>' +
      '<button type="button" data-kbd-action="close" aria-label="Close keyboard" title="Close">×</button>';
    panel.insertBefore(header, panel.firstChild);
    header.addEventListener("pointerdown", function (event) {
      if (event.target.closest("button")) return;
      const rect = panel.getBoundingClientRect();
      dragState = { pointerId: event.pointerId, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top };
      header.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    header.addEventListener("pointermove", function (event) {
      if (!dragState || dragState.pointerId !== event.pointerId) return;
      positionPanel(panel, event.clientX - dragState.offsetX, event.clientY - dragState.offsetY, false);
    });
    function finishDrag(event) {
      if (!dragState || dragState.pointerId !== event.pointerId) return;
      const rect = panel.getBoundingClientRect();
      savePosition(rect.left, rect.top);
      dragState = null;
    }
    header.addEventListener("pointerup", finishDrag);
    header.addEventListener("pointercancel", finishDrag);

    let expanded = false;
    try {
      expanded = localStorage.getItem("diffmaster-keyboard-size") !== "compact";
    } catch (error) {
      console.warn("Unable to read the keyboard size preference.", error);
    }
    setSize(panel, expanded, false);
    const position = savedPosition();
    if (position) positionPanel(panel, position.x, position.y, false);
    else {
      const rect = panel.getBoundingClientRect();
      positionPanel(panel, (global.innerWidth - rect.width) / 2, global.innerHeight - rect.height - 16, false);
    }
    panelObserver = new MutationObserver(function () {
      if (!panel.querySelector(".diff-kbd-header")) attachHeader(panel);
    });
    panelObserver.observe(panel, { childList: true });
  }

  function syncPanel() {
    const host = document.querySelector(".ML__keyboard");
    if (!host) {
      updateToggle(false);
      return;
    }
    if (!visibilityObserver) {
      visibilityObserver = new MutationObserver(syncPanel);
      visibilityObserver.observe(host, { attributes: true, attributeFilter: ["class"] });
    }
    const isOpen = host.classList.contains("is-visible");
    updateToggle(isOpen);
    if (!isOpen) return;
    const panel = host.querySelector(".MLK__plate");
    if (!panel) return;
    const backdrop = panel.parentElement;
    backdrop.style.setProperty("position", "fixed", "important");
    backdrop.style.setProperty("inset", "0", "important");
    backdrop.style.setProperty("transform", "none", "important");
    backdrop.style.setProperty("pointer-events", "none", "important");
    panel.style.setProperty("position", "fixed", "important");
    panel.style.setProperty("transform", "none", "important");
    panel.style.setProperty("pointer-events", "auto", "important");
    panel.style.zIndex = "10001";
    panel.style.setProperty("max-height", "calc(100vh - 16px)", "important");
    panel.style.setProperty("overflow-y", "auto", "important");
    if (!panelObserver || !panel.querySelector(".diff-kbd-header")) attachHeader(panel);
    const rect = panel.getBoundingClientRect();
    positionPanel(panel, rect.left, rect.top, false);
  }

  function openKeyboard() {
    activeField.focus();
    global.mathVirtualKeyboard.layouts = layouts;
    global.mathVirtualKeyboard.show();
    updateToggle(true);
    requestAnimationFrame(function () {
      requestAnimationFrame(syncPanel);
    });
  }

  function initialize() {
    field.mathVirtualKeyboardPolicy = "manual";
    global.mathVirtualKeyboard.layouts = layouts;
    inputFields.forEach(function (mathField) {
      mathField.addEventListener("focusin", function () {
        activeField = mathField;
        global.mathVirtualKeyboard.layouts = layouts;
      });
    });
    document.addEventListener("pointerdown", function (event) {
      const button = event.target.closest(".diff-kbd-header [data-kbd-action]");
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      button.dataset.actionHandledOnPointer = "true";
      global.setTimeout(function () {
        delete button.dataset.actionHandledOnPointer;
      }, 1000);
      activateHeaderButton(button);
    }, true);
    document.addEventListener("click", function (event) {
      const button = event.target.closest(".diff-kbd-header [data-kbd-action]");
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      if (button.dataset.actionHandledOnPointer) {
        delete button.dataset.actionHandledOnPointer;
        return;
      }
      activateHeaderButton(button);
    }, true);
    toggle.addEventListener("click", function () {
      const host = document.querySelector(".ML__keyboard");
      if (host && host.classList.contains("is-visible")) {
        global.mathVirtualKeyboard.hide();
        updateToggle(false);
      }
      else openKeyboard();
    });
    global.addEventListener("resize", function () {
      const panel = document.querySelector(".MLK__plate");
      if (panel && document.querySelector(".ML__keyboard.is-visible")) {
        const rect = panel.getBoundingClientRect();
        positionPanel(panel, rect.left, rect.top, true);
      }
    });
    hostObserver = new MutationObserver(syncPanel);
    hostObserver.observe(document.body, { childList: true, subtree: true });
    if (typeof global.mathVirtualKeyboard.addEventListener === "function") {
      global.mathVirtualKeyboard.addEventListener("geometrychange", syncPanel);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize);
  else initialize();
}(window));
