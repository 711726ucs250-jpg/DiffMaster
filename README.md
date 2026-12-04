# DiffMaster

DiffMaster is a static differential-calculus learning simulator built with HTML, CSS, and vanilla JavaScript. It is designed to run on GitHub Pages without a backend.

## Project structure

```text
DiffMaster/
├── index.html
├── style.css
├── engine.js
├── partial.js
├── photoSolver.js
├── keyboard.js
├── radialMenu.js
├── app.js
├── games.js
├── tests/
│   ├── engine.test.js
│   ├── engine.browser.test.js
│   ├── partial.test.js
│   ├── partial.browser.test.js
│   ├── photo-solver.test.js
│   ├── photo-solver-ocr.html
│   └── photo-solver-ocr.test.js
└── README.md
```

## Run locally

Open `index.html` in a modern browser. For the most reliable MathLive keyboard, OCR, and clipboard behavior, serve the folder over HTTPS or from a local static web server. The third-party libraries are loaded from CDNs, so an internet connection is required.

Run the standalone Node validations with `node tests/engine.test.js`, `node tests/partial.test.js`, and `node tests/photo-solver.test.js`. They check the single-variable engine, partial-derivative APIs, OCR cleanup and task extraction, advanced multivariable operations, and finite-difference regressions.

## Deploy on GitHub Pages

1. Create a GitHub repository and add the project files and `tests/` directory to its root.
2. Open the repository's **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Choose the `main` branch and the `/(root)` folder, then select **Save**.
5. Wait for the Pages deployment to finish. Open the published URL shown on the Pages settings screen.

No build step, backend, or package installation is required. Keep the filenames and capitalization unchanged. MathLive, KaTeX, Plotly.js, and Tesseract.js load from public CDNs; CDN outages or blocked third-party scripts will affect those features.

## Use the simulator

- Enter a function in the MathLive field, choose a differentiation variable (`x`, `y`, `z`, `t`, or another typed variable) and derivative order, then select **Differentiate**. The common-variable chips are shortcuts; the text field accepts other variable names.
- Select **Parametric pair** to enter `x(t)` and `y(t)` and calculate `dy/dx = (dy/dt)/(dx/dt)` with the same step explanations. The graph then plots the parametric curve and tangent, and its parameter slider updates the point and slope. The verifier spot-checks the result against a curve finite difference at safe sample parameter values.
- Supported input includes the supported LaTeX subset and MathJSON arrays/objects, along with numbers, named variables, implicit multiplication, fractions, powers, roots, absolute value, and `pi`/`e`. Functions include trig and inverse trig, hyperbolic and inverse hyperbolic functions, `ln`, `log`, `log_a(x)`, `sqrt`, `exp`, and `abs`.
- `ln` is the natural logarithm; `log` is base 10. Trigonometric functions use radians.
- For implicit differentiation, enter an equation such as `x^2+y^2=25`. The current implicit solver treats `y` as the dependent variable and solves for `dy/dx`.
- For partial derivatives, enter an expression such as `x^2*y+sin(y)`, enable **Partial derivative**, and choose the variable/order. Optionally enter notation such as `f_xy`, `f_xx`, `∂f/∂x`, or `∂²f/∂x∂y`; the result can be displayed in Leibniz or subscript notation. Other variables are held constant and absent variables return zero with an explanation.
- `partial.js` exports the UI-independent `DiffPartial` API: variable detection, mixed/higher derivatives, gradient, directional derivative, Hessian, Laplacian, total differential, multivariable chain rule, implicit partials, tangent-plane/normal-line and linearization helpers, approximate critical-point search, Lagrange systems, Euler homogeneity checks, and Plotly-ready surface, contour, tangent-plane, gradient, and critical-point traces. Its scenario catalog includes stories and worked partial-derivative formulas for six multivariable models.
- Move the graph's point slider to inspect function values, slopes, tangent lines, and numerically detected critical points.
- Photo OCR is experimental and runs on-device with Tesseract.js. JPG, PNG, and WebP files up to 10 MB are accepted; large images are resized locally. Drag to crop, rotate, compare the original and adaptive-threshold preview, and select the original if preprocessing hurts. OCR tokens expose confidence on hover; uncertain tokens are highlighted. The editable MathLive suggestion cannot be solved until **Looks right, solve** is pressed. Images are not uploaded. Formula OCR models are not configured in this project.
- Problem history, theme preference, and quiz scores are stored in the current browser's `localStorage`.
- The **Math keyboard** button stays at the bottom-right of the screen. The MathLive keyboard keeps its built-in numeric, symbols, alphabetic, and Greek layouts, and adds Calculus, Rules, Functions, and Symbols tabs in a draggable floating panel. The **Open quick insert wheel** button opens a keyboard-operable wheel; right-hold and drag, or a 500 ms touch-and-hold followed by a drag, selects an item directly. The wheel's enable setting is under **Quick insert wheel settings**.

### Keyboard duplicate audit

The four MathLive built-in layouts remain enabled and are the base keyboard. I checked the actual `numeric`, `symbols`, `alphabetic`, and `greek` layouts: Numeric already supplies digits, basic operators, parentheses, `e`, `π`, square root, and power templates; Symbols supplies `sin`/`cos`/`tan`, `ln`/`log`, absolute-value templates, a generic `lim` template, and `∞`; Alphabetic supplies `u`, `v`, and `t`; Greek supplies lowercase Greek letters. The custom tabs do not repeat these keys. DiffMaster adds `±`, uppercase `Δ` and `Σ`, and the specific `x → a` limit template because those exact keys/templates are absent; the generic arrow and `lim` keys remain available in the built-in Symbols layout. The Functions tab omits the built-in absolute-value template, and otherwise adds only the less-common reciprocal/hyperbolic forms, requested inverse-trig templates, general-base exponential/logarithm, and nth-root template. Radial wheel values are a separate quick-access surface, not additional virtual-keyboard keys.

## Engine validation cases

The following 30 input/expected-derivative cases were run against `engine.js`. All 30 passed. Inputs use the app's ASCII expression notation. For cases 27–28, set the derivative order as listed. Case 29 is a partial derivative with respect to `x`; case 30 uses implicit differentiation with dependent variable `y`.

| # | Input / settings | Expected derivative |
|---:|---|---|
| 1 | `7` | `0` |
| 2 | `x` | `1` |
| 3 | `9x` | `9` |
| 4 | `x^5` | `5x^4` |
| 5 | `2x^3-4x+8` | `6x^2-4` |
| 6 | `x^2+x` | `2x+1` |
| 7 | `3*x^4+2*x^2` | `12x^3+4x` |
| 8 | `x*x` | `2x` |
| 9 | `x^2*sin(x)` | `2x sin(x)+x^2 cos(x)` |
| 10 | `sin(x)*e^x` | `e^x(sin(x)+cos(x))` |
| 11 | `x/(x+1)` | `1/(x+1)^2` |
| 12 | `(x^2+1)/x` | `(x^2-1)/x^2` |
| 13 | `sin(x^2)` | `2x cos(x^2)` |
| 14 | `ln(x^2+1)` | `2x/(x^2+1)` |
| 15 | `e^(3x)` | `3e^(3x)` |
| 16 | `2^x` | `2^x ln(2)` |
| 17 | `sin(x)` | `cos(x)` |
| 18 | `cos(x)` | `-sin(x)` |
| 19 | `tan(x)` | `sec(x)^2` |
| 20 | `asin(x)` | `1/sqrt(1-x^2)` |
| 21 | `atan(x)` | `1/(1+x^2)` |
| 22 | `sqrt(x)` | `1/(2sqrt(x))` |
| 23 | `ln(x)` | `1/x` |
| 24 | `log(x)` | `1/(x ln(10))` |
| 25 | `x^x` | `x^x(ln(x)+1)` |
| 26 | `sinh(x)` | `cosh(x)` |
| 27 | `x^4`, order `2` | `12x^2` |
| 28 | `x^5`, order `3` | `60x^2` |
| 29 | `x^2*y+sin(y)`, partial w.r.t. `x` | `2*x*y` |
| 30 | `x^2+y^2=25`, implicit w.r.t. `x` | `dy/dx=-x/y` |

The cases are executable in [`tests/engine.test.js`](./tests/engine.test.js). Outputs are parsed to expression trees and compared using symbolic normalization (commutative/associative sums and products, distributive expansion, and positive integer powers); the game answers do not rely on string matching or sampled numeric equality. The test runner also compares representative derivatives against centered finite differences. Both the app's numerical checks and the test checks are spot checks, not proofs of symbolic correctness.

### Photo OCR test set and limits

The browser harness at [`tests/photo-solver-ocr.html`](./tests/photo-solver-ocr.html) generates 20 synthetic image cases with printed, handwriting-style, tilted, shadowed, dim, and uneven-lighting inputs. It preprocesses each image, runs the same on-device Tesseract.js OCR path, and compares the extracted expression to its expected expression using the engine's symbolic equivalence check. The page reports measured accuracy and lists failed cases; run it over a local static server with an internet connection to load Tesseract.js. This synthetic set is a regression sample, not a representative real-photo or handwriting benchmark.

Measured run (Tesseract.js 5 English, browser, 20 generated inputs): **7/20 semantically correct (35%)**. Cases 3, 4, 5, 6, 8, 9, and 18 passed. Failures: #1 `x^2` → `NG`; #2 `3x^2-4x` → `3x^?-4x`; #7 `e^x` → `e^t`; #10 `1/x` → `11x`; #11 `(x+1)^2` → `(x+1)^`; #12 `x^3+2x` → `x3+2x`; #13 `x^2+y^2=25` → `x2+y^?=25`; #14 `x^2*y` → `x2*y`; #15 tilted `x^2` → `x^`; #16 handwritten `x^2` → `^x°`; #17 handwritten `2x^2` → `find f^'(x) for 2x*`; #19 dim `x^2` → `x2`; #20 uneven-light `x^2` → `x*> at x^=2`. This low score is why OCR remains experimental and requires explicit confirmation.

Known limitations: handwritten fractions and superscripts, stacked fraction reconstruction, page/grid-line removal, ambiguous symbols, and theorem/optimization questions remain unreliable or unsupported. The photo flow explicitly refuses to produce a derivative result for derivative-at-a-point, tangent-line, extrema, Taylor/Maclaurin, L'Hôpital, theorem, and parametric tasks rather than silently solving a different problem. Low-confidence OCR is always a suggestion and requires explicit user confirmation.

### Engine API and verification

`engine.js` remains UI-independent. `parse()` accepts supported LaTeX/ASCII expressions, MathJSON arrays or objects, and expression trees. Every differentiation step exposes `ruleName`, `formulaLatex`, `substitutionLatex`, `resultLatex`, and `hint`, while the existing `rule`, `formula`, `substitution`, and `result` fields remain available for compatibility.

The engine returns both simplified and expanded LaTeX forms, a boxed final form, and five-point centered finite-difference verification for ordinary and parametric differentiation. The workbench displays the expanded form when it differs from the boxed, simplified result. Domain-invalid samples are skipped; verification passes only when all five valid samples agree. The workbench follows the same rule and does not display a verified badge if it cannot complete all five checks.

Additional reusable APIs include `differentiateParametricSecond`, `differentiatePolar`, `differentiateLeibniz`, `differentiatePartial`, `differentiateTotal`, `differentiateAt`, `differentiateLogarithmically`, and `differentiateFirstPrinciples`. `partial.js` reuses the parser and rule database from `engine.js` and exposes `DiffPartial.differentiate()` with ordered-variable sequences, notation parsing, step records, and five-point verification. It also exposes vector, chain-rule, implicit, and application helpers. Clairaut comparison reports whether mixed partials agree symbolically or by numerical checks and states the continuity assumption. First-principles expansion is deliberately limited to polynomial expressions with coefficients independent of the differentiation variable. `analyzeFunction` returns sampled domain intervals, derivative undefined samples, critical points, monotonic intervals, and inflection estimates; those results are explicitly marked numerical approximations rather than symbolic proofs.

For browser-console tests, load the workbench, then run this in DevTools:

```js
const testScript = document.createElement("script");
testScript.src = "tests/engine.browser.test.js";
document.head.appendChild(testScript);
```

The browser scripts require the page's already-loaded `DiffEngine` and `DiffPartial` and report assertion counts to the console. Load `tests/engine.browser.test.js` or `tests/partial.browser.test.js` using the snippet above. Node suites are available with `node tests/engine.test.js` and `node tests/partial.test.js`.

## Draft project report

### Objective

Build a user-friendly virtual simulator for the Math Expo's differential-calculus theme. The project aims to help students connect derivative rules to graphs, real-life models, and interactive practice.

### Tools

- HTML, CSS, and vanilla JavaScript for the static application.
- MathLive for editable math input and its virtual keyboard.
- KaTeX for mathematical notation rendering.
- Plotly.js for interactive function, derivative, tangent, and scenario graphs.
- Tesseract.js for experimental, in-browser OCR.
- Browser `localStorage` for recent problems, theme settings, and quiz leaderboard data.
- GitHub Pages for free static hosting.

### Mathematical methodology

The differentiation engine tokenizes supported expressions and parses them into an expression tree. It differentiates the tree recursively using constant, power, sum, difference, constant-multiple, product (Leibniz), quotient, chain, exponential, logarithmic, trigonometric, inverse-trigonometric, hyperbolic, and inverse-hyperbolic rules. Parametric differentiation computes each coordinate derivative with respect to the shared parameter and divides them. Separate engine methods cover polar, higher parametric, mixed partial, total, Leibniz, point, and polynomial first-principles differentiation. It applies algebraic simplifications to the resulting tree and records the rule's general formula, its substitution, the result, and an explanatory hint for each step.

Higher derivatives are generated by repeatedly differentiating the previous expression. For implicit differentiation, the selected independent variable is differentiated while the single other variable is treated as dependent, then the engine isolates that derivative when the resulting equation is linear in it. Partial differentiation treats non-selected variables as constants. The separate `DiffPartial` module builds mixed partials in the requested order and constructs gradients, Hessians, directional derivatives, Laplacians, total differentials, chain-rule compositions, and implicit partial formulas from the same expression-tree engine.

The numerical verifier compares symbolic derivative values with centered finite-difference estimates using h = 1e-5. It skips samples outside the real-valued domain and only passes after five valid samples agree. Graph critical points and analysis outputs are estimated numerically by scanning for zeros and sign changes in the derivative. These numerical methods support exploration and error detection; they are not proofs.

### Features

- Step-by-step symbolic differentiation with rule explanations and a show/hide control.
- Higher-order, mixed partial derivatives, notation parsing and display toggling, gradients, directional derivatives, Hessians, Laplacians, total differentials, multivariable chain rule, implicit partial formulas, and tangent-plane/linearization helpers; implicit differentiation for supported two-variable equations.
- Parametric differentiation with a dedicated `x(t), y(t)` workbench mode, curve graph, movable parameter point, tangent, and slope readout.
- Function/derivative graph, tangent line, point slider, slope readout, and estimated critical points.
- Floating SVG radial insert wheel with four pages, an outer variants ring, mouse/touch hold gestures, keyboard controls, and a persisted enable setting.
- Five interactive scenarios: motion, profit, tank filling, box optimization, and population growth.
- Timed derivative quiz with levels, score, streak, and a local leaderboard.
- Function/derivative matching, mistake finding, and rule identification.
- Experimental photo OCR with local image preprocessing, crop/rotate controls, OCR confidence flags, and a required reading-confirmation step.
- Dark/light theme, recent-problem history, LaTeX copy control, formula sheet, invalid-input feedback, and numerical checking.

### Screenshots

- `[Screenshot placeholder: Workbench with derivative steps and graph]`
- `[Screenshot placeholder: Real-life scenario with sliders and live plot]`
- `[Screenshot placeholder: Games page showing quiz and leaderboard]`
- `[Screenshot placeholder: Formula sheet in dark theme]`

### Test results

The 30 representative derivative cases in the validation table passed using the engine's parsed-expression comparison. Additional regressions cover LaTeX/MathJSON parsing, reciprocal and inverse-hyperbolic rules, nested chains, logarithmic differentiation, first principles, parametric second derivatives, polar, mixed/total partial derivatives, Leibniz, tangent/normal lines, sampled analysis, and five-point verification. The separate partial suite checks 15 derivative cases, notation forms, five-point verification, vector operations, chain rule, implicit formulas, applications, and surface data; browser-console coverage is in `tests/partial.browser.test.js`. Browser checks also cover the radial wheel and floating MathLive keyboard. Camera access and third-party CDN availability should still be checked on the final deployed site and target devices.

### Radial wheel manual test checklist

- Focus a MathLive field, then hold the right mouse button on the field or an empty area of the calculator, drag outward to the top sector, and confirm it highlights and inserts; verify sector 0 is top, 1 upper-right, 2 right, then clockwise in 45-degree steps. A quick right-click without dragging intentionally cancels in the center dead zone.
- Release inside the center dead zone and confirm the wheel closes without changing the expression.
- Open near each viewport corner and confirm the whole wheel, including page dots, remains visible.
- Press Esc, release outside the wheel, or move the window out of focus; confirm the wheel cancels or closes without a stale insertion.
- Click **Open quick insert wheel** and use arrow keys and Enter; press Ctrl+Space in a focused MathLive field as an alternative. Scroll or press 1–4 during a hold to change pages; confirm selected text is wrapped by function templates.
- Disable **Enable wheel** and confirm the browser context menu returns in the calculator, while right-click outside the calculator remains unaffected.
- Touch and hold a MathLive field for about 500 ms, drag into a sector, and lift to insert; a short tap or movement before the hold threshold should not open the wheel.

### Limitations

- The parser intentionally supports a defined subset of mathematical notation and MathJSON; it is not a full computer algebra system or general LaTeX/MathJSON implementation. Custom keyboard templates with unsupported or ambiguous OCR output still need correction by the user.
- Implicit differentiation supports equations with the selected independent variable and exactly one other dependent variable, and only isolates derivatives that are linear in that dependent derivative.
- Symbolic simplification is conservative; equivalent forms may not always be reduced to the same conventional textbook form.
- The game equivalence helper performs symbolic expression-tree normalization, but is not a complete algebra system; equivalent expressions outside its supported normalization rules can be marked different.
- The plotted critical points are numerical estimates within the visible graph interval. Even-multiplicity roots, discontinuities, and roots outside the interval may be missed.
- Five-point numerical derivative checks are sensitive to domains and finite-difference error and cannot certify a result. The engine's sampled domain, critical-point, monotonicity, and inflection outputs are estimates, not exact symbolic analysis.
- OCR can misread mathematical symbols, exponents, and fractions; every suggestion needs human review.
- Game leaderboard and history are local to one browser and are not shared across devices.
- External CDN libraries need an internet connection.

### Future scope

- Expand the parser and simplifier to support broader LaTeX, more variables, piecewise functions, and more symbolic identities.
- Add user-selectable dependent variables and implicit-curve branch visualization.
- Improve critical-point classification and domain-aware graphing.
- Add accessible step-by-step narration, downloadable reports, and printable worksheets.
- Add offline hosting by bundling vetted library assets locally.
- Add more scenarios, practice sets, and optional classroom progress export without requiring a server.
