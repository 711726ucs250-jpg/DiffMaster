(function (global) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const DEAD_RADIUS = 30;
  const INNER_RADIUS = 110;
  const OUTER_RADIUS = 170;
  const WHEEL_VIEWBOX = 360;
  const PAGE_STORAGE_KEY = "diffmaster-radial-wheel-enabled";

  function makeItem(name, display, insert) {
    return { name: name, display: display, insert: insert };
  }

  const pages = [
    {
      name: "Quick insert",
      items: [
        makeItem("Sine", "\\sin x", "\\sin(#0)"),
        makeItem("Cosine", "\\cos x", "\\cos(#0)"),
        makeItem("Tangent", "\\tan x", "\\tan(#0)"),
        makeItem("Natural logarithm", "\\ln x", "\\ln(#0)"),
        makeItem("Exponential", "e^x", "e^{#0}"),
        makeItem("Square root", "\\sqrt{x}", "\\sqrt{#0}"),
        makeItem("Power", "x^n", "#0^{#?}"),
        makeItem("Fraction", "\\frac{a}{b}", "\\frac{#0}{#?}")
      ],
      outer: [
        makeItem("Cosine", "\\cos x", "\\cos(#0)"),
        makeItem("Tangent", "\\tan x", "\\tan(#0)"),
        makeItem("Cotangent", "\\cot x", "\\cot(#0)"),
        makeItem("Common logarithm", "\\log x", "\\log(#0)"),
        makeItem("Natural exponential", "e^x", "e^{#0}"),
        makeItem("Nth root", "\\sqrt[n]{x}", "\\sqrt[#?]{#0}"),
        makeItem("Absolute value", "|x|", "\\left|#0\\right|"),
        makeItem("Reciprocal", "\\frac{1}{x}", "\\frac{1}{#0}")
      ]
    },
    {
      name: "Calculus",
      items: [
        makeItem("Derivative with respect to x", "\\frac{d}{dx}", "\\frac{d}{dx}\\left(#0\\right)"),
        makeItem("Second derivative", "\\frac{d^2}{dx^2}", "\\frac{d^2}{dx^2}\\left(#0\\right)"),
        makeItem("Partial derivative", "\\frac{\\partial}{\\partial x}", "\\frac{\\partial}{\\partial x}\\left(#0\\right)"),
        makeItem("dy over dx", "\\frac{dy}{dx}", "\\frac{dy}{dx}"),
        makeItem("First derivative notation", "f'(x)", "f'(#0)"),
        makeItem("Limit", "\\lim_{x\\to a}", "\\lim_{x\\to a} #0"),
        makeItem("Integral", "\\int", "\\int_{#?}^{#?} #0\\,dx"),
        makeItem("Summation", "\\sum", "\\sum_{#?}^{#?} #0")
      ],
      outer: [
        makeItem("Derivative with respect to t", "\\frac{d}{dt}", "\\frac{d}{dt}\\left(#0\\right)"),
        makeItem("Third derivative", "\\frac{d^3}{dx^3}", "\\frac{d^3}{dx^3}\\left(#0\\right)"),
        makeItem("Partial with respect to y", "\\frac{\\partial}{\\partial y}", "\\frac{\\partial}{\\partial y}\\left(#0\\right)"),
        makeItem("dy over dt", "\\frac{dy}{dt}", "\\frac{dy}{dt}"),
        makeItem("dx over dt", "\\frac{dx}{dt}", "\\frac{dx}{dt}"),
        makeItem("Second derivative notation", "f''(x)", "f''(#0)"),
        makeItem("Limit as x approaches a", "\\lim_{x\\to a}", "\\lim_{x\\to a} #0"),
        makeItem("Definite sum", "\\sum_{i=1}^{n}", "\\sum_{i=1}^{n} #0")
      ]
    },
    {
      name: "Values",
      items: [
        makeItem("Pi", "\\pi", "\\pi"),
        makeItem("Euler's number", "e", "e"),
        makeItem("Infinity", "\\infty", "\\infty"),
        makeItem("Zero", "0", "0"),
        makeItem("One", "1", "1"),
        makeItem("Two", "2", "2"),
        makeItem("Ten", "10", "10"),
        makeItem("Plus or minus", "\\pm", "\\pm")
      ],
      outer: [
        makeItem("Negative pi", "-\\pi", "-\\pi"),
        makeItem("Pi over two", "\\frac{\\pi}{2}", "\\frac{\\pi}{2}"),
        makeItem("Square root of two", "\\sqrt{2}", "\\sqrt{2}"),
        makeItem("One half", "\\frac{1}{2}", "\\frac{1}{2}"),
        makeItem("Three", "3", "3"),
        makeItem("Four", "4", "4"),
        makeItem("One hundred", "100", "100"),
        makeItem("Negative one", "-1", "-1")
      ]
    },
    {
      name: "Functions",
      items: [
        makeItem("Secant", "\\sec x", "\\sec(#0)"),
        makeItem("Cosecant", "\\csc x", "\\csc(#0)"),
        makeItem("Cotangent", "\\cot x", "\\cot(#0)"),
        makeItem("Hyperbolic sine", "\\sinh x", "\\sinh(#0)"),
        makeItem("Hyperbolic cosine", "\\cosh x", "\\cosh(#0)"),
        makeItem("Hyperbolic tangent", "\\tanh x", "\\tanh(#0)"),
        makeItem("Inverse sine", "\\sin^{-1}x", "\\arcsin(#0)"),
        makeItem("Absolute value", "|x|", "\\left|#0\\right|")
      ],
      outer: [
        makeItem("Inverse secant", "\\sec^{-1}x", "\\operatorname{arcsec}(#0)"),
        makeItem("Inverse cosecant", "\\csc^{-1}x", "\\operatorname{arccsc}(#0)"),
        makeItem("Inverse cotangent", "\\cot^{-1}x", "\\operatorname{arccot}(#0)"),
        makeItem("Hyperbolic cosine", "\\cosh x", "\\cosh(#0)"),
        makeItem("Hyperbolic sine", "\\sinh x", "\\sinh(#0)"),
        makeItem("Hyperbolic secant", "\\operatorname{sech}x", "\\operatorname{sech}(#0)"),
        makeItem("Inverse cosine", "\\cos^{-1}x", "\\arccos(#0)"),
        makeItem("Sign", "\\operatorname{sgn}(x)", "\\operatorname{sgn}(#0)")
      ]
    }
  ];

  function sectorForAngle(angleDegrees) {
    // Keep sector 0 centered at the top and advance clockwise by 45 degrees.
    return Math.floor(((angleDegrees + 90 + 360 + 22.5) % 360) / 45);
  }

  function pathForSector(innerRadius, outerRadius, sector) {
    const centerAngle = -90 + sector * 45;
    const startAngle = (centerAngle - 22.5) * Math.PI / 180;
    const endAngle = (centerAngle + 22.5) * Math.PI / 180;
    const point = function (radius, angle) {
      return {
        x: 180 + radius * Math.cos(angle),
        y: 180 + radius * Math.sin(angle)
      };
    };
    const outerStart = point(outerRadius, startAngle);
    const outerEnd = point(outerRadius, endAngle);
    const innerEnd = point(innerRadius, endAngle);
    const innerStart = point(innerRadius, startAngle);
    return [
      "M", outerStart.x, outerStart.y,
      "A", outerRadius, outerRadius, 0, 0, 1, outerEnd.x, outerEnd.y,
      "L", innerEnd.x, innerEnd.y,
      "A", innerRadius, innerRadius, 0, 0, 0, innerStart.x, innerStart.y,
      "Z"
    ].join(" ");
  }

  function composedPathIncludes(event, element) {
    if (typeof event.composedPath === "function" && event.composedPath().includes(element)) return true;
    return element === event.target || element.contains(event.target);
  }

  function selectionInfo(mathField) {
    try {
      const ranges = mathField.selection && mathField.selection.ranges;
      if (!ranges || !ranges.length || ranges[0][0] === ranges[0][1]) return null;
      const range = ranges[0];
      return { range: range, latex: mathField.getValue(range, "latex") };
    } catch (error) {
      console.warn("Unable to read the selected MathLive expression.", error);
      return null;
    }
  }

  function initRadialMenu(mathfieldElement, containerElement, options) {
    const settings = options || {};
    if (!mathfieldElement || !containerElement) {
      throw new Error("The radial menu needs a MathLive field and a calculator container.");
    }
    const mathFields = (settings.mathFields || [mathfieldElement]).filter(Boolean);
    if (!mathFields.includes(mathfieldElement)) mathFields.unshift(mathfieldElement);
    const enableToggle = settings.enableToggle || document.getElementById("radial-wheel-enabled");
    const openButton = settings.openButton || document.getElementById("radial-wheel-open");
    const storageKey = settings.storageKey || PAGE_STORAGE_KEY;
    let enabled = settings.enabled !== undefined ? Boolean(settings.enabled) : true;
    try {
      const stored = global.localStorage.getItem(storageKey);
      if (settings.enabled === undefined && stored !== null) enabled = stored === "true";
    } catch (error) {
      console.warn("Unable to read the radial-wheel preference.", error);
    }

    const root = document.createElement("div");
    root.className = "radial-wheel";
    root.setAttribute("role", "menu");
    root.setAttribute("aria-label", "Quick insert wheel");
    root.setAttribute("aria-hidden", "true");
    root.tabIndex = -1;
    root.hidden = true;
    root.innerHTML =
      '<svg class="radial-wheel-svg" viewBox="0 0 360 360" aria-hidden="true"></svg>' +
      '<div class="radial-center-label" aria-live="polite">Drag to a symbol</div>' +
      '<div class="radial-page-dots" role="group" aria-label="Wheel pages"></div>';
    document.body.appendChild(root);

    const svg = root.querySelector("svg");
    const centerLabel = root.querySelector(".radial-center-label");
    const dots = root.querySelector(".radial-page-dots");
    let activeField = mathfieldElement;
    let open = false;
    let source = null;
    let pageIndex = 0;
    let activeRing = null;
    let activeSector = null;
    let activeItem = null;
    let lastPointer = null;
    let wheelCenter = { x: 0, y: 0 };
    let wheelSize = WHEEL_VIEWBOX;
    let touchStart = null;
    let touchTimer = null;

    function findField(event) {
      const path = typeof event.composedPath === "function" ? event.composedPath() : [event.target];
      return mathFields.find(function (field) {
        return path.includes(field) || field === event.target || field.contains(event.target);
      }) || null;
    }

    function drawRing(ringName, items, innerRadius, outerRadius, labelRadius) {
      for (let index = 0; index < 8; index += 1) {
        const path = document.createElementNS(SVG_NS, "path");
        path.setAttribute("d", pathForSector(innerRadius, outerRadius, index));
        path.setAttribute("class", "radial-sector");
        path.dataset.ring = ringName;
        path.dataset.sector = String(index);
        svg.appendChild(path);

        const item = items[index];
        const angle = (-90 + index * 45) * Math.PI / 180;
        const label = document.createElement("button");
        label.type = "button";
        label.className = "radial-label";
        label.dataset.ring = ringName;
        label.dataset.sector = String(index);
        label.setAttribute("role", "menuitem");
        label.setAttribute("aria-label", item.name);
        label.tabIndex = -1;
        const x = 180 + labelRadius * Math.cos(angle);
        const y = 180 + labelRadius * Math.sin(angle);
        label.style.left = (x / WHEEL_VIEWBOX * 100) + "%";
        label.style.top = (y / WHEEL_VIEWBOX * 100) + "%";
        label.style.fontSize = Math.max(10, 15 * wheelSize / WHEEL_VIEWBOX) + "px";
        label.style.width = Math.max(38, 58 * wheelSize / WHEEL_VIEWBOX) + "px";
        label.style.height = Math.max(26, 36 * wheelSize / WHEEL_VIEWBOX) + "px";
        const symbol = document.createElement("span");
        if (global.katex && typeof global.katex.render === "function") {
          global.katex.render(item.display, symbol, { throwOnError: false, strict: "ignore" });
        } else {
          symbol.textContent = item.name;
        }
        label.appendChild(symbol);
        root.insertBefore(label, dots);
      }
    }

    function drawPage() {
      svg.replaceChildren();
      root.querySelectorAll(".radial-label").forEach(function (label) { label.remove(); });
      const page = pages[pageIndex];
      drawRing("inner", page.items, DEAD_RADIUS, INNER_RADIUS, 72);
      drawRing("outer", page.outer, INNER_RADIUS, OUTER_RADIUS, 140);
      const center = document.createElementNS(SVG_NS, "circle");
      center.setAttribute("class", "radial-center");
      center.setAttribute("cx", "180");
      center.setAttribute("cy", "180");
      center.setAttribute("r", String(DEAD_RADIUS));
      svg.appendChild(center);
      dots.replaceChildren();
      pages.forEach(function (pageItem, index) {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.className = "radial-page-dot";
        dot.setAttribute("aria-label", "Page " + (index + 1) + ": " + pageItem.name);
        dot.setAttribute("aria-current", index === pageIndex ? "page" : "false");
        dot.tabIndex = -1;
        dot.addEventListener("click", function (event) {
          event.preventDefault();
          event.stopPropagation();
          setPage(index);
        });
        dots.appendChild(dot);
      });
      updateHighlight();
    }

    function setPage(nextPage) {
      pageIndex = (nextPage + pages.length) % pages.length;
      activeRing = null;
      activeSector = null;
      activeItem = null;
      drawPage();
      if (open && lastPointer && source !== "keyboard") {
        selectAt(lastPointer.x, lastPointer.y);
      }
    }

    function updateHighlight() {
      root.querySelectorAll(".radial-sector, .radial-label").forEach(function (element) {
        const isActive = element.dataset.ring === activeRing &&
          Number(element.dataset.sector) === activeSector;
        element.classList.toggle("is-active", isActive);
      });
      centerLabel.textContent = activeItem ? activeItem.name : pages[pageIndex].name;
      dots.querySelectorAll(".radial-page-dot").forEach(function (dot, index) {
        dot.setAttribute("aria-current", index === pageIndex ? "page" : "false");
      });
    }

    function setPosition(clientX, clientY) {
      const height = wheelSize + 28;
      const left = Math.max(0, Math.min(global.innerWidth - wheelSize, clientX - wheelSize / 2));
      const top = Math.max(0, Math.min(global.innerHeight - height, clientY - wheelSize / 2));
      root.style.left = left + "px";
      root.style.top = top + "px";
      wheelCenter = { x: left + wheelSize / 2, y: top + wheelSize / 2 };
    }

    function resizeAndPosition(clientX, clientY) {
      wheelSize = Math.max(180, Math.min(360, global.innerWidth - 16, global.innerHeight - 40));
      root.style.setProperty("--wheel-size", wheelSize + "px");
      root.style.width = wheelSize + "px";
      root.style.height = (wheelSize + 28) + "px";
      centerLabel.style.top = (wheelSize / 2) + "px";
      setPosition(clientX, clientY);
    }

    function openWheel(clientX, clientY, field, openSource) {
      if (!enabled) return false;
      if (open) closeWheel(false);
      activeField = field || activeField;
      source = openSource;
      pageIndex = 0;
      activeRing = null;
      activeSector = null;
      activeItem = null;
      lastPointer = { x: clientX, y: clientY };
      drawPage();
      resizeAndPosition(clientX, clientY);
      root.hidden = false;
      root.setAttribute("aria-hidden", "false");
      open = true;
      requestAnimationFrame(function () { root.classList.add("is-open"); });
      if (source === "keyboard") root.focus();
      return true;
    }

    function openKeyboardWheel(field) {
      if (!openWheel(
        Math.round(global.innerWidth / 2),
        Math.round(global.innerHeight / 2),
        field || activeField,
        "keyboard"
      )) return false;
      activeRing = "inner";
      activeSector = 0;
      activeItem = pages[pageIndex].items[0];
      updateHighlight();
      return true;
    }

    function closeWheel(animate) {
      global.clearTimeout(touchTimer);
      if (!open && root.hidden) return;
      open = false;
      source = null;
      root.classList.remove("is-open");
      root.setAttribute("aria-hidden", "true");
      if (animate === false) {
        root.hidden = true;
      } else {
        global.setTimeout(function () {
          if (!open) root.hidden = true;
        }, 130);
      }
    }

    function selectAt(clientX, clientY) {
      if (!open) return;
      lastPointer = { x: clientX, y: clientY };
      const dx = clientX - wheelCenter.x;
      const dy = clientY - wheelCenter.y;
      const distance = Math.hypot(dx, dy) * WHEEL_VIEWBOX / wheelSize;
      if (distance < DEAD_RADIUS || distance > OUTER_RADIUS) {
        activeRing = null;
        activeSector = null;
        activeItem = null;
        updateHighlight();
        return;
      }
      const angle = Math.atan2(dy, dx) * 180 / Math.PI;
      // sector = Math.floor(((angle + 90 + 360 + 22.5) % 360) / 45).
      const sector = sectorForAngle(angle);
      const page = pages[pageIndex];
      activeRing = distance < INNER_RADIUS ? "inner" : "outer";
      activeSector = sector;
      activeItem = activeRing === "inner" ? page.items[sector] : page.outer[sector];
      updateHighlight();
    }

    function insertionForSelection(item) {
      const selection = selectionInfo(activeField);
      if (!selection || !selection.latex) return item.insert;
      return item.insert.indexOf("#0") >= 0
        ? item.insert.replace("#0", selection.latex)
        : item.insert;
    }

    function insertActive() {
      if (!open || !activeItem) {
        closeWheel();
        return false;
      }
      const field = activeField;
      const insertion = insertionForSelection(activeItem);
      closeWheel();
      try {
        field.focus();
        field.insert(insertion);
        return true;
      } catch (error) {
        const message = "Quick insert failed: " + (error instanceof Error ? error.message : String(error));
        const errorNode = document.getElementById("error-message");
        if (errorNode) {
          errorNode.textContent = message;
          errorNode.hidden = false;
        } else {
          console.error(message, error);
        }
        return false;
      }
    }

    function changeSector(direction) {
      if (activeRing === null) {
        activeRing = "inner";
        activeSector = direction < 0 ? 7 : 0;
      } else {
        activeSector = (activeSector + direction + 8) % 8;
      }
      const page = pages[pageIndex];
      activeItem = activeRing === "inner" ? page.items[activeSector] : page.outer[activeSector];
      updateHighlight();
    }

    function changeRing() {
      if (activeRing === null) {
        activeRing = "inner";
        activeSector = 0;
      } else {
        activeRing = activeRing === "inner" ? "outer" : "inner";
      }
      const page = pages[pageIndex];
      activeItem = activeRing === "inner" ? page.items[activeSector] : page.outer[activeSector];
      updateHighlight();
    }

    function handleContextMenu(event) {
      if (!enabled ||
          (!composedPathIncludes(event, containerElement) && !composedPathIncludes(event, root))) return;
      event.preventDefault();
      event.stopPropagation();
    }

    containerElement.addEventListener("contextmenu", handleContextMenu);
    root.addEventListener("contextmenu", handleContextMenu);
    mathFields.forEach(function (field) {
      field.addEventListener("contextmenu", handleContextMenu);
      field.addEventListener("focusin", function () { activeField = field; });
    });

    document.addEventListener("mousedown", function (event) {
      if (event.button !== 2 || !enabled) return;
      const path = typeof event.composedPath === "function" ? event.composedPath() : [event.target];
      if (!path.includes(containerElement) && !containerElement.contains(event.target)) return;
      const fieldUnderPointer = findField(event);
      const field = fieldUnderPointer || activeField;
      const clickedControl = path.some(function (target) {
        return target instanceof global.HTMLInputElement ||
          target instanceof global.HTMLTextAreaElement ||
          target instanceof global.HTMLSelectElement ||
          target instanceof global.HTMLButtonElement;
      });
      if (!field || (!fieldUnderPointer && clickedControl)) return;
      event.preventDefault();
      activeField = field;
      openWheel(event.clientX, event.clientY, field, "mouse");
    }, true);

    document.addEventListener("mousemove", function (event) {
      if (!open || source !== "mouse") return;
      selectAt(event.clientX, event.clientY);
    }, true);

    document.addEventListener("mouseup", function (event) {
      if (!open || source !== "mouse" || event.button !== 2) return;
      selectAt(event.clientX, event.clientY);
      insertActive();
    }, true);

    document.addEventListener("touchstart", function (event) {
      if (!enabled || !event.touches.length) return;
      const field = findField(event);
      if (!field) return;
      activeField = field;
      const touch = event.touches[0];
      touchStart = { x: touch.clientX, y: touch.clientY, field: field, opened: false };
      global.clearTimeout(touchTimer);
      touchTimer = global.setTimeout(function () {
        const pending = touchStart;
        if (!pending) return;
        const didOpen = openWheel(pending.x, pending.y, pending.field, "touch");
        if (touchStart === pending) pending.opened = didOpen;
      }, 500);
    }, { capture: true, passive: true });

    document.addEventListener("touchmove", function (event) {
      if (!touchStart || !event.touches.length) return;
      const touch = event.touches[0];
      if (!touchStart.opened && Math.hypot(touch.clientX - touchStart.x, touch.clientY - touchStart.y) > 10) {
        global.clearTimeout(touchTimer);
        touchStart = null;
        return;
      }
      if (touchStart.opened) {
        if (event.cancelable) event.preventDefault();
        selectAt(touch.clientX, touch.clientY);
      }
    }, { capture: true, passive: false });

    document.addEventListener("touchend", function (event) {
      if (!touchStart) return;
      global.clearTimeout(touchTimer);
      const touch = event.changedTouches && event.changedTouches[0];
      if (touchStart.opened && touch) {
        selectAt(touch.clientX, touch.clientY);
        insertActive();
      } else if (touchStart.opened) {
        closeWheel();
      }
      touchStart = null;
    }, true);

    document.addEventListener("touchcancel", function () {
      if (!touchStart) return;
      global.clearTimeout(touchTimer);
      if (touchStart.opened) closeWheel();
      touchStart = null;
    }, true);

    document.addEventListener("keydown", function (event) {
      const insideApp = composedPathIncludes(event, containerElement);
      if (!open && enabled && insideApp && event.ctrlKey && event.code === "Space") {
        const targetField = findField(event);
        if (!targetField && !mathFields.includes(document.activeElement)) return;
        event.preventDefault();
        openKeyboardWheel(targetField || activeField);
        return;
      }
      if (!open) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeWheel();
      } else if (/^[1-4]$/.test(event.key)) {
        event.preventDefault();
        setPage(Number(event.key) - 1);
      } else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        event.preventDefault();
        if (event.key === "ArrowRight") changeSector(1);
        else changeRing();
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        event.preventDefault();
        if (event.key === "ArrowLeft") changeSector(-1);
        else changeRing();
      } else if (event.key === "Enter") {
        event.preventDefault();
        insertActive();
      }
    }, true);

    document.addEventListener("wheel", function (event) {
      if (!open || !event.deltaY) return;
      event.preventDefault();
      setPage(pageIndex + (event.deltaY > 0 ? 1 : -1));
    }, { capture: true, passive: false });

    global.addEventListener("blur", function () {
      if (open) closeWheel(false);
    });
    global.addEventListener("resize", function () {
      if (!open) return;
      resizeAndPosition(wheelCenter.x, wheelCenter.y);
    });

    if (enableToggle) {
      enableToggle.checked = enabled;
      enableToggle.addEventListener("change", function () {
        enabled = enableToggle.checked;
        if (openButton) openButton.disabled = !enabled;
        try {
          global.localStorage.setItem(storageKey, String(enabled));
        } catch (error) {
          console.warn("Unable to save the radial-wheel preference.", error);
        }
        if (!enabled) closeWheel(false);
      });
    }
    if (openButton) {
      openButton.disabled = !enabled;
      openButton.addEventListener("click", function () {
        openKeyboardWheel(activeField);
      });
    }

    return {
      open: function (x, y, field) {
        if (!openWheel(x, y, field || activeField, "keyboard")) return false;
        activeRing = "inner";
        activeSector = 0;
        activeItem = pages[pageIndex].items[0];
        updateHighlight();
        return true;
      },
      close: closeWheel,
      setEnabled: function (value) {
        enabled = Boolean(value);
        if (enableToggle) enableToggle.checked = enabled;
        if (openButton) openButton.disabled = !enabled;
        try {
          global.localStorage.setItem(storageKey, String(enabled));
        } catch (error) {
          console.warn("Unable to save the radial-wheel preference.", error);
        }
        if (!enabled) closeWheel(false);
      },
      pages: pages
    };
  }

  global.initRadialMenu = initRadialMenu;

  function initializeRadialMenu() {
    const field = document.getElementById("expression-input");
    const container = document.getElementById("view-differentiate");
    if (!field || !container) return;
    initRadialMenu(field, container, {
      mathFields: [
        field,
        document.getElementById("parametric-x-input"),
        document.getElementById("parametric-y-input")
      ],
      enableToggle: document.getElementById("radial-wheel-enabled")
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeRadialMenu);
  } else {
    initializeRadialMenu();
  }
}(window));
