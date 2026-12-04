(function (global) {
  "use strict";

  const engine = global.DiffEngine;
  if (!engine) throw new Error("Load engine.js before partial.js.");

  function number(value) { return { type: "number", value: Number(value) }; }
  function variable(name) { return { type: "variable", name: String(name) }; }
  function unary(op, arg) { return { type: "unary", op: op, arg: arg }; }
  function binary(op, left, right) { return { type: "binary", op: op, left: left, right: right }; }
  function isZero(ast) { return ast && ast.type === "number" && ast.value === 0; }
  function isFiniteNumber(value) { return typeof value === "number" && Number.isFinite(value); }

  function simplify(ast) { return engine.simplify(ast); }
  function latex(ast) { return engine.latex(ast); }
  function text(ast) { return engine.toText(ast); }

  function collectVariables(ast, result) {
    const names = result || new Set();
    if (!ast || typeof ast !== "object") return names;
    if (ast.type === "variable") names.add(ast.name);
    else if (ast.type === "unary") collectVariables(ast.arg, names);
    else if (ast.type === "call") {
      collectVariables(ast.arg, names);
      if (ast.base) collectVariables(ast.base, names);
    } else if (ast.type === "binary") {
      collectVariables(ast.left, names);
      collectVariables(ast.right, names);
    }
    return names;
  }

  function makeStep(ruleName, formulaLatex, substitutionLatex, resultLatex, hint) {
    return {
      ruleName: ruleName,
      formulaLatex: formulaLatex,
      substitutionLatex: substitutionLatex,
      resultLatex: resultLatex,
      hint: hint,
      rule: ruleName,
      formula: formulaLatex,
      substitution: substitutionLatex,
      result: resultLatex
    };
  }

  function validateSequence(sequence) {
    if (!sequence.length || sequence.some(function (name) {
      return typeof name !== "string" || !/^[A-Za-z][A-Za-z0-9_]*$/.test(name);
    })) {
      throw new Error("Choose a valid variable name such as x, y, z, or t.");
    }
    return sequence;
  }

  function parseNotation(notation) {
    const source = String(notation || "").trim();
    if (!source) throw new Error("Enter partial-derivative notation such as f_xy or ∂²f/∂x∂y.");
    const compact = source.replace(/\\left|\\right/g, "").replace(/\s+/g, "")
      .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, function (digit) {
        return "^" + String("⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(digit));
      });
    const subscript = compact.match(/f[_\\]\{?([A-Za-z][A-Za-z0-9]*)\}?/i);
    if (subscript) return { variables: subscript[1].split(""), notation: source };

    const derivativeStart = compact.search(/(?:\\partial|∂|\\frac\{?d)/);
    let denominator = derivativeStart >= 0 ? compact.slice(derivativeStart) : compact;
    const fractionStart = compact.indexOf("\\frac{");
    if (fractionStart >= 0) {
      function readGroup(input, openIndex) {
        let depth = 0;
        for (let index = openIndex; index < input.length; index += 1) {
          if (input[index] === "{") depth += 1;
          else if (input[index] === "}") {
            depth -= 1;
            if (depth === 0) return { contents: input.slice(openIndex + 1, index), end: index + 1 };
          }
        }
        throw new Error("Could not read the derivative fraction.");
      }
      const numeratorOpen = compact.indexOf("{", fractionStart);
      const numerator = readGroup(compact, numeratorOpen);
      const denominatorOpen = compact.indexOf("{", numerator.end);
      if (denominatorOpen < 0) throw new Error("Could not read the derivative fraction.");
      denominator = readGroup(compact, denominatorOpen).contents;
    } else {
      const slash = denominator.lastIndexOf("/");
      if (slash >= 0) denominator = denominator.slice(slash + 1);
    }
    const matches = [];
    const variablePattern = /(?:\\partial|∂)\{?([A-Za-z][A-Za-z0-9_]*)\}?(?:\^\{?(\d+)\}?)?/g;
    let match;
    while ((match = variablePattern.exec(denominator)) !== null) {
      const count = match[2] ? Number(match[2]) : 1;
      if (count > 8) throw new Error("Partial-derivative order is limited to 8.");
      for (let i = 0; i < count; i += 1) matches.push(match[1]);
    }
    if (matches.length) return { variables: matches, notation: source };

    const asciiLeibniz = compact.match(/d(?:\^\{?(\d+)\}?)?f\/d([A-Za-z][A-Za-z0-9_]*)(?:\^\{?(\d+)\}?)?/i);
    if (asciiLeibniz) {
      const count = asciiLeibniz[3] ? Number(asciiLeibniz[3]) : (asciiLeibniz[1] ? Number(asciiLeibniz[1]) : 1);
      if (count > 8) throw new Error("Partial-derivative order is limited to 8.");
      return { variables: Array(count).fill(asciiLeibniz[2]), notation: source };
    }
    throw new Error("Could not read the derivative notation. Use f_x, f_xy, ∂f/∂x, or ∂²f/∂x∂y.");
  }

  function expandSequence(sequence) {
    const output = [];
    sequence.forEach(function (name) {
      const repeated = name.match(/^([A-Za-z])\^(\d+)$/);
      if (repeated) {
        const count = Number(repeated[2]);
        if (count > 8) throw new Error("Partial-derivative order is limited to 8.");
        for (let i = 0; i < count; i += 1) output.push(repeated[1]);
      } else {
        output.push(name);
      }
    });
    return validateSequence(output);
  }

  function groupSequence(sequence) {
    const groups = [];
    sequence.forEach(function (name) {
      const last = groups[groups.length - 1];
      if (last && last.name === name) last.count += 1;
      else groups.push({ name: name, count: 1 });
    });
    return groups;
  }

  function notationLatex(sequence, mode) {
    const groups = groupSequence(sequence);
    if (mode === "subscript") return "f_{" + sequence.join("") + "}";
    const total = sequence.length;
    const numerator = total === 1 ? "\\partial f" : "\\partial^{" + total + "}f";
    const denominator = groups.map(function (group) {
      return "\\partial " + group.name + (group.count > 1 ? "^{" + group.count + "}" : "");
    }).join("");
    return "\\frac{" + numerator + "}{" + denominator + "}";
  }

  function derivativeSequence(sourceAst, sequence) {
    let current = sourceAst;
    let previous = sourceAst;
    const steps = [];
    sequence.forEach(function (name, index) {
      const before = current;
      const held = Array.from(collectVariables(before)).filter(function (other) { return other !== name; });
      steps.push(makeStep(
        "Partial derivative " + (index + 1) + " of " + sequence.length,
        "\\frac{\\partial}{\\partial " + name + "}f",
        "Differentiate with respect to " + name + (held.length
          ? ", treating " + held.join(", ") + (held.length === 1 ? " as a constant." : " as constants.")
          : "; there are no other variables to hold constant."),
        latex(before),
        "A partial derivative changes only the selected variable; every other variable is held constant."
      ));
      const differentiated = engine.differentiate(before, { variable: name, partial: true });
      current = differentiated.ast;
      previous = before;
      steps.push.apply(steps, differentiated.steps);
    });
    return { ast: current, previousAst: previous, steps: steps };
  }

  function differentiate(source, options) {
    const settings = options || {};
    const ast = engine.parse(source);
    const found = Array.from(collectVariables(ast));
    const mode = settings.notation === "subscript" ? "subscript" : "leibniz";
    let sequence;
    if (settings.notationInput) sequence = parseNotation(settings.notationInput).variables;
    else if (Array.isArray(settings.variables)) sequence = expandSequence(settings.variables);
    else if (settings.variable) {
      const order = Math.max(1, Math.min(8, Math.floor(Number(settings.order) || 1)));
      sequence = Array(order).fill(settings.variable);
    } else {
      const order = Math.max(1, Math.min(8, Math.floor(Number(settings.order) || 1)));
      sequence = Array(order).fill("x");
    }
    validateSequence(sequence);
    if (settings.variable && sequence.some(function (name) { return name !== settings.variable; }) &&
        !settings.variables && !settings.notationInput) {
      throw new Error("Choose one variable for a repeated partial derivative.");
    }
    const absent = sequence.filter(function (name) { return found.indexOf(name) < 0; });
    if (absent.length) {
      const steps = [
        makeStep(
          "Variable absent",
          "\\frac{\\partial f}{\\partial " + absent[0] + "}=0",
          absent.map(function (name) { return name + " does not occur in " + latex(ast); }).join("; "),
          "0",
          "The expression does not depend on the selected variable, so its partial derivative is zero."
        )
      ];
      const verification = engine.verifyNumerically(ast, number(0), sequence[sequence.length - 1], {
        samples: 5,
        scope: settings.scope || {}
      });
      return {
        ast: number(0),
        latex: "0",
        text: "0",
        steps: steps,
        variables: found,
        differentiationOrder: sequence,
        notation: notationLatex(sequence, mode),
        notationMode: mode,
        absentVariables: absent,
        explanation: "The result is zero because " + absent.join(", ") + " does not appear in the expression.",
        finalLatex: "\\boxed{0}",
        verification: verification
      };
    }
    const outcome = derivativeSequence(ast, sequence);
    const resultLatex = latex(outcome.ast);
    const verificationScope = Object.assign({}, settings.scope || {});
    delete verificationScope[sequence[sequence.length - 1]];
    return {
      ast: outcome.ast,
      latex: resultLatex,
      text: text(outcome.ast),
      steps: outcome.steps,
      variables: found,
      differentiationOrder: sequence,
      notation: notationLatex(sequence, mode),
      notationMode: mode,
      finalLatex: "\\boxed{" + resultLatex + "}",
      expandedLatex: resultLatex,
      verification: engine.verifyNumerically(outcome.previousAst, outcome.ast, sequence[sequence.length - 1], {
        samples: 5,
        scope: verificationScope,
        random: settings.random,
        range: settings.range,
        maxAttempts: settings.maxAttempts
      })
    };
  }

  function substitute(ast, replacements) {
    if (ast.type === "number") return ast;
    if (ast.type === "variable") return Object.prototype.hasOwnProperty.call(replacements, ast.name)
      ? replacements[ast.name]
      : ast;
    if (ast.type === "unary") return unary(ast.op, substitute(ast.arg, replacements));
    if (ast.type === "call") {
      return {
        type: "call",
        name: ast.name,
        arg: substitute(ast.arg, replacements),
        base: ast.base ? substitute(ast.base, replacements) : null
      };
    }
    return binary(ast.op, substitute(ast.left, replacements), substitute(ast.right, replacements));
  }

  function sum(terms) {
    return simplify(terms.reduce(function (left, right) {
      return left === null ? right : binary("+", left, right);
    }, null) || number(0));
  }

  function product(terms) {
    return simplify(terms.reduce(function (left, right) {
      return left === null ? right : binary("*", left, right);
    }, null) || number(1));
  }

  function zeroVerification(ast, variables, options) {
    const settings = options || {};
    const required = Math.max(1, Math.floor(Number(settings.samples) || 5));
    const random = typeof settings.random === "function" ? settings.random : Math.random;
    const range = settings.range || [-2, 2];
    const checks = [];
    const skipped = [];
    let attempts = 0;
    while (checks.length < required && attempts < (settings.maxAttempts || required * 80)) {
      attempts += 1;
      const scope = Object.assign({}, settings.scope || {});
      variables.forEach(function (name) {
        if (!Object.prototype.hasOwnProperty.call(scope, name)) {
          scope[name] = Number(range[0]) + random() * (Number(range[1]) - Number(range[0]));
        }
      });
      try {
        const value = engine.evaluate(ast, scope);
        if (!isFiniteNumber(value)) skipped.push({ scope: scope, reason: "outside the real-valued domain" });
        else checks.push({ scope: scope, value: value, passed: Math.abs(value) <= 1e-6 });
      } catch (error) {
        skipped.push({ scope: scope, reason: error instanceof Error ? error.message : String(error) });
      }
      if (attempts > required * 20 && checks.length === 0) break;
    }
    const passedCount = checks.filter(function (check) { return check.passed; }).length;
    return {
      passed: checks.length === required && passedCount === required,
      required: required,
      valid: checks.length,
      passedCount: passedCount,
      attempts: attempts,
      checks: checks,
      skipped: skipped,
      reason: checks.length !== required
        ? "Could not find " + required + " valid real-domain sample points."
        : (passedCount !== required ? "The numerical residual was nonzero at one or more sample points." : null)
    };
  }

  function gradient(source, variables, options) {
    const names = validateSequence((variables || ["x", "y"]).slice());
    const components = {};
    names.forEach(function (name) {
      components[name] = differentiate(source, { variable: name, notation: "leibniz", scope: options && options.scope });
    });
    return {
      variables: names,
      components: components,
      ast: names.map(function (name) { return components[name].ast; }),
      latex: "\\nabla f=(" + names.map(function (name) { return latex(components[name].ast); }).join(",") + ")",
      verified: names.every(function (name) { return components[name].verification.passed; })
    };
  }

  function gradientAt(source, point, variables) {
    const names = validateSequence((variables || Object.keys(point || {})).slice());
    const grad = gradient(source, names, { scope: point });
    const values = names.map(function (name) {
      if (!Object.prototype.hasOwnProperty.call(point || {}, name)) {
        throw new Error("Provide the point coordinate for “" + name + "”.");
      }
      return engine.evaluate(grad.components[name].ast, point);
    });
    if (values.some(function (value) { return !isFiniteNumber(value); })) {
      throw new Error("The gradient is not defined at the supplied point.");
    }
    return { variables: names, point: point, values: values, verified: grad.verified };
  }

  function verifyDirectional(source, variables, point, direction, expected, options) {
    const settings = options || {};
    const range = settings.range || [-2, 2];
    const h = 1e-5;
    const checks = [];
    const skipped = [];
    const random = typeof settings.random === "function" ? settings.random : Math.random;
    let attempts = 0;
    while (checks.length < 5 && attempts < 400) {
      attempts += 1;
      const scope = Object.assign({}, point || {});
      variables.forEach(function (name) {
        scope[name] = Number(range[0]) + random() * (Number(range[1]) - Number(range[0]));
      });
      try {
        const plus = Object.assign({}, scope);
        const minus = Object.assign({}, scope);
        variables.forEach(function (name, index) {
          plus[name] += h * direction[index];
          minus[name] -= h * direction[index];
        });
        const finiteDifference = (engine.evaluate(source, plus) - engine.evaluate(source, minus)) / (2 * h);
        const symbolic = engine.evaluate(expected, scope);
        const error = Math.abs(symbolic - finiteDifference);
        if (!isFiniteNumber(symbolic) || !isFiniteNumber(finiteDifference)) {
          skipped.push({ scope: scope, reason: "outside the real-valued domain" });
        } else {
          checks.push({ scope: scope, symbolic: symbolic, finiteDifference: finiteDifference, absoluteError: error,
            passed: error <= 1e-4 * Math.max(1, Math.abs(symbolic)) });
        }
      } catch (error) {
        skipped.push({ scope: scope, reason: error instanceof Error ? error.message : String(error) });
      }
    }
    return {
      passed: checks.length === 5 && checks.every(function (check) { return check.passed; }),
      required: 5,
      valid: checks.length,
      checks: checks,
      skipped: skipped,
      reason: checks.length < 5 ? "Could not find five valid directional samples." : null
    };
  }

  function directionalDerivative(source, variables, point, direction, options) {
    const names = validateSequence((variables || ["x", "y"]).slice());
    if (!Array.isArray(direction) || direction.length !== names.length ||
        direction.some(function (value) { return !Number.isFinite(Number(value)); })) {
      throw new Error("Provide one finite direction component for each variable.");
    }
    const norm = Math.sqrt(direction.reduce(function (total, value) { return total + Number(value) * Number(value); }, 0));
    if (norm === 0) throw new Error("The direction vector cannot be zero.");
    const unit = direction.map(function (value) { return Number(value) / norm; });
    const grad = gradient(source, names, { scope: point });
    const dotTerms = grad.ast.map(function (component, index) {
      return simplify(binary("*", component, number(unit[index])));
    });
    const ast = sum(dotTerms);
    const scope = Object.assign({}, point || {});
    const componentsAtPoint = names.map(function (name, index) {
      if (!Object.prototype.hasOwnProperty.call(scope, name)) throw new Error("Provide the point coordinate for “" + name + "”.");
      return engine.evaluate(grad.components[name].ast, scope) * unit[index];
    });
    const value = componentsAtPoint.reduce(function (total, term) { return total + term; }, 0);
    const verification = verifyDirectional(engine.parse(source), names, point || {}, unit, ast, options);
    const steps = [
      makeStep(
        "Normalize direction vector",
        "\\hat{u}=\\frac{u}{\\|u\\|}",
        "\\hat{u}=\\frac{(" + direction.join(",") + ")}{\\sqrt{" + direction.map(function (part) {
          return Number(part) + "^2";
        }).join("+") + "}}=(" + unit.map(function (part) { return Number(part.toPrecision(6)); }).join(",") + ")",
        "(" + unit.map(function (part) { return Number(part.toPrecision(6)); }).join(",") + ")",
        "A directional derivative uses a unit vector so the result measures change per unit distance."
      ),
      makeStep(
        "Directional derivative",
        "D_{\\hat{u}}f=\\nabla f\\cdot\\hat{u}",
        "D_{\\hat{u}}f=(" + grad.ast.map(latex).join(",") + ")\\cdot(" + unit.map(function (part) {
          return Number(part.toPrecision(6));
        }).join(",") + ")",
        latex(ast),
        "Take the dot product of the gradient and the normalized direction."
      )
    ];
    return {
      ast: ast,
      latex: latex(ast),
      value: value,
      gradient: grad,
      unitDirection: unit,
      steps: steps,
      verification: verification
    };
  }

  function determinant(matrix) {
    if (matrix.length === 2) {
      return simplify(binary("-", binary("*", matrix[0][0], matrix[1][1]), binary("*", matrix[0][1], matrix[1][0])));
    }
    if (matrix.length === 3) {
      return simplify(binary("+",
        binary("-", binary("*", matrix[0][0], binary("-", binary("*", matrix[1][1], matrix[2][2]), binary("*", matrix[1][2], matrix[2][1]))),
          binary("*", matrix[0][1], binary("-", binary("*", matrix[1][0], matrix[2][2]), binary("*", matrix[1][2], matrix[2][0])))),
        binary("*", matrix[0][2], binary("-", binary("*", matrix[1][0], matrix[2][1]), binary("*", matrix[1][1], matrix[2][0])))));
    }
    throw new Error("Hessian determinants are supported for two or three variables.");
  }

  function hessian(source, variables, options) {
    const names = validateSequence((variables || ["x", "y"]).slice());
    if (names.length < 2 || names.length > 3) throw new Error("Choose two or three variables for a Hessian matrix.");
    const matrix = names.map(function (row) {
      return names.map(function (column) {
        return differentiate(source, { variables: [row, column], scope: options && options.scope });
      });
    });
    const astMatrix = matrix.map(function (row) { return row.map(function (entry) { return entry.ast; }); });
    const det = determinant(astMatrix);
    return {
      variables: names,
      components: matrix,
      ast: astMatrix,
      latex: "\\begin{pmatrix}" + astMatrix.map(function (row) {
        return row.map(latex).join("&");
      }).join("\\\\") + "\\end{pmatrix}",
      determinantAst: det,
      determinantLatex: latex(det),
      verified: matrix.every(function (row) {
        return row.every(function (entry) { return entry.verification.passed; });
      })
    };
  }

  function compareMixedPartials(source, variables, options) {
    const names = validateSequence((variables || ["x", "y"]).slice());
    if (names.length !== 2 || names[0] === names[1]) {
      throw new Error("Choose two distinct variables to compare mixed partials.");
    }
    const xy = differentiate(source, { variables: names, scope: options && options.scope });
    const yx = differentiate(source, { variables: names.slice().reverse(), scope: options && options.scope });
    const found = Array.from(collectVariables(engine.parse(source)));
    const symbolicallyEqual = engine.equivalent(xy.ast, yx.ast);
    const verification = zeroVerification(simplify(binary("-", xy.ast, yx.ast)), found, options);
    return {
      variables: names,
      xy: xy,
      yx: yx,
      symbolicallyEqual: symbolicallyEqual,
      verification: verification,
      continuousAssumption: "Clairaut's theorem applies where the second partial derivatives are continuous.",
      warning: verification.passed
        ? null
        : "The mixed partials did not agree at all valid numerical checks."
    };
  }

  function laplacian(source, variables, options) {
    const names = validateSequence((variables || ["x", "y", "z"]).slice());
    const diagonal = names.map(function (name) {
      return differentiate(source, { variables: [name, name], scope: options && options.scope });
    });
    const ast = sum(diagonal.map(function (result) { return result.ast; }));
    const variablesFound = Array.from(collectVariables(engine.parse(source)));
    const verification = zeroVerification(ast, variablesFound, options);
    return {
      ast: ast,
      latex: "\\nabla^2f=" + latex(ast),
      components: diagonal,
      satisfiesLaplace: isZero(simplify(ast)),
      verification: verification
    };
  }

  function totalDifferential(source, variables, options) {
    const names = validateSequence((variables || ["x", "y", "z"]).slice());
    const grad = gradient(source, names, options);
    return {
      gradient: grad,
      latex: "df=" + names.map(function (name) {
        return latex(grad.components[name].ast) + "\\,d" + name;
      }).join("+"),
      verified: grad.verified
    };
  }

  function multivariableChain(source, mappings, parameters, options) {
    const relations = mappings || {};
    const params = validateSequence((parameters || ["t"]).slice());
    const names = Object.keys(relations);
    if (!names.length) throw new Error("Provide the dependent-variable mappings for the multivariable chain rule.");
    const ast = engine.parse(source);
    const partials = {};
    names.forEach(function (name) {
      partials[name] = differentiate(ast, { variable: name, scope: options && options.scope });
    });
    const tree = { dependent: "f", dependsOn: names.map(function (name) {
      return { variable: name, expression: String(relations[name]) };
    }) };
    const outputs = {};
    params.forEach(function (parameter) {
      const terms = [];
      const steps = [];
      names.forEach(function (name) {
        const mappedAst = engine.parse(relations[name]);
        const partialAtPath = substitute(partials[name].ast, Object.keys(relations).reduce(function (replacement, key) {
          replacement[key] = engine.parse(relations[key]);
          return replacement;
        }, {}));
        const rate = engine.differentiate(mappedAst, { variable: parameter, partial: true });
        terms.push(simplify(binary("*", partialAtPath, rate.ast)));
        steps.push.apply(steps, partials[name].steps.concat(rate.steps));
      });
      const resultAst = sum(terms);
      const composed = substitute(ast, Object.keys(relations).reduce(function (replacement, key) {
        replacement[key] = engine.parse(relations[key]);
        return replacement;
      }, {}));
      const stepsLast = makeStep(
        "Multivariable chain rule",
        "\\frac{df}{d" + parameter + "}=\\sum_i\\frac{\\partial f}{\\partial x_i}\\frac{dx_i}{d" + parameter + "}",
        names.map(function (name) {
          return "\\frac{\\partial f}{\\partial " + name + "}\\frac{d" + name + "}{d" + parameter;
        }).join("+"),
        latex(resultAst),
        "Follow the dependency tree and sum the rate contributions along each branch."
      );
      stepsLast.substitutionLatex += "}";
      stepsLast.substitution += "}";
      steps.push(stepsLast);
      outputs[parameter] = {
        ast: resultAst,
        latex: latex(resultAst),
        steps: steps,
        verification: engine.verifyNumerically(composed, resultAst, parameter, {
          samples: 5,
          scope: options && options.scope
        })
      };
    });
    return { outputs: outputs, dependencyTree: tree };
  }

  function implicitPartials(equation, dependent, independent, point) {
    const z = dependent || "z";
    const xs = validateSequence((independent || ["x", "y"]).slice());
    const relation = engine.parse(equation);
    if (relation.type !== "binary" || relation.op !== "=") {
      throw new Error("Enter an implicit equation such as F(x,y,z)=0.");
    }
    const F = simplify(binary("-", relation.left, relation.right));
    if (point) {
      const relationValue = engine.evaluate(F, point);
      if (!isFiniteNumber(relationValue) || Math.abs(relationValue) > 1e-8) {
        throw new Error("The supplied point must be finite and satisfy the implicit equation F=0.");
      }
    }
    const dependentDerivative = differentiate(F, { variable: z });
    const outputs = {};
    xs.forEach(function (name) {
      const numerator = differentiate(F, { variable: name });
      const denominatorValue = point ? engine.evaluate(dependentDerivative.ast, point) : null;
      if (isZero(simplify(dependentDerivative.ast)) || denominatorValue === 0) {
        throw new Error("The implicit denominator F_" + z + " is zero; the partial derivative cannot be isolated.");
      }
      if (point && !isFiniteNumber(denominatorValue)) {
        throw new Error("F_" + z + " must be finite and nonzero at the supplied point.");
      }
      const resultAst = simplify(binary("/", unary("-", numerator.ast), dependentDerivative.ast));
      outputs[name] = {
        ast: resultAst,
        latex: "\\frac{\\partial " + z + "}{\\partial " + name + "}=" + latex(resultAst),
        numerator: numerator,
        denominator: dependentDerivative
      };
    });
    return {
      F: F,
      dependent: z,
      independent: xs,
      outputs: outputs,
      steps: [makeStep(
        "Implicit partial differentiation",
        "\\frac{\\partial z}{\\partial x}=-\\frac{F_x}{F_z}",
        "F_z\\ne 0;\\quad \\frac{\\partial z}{\\partial x}=-\\frac{F_x}{F_z}",
        xs.map(function (name) { return outputs[name].latex; }).join(",\\quad "),
        "Differentiate F=0 with respect to one independent variable while holding the others constant, then divide by F_z."
      )],
      denominatorNonzero: point ? true : null,
      denominatorAssumption: "The formula requires F_" + z + " ≠ 0.",
      verification: { passed: false, required: 5, valid: 0, reason: "Implicit verification needs valid points on the selected relation branch." }
    };
  }

  function tangentPlane(source, point, variables) {
    const names = validateSequence((variables || ["x", "y"]).slice());
    if (names.length !== 2) throw new Error("A tangent plane currently requires exactly two independent variables.");
    const ast = engine.parse(source);
    const grad = gradientAt(ast, point, names);
    const f0 = engine.evaluate(ast, point);
    const terms = names.map(function (name, index) {
      return binary("*", number(grad.values[index]), binary("-", variable(name), number(Number(point[name]))));
    });
    const planeAst = simplify(binary("+", number(f0), sum(terms)));
    return {
      ast: planeAst,
      value: f0,
      gradient: grad,
      latex: "z-" + latex(number(f0)) + "=" + terms.map(latex).join("+"),
      expandedLatex: "z=" + latex(planeAst),
      verification: grad.verified
    };
  }

  function normalLine(source, point, variables) {
    const names = validateSequence((variables || ["x", "y"]).slice());
    if (names.length !== 2) throw new Error("A surface normal line requires exactly two independent variables.");
    const grad = gradientAt(source, point, names);
    const zValue = engine.evaluate(engine.parse(source), point);
    const direction = [-grad.values[0], -grad.values[1], 1];
    return {
      point: [Number(point[names[0]]), Number(point[names[1]]), zValue],
      direction: direction,
      latex: "\\left(" + names[0] + "," + names[1] + ",z\\right)=(" +
        [point[names[0]], point[names[1]], zValue].join(",") + ")+s(" + direction.join(",") + ")",
      verification: grad.verified
    };
  }

  function linearization(source, point, target, variables) {
    const names = validateSequence((variables || ["x", "y"]).slice());
    const plane = tangentPlane(source, point, names);
    const estimateScope = Object.assign({}, target || {});
    const estimate = engine.evaluate(plane.ast, estimateScope);
    const actual = engine.evaluate(engine.parse(source), estimateScope);
    return {
      ast: plane.ast,
      latex: plane.expandedLatex,
      estimate: estimate,
      actual: actual,
      absoluteError: Math.abs(actual - estimate),
      point: point,
      target: target,
      verification: plane.verification
    };
  }

  function classifyCriticalPoint(source, point, variables) {
    const names = validateSequence((variables || ["x", "y"]).slice());
    if (names.length !== 2) throw new Error("The second derivative test currently supports two variables.");
    const second = hessian(source, names, { scope: point });
    const fxx = engine.evaluate(second.ast[0][0], point);
    const fyy = engine.evaluate(second.ast[1][1], point);
    const fxy = engine.evaluate(second.ast[0][1], point);
    const D = fxx * fyy - fxy * fxy;
    let classification = "inconclusive";
    if (D > 1e-8 && fxx > 0) classification = "local minimum";
    else if (D > 1e-8 && fxx < 0) classification = "local maximum";
    else if (D < -1e-8) classification = "saddle point";
    return { point: point, D: D, fxx: fxx, fyy: fyy, fxy: fxy, classification: classification };
  }

  function findCriticalPoints(source, options) {
    const settings = options || {};
    const names = validateSequence((settings.variables || ["x", "y"]).slice());
    if (names.length !== 2) throw new Error("Critical-point solving currently supports two variables.");
    const range = settings.range || [-3, 3];
    const seeds = Math.max(2, Math.min(10, Math.floor(Number(settings.seeds) || 5)));
    const grad = names.map(function (name) { return differentiate(source, { variable: name }); });
    const H = names.map(function (row) {
      return names.map(function (column) {
        return differentiate(source, { variables: [row, column] });
      });
    });
    function evaluate(ast, scope) {
      try { return engine.evaluate(ast, scope); } catch (_error) { return NaN; }
    }
    const found = [];
    for (let i = 0; i < seeds; i += 1) {
      for (let j = 0; j < seeds; j += 1) {
        const point = {};
        point[names[0]] = Number(range[0]) + (Number(range[1]) - Number(range[0])) * i / (seeds - 1);
        point[names[1]] = Number(range[0]) + (Number(range[1]) - Number(range[0])) * j / (seeds - 1);
        let converged = false;
        for (let iteration = 0; iteration < 30; iteration += 1) {
          const g0 = evaluate(grad[0].ast, point);
          const g1 = evaluate(grad[1].ast, point);
          const h00 = evaluate(H[0][0].ast, point);
          const h01 = evaluate(H[0][1].ast, point);
          const h10 = evaluate(H[1][0].ast, point);
          const h11 = evaluate(H[1][1].ast, point);
          const det = h00 * h11 - h01 * h10;
          if (![g0, g1, det].every(Number.isFinite) || Math.abs(det) < 1e-10) break;
          if (Math.hypot(g0, g1) < 1e-8) { converged = true; break; }
          const dx = (h11 * g0 - h01 * g1) / det;
          const dy = (-h10 * g0 + h00 * g1) / det;
          point[names[0]] -= dx;
          point[names[1]] -= dy;
          if (![point[names[0]], point[names[1]]].every(Number.isFinite) ||
              point[names[0]] < Number(range[0]) - 1 || point[names[0]] > Number(range[1]) + 1 ||
              point[names[1]] < Number(range[0]) - 1 || point[names[1]] > Number(range[1]) + 1) break;
        }
        if (!converged) {
          converged = Math.hypot(evaluate(grad[0].ast, point), evaluate(grad[1].ast, point)) < 1e-6;
        }
        if (!converged || found.some(function (item) {
          return Math.hypot(item.point[names[0]] - point[names[0]], item.point[names[1]] - point[names[1]]) < 1e-4;
        })) continue;
        const classification = classifyCriticalPoint(source, point, names);
        found.push({ point: point, value: evaluate(engine.parse(source), point), classification: classification.classification,
          determinant: classification.D, fxx: classification.fxx });
      }
    }
    return { points: found, approximate: true, range: range,
      note: "Numerical Newton search depends on the seed grid and may miss critical points." };
  }

  function lagrangeSystem(objective, constraint, variables, level, point) {
    const names = validateSequence((variables || ["x", "y"]).slice());
    const f = engine.parse(objective);
    const g = engine.parse(constraint);
    const multiplier = variable("lambda");
    const equations = names.map(function (name) {
      const fx = differentiate(f, { variable: name });
      const gx = differentiate(g, { variable: name });
      return simplify(binary("-", fx.ast, binary("*", multiplier, gx.ast)));
    });
    equations.push(simplify(binary("-", g, number(Number(level)))));
    const residual = point ? equations.map(function (equation) {
      const scope = Object.assign({}, point, { lambda: Number(point.lambda) || 0 });
      return engine.evaluate(equation, scope);
    }) : null;
    return {
      variables: names,
      equations: equations,
      latex: equations.map(function (equation, index) {
        return latex(equation) + (index < names.length ? "=0" : "=0");
      }),
      residual: residual,
      verified: residual ? residual.every(function (value) { return Math.abs(value) < 1e-6; }) : false
    };
  }

  function eulerHomogeneousCheck(source, degree, variables, options) {
    const names = validateSequence((variables || ["x", "y"]).slice());
    const f = engine.parse(source);
    const terms = names.map(function (name) {
      return binary("*", variable(name), differentiate(f, { variable: name }).ast);
    });
    const weightedSum = sum(terms);
    const degreeMultiple = simplify(binary("*", number(Number(degree)), f));
    const residual = simplify(binary("-", weightedSum, degreeMultiple));
    return {
      ast: residual,
      latex: "\\sum_i x_i f_{x_i}-nf=" + latex(residual),
      homogeneous: engine.equivalent(weightedSum, degreeMultiple),
      verification: zeroVerification(residual, Array.from(collectVariables(f)), options)
    };
  }

  function surfaceData(source, options) {
    const settings = options || {};
    const variables = validateSequence((settings.variables || ["x", "y"]).slice());
    if (variables.length !== 2) throw new Error("Surface data requires exactly two variables.");
    const xRange = settings.xRange || [-5, 5];
    const yRange = settings.yRange || [-5, 5];
    const resolution = Math.max(10, Math.min(100, Math.floor(Number(settings.resolution) || 35)));
    const xValues = [];
    const yValues = [];
    const zValues = [];
    for (let i = 0; i < resolution; i += 1) {
      xValues.push(Number(xRange[0]) + (Number(xRange[1]) - Number(xRange[0])) * i / (resolution - 1));
      yValues.push(Number(yRange[0]) + (Number(yRange[1]) - Number(yRange[0])) * i / (resolution - 1));
    }
    xValues.forEach(function (x) {
      const row = [];
      yValues.forEach(function (y) {
        const scope = Object.assign({}, settings.scope || {});
        scope[variables[0]] = x;
        scope[variables[1]] = y;
        try {
          const value = engine.evaluate(engine.parse(source), scope);
          row.push(isFiniteNumber(value) ? value : null);
        } catch (_error) {
          row.push(null);
        }
      });
      zValues.push(row);
    });
    const result = {
      variables: variables,
      x: xValues,
      y: yValues,
      z: zValues,
      surfaceTrace: { type: "surface", x: xValues, y: yValues, z: zValues },
      contourTrace: { type: "contour", x: xValues, y: yValues, z: zValues, contours: { coloring: "heatmap" } }
    };
    if (settings.point) {
      const gradientAtPoint = gradientAt(source, settings.point, variables);
      const centerValue = engine.evaluate(engine.parse(source), settings.point);
      const tangentValues = xValues.map(function (x) {
        return yValues.map(function (y) {
          return centerValue +
            gradientAtPoint.values[0] * (x - Number(settings.point[variables[0]])) +
            gradientAtPoint.values[1] * (y - Number(settings.point[variables[1]]));
        });
      });
      result.tangentPlaneTrace = {
        type: "surface",
        x: xValues,
        y: yValues,
        z: tangentValues,
        opacity: 0.55,
        name: "Tangent plane"
      };
      result.gradientAtPoint = gradientAtPoint;
      result.gradientTrace = {
        type: "scatter",
        mode: "lines+markers",
        x: [Number(settings.point[variables[0]]), Number(settings.point[variables[0]]) + gradientAtPoint.values[0]],
        y: [Number(settings.point[variables[1]]), Number(settings.point[variables[1]]) + gradientAtPoint.values[1]],
        name: "Gradient"
      };
    }
    if (Array.isArray(settings.criticalPoints) && settings.criticalPoints.length) {
      const colors = {
        "local minimum": "#38a169",
        "local maximum": "#d64550",
        "saddle point": "#8b5cf6"
      };
      const criticalPoints = settings.criticalPoints.filter(function (entry) {
        return entry && entry.point && variables.every(function (name) {
          return Number.isFinite(Number(entry.point[name]));
        });
      });
      result.criticalTrace = {
        type: "scatter3d",
        mode: "markers",
        x: criticalPoints.map(function (entry) { return Number(entry.point[variables[0]]); }),
        y: criticalPoints.map(function (entry) { return Number(entry.point[variables[1]]); }),
        z: criticalPoints.map(function (entry) {
          const scope = Object.assign({}, settings.scope || {});
          scope[variables[0]] = Number(entry.point[variables[0]]);
          scope[variables[1]] = Number(entry.point[variables[1]]);
          return engine.evaluate(engine.parse(source), scope);
        }),
        marker: {
          size: 5,
          color: criticalPoints.map(function (entry) { return colors[entry.classification] || "#737991"; })
        },
        text: criticalPoints.map(function (entry) { return entry.classification || "critical point"; }),
        name: "Critical points"
      };
    }
    return result;
  }

  function scenarioModels() {
    return [
      {
        name: "Temperature on a plate",
        story: "Estimate how quickly temperature changes as you move east or north across a warm plate.",
        expression: "100*exp(-0.2*(x^2+y^2))",
        variables: ["x", "y"],
        workedDerivatives: ["-40*x*exp(-0.2*(x^2+y^2))", "-40*y*exp(-0.2*(x^2+y^2))"]
      },
      {
        name: "Cylinder volume",
        story: "Measure how small radius and height changes affect a cylinder's volume.",
        expression: "pi*r^2*h",
        variables: ["r", "h"],
        workedDerivatives: ["2*pi*r*h", "pi*r^2"]
      },
      {
        name: "Ideal gas pressure",
        story: "Explore how pressure changes with temperature and volume while n and R stay fixed.",
        expression: "n*R*T/V",
        variables: ["T", "V"],
        workedDerivatives: ["n*R/V", "-n*R*T/V^2"]
      },
      {
        name: "Cobb-Douglas production",
        story: "Compare marginal output from capital and labour while holding other inputs fixed.",
        expression: "A*K^a*L^b",
        variables: ["K", "L"],
        workedDerivatives: ["A*a*K^(a-1)*L^b", "A*b*K^a*L^(b-1)"]
      },
      {
        name: "Two-product profit",
        story: "Find marginal profit for two products, accounting for their shared cost term.",
        expression: "p1*q1-c1*q1^2+p2*q2-c2*q2^2-c12*q1*q2",
        variables: ["q1", "q2"],
        workedDerivatives: ["p1-2*c1*q1-c12*q2", "p2-2*c2*q2-c12*q1"]
      },
      {
        name: "Hill slope",
        story: "Use the gradient to find the steepest uphill direction on a simple hill.",
        expression: "100-0.1*(x^2+y^2)",
        variables: ["x", "y"],
        workedDerivatives: ["-0.2*x", "-0.2*y"]
      }
    ];
  }

  global.DiffPartial = {
    parse: engine.parse,
    detectVariables: function (source) { return Array.from(collectVariables(engine.parse(source))); },
    parseNotation: parseNotation,
    notationLatex: notationLatex,
    differentiate: differentiate,
    gradient: gradient,
    gradientAt: gradientAt,
    directionalDerivative: directionalDerivative,
    hessian: hessian,
    compareMixedPartials: compareMixedPartials,
    laplacian: laplacian,
    totalDifferential: totalDifferential,
    multivariableChain: multivariableChain,
    implicitPartials: implicitPartials,
    tangentPlane: tangentPlane,
    normalLine: normalLine,
    linearization: linearization,
    classifyCriticalPoint: classifyCriticalPoint,
    findCriticalPoints: findCriticalPoints,
    lagrangeSystem: lagrangeSystem,
    eulerHomogeneousCheck: eulerHomogeneousCheck,
    surfaceData: surfaceData,
    scenarioModels: scenarioModels
  };
}(window));
