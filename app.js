(function () {
  "use strict";

  const $ = function (selector) { return document.querySelector(selector); };
  const $$ = function (selector) { return Array.from(document.querySelectorAll(selector)); };
  const field = $("#expression-input");
  let latest = null;
  let currentGraph = null;
  let currentScope = {};
  let activeScenario = null;

  function setMessage(message) {
    const node = $("#error-message");
    node.textContent = message || "";
    node.hidden = !message;
  }

  function renderLatex(node, source, displayMode) {
    if (!node) return;
    node.replaceChildren();
    if (!source) return;
    if (globalThis.katex) {
      globalThis.katex.render(source, node, { throwOnError: false, displayMode: Boolean(displayMode), strict: "ignore" });
    } else {
      node.textContent = source;
    }
  }

  function formatNumber(value) {
    if (!Number.isFinite(value)) return "undefined";
    if (Math.abs(value) < 1e-10) return "0";
    return Number(value.toPrecision(6)).toString();
  }

  function getFieldExpression(mathField) {
    if (!mathField) throw new Error("The math input field could not be found.");
    let value = "";
    if (typeof mathField.getValue === "function") {
      try {
        value = mathField.getValue("ascii-math");
      } catch (error) {
        console.warn("MathLive ASCII export failed; trying LaTeX export.", error);
      }
    }
    if (!value && typeof mathField.getValue === "function") value = mathField.getValue("latex");
    if (!value) value = mathField.value || mathField.textContent;
    return String(value || "").trim();
  }

  function getExpression() { return getFieldExpression(field); }

  function setExpression(value) {
    if (field && typeof field.setValue === "function") field.setValue(value);
    else if (field) field.value = value;
  }

  function collectVariables(node, names) {
    if (node.type === "variable") {
      if (node.name !== "yPrime") names.add(node.name);
      return;
    }
    if (node.type === "number") return;
    if (node.type === "call") {
      collectVariables(node.arg, names);
      if (node.base) collectVariables(node.base, names);
    } else if (node.type === "unary") collectVariables(node.arg, names);
    else {
      collectVariables(node.left, names);
      collectVariables(node.right, names);
    }
  }

  function sampleScope(ast, variableName) {
    const names = new Set();
    collectVariables(ast, names);
    const scope = {};
    names.forEach(function (name) {
      if (name !== variableName) scope[name] = 1.237;
    });
    return scope;
  }

  function renderSteps(steps) {
    const list = $("#steps-list");
    list.replaceChildren();
    steps.forEach(function (step) {
      const item = document.createElement("li");
      const rule = document.createElement("div");
      const formula = document.createElement("div");
      const substitution = document.createElement("div");
      const result = document.createElement("div");
      const hint = document.createElement("p");
      rule.className = "step-rule";
      rule.textContent = step.rule;
      formula.className = "step-formula";
      substitution.className = "step-substitution";
      result.className = "step-result";
      hint.className = "step-hint";
      formula.setAttribute("aria-label", "Rule formula");
      substitution.setAttribute("aria-label", "Rule substitution");
      result.setAttribute("aria-label", "Step result");
      renderLatex(formula, step.formula);
      renderLatex(substitution, step.substitution);
      renderLatex(result, step.result);
      hint.textContent = "Why this rule? " + step.hint;
      item.append(rule, formula, substitution, result, hint);
      list.appendChild(item);
    });
  }

  function hideOutput() {
    $("#result-placeholder").hidden = false;
    $("#result-content").hidden = true;
    $("#copy-latex-button").disabled = true;
  }

  function showOutput(result, isImplicit, isPartial, variableName, isParametric, dependentName) {
    $("#result-placeholder").hidden = true;
    $("#result-content").hidden = false;
    $("#copy-latex-button").disabled = false;
    const dependentVariable = dependentName || "y";
    const label = isParametric
      ? "\\frac{dy}{dx}="
      : (isImplicit
      ? "\\frac{d" + dependentVariable + "}{d" + variableName + "}="
      : (isPartial ? "\\frac{\\partial f}{\\partial " : "f^{(" + ($("#derivative-order").value) + ")}(") +
        variableName + (isPartial ? "}=" : ")="));
    const partialLabel = isPartial && result.notation ? result.notation + "=" : null;
    $("#result-heading").textContent = isParametric ? "Parametric derivative" : (isImplicit ? "Implicit derivative" : (isPartial ? "Partial derivative" : "Derivative"));
    const resultLabel = $(".result-equation .result-label");
    if (partialLabel) renderLatex(resultLabel, partialLabel);
    else resultLabel.textContent = isParametric ? "dy/dx =" : (isImplicit ? "d" + dependentVariable + "/d" + variableName + " =" : (isPartial ? "∂f/∂" + variableName + " =" : "f⁽" + $("#derivative-order").value + "⁾(" + variableName + ") ="));
    renderLatex($("#derivative-output"), result.finalLatex || "\\boxed{" + result.latex + "}");
    const expandedResult = $("#expanded-result");
    expandedResult.hidden = !result.expandedLatex || result.expandedLatex === result.latex;
    if (!expandedResult.hidden) renderLatex($("#expanded-output"), result.expandedLatex);
    renderSteps(result.steps);
    latest = { latex: result.latex, text: result.text, label: partialLabel || label, expression: getExpression(), ast: result.ast, implicit: isImplicit, partial: isPartial, parametric: Boolean(isParametric) };
  }

  function checkResult(originalAst, resultAst, variableName, order, partial, isImplicit, isParametric, partialResult) {
    const title = $("#verification-title");
    const output = $("#verification-output");
    const icon = $(".verification-icon");
    const card = $("#verification-card");
    function setVerificationState(state) {
      card.classList.toggle("is-warning", state === "warning");
      card.classList.toggle("is-verified", state === "verified");
    }
    if (partial && partialResult && partialResult.verification) {
      const verification = partialResult.verification;
      setVerificationState(verification.passed ? "verified" : "warning");
      title.textContent = verification.passed
        ? "Verified ✓ · 5 numerical checks passed"
        : "Numerical check inconclusive";
      output.textContent = verification.passed
        ? "The partial derivative matched centered finite differences at all 5 valid sample points. This is a numerical spot check, not a proof."
        : (verification.reason || "The numerical checks did not all agree.") + " No answer is marked verified.";
      icon.textContent = verification.passed ? "✓" : "!";
      return;
    }
    if (isImplicit) {
      setVerificationState("warning");
      title.textContent = "Numerical check not available";
      output.textContent = "For an implicit relation, a valid point on the curve is needed to compare dy/dx numerically.";
      icon.textContent = "i";
      return;
    }
    if (isParametric) {
      const verification = DiffEngine.verifyParametricNumerically(
        originalAst.x, originalAst.y, resultAst, variableName,
        { samples: 5, maxAttempts: 200, range: [-2, 2] }
      );
      setVerificationState(verification.passed ? "verified" : "warning");
      title.textContent = verification.passed
        ? "Verified ✓ · 5 numerical checks passed"
        : "Numerical check inconclusive";
      output.textContent = verification.passed
        ? "The symbolic dy/dx matched centered finite differences at all 5 valid parameter values. This is a numerical spot check, not a proof."
        : verification.reason + " No answer is marked verified.";
      icon.textContent = verification.passed ? "✓" : "!";
      return;
    }
    let sourceForCheck = originalAst;
    if (order > 1) sourceForCheck = DiffEngine.differentiate(originalAst, { variable: variableName, order: order - 1, partial: partial }).ast;
    const verification = DiffEngine.verifyNumerically(
      sourceForCheck, resultAst, variableName,
      { samples: 5, maxAttempts: 200, range: [-2, 2] }
    );
    setVerificationState(verification.passed ? "verified" : "warning");
    title.textContent = verification.passed
      ? "Verified ✓ · 5 numerical checks passed"
      : "Numerical check inconclusive";
    output.textContent = verification.passed
      ? "The symbolic derivative matched centered finite differences at all 5 valid sample points. This is a numerical spot check, not a proof."
      : verification.reason + " No answer is marked verified.";
    icon.textContent = verification.passed ? "✓" : "!";
  }

  function solve() {
    setMessage("");
    if (globalThis.DiffPhotoSolver && !globalThis.DiffPhotoSolver.isSolveAllowed()) {
      setMessage("Please review the photo reading and press “Looks right, solve” before solving.");
      return false;
    }
    try {
      if ($("#parametric-mode").checked) {
        const xSource = getFieldExpression($("#parametric-x-input"));
        const ySource = getFieldExpression($("#parametric-y-input"));
        const xExpression = DiffEngine.parse(xSource);
        const yExpression = DiffEngine.parse(ySource);
        const result = DiffEngine.differentiateParametric(xExpression, yExpression, "t");
        showOutput(result, false, false, "t", true);
        currentScope = sampleScope({ type: "binary", op: "*", left: xExpression, right: yExpression }, "t");
        checkResult({
          x: xExpression,
          y: yExpression
        }, result.ast, "t", 1, false, false, true);
        $("#steps-list").hidden = !$("#steps-toggle").checked;
        currentGraph = {
          parametric: true,
          xExpression: xExpression,
          yExpression: yExpression,
          derivative: result.ast,
          variable: "t"
        };
        if (Number($("#point-slider").value) === 0) $("#point-slider").value = "0.83";
        updateMainGraph();
        addHistory("x(t)=" + xSource + ", y(t)=" + ySource, result.latex, { x: xSource, y: ySource });
        return true;
      }

      const source = getExpression();
      const variableName = ($("#variable-input").value || "x").trim();
      if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(variableName)) throw new Error("Use a variable name starting with a letter, such as x or t.");
      const order = Number($("#derivative-order").value);
      const partial = $("#partial-mode").checked;
      const originalAst = DiffEngine.parse(source);
      currentScope = sampleScope(originalAst, variableName);
      const implicit = !partial && originalAst.type === "binary" && originalAst.op === "=";
      let result;
      let dependentName = "y";
      if (implicit) {
        const names = new Set();
        collectVariables(originalAst, names);
        const dependentNames = Array.from(names).filter(function (name) { return name !== variableName; });
        if (!names.has(variableName) || dependentNames.length !== 1) {
          throw new Error("Implicit differentiation needs the selected variable and exactly one other dependent variable, such as x and y.");
        }
        dependentName = dependentNames[0];
        result = DiffEngine.differentiateImplicit(originalAst, variableName, dependentName);
      } else if (partial) {
        const notationInput = $("#partial-notation-input").value.trim();
        result = DiffPartial.differentiate(originalAst, {
          variable: variableName,
          order: order,
          notation: $("#partial-notation-mode").value,
          notationInput: notationInput || undefined,
          scope: currentScope,
          samples: 5,
          maxAttempts: 200,
          range: [-2, 2]
        });
      } else {
        result = DiffEngine.differentiate(originalAst, { variable: variableName, order: order, partial: partial });
      }
      showOutput(result, implicit, partial, variableName, false, dependentName);
      checkResult(originalAst, result.ast, variableName, order, partial, implicit, false, partial ? result : null);
      $("#steps-list").hidden = !$("#steps-toggle").checked;
      currentGraph = { expression: originalAst, derivative: result.ast, variable: variableName, partial: partial, implicit: implicit };
      if (!implicit) {
        if (order > 1) currentGraph.derivative = DiffEngine.differentiate(originalAst, { variable: variableName, order: 1, partial: partial }).ast;
        updateMainGraph();
      } else {
        clearGraph("Implicit relation graphing requires choosing a specific dependent-variable branch.");
      }
      addHistory(source, result.latex);
      return true;
    } catch (error) {
      hideOutput();
      setMessage(error instanceof Error ? error.message : "The expression could not be differentiated.");
      clearGraph("Enter a supported function to plot it.");
      return false;
    }
  }

  globalThis.DiffMasterSolve = solve;

  function cssColor(name, fallback) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  }

  function graphLayout(title, xTitle, yTitle) {
    const text = cssColor("--muted", "#737991");
    const border = cssColor("--border", "#e6e8f0");
    const surface = cssColor("--surface", "#ffffff");
    return {
      title: { text: title, font: { size: 15, color: text }, x: 0.02, xanchor: "left" },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: surface,
      font: { family: "Atkinson Hyperlegible, sans-serif", color: text, size: 13 },
      margin: { l: 48, r: 18, t: 35, b: 42 },
      xaxis: { title: xTitle, gridcolor: border, zerolinecolor: border, automargin: true },
      yaxis: { title: yTitle, gridcolor: border, zerolinecolor: border, automargin: true },
      legend: { orientation: "h", y: 1.12, x: 0.02 },
      hovermode: "x unified"
    };
  }

  function evalAt(ast, variableName, x, scope) {
    const values = Object.assign({}, scope || {});
    values[variableName] = x;
    try {
      const value = DiffEngine.evaluate(ast, values);
      return Number.isFinite(value) ? value : null;
    } catch (_error) {
      return null;
    }
  }

  function bisectRoot(ast, variableName, left, right, scope) {
    let lo = left;
    let hi = right;
    let flo = evalAt(ast, variableName, lo, scope);
    let fhi = evalAt(ast, variableName, hi, scope);
    if (flo === null || fhi === null || flo * fhi > 0) return null;
    for (let i = 0; i < 45; i += 1) {
      const mid = (lo + hi) / 2;
      const fmid = evalAt(ast, variableName, mid, scope);
      if (fmid === null) return null;
      if (Math.abs(fmid) < 1e-9) return mid;
      if (flo * fmid <= 0) {
        hi = mid;
        fhi = fmid;
      } else {
        lo = mid;
        flo = fmid;
      }
    }
    return (lo + hi) / 2;
  }

  function findCriticalPoints(ast, variableName, scope, min, max) {
    const roots = [];
    const count = 240;
    let previousX = min;
    let previousY = evalAt(ast, variableName, previousX, scope);
    for (let i = 1; i <= count; i += 1) {
      const x = min + (max - min) * i / count;
      const y = evalAt(ast, variableName, x, scope);
      if (y !== null && Math.abs(y) < 1e-7) roots.push(x);
      if (previousY !== null && y !== null && previousY * y < 0) {
        const root = bisectRoot(ast, variableName, previousX, x, scope);
        if (root !== null) roots.push(root);
      }
      previousX = x;
      previousY = y;
    }
    return roots.filter(function (root, index) {
      return roots.findIndex(function (candidate) { return Math.abs(candidate - root) < 0.025; }) === index;
    }).sort(function (a, b) { return a - b; });
  }

  function setGraphPresentation(parametric, variableName) {
    const graphVariable = variableName || "x";
    $("#explore-point-label").textContent = parametric ? "Explore parameter t" : "Explore point " + graphVariable;
    $("#graph-function-legend").textContent = parametric ? "Curve (x(t), y(t))" : "f(" + graphVariable + ")";
    $("#graph-derivative-legend").textContent = "f′(" + graphVariable + ")";
    $("#graph-derivative-legend-wrap").style.display = parametric ? "none" : "";
    $("#graph-function-readout-label").textContent = parametric ? "Point (x(t), y(t))" : "f(" + graphVariable + ")";
    $("#graph-slope-readout-label").textContent = parametric ? "Slope dy/dx" : "Slope f′(" + graphVariable + ")";
    $("#graph-critical-readout-label").textContent = parametric ? "Horizontal tangent parameters" : "Critical points";
    $(".graph-panel .panel-description").textContent = parametric
      ? "Trace the parametric curve, move t, and inspect its tangent and slope dy/dx."
      : "Compare the function with its derivative, then move the point to inspect its tangent.";
  }

  function updateParametricGraph() {
    const variableName = "t";
    const min = Number($("#point-slider").min);
    const max = Number($("#point-slider").max);
    const count = 220;
    const xs = [];
    const ys = [];
    for (let i = 0; i <= count; i += 1) {
      const parameter = min + (max - min) * i / count;
      xs.push(evalAt(currentGraph.xExpression, variableName, parameter, currentScope));
      ys.push(evalAt(currentGraph.yExpression, variableName, parameter, currentScope));
    }
    const parameter0 = Number($("#point-slider").value);
    const x0 = evalAt(currentGraph.xExpression, variableName, parameter0, currentScope);
    const y0 = evalAt(currentGraph.yExpression, variableName, parameter0, currentScope);
    const slope = evalAt(currentGraph.derivative, variableName, parameter0, currentScope);
    const finiteXs = xs.filter(function (value) { return value !== null; });
    const xSpan = finiteXs.length > 1 ? Math.max.apply(null, finiteXs) - Math.min.apply(null, finiteXs) : 0;
    const tangentRadius = Math.max(xSpan * 0.08, 0.1);
    const tangentXs = x0 === null || y0 === null || slope === null ? [] : [x0 - tangentRadius, x0 + tangentRadius];
    const tangentYs = tangentXs.length ? tangentXs.map(function (x) { return y0 + slope * (x - x0); }) : [];
    const critical = findCriticalPoints(currentGraph.derivative, variableName, currentScope, min, max);
    const accent = cssColor("--accent", "#6658e8");
    const tangentColor = cssColor("--orange", "#d97a1a");
    const traces = [
      { x: xs, y: ys, name: "Curve (x(t), y(t))", mode: "lines", line: { color: accent, width: 2.5 }, connectgaps: false },
      { x: tangentXs, y: tangentYs, name: "Tangent at t=" + formatNumber(parameter0), mode: "lines", line: { color: tangentColor, width: 2, dash: "dot" }, connectgaps: false },
      { x: x0 === null || y0 === null ? [] : [x0], y: x0 === null || y0 === null ? [] : [y0], name: "Current point", mode: "markers", showlegend: false, marker: { color: tangentColor, size: 9 } }
    ];
    setGraphPresentation(true, variableName);
    globalThis.Plotly.react("main-plot", traces, graphLayout("Parametric curve and tangent", "x", "y"), {
      responsive: true, displaylogo: false, hovermode: "closest", modeBarButtonsToRemove: ["lasso2d", "select2d"]
    });
    $("#main-plot").setAttribute("aria-label", "Parametric curve and tangent at parameter " + formatNumber(parameter0));
    $("#point-value").value = formatNumber(parameter0);
    $("#point-value").textContent = formatNumber(parameter0);
    $("#function-value").textContent = x0 === null || y0 === null ? "undefined here" : "(" + formatNumber(x0) + ", " + formatNumber(y0) + ")";
    $("#slope-value").textContent = slope === null ? "undefined here" : formatNumber(slope);
    $("#critical-points").textContent = critical.length ? critical.map(formatNumber).join(", ") : "none detected";
  }

  function updateMainGraph() {
    if (!currentGraph || !globalThis.Plotly) return;
    if (currentGraph.parametric) {
      updateParametricGraph();
      return;
    }
    const variableName = currentGraph.variable;
    const min = Number($("#point-slider").min);
    const max = Number($("#point-slider").max);
    const count = 220;
    const xs = [];
    const ys = [];
    const dys = [];
    for (let i = 0; i <= count; i += 1) {
      const x = min + (max - min) * i / count;
      xs.push(x);
      ys.push(evalAt(currentGraph.expression, variableName, x, currentScope));
      dys.push(evalAt(currentGraph.derivative, variableName, x, currentScope));
    }
    const x0 = Number($("#point-slider").value);
    const y0 = evalAt(currentGraph.expression, variableName, x0, currentScope);
    const slope = evalAt(currentGraph.derivative, variableName, x0, currentScope);
    const tangentXs = [min, max];
    const tangentYs = y0 === null || slope === null ? [null, null] : [y0 + slope * (min - x0), y0 + slope * (max - x0)];
    const critical = findCriticalPoints(currentGraph.derivative, variableName, currentScope, min, max);
    const functionColor = cssColor("--accent", "#6658e8");
    const derivativeColor = cssColor("--teal", "#17a99b");
    const tangentColor = cssColor("--orange", "#d97a1a");
    const traces = [
      { x: xs, y: ys, name: "f(" + variableName + ")", mode: "lines", line: { color: functionColor, width: 2.5 }, connectgaps: false },
      { x: xs, y: dys, name: "f′(" + variableName + ")", mode: "lines", line: { color: derivativeColor, width: 2, dash: "dash" }, connectgaps: false },
      { x: tangentXs, y: tangentYs, name: "Tangent", mode: "lines", line: { color: tangentColor, width: 2, dash: "dot" }, connectgaps: false },
      { x: y0 === null ? [] : [x0], y: y0 === null ? [] : [y0], name: "Point", mode: "markers", showlegend: false, marker: { color: tangentColor, size: 9 } }
    ];
    setGraphPresentation(false, variableName);
    globalThis.Plotly.react("main-plot", traces, graphLayout("Function and derivative", variableName, "value"), {
      responsive: true, displaylogo: false, modeBarButtonsToRemove: ["lasso2d", "select2d"]
    });
    $("#main-plot").setAttribute("aria-label", "Graph of the function, derivative and tangent with respect to " + variableName);
    $("#point-value").value = formatNumber(x0);
    $("#point-value").textContent = formatNumber(x0);
    $("#function-value").textContent = y0 === null ? "undefined here" : formatNumber(y0);
    $("#slope-value").textContent = slope === null ? "undefined here" : formatNumber(slope);
    $("#critical-points").textContent = critical.length ? critical.map(formatNumber).join(", ") : "none detected";
  }

  function clearGraph(message) {
    currentGraph = null;
    currentScope = {};
    setGraphPresentation(false, $("#variable-input").value.trim() || "x");
    $("#function-value").textContent = "—";
    $("#slope-value").textContent = "—";
    $("#critical-points").textContent = "—";
    $("#point-value").textContent = $("#point-slider").value;
    const plot = $("#main-plot");
    if (globalThis.Plotly && plot) globalThis.Plotly.purge(plot);
    if (message) plot.setAttribute("aria-label", message);
  }

  function addHistory(expression, derivative, parametric) {
    let history = readStorage("diffmaster-history", []);
    const item = { expression: expression, derivative: derivative, timestamp: Date.now(), parametric: parametric || null };
    history = [item].concat(history.filter(function (entry) { return entry.expression !== expression; })).slice(0, 10);
    writeStorage("diffmaster-history", history);
    renderHistory();
  }

  function readStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (error) {
      console.warn("Unable to read local DiffMaster data.", error);
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.warn("Unable to save DiffMaster data in this browser.", error);
    }
  }

  function renderHistory() {
    const list = $("#history-list");
    const history = readStorage("diffmaster-history", []);
    list.replaceChildren();
    if (!history.length) {
      const empty = document.createElement("li");
      empty.className = "muted-text";
      empty.textContent = "Your recent problems will show up here.";
      list.appendChild(empty);
      return;
    }
    history.forEach(function (entry) {
      const item = document.createElement("li");
      const expression = document.createElement("span");
      const time = document.createElement("time");
      item.className = "history-item";
      item.tabIndex = 0;
      item.setAttribute("role", "button");
      item.setAttribute("aria-label", "Load " + entry.expression);
      expression.className = "history-expression";
      expression.textContent = entry.expression + " → " + entry.derivative;
      time.textContent = new Date(entry.timestamp).toLocaleDateString();
      item.append(expression, time);
      function load() {
        const parametricMode = $("#parametric-mode");
        if (entry.parametric) {
          parametricMode.checked = true;
          parametricMode.dispatchEvent(new Event("change"));
          $("#parametric-x-input").setValue(entry.parametric.x);
          $("#parametric-y-input").setValue(entry.parametric.y);
        } else {
          parametricMode.checked = false;
          parametricMode.dispatchEvent(new Event("change"));
          setExpression(entry.expression);
        }
        solve();
      }
      item.addEventListener("click", load);
      item.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          load();
        }
      });
      list.appendChild(item);
    });
  }

  function initializeCheatSheet() {
    $$(".formula-card .math-output").forEach(function (node) {
      const source = node.textContent.trim().replace(/^\\\(\s*/, "").replace(/\s*\\\)$/, "");
      renderLatex(node, source);
    });
  }

  function initializeTheme() {
    const stored = readStorage("diffmaster-theme", "light");
    const theme = stored === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", theme);
    updateThemeButton(theme);
    $("#theme-toggle").addEventListener("click", function () {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      writeStorage("diffmaster-theme", next);
      updateThemeButton(next);
      if (currentGraph) updateMainGraph();
      if (activeScenario) renderScenario();
    });
  }

  function updateThemeButton(theme) {
    $("#theme-icon").textContent = theme === "dark" ? "☀" : "☾";
    $("#theme-toggle").setAttribute("aria-label", theme === "dark" ? "Switch to light theme" : "Switch to dark theme");
  }

  function initializeNavigation() {
    $$("[data-view-link]").forEach(function (button) {
      button.addEventListener("click", function (event) {
        event.preventDefault();
        const viewName = button.getAttribute("data-view-link");
        $$("[data-view]").forEach(function (view) {
          const visible = view.getAttribute("data-view") === viewName;
          view.classList.toggle("is-visible", visible);
          view.hidden = !visible;
        });
        $$(".nav-link").forEach(function (link) {
          link.classList.toggle("is-active", link.getAttribute("data-view-link") === viewName);
        });
        if (viewName === "scenarios") renderScenario();
        if (viewName === "differentiate" && currentGraph) window.setTimeout(updateMainGraph, 50);
      });
    });
  }

  const scenarioDefinitions = {
    motion: {
      title: "A moving object",
      story: "A delivery cart starts moving with an initial velocity. Change its starting speed and constant acceleration to see how position, velocity, and acceleration are connected.",
      parameters: [
        { key: "v0", label: "Initial velocity (m/s)", min: 0, max: 20, step: 0.5, value: 4 },
        { key: "a", label: "Acceleration (m/s²)", min: -2, max: 4, step: 0.1, value: 1.5 },
        { key: "t", label: "Time (s)", min: 0, max: 10, step: 0.1, value: 4 }
      ]
    },
    profit: {
      title: "Profit maximization",
      story: "A small business models profit as contribution per unit times quantity, minus a quadratic production cost and fixed costs. Find the output level where marginal profit becomes zero.",
      parameters: [
        { key: "m", label: "Contribution per unit ($)", min: 20, max: 120, step: 1, value: 80 },
        { key: "c", label: "Cost curvature", min: 0.2, max: 3, step: 0.05, value: 1 },
        { key: "fixed", label: "Fixed costs ($)", min: 0, max: 500, step: 10, value: 100 },
        { key: "q", label: "Production quantity", min: 0, max: 100, step: 1, value: 30 }
      ]
    },
    tank: {
      title: "Filling a tank",
      story: "Water enters a vertical tank at a steady flow rate. For a tank with constant cross-sectional area, the water level rises at a rate equal to flow divided by area.",
      parameters: [
        { key: "flow", label: "Flow rate (L/min)", min: 10, max: 100, step: 1, value: 40 },
        { key: "area", label: "Tank area (m²)", min: 0.5, max: 5, step: 0.1, value: 2 },
        { key: "t", label: "Elapsed time (min)", min: 0, max: 60, step: 1, value: 20 }
      ]
    },
    box: {
      title: "Design an open box",
      story: "Cut equal squares from each corner of a square sheet, then fold up the sides. Adjust the sheet and cut size to see the volume and locate the maximum.",
      parameters: [
        { key: "L", label: "Square sheet side (cm)", min: 12, max: 60, step: 1, value: 30 },
        { key: "cut", label: "Corner cut size (cm)", min: 0.2, max: 15, step: 0.1, value: 5 }
      ]
    },
    population: {
      title: "Population growth",
      story: "A population grows continuously at a constant proportional rate. The exponential model links population size to its instantaneous growth rate.",
      parameters: [
        { key: "p0", label: "Starting population", min: 500, max: 10000, step: 100, value: 2000 },
        { key: "k", label: "Growth rate (per year)", min: 0.01, max: 0.2, step: 0.005, value: 0.06 },
        { key: "t", label: "Time (years)", min: 0, max: 30, step: 0.5, value: 10 }
      ]
    }
  };

  function createScenarioControls(definition) {
    const container = $("#scenario-controls");
    container.replaceChildren();
    definition.parameters.forEach(function (parameter) {
      const wrapper = document.createElement("div");
      const label = document.createElement("label");
      const title = document.createElement("span");
      const output = document.createElement("output");
      const input = document.createElement("input");
      wrapper.className = "scenario-control";
      label.htmlFor = "scenario-" + parameter.key;
      title.textContent = parameter.label;
      output.id = "scenario-output-" + parameter.key;
      input.type = "range";
      input.id = "scenario-" + parameter.key;
      input.min = String(parameter.min);
      input.max = String(parameter.max);
      input.step = String(parameter.step);
      input.value = String(parameter.value);
      input.dataset.parameter = parameter.key;
      label.append(title, output);
      wrapper.append(label, input);
      input.addEventListener("input", function () {
        if (activeScenario === "box" && parameter.key === "L") {
          const cut = $("#scenario-cut");
          cut.max = String(Number(input.value) / 2);
          if (Number(cut.value) > Number(cut.max)) cut.value = cut.max;
        }
        if (activeScenario === "profit" && parameter.key !== "q") {
          const quantity = $("#scenario-q");
          quantity.max = String(Math.max(100, Math.ceil(Number($("#scenario-m").value) / Number($("#scenario-c").value) * 1.5)));
        }
        renderScenario();
      });
      container.appendChild(wrapper);
    });
  }

  function scenarioValues() {
    const result = {};
    $$("#scenario-controls input").forEach(function (input) {
      result[input.dataset.parameter] = Number(input.value);
    });
    return result;
  }

  function scenarioPlot(traces, xName, yName) {
    if (!globalThis.Plotly) return;
    globalThis.Plotly.react("scenario-plot", traces, graphLayout("Live model", xName, yName), {
      responsive: true, displaylogo: false, modeBarButtonsToRemove: ["lasso2d", "select2d"]
    });
  }

  function renderScenario() {
    const key = $("#scenario-select").value;
    const definition = scenarioDefinitions[key];
    if (!definition) return;
    if (activeScenario !== key) {
      activeScenario = key;
      $("#scenario-title").textContent = definition.title;
      $("#scenario-story").textContent = definition.story;
      createScenarioControls(definition);
    }
    const p = scenarioValues();
    const accent = cssColor("--accent", "#6658e8");
    const teal = cssColor("--teal", "#17a99b");
    let equation = "";
    let explanation = "";
    let readout = "";
    let traces = [];

    if (key === "motion") {
      const s = function (t) { return p.v0 * t + 0.5 * p.a * t * t; };
      const v = p.v0 + p.a * p.t;
      const xs = Array.from({ length: 121 }, function (_unused, i) { return i * 0.1; });
      equation = "s(t)=" + formatNumber(p.v0) + "t+\\frac{1}{2}(" + formatNumber(p.a) + ")t^2,\\quad v(t)=s'(t)=" + formatNumber(p.v0) + "+" + formatNumber(p.a) + "t,\\quad a(t)=v'(t)=" + formatNumber(p.a);
      explanation = "At t = " + formatNumber(p.t) + " s, velocity is " + formatNumber(v) + " m/s; the constant acceleration is " + formatNumber(p.a) + " m/s².";
      readout = "<strong>At " + formatNumber(p.t) + " s:</strong> position " + formatNumber(s(p.t)) + " m · velocity " + formatNumber(v) + " m/s · acceleration " + formatNumber(p.a) + " m/s²";
      traces = [
        { x: xs, y: xs.map(s), name: "Position s(t)", mode: "lines", line: { color: accent, width: 2.5 } },
        { x: xs, y: xs.map(function (t) { return p.v0 + p.a * t; }), name: "Velocity v(t)", mode: "lines", line: { color: teal, dash: "dash", width: 2 } },
        { x: [p.t], y: [s(p.t)], name: "Current time", mode: "markers", marker: { color: "#d97a1a", size: 9 } }
      ];
    } else if (key === "profit") {
      const profit = function (q) { return p.m * q - p.c * q * q - p.fixed; };
      const derivative = function (q) { return p.m - 2 * p.c * q; };
      const optimum = p.m / (2 * p.c);
      const qMax = Math.max(100, Math.ceil(optimum * 1.5));
      const qInput = $("#scenario-q");
      qInput.max = String(qMax);
      const xs = Array.from({ length: 151 }, function (_unused, i) { return qMax * i / 150; });
      equation = "P(q)=" + formatNumber(p.m) + "q-" + formatNumber(p.c) + "q^2-" + formatNumber(p.fixed) + ",\\quad P'(q)=" + formatNumber(p.m) + "-2(" + formatNumber(p.c) + ")q";
      explanation = "Set P′(q) = 0: the model's maximizing output is q = " + formatNumber(optimum) + " units (before any real-world capacity constraints).";
      readout = "<strong>At q = " + formatNumber(p.q) + ":</strong> profit $" + formatNumber(profit(p.q)) + " · marginal profit $" + formatNumber(derivative(p.q)) + " per unit · model optimum " + formatNumber(optimum) + " units";
      traces = [
        { x: xs, y: xs.map(profit), name: "Profit P(q)", mode: "lines", line: { color: accent, width: 2.5 } },
        { x: xs, y: xs.map(derivative), name: "Marginal profit P′(q)", mode: "lines", line: { color: teal, dash: "dash", width: 2 } },
        { x: [p.q], y: [profit(p.q)], name: "Current quantity", mode: "markers", marker: { color: "#d97a1a", size: 9 } },
        { x: [optimum], y: [profit(optimum)], name: "Model maximum", mode: "markers", marker: { color: "#b42318", size: 9, symbol: "diamond" } }
      ];
    } else if (key === "tank") {
      const rate = p.flow / (1000 * p.area);
      const height = rate * p.t;
      const xs = Array.from({ length: 121 }, function (_unused, i) { return i * 0.5; });
      equation = "h(t)=\\frac{" + formatNumber(p.flow) + "/1000}{" + formatNumber(p.area) + "}t,\\quad h'(t)=\\frac{Q}{A}=" + formatNumber(rate) + "\\text{ m/min}";
      explanation = "Since volume V = Ah and inflow Q = dV/dt, dh/dt = Q/A. The level is rising at " + formatNumber(rate) + " m/min.";
      readout = "<strong>At " + formatNumber(p.t) + " min:</strong> water level " + formatNumber(height) + " m · level rise " + formatNumber(rate) + " m/min";
      traces = [
        { x: xs, y: xs.map(function (t) { return rate * t; }), name: "Water height h(t)", mode: "lines", line: { color: accent, width: 2.5 } },
        { x: xs, y: xs.map(function () { return rate; }), name: "dh/dt", mode: "lines", line: { color: teal, dash: "dash", width: 2 } },
        { x: [p.t], y: [height], name: "Current time", mode: "markers", marker: { color: "#d97a1a", size: 9 } }
      ];
    } else if (key === "box") {
      const length = p.L;
      const maxCut = length / 2;
      const cutInput = $("#scenario-cut");
      cutInput.max = String(maxCut);
      if (p.cut > maxCut) cutInput.value = String(maxCut);
      const cut = Math.min(p.cut, maxCut);
      const volume = function (x) { return x * Math.pow(length - 2 * x, 2); };
      const derivative = function (x) { return (length - 2 * x) * (length - 6 * x); };
      const optimum = length / 6;
      const xs = Array.from({ length: 151 }, function (_unused, i) { return maxCut * i / 150; });
      equation = "V(x)=x(" + formatNumber(length) + "-2x)^2,\\quad V'(x)=(" + formatNumber(length) + "-2x)(" + formatNumber(length) + "-6x)";
      explanation = "The interior critical point is x = L/6 = " + formatNumber(optimum) + " cm. It maximizes the volume for 0 < x < L/2.";
      readout = "<strong>At cut x = " + formatNumber(cut) + " cm:</strong> volume " + formatNumber(volume(cut)) + " cm³ · dV/dx " + formatNumber(derivative(cut)) + " cm² · maximizing cut " + formatNumber(optimum) + " cm";
      traces = [
        { x: xs, y: xs.map(volume), name: "Volume V(x)", mode: "lines", line: { color: accent, width: 2.5 } },
        { x: xs, y: xs.map(derivative), name: "dV/dx", mode: "lines", line: { color: teal, dash: "dash", width: 2 } },
        { x: [cut], y: [volume(cut)], name: "Current cut", mode: "markers", marker: { color: "#d97a1a", size: 9 } },
        { x: [optimum], y: [volume(optimum)], name: "Maximum", mode: "markers", marker: { color: "#b42318", size: 9, symbol: "diamond" } }
      ];
    } else {
      const population = function (t) { return p.p0 * Math.exp(p.k * t); };
      const growth = function (t) { return p.k * population(t); };
      const xs = Array.from({ length: 121 }, function (_unused, i) { return i * 0.25; });
      equation = "N(t)=" + formatNumber(p.p0) + "e^{" + formatNumber(p.k) + "t},\\quad N'(t)=" + formatNumber(p.k) + "N(t)";
      explanation = "For continuous exponential growth, N′(t) = kN(t). At the current time, the population is growing by about " + formatNumber(growth(p.t)) + " people per year.";
      readout = "<strong>At " + formatNumber(p.t) + " years:</strong> population " + formatNumber(population(p.t)) + " · growth " + formatNumber(growth(p.t)) + " people/year";
      traces = [
        { x: xs, y: xs.map(population), name: "Population N(t)", mode: "lines", line: { color: accent, width: 2.5 } },
        { x: xs, y: xs.map(growth), name: "Growth rate N′(t)", mode: "lines", line: { color: teal, dash: "dash", width: 2 } },
        { x: [p.t], y: [population(p.t)], name: "Current time", mode: "markers", marker: { color: "#d97a1a", size: 9 } }
      ];
    }

    definition.parameters.forEach(function (parameter) {
      const control = $("#scenario-" + parameter.key);
      const output = $("#scenario-output-" + parameter.key);
      if (control && output) output.textContent = formatNumber(Number(control.value));
    });
    renderLatex($("#scenario-equation"), equation);
    $("#scenario-explanation").textContent = explanation;
    $("#scenario-readout").textContent = readout.replace(/<\/?strong>/g, "");
    scenarioPlot(traces, key === "motion" || key === "population" || key === "tank" ? "time" : (key === "profit" ? "quantity" : "cut size"), "model value");
  }

  function initializeEvents() {
    $("#differentiate-button").addEventListener("click", solve);
    $("#copy-latex-button").addEventListener("click", async function () {
      if (!latest) return;
      try {
        await navigator.clipboard.writeText(latest.latex);
        $("#copy-latex-button").textContent = "Copied!";
        window.setTimeout(function () { $("#copy-latex-button").textContent = "Copy LaTeX"; }, 1500);
      } catch (error) {
        setMessage("Unable to copy automatically. Select and copy the displayed LaTeX instead.");
        console.warn("Clipboard write failed.", error);
      }
    });
    $("#steps-toggle").addEventListener("change", function (event) {
      $("#steps-list").hidden = !event.currentTarget.checked;
    });
    $("#partial-mode").addEventListener("change", function (event) {
      $("#partial-notation-controls").hidden = !event.currentTarget.checked;
    });
    $("#point-slider").addEventListener("input", updateMainGraph);
    $$(".example-chip").forEach(function (button) {
      button.addEventListener("click", function () {
        setExpression(button.dataset.expression);
        solve();
      });
    });
    $("#clear-history-button").addEventListener("click", function () {
      writeStorage("diffmaster-history", []);
      renderHistory();
    });
    $("#scenario-select").addEventListener("change", function () {
      activeScenario = null;
      renderScenario();
    });
    function updateVariablePresets() {
      const currentVariable = $("#variable-input").value.trim();
      $$(".variable-preset").forEach(function (button) {
        const selected = button.dataset.variable === currentVariable;
        button.classList.toggle("is-selected", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
    }
    $$(".variable-preset").forEach(function (button) {
      button.addEventListener("click", function () {
        $("#variable-input").value = button.dataset.variable;
        updateVariablePresets();
      });
    });
    $("#variable-input").addEventListener("input", updateVariablePresets);
    $("#variable-input").addEventListener("keydown", function (event) {
      if (event.key === "Enter") solve();
    });
    $("#parametric-mode").addEventListener("change", function (event) {
      const enabled = event.currentTarget.checked;
      $("#parametric-fields").hidden = !enabled;
      $("#regular-expression-controls").hidden = enabled;
      $("#variable-controls").hidden = enabled;
      $("#partial-mode-label").hidden = enabled;
      $("#partial-mode").checked = false;
    });
  }

  function initialize() {
    initializeCheatSheet();
    initializeTheme();
    initializeNavigation();
    initializeEvents();
    renderHistory();
    renderScenario();
    hideOutput();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize);
  else initialize();
}());
