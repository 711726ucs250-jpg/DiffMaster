(function (global) {
  "use strict";

  const $ = function (selector) { return document.querySelector(selector); };
  const state = {
    active: false,
    confirmed: false,
    confirmedExpression: "",
    confirmedSignature: "",
    file: null,
    source: null,
    crop: null,
    originalCrop: null,
    processedCrop: null,
    worker: null,
    previewIsOriginal: false,
    intent: "derivative"
  };

  function fieldValue() {
    const field = $("#expression-input");
    if (!field) return "";
    if (typeof field.getValue === "function") {
      try { return String(field.getValue("ascii-math") || field.getValue("latex") || "").trim(); }
      catch (_error) { return String(field.value || field.textContent || "").trim(); }
    }
    return String(field.value || field.textContent || "").trim();
  }

  function solverSignature() {
    return JSON.stringify({
      expression: fieldValue(),
      variable: $("#variable-input") ? $("#variable-input").value : "",
      order: $("#derivative-order") ? $("#derivative-order").value : "",
      partial: Boolean($("#partial-mode") && $("#partial-mode").checked),
      parametric: Boolean($("#parametric-mode") && $("#parametric-mode").checked)
    });
  }

  function invalidateConfirmation() {
    if (state.confirmed && solverSignature() !== state.confirmedSignature) {
      state.confirmed = false;
      state.confirmedExpression = "";
      state.confirmedSignature = "";
      setStep("confirm");
      setStatus("The expression or solver settings changed after confirmation. Review and confirm again before solving.");
    }
  }

  function setStatus(message) {
    const node = $("#ocr-status");
    if (node) node.textContent = message || "";
  }

  function cleanOcr(source) {
    let text = String(source || "")
      .replace(/[−–—]/g, "-")
      .replace(/[×·]/g, "*")
      .replace(/\u00a0/g, " ")
      .replace(/\b s[il1]n \b/gi, " sin ")
      .replace(/\bs1n\b/gi, "sin")
      .replace(/\bc0s\b/gi, "cos")
      .replace(/\bt an\b/gi, "tan")
      .replace(/\b[iI]n(?=\s*\()/g, "ln")
      .replace(/\bln\b/gi, "ln")
      .replace(/\bX\b/g, "x")
      .replace(/(\d)\s*[oO]\s*(?=\d)/g, "$10")
      .replace(/(\d)\s*[lI]\s*(?=\d)/g, "$11")
      .replace(/(\d)\s*[sS]\s*(?=\d)/g, "$15")
      .replace(/(\d)\s*[bB]\s*(?=\d)/g, "$18")
      .replace(/(\d)\s*[zZ]\s*(?=\d)/g, "$12")
      .replace(/(\d)\s*[xX×]\s*(\d)/g, "$1*$2")
      .replace(/\s+/g, " ")
      .trim();
    return text;
  }

  function detectIntent(text) {
    const value = String(text || "").toLowerCase();
    if (/tangent\s+line/.test(value)) return "tangent line";
    if (/rolle|mean\s+value|cauchy/.test(value)) return "theorem problem";
    if (/taylor|maclaurin/.test(value)) return "Taylor/Maclaurin";
    if (/l['’]?hopital|hospital/.test(value)) return "L'Hôpital limit";
    if (/maximum|minimum|maxima|minima|extremum/.test(value)) return "maxima/minima";
    if (/partial|∂/.test(value)) return "partial derivative";
    if (/implicit|dy\s*\/\s*dx|d\s*y\s*\/\s*d\s*x/.test(value) && /=/.test(value)) return "implicit derivative";
    if (/parametric|x\s*\(\s*t\s*\)|y\s*\(\s*t\s*\)/.test(value)) return "parametric derivative";
    if (/second|third|fourth|2nd|3rd|4th|d²|d³|d⁴/.test(value)) return "higher-order derivative";
    if (/at\s+x\s*=|when\s+x\s*=|slope\s+at/.test(value)) return "derivative at a point";
    if (/dy\s*\/\s*dx|differentiat|derivative|slope|f'\s*\(/.test(value)) return "derivative";
    return "derivative (please verify the task)";
  }

  function extractExpression(text) {
    let value = cleanOcr(text);
    value = value.replace(/^\s*(?:please\s+)?(?:differentiate(?:\s+(?:the|implicitly))?|find\s+(?:dy\/dx|f'?\\?\(?x\\?\)?|(?:the\s+)?(?:(?:first|second|third|fourth|\d+(?:st|nd|rd|th))\s+)?(?:partial\s+)?derivative(?:\s+of)?|the\s+slope(?:\s+at)?|(?:the\s+)?(?:maximum|minimum))|calculate\s+(?:dy\/dx|the\s+derivative(?:\s+of)?))\s*[:=]?\s*/i, "");
    value = value.replace(/^\s*x\s*=\s*[-+]?\d+(?:\.\d+)?\s+(?:of|for)\s+/i, "");
    value = value.replace(/^\s*(?:of|for)\s+/i, "");
    value = value.replace(/\s+(?:with\s+respect\s+to|wrt|respect\s+to)\s+[a-z]\s*$/i, "");
    value = value.replace(/^\s*(?:y\s*=\s*)/i, "");
    value = value.replace(/\b(?:at|when)\s+x\s*=\s*[-+]?\d+(?:\.\d+)?\b.*$/i, "").trim();
    value = value.replace(/[?.;,]+$/g, "").trim();
    return value;
  }

  function getCanvasCrop(source, crop) {
    const region = crop || { x: 0, y: 0, width: 1, height: 1 };
    const sx = Math.max(0, Math.floor(region.x * source.width));
    const sy = Math.max(0, Math.floor(region.y * source.height));
    const sw = Math.max(1, Math.min(source.width - sx, Math.floor(region.width * source.width)));
    const sh = Math.max(1, Math.min(source.height - sy, Math.floor(region.height * source.height)));
    const canvas = document.createElement("canvas");
    canvas.width = sw;
    canvas.height = sh;
    canvas.getContext("2d").drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
    return canvas;
  }

  function adaptiveThreshold(source) {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });
    canvas.width = source.width;
    canvas.height = source.height;
    context.drawImage(source, 0, 0);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const width = canvas.width;
    const height = canvas.height;
    const gray = new Uint8Array(width * height);
    const integral = new Float64Array((width + 1) * (height + 1));
    let min = 255;
    let max = 0;
    for (let y = 0; y < height; y += 1) {
      let rowSum = 0;
      for (let x = 0; x < width; x += 1) {
        const pixel = (y * width + x) * 4;
        const luminance = Math.round(image.data[pixel] * 0.299 + image.data[pixel + 1] * 0.587 + image.data[pixel + 2] * 0.114);
        gray[y * width + x] = luminance;
        min = Math.min(min, luminance);
        max = Math.max(max, luminance);
        rowSum += luminance;
        integral[(y + 1) * (width + 1) + x + 1] = integral[y * (width + 1) + x + 1] + rowSum;
      }
    }
    const radius = Math.max(8, Math.round(Math.min(width, height) * 0.035));
    const contrast = Math.max(1, max - min);
    const low = min + contrast * 0.12;
    for (let y = 0; y < height; y += 1) {
      const top = Math.max(0, y - radius);
      const bottom = Math.min(height - 1, y + radius);
      for (let x = 0; x < width; x += 1) {
        const left = Math.max(0, x - radius);
        const right = Math.min(width - 1, x + radius);
        const stride = width + 1;
        const sum = integral[(bottom + 1) * stride + right + 1] - integral[top * stride + right + 1] -
          integral[(bottom + 1) * stride + left] + integral[top * stride + left];
        const mean = sum / ((bottom - top + 1) * (right - left + 1));
        const value = gray[y * width + x];
        const threshold = Math.max(low, mean - Math.max(8, contrast * 0.055));
        const offset = (y * width + x) * 4;
        const output = value < threshold ? 0 : 255;
        image.data[offset] = output;
        image.data[offset + 1] = output;
        image.data[offset + 2] = output;
        image.data[offset + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
    return canvas;
  }

  function rotateCanvas(source, degrees) {
    const quarterTurn = Math.abs(degrees) === 90 || Math.abs(degrees) === 270;
    const canvas = document.createElement("canvas");
    canvas.width = quarterTurn ? source.height : source.width;
    canvas.height = quarterTurn ? source.width : source.height;
    const context = canvas.getContext("2d");
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(degrees * Math.PI / 180);
    context.drawImage(source, -source.width / 2, -source.height / 2);
    return canvas;
  }

  function estimateDeskew(binary) {
    const sample = document.createElement("canvas");
    sample.width = 300;
    sample.height = Math.max(1, Math.round(binary.height * 300 / binary.width));
    const context = sample.getContext("2d", { willReadFrequently: true });
    context.drawImage(binary, 0, 0, sample.width, sample.height);
    const data = context.getImageData(0, 0, sample.width, sample.height).data;
    let bestAngle = 0;
    let bestScore = -Infinity;
    for (let angle = -6; angle <= 6; angle += 0.5) {
      const rows = new Uint16Array(sample.height);
      const radians = angle * Math.PI / 180;
      for (let y = 0; y < sample.height; y += 1) {
        for (let x = 0; x < sample.width; x += 2) {
          if (data[(y * sample.width + x) * 4] < 128) {
            const target = Math.round(y + (x - sample.width / 2) * Math.tan(radians));
            if (target >= 0 && target < rows.length) rows[target] += 1;
          }
        }
      }
      let sum = 0;
      let squares = 0;
      rows.forEach(function (count) { sum += count; squares += count * count; });
      const score = squares / Math.max(1, sum);
      if (score > bestScore) { bestScore = score; bestAngle = angle; }
    }
    return Math.abs(bestAngle) < 0.5 ? 0 : bestAngle;
  }

  function preprocess(source) {
    const binary = adaptiveThreshold(source);
    const angle = estimateDeskew(binary);
    return angle ? rotateCanvas(binary, angle) : binary;
  }

  function drawPreview(canvas, source) {
    if (!canvas || !source) return;
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.getContext("2d").drawImage(source, 0, 0);
  }

  async function decodeImage(file) {
    let bitmap;
    if (typeof global.createImageBitmap === "function") {
      try { bitmap = await global.createImageBitmap(file, { imageOrientation: "from-image" }); }
      catch (_error) { bitmap = await global.createImageBitmap(file); }
      const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      if (typeof bitmap.close === "function") bitmap.close();
      return canvas;
    }
    return new Promise(function (resolve, reject) {
      const image = new Image();
      const url = URL.createObjectURL(file);
      image.onload = function () {
        URL.revokeObjectURL(url);
        const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas);
      };
      image.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("This image could not be opened."));
      };
      image.src = url;
    });
  }

  function setStep(name) {
    document.querySelectorAll("[data-photo-step]").forEach(function (item) {
      const active = item.getAttribute("data-photo-step") === name;
      item.classList.toggle("is-current", active);
      item.classList.toggle("is-complete", ["capture", "crop", "preview", "confirm", "solve"].indexOf(item.getAttribute("data-photo-step")) <
        ["capture", "crop", "preview", "confirm", "solve"].indexOf(name));
    });
  }

  function renderCropBox() {
    const box = $("#photo-crop-box");
    if (!box) return;
    if (!state.crop) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.style.left = (state.crop.x * 100) + "%";
    box.style.top = (state.crop.y * 100) + "%";
    box.style.width = (state.crop.width * 100) + "%";
    box.style.height = (state.crop.height * 100) + "%";
  }

  function reconstructLayout(words, fallback) {
    if (!Array.isArray(words) || !words.length) return String(fallback || "");
    const entries = words.map(function (word, index) {
      const symbols = word.symbols;
      let text = String(word.text || "");
      if (!Array.isArray(symbols) || !symbols.length) {
        return { index: index, text: text, bbox: word.bbox || null, superscript: false };
      }
      let output = "";
      let previous = null;
      symbols.forEach(function (symbol) {
        const text = String(symbol.text || "");
        const box = symbol.bbox || {};
        if (previous && text && previous.text && box.y1 !== undefined && previous.bbox.y1 !== undefined) {
          const previousHeight = previous.bbox.y1 - previous.bbox.y0;
          const currentHeight = box.y1 - box.y0;
          const raised = symbol.is_superscript || (box.y1 < previous.bbox.y1 - previousHeight * 0.22 &&
            currentHeight < previousHeight * 0.9);
          if (raised && !/[=+\-*/^(]$/.test(output)) output += "^";
        }
        output += text;
        previous = { text: text, bbox: box };
      });
      return { index: index, text: output, bbox: word.bbox || null, superscript: false };
    });
    entries.forEach(function (entry) {
      if (!entry.bbox) return;
      const height = entry.bbox.y1 - entry.bbox.y0;
      const base = entries.filter(function (candidate) {
        if (candidate === entry || !candidate.bbox) return false;
        const baseHeight = candidate.bbox.y1 - candidate.bbox.y0;
        const gap = entry.bbox.x0 - candidate.bbox.x1;
        return baseHeight > height * 1.1 && entry.bbox.y1 < candidate.bbox.y1 - baseHeight * 0.2 &&
          gap >= -baseHeight * 0.2 && gap <= baseHeight * 0.65;
      }).sort(function (first, second) {
        return Math.abs(entry.bbox.x0 - first.bbox.x1) - Math.abs(entry.bbox.x0 - second.bbox.x1);
      })[0];
      if (base) {
        entry.superscript = true;
        base.text += "^" + entry.text;
      }
    });
    const lines = [];
    entries.filter(function (entry) { return !entry.superscript; }).forEach(function (entry) {
      const box = entry.bbox;
      if (!box) {
        lines.push({ y: 0, items: [entry] });
        return;
      }
      const height = box.y1 - box.y0;
      let line = lines.find(function (candidate) {
        return Math.abs(candidate.y - box.y1) <= Math.max(height, candidate.height || 0) * 0.45;
      });
      if (!line) {
        line = { y: box.y1, height: height, items: [] };
        lines.push(line);
      }
      line.items.push(entry);
    });
    return lines.sort(function (a, b) { return a.y - b.y; }).map(function (line) {
      return line.items.sort(function (a, b) {
        return a.bbox && b.bbox ? a.bbox.x0 - b.bbox.x0 : a.index - b.index;
      }).map(function (entry) { return entry.text; }).join(" ");
    }).join("\n");
  }

  function showReading(result) {
    const raw = String(result.data.text || "").trim();
    const tokens = (result.data.words || []).filter(function (word) { return String(word.text || "").trim(); });
    const textNode = $("#photo-ocr-text");
    textNode.replaceChildren();
    if (tokens.length) {
      tokens.forEach(function (word, index) {
        if (index) textNode.appendChild(document.createTextNode(" "));
        const token = document.createElement("span");
        const confidence = Number(word.confidence);
        token.className = confidence < 35 ? "ocr-unreadable" : (confidence < 70 ? "ocr-uncertain" : "");
        token.textContent = word.text;
        token.title = Number.isFinite(confidence) ? "OCR confidence " + Math.round(confidence) + "%" : "OCR confidence unavailable";
        textNode.appendChild(token);
      });
    } else {
      textNode.textContent = raw;
    }
    const expression = extractExpression(reconstructLayout(tokens, raw));
    const status = tokens.some(function (word) { return Number(word.confidence) < 70; })
      ? "Some characters have low OCR confidence and are highlighted. Correct the editable suggestion; it will not be solved until you confirm it."
      : "OCR suggestion only. Please compare it with the photo and confirm every symbol.";
    setStatus(status);
    state.intent = detectIntent(raw);
    $("#photo-intent").textContent = "Detected task: " + state.intent + ". OCR confidence is a guide, not proof.";
    $("#photo-cleaned-candidate").textContent = "Cleaned candidate (review and correct): " + (expression || "No expression detected.");
    if (expression && $("#expression-input")) {
      if (typeof $("#expression-input").setValue === "function") $("#expression-input").setValue(expression);
      else $("#expression-input").value = expression;
    }
    $("#photo-reading").hidden = false;
    $("#photo-confirm-canvas").width = state.originalCrop.width;
    $("#photo-confirm-canvas").height = state.originalCrop.height;
    $("#photo-confirm-canvas").getContext("2d").drawImage(state.originalCrop, 0, 0);
    renderFormula();
    setStep("confirm");
    if (!expression) setStatus("I couldn't read this clearly. Try better light or crop closer, or use Edit with keyboard.");
  }

  function renderFormula() {
    const node = $("#photo-rendered-formula");
    if (!node) return;
    node.replaceChildren();
    const source = fieldValue();
    if (global.katex && source) global.katex.render(source, node, { throwOnError: false, displayMode: true, strict: "ignore" });
    else node.textContent = source || "No expression detected. Edit it in the math field.";
  }

  async function runOcr() {
    if (!state.originalCrop) return;
    if (!global.Tesseract) {
      setStatus("OCR library did not load. Check your internet connection, or use Edit with keyboard.");
      return;
    }
    const source = state.previewIsOriginal ? state.originalCrop : state.processedCrop;
    if (!source) return;
    $("#photo-reading").hidden = true;
    setStatus("Loading the on-device OCR model and reading the image…");
    try {
      let result;
      if (typeof global.Tesseract.createWorker === "function") {
        if (!state.worker) {
          state.worker = await global.Tesseract.createWorker("eng", 1, {
            logger: function (message) {
              if (message.status) setStatus("OCR model: " + message.status + (message.progress ? " " + Math.round(message.progress * 100) + "%" : ""));
            }
          });
        }
        result = await state.worker.recognize(source);
      } else {
        result = await global.Tesseract.recognize(source, "eng");
      }
      if (!String(result.data.text || "").trim()) {
        setStatus("I couldn't read this clearly. Try better light or crop closer, or use Edit with keyboard.");
        return;
      }
      showReading(result);
    } catch (error) {
      setStatus("OCR failed: " + (error instanceof Error ? error.message : String(error)) + " You can still edit with the keyboard.");
    }
  }

  function makePreview() {
    if (!state.source) return;
    state.originalCrop = getCanvasCrop(state.source, state.crop);
    state.processedCrop = preprocess(state.originalCrop);
    drawPreview($("#photo-original-canvas"), state.originalCrop);
    drawPreview($("#photo-processed-canvas"), state.processedCrop);
    $("#photo-preview-grid").hidden = false;
    $("#photo-use-original").checked = false;
    state.previewIsOriginal = false;
    $("#photo-reading").hidden = true;
    $("#photo-retry-button").disabled = false;
    setStep("preview");
    setStatus("Compare the crop and cleaned preview. Choose Use original if preprocessing removed any marks.");
  }

  function beginManualEntry() {
    if (!state.source) return;
    if (!state.originalCrop) makePreview();
    const field = $("#expression-input");
    if (typeof field.setValue === "function") field.setValue("");
    else field.value = "";
    $("#photo-ocr-text").textContent = "OCR was unavailable or unreadable. Enter the expression manually.";
    $("#photo-cleaned-candidate").textContent = "Manual entry selected; no OCR changes have been applied.";
    state.intent = "manual entry";
    $("#photo-intent").textContent = "Detected task: choose the appropriate workbench mode after entering the expression.";
    $("#photo-reading").hidden = false;
    drawPreview($("#photo-confirm-canvas"), state.originalCrop);
    renderFormula();
    setStep("confirm");
    setStatus("Enter the expression in the MathLive field. It still requires confirmation before solving.");
    field.focus();
    if (typeof field.executeCommand === "function") field.executeCommand("showVirtualKeyboard");
  }

  function beginPhoto(file) {
    if (!file) return;
    const validType = ["image/jpeg", "image/png", "image/webp"].indexOf(file.type.toLowerCase()) >= 0;
    const validName = /\.(jpe?g|png|webp)$/i.test(file.name || "");
    if ((file.type && !validType) || (!file.type && !validName)) {
      setStatus("Choose a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setStatus("This image is over 10 MB. Choose a smaller image.");
      return;
    }
    state.active = true;
    state.confirmed = false;
    state.confirmedExpression = "";
    state.confirmedSignature = "";
    state.file = file;
    state.crop = null;
    state.originalCrop = null;
    state.processedCrop = null;
    $("#photo-workflow").hidden = false;
    $("#photo-preview-grid").hidden = true;
    $("#photo-reading").hidden = true;
    setStep("capture");
    setStatus("Preparing image on this device…");
    decodeImage(file).then(function (canvas) {
      state.source = canvas;
      drawPreview($("#photo-source-canvas"), canvas);
      $("#photo-crop-stage").style.aspectRatio = canvas.width + " / " + canvas.height;
      setStep("crop");
      setStatus("Drag on the image to draw a crop around the equation. Drag inside the box to move it.");
    }).catch(function (error) {
      state.source = null;
      setStatus(error instanceof Error ? error.message : "This image could not be opened.");
    });
  }

  function rotatePhoto() {
    if (!state.source) return;
    state.source = rotateCanvas(state.source, 90);
    state.crop = null;
    drawPreview($("#photo-source-canvas"), state.source);
    $("#photo-crop-stage").style.aspectRatio = state.source.width + " / " + state.source.height;
    $("#photo-preview-grid").hidden = true;
    renderCropBox();
    setStatus("Rotated. Crop the equation, then preview and clean it.");
  }

  function confirmAndSolve() {
    const expression = fieldValue();
    if (!expression) {
      setStatus("Enter or correct the expression in the math field before confirming.");
      $("#expression-input").focus();
      return;
    }
    state.active = true;
    const unsupported = ["derivative at a point", "tangent line", "maxima/minima", "Taylor/Maclaurin", "L'Hôpital limit", "theorem problem", "parametric derivative"];
    if (unsupported.indexOf(state.intent) >= 0) {
      state.confirmed = false;
      state.confirmedExpression = "";
      state.confirmedSignature = "";
      setStatus("This appears to be a " + state.intent + " problem. The current photo workbench only solves ordinary, higher-order, implicit, and partial derivatives; no result was generated.");
      return;
    }
    if (state.intent !== "manual entry") {
      const parametricMode = $("#parametric-mode");
      if (parametricMode && parametricMode.checked) {
        parametricMode.checked = false;
        parametricMode.dispatchEvent(new Event("change", { bubbles: true }));
      }
      const partialMode = $("#partial-mode");
      if (partialMode) {
        partialMode.checked = state.intent === "partial derivative";
        partialMode.dispatchEvent(new Event("change", { bubbles: true }));
      }
      const order = $("#derivative-order");
      if (order) {
        if (state.intent === "higher-order derivative") {
          const text = ($("#photo-ocr-text").textContent || "").toLowerCase();
          order.value = /fourth|4th|d⁴/.test(text) ? "4" : (/third|3rd|d³/.test(text) ? "3" : "2");
        } else {
          order.value = "1";
        }
      }
      const variable = $("#variable-input");
      const raw = $("#photo-ocr-text").textContent || "";
      const namedVariable = raw.match(/(?:with respect to|wrt|respect to)\s+([xyz])/i);
      if (variable && namedVariable) variable.value = namedVariable[1].toLowerCase();
    }
    state.confirmed = true;
    state.confirmedExpression = expression;
    state.confirmedSignature = solverSignature();
    setStatus("Confirmed reading. Solving with the current calculus engine…");
    if (typeof global.DiffMasterSolve !== "function") {
      state.confirmed = false;
      state.confirmedSignature = "";
      setStep("confirm");
      setStatus("The solver is unavailable. Edit with keyboard and try again.");
      return;
    }
    if (global.DiffMasterSolve(true)) {
      setStep("solve");
    } else {
      state.confirmed = false;
      state.confirmedSignature = "";
      setStep("confirm");
      setStatus("The confirmed reading could not be solved. Correct the expression and confirm it again.");
    }
  }

  function wireCropSelection() {
    const stage = $("#photo-crop-stage");
    const canvas = $("#photo-source-canvas");
    let pointer = null;
    stage.addEventListener("pointerdown", function (event) {
      if (!state.source || event.target !== canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
      const inside = state.crop && x >= state.crop.x && x <= state.crop.x + state.crop.width &&
        y >= state.crop.y && y <= state.crop.y + state.crop.height;
      pointer = inside
        ? { mode: "move", x: x, y: y, crop: Object.assign({}, state.crop) }
        : { mode: "draw", x: x, y: y };
      if (pointer.mode === "draw") state.crop = { x: x, y: y, width: 0, height: 0 };
      stage.setPointerCapture(event.pointerId);
      renderCropBox();
    });
    stage.addEventListener("pointermove", function (event) {
      if (!pointer || !state.crop) return;
      const rect = canvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
      if (pointer.mode === "draw") {
        state.crop = { x: Math.min(pointer.x, x), y: Math.min(pointer.y, y), width: Math.abs(x - pointer.x), height: Math.abs(y - pointer.y) };
      } else {
        state.crop.x = Math.max(0, Math.min(1 - state.crop.width, pointer.crop.x + x - pointer.x));
        state.crop.y = Math.max(0, Math.min(1 - state.crop.height, pointer.crop.y + y - pointer.y));
      }
      renderCropBox();
    });
    stage.addEventListener("pointerup", function () { pointer = null; });
    stage.addEventListener("pointercancel", function () { pointer = null; });
  }

  function initialize() {
    const drop = $("#photo-drop-zone");
    const input = $("#photo-input");
    if (!drop || !input) return;
    input.addEventListener("change", function (event) {
      beginPhoto(event.currentTarget.files && event.currentTarget.files[0]);
      event.currentTarget.value = "";
    });
    drop.addEventListener("dragover", function (event) {
      event.preventDefault();
      drop.classList.add("is-dragging");
    });
    drop.addEventListener("dragleave", function () { drop.classList.remove("is-dragging"); });
    drop.addEventListener("drop", function (event) {
      event.preventDefault();
      drop.classList.remove("is-dragging");
      beginPhoto(event.dataTransfer.files && event.dataTransfer.files[0]);
    });
    drop.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); input.click(); }
    });
    wireCropSelection();
    $("#photo-rotate-button").addEventListener("click", rotatePhoto);
    $("#photo-process-button").addEventListener("click", makePreview);
    $("#photo-use-original").addEventListener("change", function (event) {
      state.previewIsOriginal = event.currentTarget.checked;
      setStatus(state.previewIsOriginal ? "Original image selected for OCR." : "Cleaned image selected for OCR.");
    });
    $("#photo-retry-button").addEventListener("click", runOcr);
    $("#photo-keyboard-start").addEventListener("click", beginManualEntry);
    $("#photo-confirm-button").addEventListener("click", confirmAndSolve);
    $("#photo-cancel-button").addEventListener("click", function () {
      state.active = false;
      state.confirmed = false;
      state.confirmedExpression = "";
      $("#photo-workflow").hidden = true;
      setStatus("Photo workflow closed. You can type or solve in the regular workbench.");
    });
    $("#photo-keyboard-button").addEventListener("click", function () {
      $("#expression-input").focus();
      if (typeof $("#expression-input").executeCommand === "function") $("#expression-input").executeCommand("showVirtualKeyboard");
      setStatus("Edit the reading in the MathLive field. You must still confirm before solving.");
    });
    $("#expression-input").addEventListener("input", function () {
      renderFormula();
      invalidateConfirmation();
    });
    ["#variable-input", "#derivative-order", "#partial-mode", "#parametric-mode"].forEach(function (selector) {
      const control = $(selector);
      if (control) control.addEventListener("change", invalidateConfirmation);
    });
  }

  function isSolveAllowed() {
    if (!state.active) return true;
    return state.confirmed && solverSignature() === state.confirmedSignature;
  }

  global.DiffPhotoSolver = {
    cleanOcr: cleanOcr,
    detectIntent: detectIntent,
    extractExpression: extractExpression,
    adaptiveThreshold: adaptiveThreshold,
    preprocess: preprocess,
    reconstructLayout: reconstructLayout,
    beginPhoto: beginPhoto,
    isSolveAllowed: isSolveAllowed,
    getIntent: function () { return state.intent; },
    initialize: initialize
  };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize);
    else initialize();
  }
}(typeof window !== "undefined" ? window : globalThis));
