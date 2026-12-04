(function (global) {
  "use strict";

  const FUNCTIONS = new Set([
    "sin", "cos", "tan", "sec", "csc", "cot", "asin", "acos", "atan",
    "arcsin", "arccos", "arctan", "acot", "arccot", "asec", "arcsec",
    "acsc", "arccsc", "sinh", "cosh", "tanh", "coth", "sech", "csch",
    "asinh", "acosh", "atanh", "ln", "log", "sqrt", "exp", "abs"
  ]);
  const PRECEDENCE = { "=": 1, "+": 2, "-": 2, "*": 3, "/": 3, "^": 4 };

  function number(value) { return { type: "number", value: Number(value) }; }
  function variable(name) { return { type: "variable", name: String(name) }; }
  function unary(op, arg) { return { type: "unary", op: op, arg: arg }; }
  function binary(op, left, right) { return { type: "binary", op: op, left: left, right: right }; }
  function call(name, arg, base) { return { type: "call", name: name, arg: arg, base: base || null }; }
  function isAst(value) {
    return Boolean(value && typeof value === "object" &&
      ((value.type === "number" && Number.isFinite(value.value)) ||
       (value.type === "variable" && typeof value.name === "string") ||
       (value.type === "unary" && value.arg) ||
       (value.type === "binary" && value.left && value.right) ||
       (value.type === "call" && value.arg)));
  }
  function isNumber(node, value) { return node && node.type === "number" && (value === undefined || node.value === value); }
  function isZero(node) { return isNumber(node, 0); }
  function isOne(node) { return isNumber(node, 1); }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function expressionKey(node) {
    if (node.type === "number") return "n:" + node.value;
    if (node.type === "variable") return "v:" + node.name;
    if (node.type === "unary") return "u:" + node.op + expressionKey(node.arg);
    if (node.type === "call") return "c:" + node.name + "(" + expressionKey(node.arg) + ")" + (node.base ? "_" + expressionKey(node.base) : "");
    if (node.type === "binary") {
      if (node.op === "*") {
        const factors = [];
        function collect(factor) {
          if (factor.type === "binary" && factor.op === "*") {
            collect(factor.left);
            collect(factor.right);
          } else if (factor.type === "binary" && factor.op === "^" && isNumber(factor.right) &&
            Number.isInteger(factor.right.value) && factor.right.value > 0 && factor.right.value <= 16) {
            for (let i = 0; i < factor.right.value; i += 1) factors.push(expressionKey(factor.left));
          } else {
            factors.push(expressionKey(factor));
          }
        }
        collect(node);
        return "b:*(" + factors.sort().join(",") + ")";
      }
      if (node.op === "^" && isNumber(node.right) && Number.isInteger(node.right.value) &&
        node.right.value > 0 && node.right.value <= 16) {
        const factors = [];
        for (let i = 0; i < node.right.value; i += 1) factors.push(expressionKey(node.left));
        return "b:*(" + factors.sort().join(",") + ")";
      }
      const left = expressionKey(node.left);
      const right = expressionKey(node.right);
      return "b:" + node.op + "(" + left + "," + right + ")";
    }
    return "";
  }

  function combineAdditive(node) {
    const terms = new Map();
    function splitFactors(term) {
      if (term.type === "unary" && term.op === "-") {
        const inner = splitFactors(term.arg);
        inner.coefficient *= -1;
        return inner;
      }
      if (term.type === "number") return { coefficient: term.value, symbolic: [] };
      if (term.type === "binary" && term.op === "*") {
        const left = splitFactors(term.left);
        const right = splitFactors(term.right);
        return { coefficient: left.coefficient * right.coefficient, symbolic: left.symbolic.concat(right.symbolic) };
      }
      return { coefficient: 1, symbolic: [term] };
    }
    function visit(term, sign) {
      if (term.type === "binary" && term.op === "+") {
        visit(term.left, sign);
        visit(term.right, sign);
        return;
      }
      if (term.type === "binary" && term.op === "-") {
        visit(term.left, sign);
        visit(term.right, -sign);
        return;
      }
      const factors = splitFactors(term);
      const coefficient = factors.coefficient * sign;
      const expression = factors.symbolic.reduce(function (accumulator, factor) {
        return accumulator === null ? factor : binary("*", accumulator, factor);
      }, null);
      const key = expression === null ? "constant" : expressionKey(expression);
      const previous = terms.get(key);
      terms.set(key, {
        coefficient: (previous ? previous.coefficient : 0) + coefficient,
        expression: expression || number(1)
      });
    }
    visit(node, 1);
    const result = [];
    terms.forEach(function (term, key) {
      if (term.coefficient === 0) return;
      if (key === "constant") {
        result.push(number(term.coefficient));
      } else if (term.coefficient === 1) {
        result.push(term.expression);
      } else if (term.coefficient === -1) {
        result.push(unary("-", term.expression));
      } else {
        result.push(binary("*", number(term.coefficient), term.expression));
      }
    });
    if (!result.length) return number(0);
    let combined = result[0];
    for (let i = 1; i < result.length; i += 1) {
      const next = result[i];
      if (next.type === "number" && next.value < 0) combined = binary("-", combined, number(-next.value));
      else if (next.type === "unary" && next.op === "-") combined = binary("-", combined, next.arg);
      else combined = binary("+", combined, next);
    }
    return combined;
  }

  function convertLatexGroups(source) {
    let output = "";
    let index = 0;
    function readGroup(start) {
      if (source[start] !== "{") throw new Error("Expected a braced argument after a LaTeX command.");
      let depth = 1;
      let end = start + 1;
      while (end < source.length && depth) {
        if (source[end] === "{") depth += 1;
        if (source[end] === "}") depth -= 1;
        end += 1;
      }
      if (depth) throw new Error("A LaTeX argument is missing a closing brace.");
      return { value: source.slice(start + 1, end - 1), end: end };
    }
    while (index < source.length) {
      const command = source.slice(index).match(/^\\(dfrac|tfrac|frac|sqrt)\b/);
      if (!command) {
        output += source[index];
        index += 1;
        continue;
      }
      const name = command[1];
      let cursor = index + command[0].length;
      if (name === "sqrt" && source[cursor] === "[") {
        const closing = source.indexOf("]", cursor + 1);
        if (closing < 0) throw new Error("A LaTeX root index is missing its closing bracket.");
        const degree = source.slice(cursor + 1, closing);
        const radicand = readGroup(closing + 1);
        output += "(" + convertLatexGroups(radicand.value) + ")^(1/(" + degree + "))";
        index = radicand.end;
        continue;
      }
      const first = readGroup(cursor);
      if (name === "sqrt") {
        output += "sqrt(" + convertLatexGroups(first.value) + ")";
        index = first.end;
      } else {
        const second = readGroup(first.end);
        output += "(" + convertLatexGroups(first.value) + ")/(" + convertLatexGroups(second.value) + ")";
        index = second.end;
      }
    }
    return output;
  }

  function normalizeInput(source) {
    let text = String(source == null ? "" : source).trim();
    if (!text) throw new Error("Enter a function before differentiating.");
    text = convertLatexGroups(text);
    text = text
      .replace(/\\left|\\right/g, "")
      .replace(/\\log_\{([^{}]+)\}/g, "log_$1")
      .replace(/\\operatorname\{(arccot|arcsec|arccsc|coth|sech|csch|asinh|acosh|atanh)\}/g, "$1")
      .replace(/\\sqrt\[([^\]]+)\]\{([^{}]+)\}/g, "($2)^(1/($1))")
      .replace(/root\(([^()]+)\)\(([^()]+)\)/g, "($2)^(1/($1))")
      .replace(/\\cdot|\\times/g, "*")
      .replace(/[×·∗]/g, "*")
      .replace(/π/g, "pi")
      .replace(/\\pi/g, "pi")
      .replace(/\\infty/g, "infinity")
      .replace(/\\(sin|cos|tan|sec|csc|cot|arcsin|arccos|arctan|arccot|arcsec|arccsc|sinh|cosh|tanh|coth|sech|csch|asinh|acosh|atanh|ln|log|exp)/g, "$1")
      .replace(/\\sqrt\s*\{([^{}]+)\}/g, "sqrt($1)")
      .replace(/\|([^|]+)\|/g, "abs($1)")
      .replace(/[{}]/g, function (brace) { return brace === "{" ? "(" : ")"; })
      .replace(/\s+/g, "");
    return text;
  }

  function fromMathJSON(value) {
    if (typeof value === "number") return number(value);
    if (typeof value === "string") {
      if (value === "Pi" || value.toLowerCase() === "pi") return number(Math.PI);
      if (value === "ExponentialE" || value.toLowerCase() === "e") return number(Math.E);
      if (/^-?\d+(?:\.\d+)?$/.test(value)) return number(Number(value));
      const rational = value.match(/^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
      if (rational) {
        if (Number(rational[2]) === 0) throw new Error("Division by zero is undefined.");
        return number(Number(rational[1]) / Number(rational[2]));
      }
      if (/^[A-Za-z][A-Za-z0-9_]*$/.test(value)) return variable(value);
      throw new Error("Unsupported MathJSON symbol “" + value + "”.");
    }
    if (!Array.isArray(value) || !value.length) {
      if (isAst(value)) return value;
      if (value && typeof value === "object" && typeof value.num === "number") return number(value.num);
      if (value && typeof value === "object" && typeof value.num === "string") {
        const rational = value.num.match(/^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
        if (rational) {
          if (Number(rational[2]) === 0) throw new Error("Division by zero is undefined.");
          return number(Number(rational[1]) / Number(rational[2]));
        }
        if (Number.isFinite(Number(value.num))) return number(Number(value.num));
      }
      if (value && typeof value === "object" && typeof value.sym === "string") return fromMathJSON(value.sym);
      if (value && typeof value === "object" && value.fn && Array.isArray(value.ops)) {
        const operation = Array.isArray(value.fn) ? value.fn : [value.fn];
        return fromMathJSON(operation.concat(value.ops));
      }
      throw new Error("The MathJSON input is empty or has an unsupported structure.");
    }
    const rawName = value[0];
    if (typeof rawName !== "string") throw new Error("A MathJSON operation must have a string name.");
    const name = rawName.toLowerCase();
    const args = value.slice(1).map(fromMathJSON);
    const binaryOperations = {
      add: "+", subtract: "-", multiply: "*", divide: "/", power: "^", equal: "="
    };
    if (binaryOperations[name]) {
      const op = binaryOperations[name];
      if (args.length < 2) throw new Error("MathJSON " + rawName + " needs at least two operands.");
      return args.slice(1).reduce(function (left, right) { return binary(op, left, right); }, args[0]);
    }
    if (name === "negate") return unary("-", args[0]);
    if (name === "rational") {
      if (args.length !== 2 || isZero(args[1])) throw new Error("A MathJSON rational needs a nonzero denominator.");
      return number(evaluate(args[0], {}) / evaluate(args[1], {}));
    }
    if (name === "sqrt") return call("sqrt", args[0]);
    if (name === "root") return binary("^", args[1], binary("/", number(1), args[0]));
    if (name === "log" && args.length === 2) return call("logbase", args[0], args[1]);
    const functionNames = {
      arcsin: "asin", arccos: "acos", arctan: "atan"
    };
    const normalizedName = functionNames[name] || name;
    if (FUNCTIONS.has(normalizedName)) return call(normalizedName, args[0]);
    throw new Error("Unsupported MathJSON operation “" + rawName + "”.");
  }

  function validateTree(node) {
    if (node.type === "binary") {
      validateTree(node.left);
      validateTree(node.right);
      if (node.op === "/" && isZero(simplify(node.right))) {
        throw new Error("Division by zero is undefined.");
      }
    } else if (node.type === "unary") {
      validateTree(node.arg);
    } else if (node.type === "call") {
      validateTree(node.arg);
      if (node.base) validateTree(node.base);
    }
    return node;
  }

  function tokenize(source) {
    const text = normalizeInput(source);
    const raw = [];
    let index = 0;
    while (index < text.length) {
      const rest = text.slice(index);
      const numeric = rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i);
      const ident = rest.match(/^[A-Za-z_][A-Za-z_0-9]*/);
      if (numeric) {
        raw.push({ type: "number", value: Number(numeric[0]) });
        index += numeric[0].length;
      } else if (ident) {
        const name = ident[0];
        raw.push({ type: (FUNCTIONS.has(name.toLowerCase()) || /^log_[a-z0-9]+$/i.test(name)) ? "function" : "identifier", value: name });
        index += name.length;
      } else if ("+-*/^()=,".indexOf(text[index]) !== -1) {
        raw.push({ type: text[index] === "(" || text[index] === ")" ? "paren" : "operator", value: text[index] });
        index += 1;
      } else {
        throw new Error("I couldn't read “" + text[index] + "”. Use standard math notation such as sin(x), x^2, or (x+1)/(x-1).");
      }
    }

    const tokens = [];
    for (let i = 0; i < raw.length; i += 1) {
      const current = raw[i];
      const previous = tokens[tokens.length - 1];
      const canEnd = previous && (previous.type === "number" || previous.type === "identifier" || previous.value === ")");
      const canStart = current.type === "number" || current.type === "identifier" || current.type === "function" || current.value === "(";
      if (canEnd && canStart) tokens.push({ type: "operator", value: "*" });
      tokens.push(current);
    }
    tokens.push({ type: "eof", value: "" });
    return tokens;
  }

  function parse(source) {
    if (isAst(source)) return validateTree(source);
    if (typeof source !== "string") return validateTree(fromMathJSON(source));
    const trimmed = source.trim();
    if (trimmed.charAt(0) === "[" || /^\{\s*"/.test(trimmed)) {
      try {
        return fromMathJSON(JSON.parse(trimmed));
      } catch (error) {
        if (error instanceof SyntaxError) {
          throw new Error("The MathJSON input is not valid JSON: " + error.message);
        }
        throw error;
      }
    }
    const tokens = tokenize(source);
    let cursor = 0;
    function peek() { return tokens[cursor]; }
    function take() { return tokens[cursor++]; }
    function expect(value) {
      if (peek().value !== value) throw new Error("Expected “" + value + "” in the expression.");
      return take();
    }
    function parsePrimary() {
      const token = take();
      if (token.type === "number") return number(token.value);
      if (token.type === "operator" && (token.value === "+" || token.value === "-")) {
        return token.value === "+" ? parseExpression(4) : unary("-", parseExpression(4));
      }
      if (token.value === "(") {
        const inside = parseExpression(1);
        expect(")");
        return inside;
      }
      if (token.type === "function") {
        const name = token.value.toLowerCase();
        if (name.indexOf("log_") === 0) {
          const baseName = name.slice(4);
          const base = /^\d+(?:\.\d+)?$/.test(baseName) ? number(Number(baseName)) : variable(baseName);
          let argument;
          if (peek().value === "(") {
            take();
            argument = parseExpression(1);
            expect(")");
          } else {
            argument = parseExpression(4);
          }
          return call("logbase", argument, base);
        }
        let arg;
        if (peek().value === "(") {
          take();
          arg = parseExpression(1);
          expect(")");
        } else {
          arg = parseExpression(4);
        }
        return call(name, arg);
      }
      if (token.type === "identifier") {
        const name = token.value.toLowerCase();
        if (name === "pi") return number(Math.PI);
        if (name === "e") return number(Math.E);
        if (name === "infinity") throw new Error("Infinity is not a finite expression we can differentiate here.");
        return variable(token.value);
      }
      throw new Error("Expected a number, variable, or function in the expression.");
    }
    function parseExpression(minPrecedence) {
      let left = parsePrimary();
      while (peek().type === "operator" && PRECEDENCE[peek().value] >= minPrecedence) {
        const op = take().value;
        const precedence = PRECEDENCE[op];
        const nextMinimum = op === "^" || op === "=" ? precedence : precedence + 1;
        const right = parseExpression(nextMinimum);
        left = binary(op, left, right);
      }
      return left;
    }
    const tree = parseExpression(1);
    if (peek().type !== "eof") throw new Error("There is an unexpected symbol near “" + peek().value + "”.");
    return validateTree(tree);
  }

  function simplify(node) {
    if (node.type === "number" || node.type === "variable") return node;
    if (node.type === "unary") {
      const arg = simplify(node.arg);
      if (node.op === "-" && arg.type === "number") return number(-arg.value);
      if (node.op === "-" && arg.type === "unary" && arg.op === "-") return arg.arg;
      return unary(node.op, arg);
    }
    if (node.type === "call") {
      const arg = simplify(node.arg);
      const base = node.base ? simplify(node.base) : null;
      if (node.name === "logbase") return call(node.name, arg, base);
      if (node.name === "sqrt" && arg.type === "number" && arg.value >= 0) return number(Math.sqrt(arg.value));
      if (node.name === "exp" && isZero(arg)) return number(1);
      if (node.name === "ln" && isOne(arg)) return number(0);
      if (node.name === "ln" && arg.type === "number" && arg.value === Math.E) return number(1);
      if (node.name === "log" && arg.type === "number" && arg.value === 10) return number(1);
      return call(node.name, arg, base);
    }
    const left = simplify(node.left);
    const right = simplify(node.right);
    const op = node.op;
    if (op === "=") return binary(op, left, right);
    if (left.type === "number" && right.type === "number") {
      if (op === "+") return number(left.value + right.value);
      if (op === "-") return number(left.value - right.value);
      if (op === "*") return number(left.value * right.value);
      if (op === "/" && right.value !== 0) return number(left.value / right.value);
      if (op === "^") return number(Math.pow(left.value, right.value));
    }
    if (op === "+") {
      if (isZero(left)) return right;
      if (isZero(right)) return left;
      return combineAdditive(binary(op, left, right));
    }
    if (op === "-") {
      if (isZero(right)) return left;
      if (same(left, right)) return number(0);
      if (isZero(left)) return simplify(unary("-", right));
      return combineAdditive(binary(op, left, right));
    }
    if (op === "*") {
      if (isZero(left) || isZero(right)) return number(0);
      if (isOne(left)) return right;
      if (isOne(right)) return left;
      if (isNumber(left, -1)) return simplify(unary("-", right));
      if (isNumber(right, -1)) return simplify(unary("-", left));
      const reciprocalTrig = left.type === "call" ? left : right;
      const otherTrig = reciprocalTrig === left ? right : left;
      if (reciprocalTrig.type === "call" && otherTrig.type === "call" && same(reciprocalTrig.arg, otherTrig.arg)) {
        if (reciprocalTrig.name === "csc" && otherTrig.name === "cos" ||
            reciprocalTrig.name === "cos" && otherTrig.name === "csc") return call("cot", reciprocalTrig.arg);
        if (reciprocalTrig.name === "sec" && otherTrig.name === "sin" ||
            reciprocalTrig.name === "sin" && otherTrig.name === "sec") return call("tan", reciprocalTrig.arg);
      }
      const factors = [];
      const denominatorFactors = [];
      const factorGroups = new Map();
      let coefficient = 1;
      function addFactor(factor) {
        const key = expressionKey(factor);
        const entry = factorGroups.get(key);
        factorGroups.set(key, { factor: factor, exponent: (entry ? entry.exponent : 0) + 1 });
      }
      function collectFactors(factor) {
        if (factor.type === "binary" && factor.op === "*") {
          collectFactors(factor.left);
          collectFactors(factor.right);
        } else if (factor.type === "binary" && factor.op === "/") {
          collectFactors(factor.left);
          denominatorFactors.push(factor.right);
        } else if (factor.type === "number") {
          coefficient *= factor.value;
        } else if (factor.type === "unary" && factor.op === "-") {
          coefficient *= -1;
          collectFactors(factor.arg);
        } else if (factor.type === "binary" && factor.op === "^" &&
            isNumber(factor.right) && Number.isInteger(factor.right.value) &&
            factor.right.value >= 0 && factor.right.value <= 16) {
          for (let i = 0; i < factor.right.value; i += 1) addFactor(factor.left);
        } else {
          addFactor(factor);
        }
      }
      collectFactors(binary("*", left, right));
      factorGroups.forEach(function (entry) {
        factors.push(entry.exponent === 1
          ? entry.factor
          : binary("^", entry.factor, number(entry.exponent)));
      });
      if (coefficient === 0) return number(0);
      let product = factors.reduce(function (accumulator, factor) {
        return accumulator === null ? factor : binary("*", accumulator, factor);
      }, null);
      if (product === null) product = number(coefficient);
      else if (coefficient !== 1) product = binary("*", number(coefficient), product);
      if (denominatorFactors.length) {
        const denominator = denominatorFactors.reduce(function (accumulator, factor) {
          return accumulator === null ? factor : binary("*", accumulator, factor);
        }, null);
        product = binary("/", product, denominator);
      }
      return product;
    }
    if (op === "/") {
      if (isZero(left)) return number(0);
      if (isOne(right)) return left;
      if (same(left, right)) return number(1);
      if (left.type === "call" && right.type === "call" && same(left.arg, right.arg)) {
        if (left.name === "sin" && right.name === "cos") return call("tan", left.arg);
        if (left.name === "cos" && right.name === "sin") return call("cot", left.arg);
      }
      if (isOne(left) && right.type === "call") {
        if (right.name === "cos") return call("sec", right.arg);
        if (right.name === "sin") return call("csc", right.arg);
      }
      function splitCoefficient(factor) {
        if (factor.type === "number") return { coefficient: factor.value, factors: [] };
        if (factor.type === "unary" && factor.op === "-") {
          const inner = splitCoefficient(factor.arg);
          inner.coefficient *= -1;
          return inner;
        }
        if (factor.type === "binary" && factor.op === "*") {
          const first = splitCoefficient(factor.left);
          const second = splitCoefficient(factor.right);
          return { coefficient: first.coefficient * second.coefficient, factors: first.factors.concat(second.factors) };
        }
        return { coefficient: 1, factors: [factor] };
      }
      const top = splitCoefficient(left);
      const bottom = splitCoefficient(right);
      function variablePower(factor) {
        if (factor.type === "variable") return { name: factor.name, exponent: 1 };
        if (factor.type === "binary" && factor.op === "^" && factor.left.type === "variable" &&
          isNumber(factor.right) && Number.isInteger(factor.right.value) && factor.right.value > 0) {
          return { name: factor.left.name, exponent: factor.right.value };
        }
        return null;
      }
      function restoreVariablePower(name, exponent) {
        return exponent === 1 ? variable(name) : binary("^", variable(name), number(exponent));
      }
      const topPowers = new Map();
      const bottomPowers = new Map();
      const topOtherFactors = [];
      const bottomOtherFactors = [];
      top.factors.forEach(function (factor) {
        const power = variablePower(factor);
        if (power) topPowers.set(power.name, (topPowers.get(power.name) || 0) + power.exponent);
        else topOtherFactors.push(factor);
      });
      bottom.factors.forEach(function (factor) {
        const power = variablePower(factor);
        if (power) bottomPowers.set(power.name, (bottomPowers.get(power.name) || 0) + power.exponent);
        else bottomOtherFactors.push(factor);
      });
      let canceledVariable = false;
      const remainingTopFactors = topOtherFactors.slice();
      const remainingBottomFactors = bottomOtherFactors.slice();
      new Set(Array.from(topPowers.keys()).concat(Array.from(bottomPowers.keys()))).forEach(function (name) {
        const topPower = topPowers.get(name) || 0;
        const bottomPower = bottomPowers.get(name) || 0;
        const commonPower = Math.min(topPower, bottomPower);
        if (commonPower > 0) canceledVariable = true;
        if (topPower > commonPower) remainingTopFactors.push(restoreVariablePower(name, topPower - commonPower));
        if (bottomPower > commonPower) remainingBottomFactors.push(restoreVariablePower(name, bottomPower - commonPower));
      });
      if (canceledVariable) {
        function product(coefficient, factors) {
          return simplify(factors.reduce(function (result, factor) {
            return binary("*", result, factor);
          }, number(coefficient)));
        }
        return simplify(binary("/", product(top.coefficient, remainingTopFactors), product(bottom.coefficient, remainingBottomFactors)));
      }
      if (top.coefficient !== 0 && Math.abs(top.coefficient) === Math.abs(bottom.coefficient) && (top.factors.length || bottom.factors.length)) {
        const numerator = top.factors.reduce(function (accumulator, factor) {
          return accumulator === null ? factor : binary("*", accumulator, factor);
        }, null);
        const denominator = bottom.factors.reduce(function (accumulator, factor) {
          return accumulator === null ? factor : binary("*", accumulator, factor);
        }, null);
        let reduced = denominator === null ? (numerator || number(1)) : binary("/", numerator || number(1), denominator);
        if (top.coefficient / bottom.coefficient < 0) reduced = unary("-", reduced);
        return reduced;
      }
    }
    if (op === "^") {
      if (isZero(right)) return number(1);
      if (isOne(right)) return left;
      if (isOne(left)) return number(1);
    }
    return binary(op, left, right);
  }

  function positiveTerm(node) {
    if (node.type === "unary" && node.op === "-") return node.arg;
    if (node.type === "number" && node.value < 0) return number(-node.value);
    if (node.type === "binary" && node.op === "*" && isNumber(node.left) && node.left.value < 0) {
      return binary("*", number(-node.left.value), node.right);
    }
    return null;
  }

  function latex(node, parentPrecedence) {
    const parent = parentPrecedence || 0;
    if (node.type === "number") {
      if (!Number.isFinite(node.value)) return "\\text{undefined}";
      if (Math.abs(node.value - Math.PI) < 1e-14) return "\\pi";
      if (Math.abs(node.value - Math.E) < 1e-14) return "e";
      return Number.isInteger(node.value) ? String(node.value) : Number(node.value.toPrecision(8)).toString();
    }
    if (node.type === "variable") return /^[A-Za-z]$/.test(node.name) ? node.name : "\\mathrm{" + node.name + "}";
    if (node.type === "unary") {
      const value = "-" + latex(node.arg, 4);
      return parent > 4 ? "\\left(" + value + "\\right)" : value;
    }
    if (node.type === "call") {
      if (node.name === "sqrt") return "\\sqrt{" + latex(node.arg) + "}";
      if (node.name === "exp") return "e^{" + latex(node.arg) + "}";
      if (node.name === "abs") return "\\left|" + latex(node.arg) + "\\right|";
      if (node.name === "logbase") return "\\log_{" + latex(node.base) + "}\\left(" + latex(node.arg) + "\\right)";
      const names = {
        asin: "\\arcsin", arcsin: "\\arcsin", acos: "\\arccos", arccos: "\\arccos",
        atan: "\\arctan", arctan: "\\arctan", acot: "\\operatorname{arccot}",
        arccot: "\\operatorname{arccot}", asec: "\\operatorname{arcsec}",
        arcsec: "\\operatorname{arcsec}", acsc: "\\operatorname{arccsc}",
        arccsc: "\\operatorname{arccsc}", asinh: "\\operatorname{asinh}",
        acosh: "\\operatorname{acosh}", atanh: "\\operatorname{atanh}"
      };
      return (names[node.name] || "\\" + node.name) + "\\left(" + latex(node.arg) + "\\right)";
    }
    if (node.op === "=") return latex(node.left) + "=" + latex(node.right);
    const precedence = PRECEDENCE[node.op];
    let value;
    if (node.op === "/") value = "\\frac{" + latex(node.left) + "}{" + latex(node.right) + "}";
    else if (node.op === "^") value = latex(node.left, precedence) + "^{" + latex(node.right) + "}";
    else if (node.op === "*") value = latex(node.left, precedence) + "\\," + latex(node.right, precedence);
    else {
      const negative = (node.op === "+" || node.op === "-") ? positiveTerm(node.right) : null;
      const operator = negative ? (node.op === "+" ? "-" : "+") : node.op;
      value = latex(node.left, precedence) + operator +
        latex(negative || node.right, precedence + (operator === "-" ? 1 : 0));
    }
    return precedence < parent ? "\\left(" + value + "\\right)" : value;
  }

  function toText(node, parentPrecedence) {
    const parent = parentPrecedence || 0;
    if (node.type === "number") return latex(node);
    if (node.type === "variable") return node.name;
    if (node.type === "unary") return "-" + toText(node.arg, 4);
    if (node.type === "call") {
      if (node.name === "logbase") return "log_" + toText(node.base) + "(" + toText(node.arg) + ")";
      return node.name + "(" + toText(node.arg) + ")";
    }
    if (node.op === "=") return toText(node.left) + "=" + toText(node.right);
    const prec = PRECEDENCE[node.op];
    let text;
    if (node.op === "^") text = toText(node.left, prec) + "^(" + toText(node.right) + ")";
    else {
      const negative = (node.op === "+" || node.op === "-") ? positiveTerm(node.right) : null;
      const operator = negative ? (node.op === "+" ? "-" : "+") : node.op;
      text = toText(node.left, prec) + operator +
        toText(negative || node.right, prec + (operator === "-" || operator === "/" ? 1 : 0));
    }
    return prec < parent ? "(" + text + ")" : text;
  }

  const RULE_HINTS = {
    "Constant rule": "A constant does not change as x changes, so its slope is zero.",
    "Power rule": "Bring the exponent down as a coefficient, then reduce the exponent by one.",
    "Sum rule": "Differentiate each addend separately, then keep the addition.",
    "Difference rule": "Differentiate each term separately and preserve the subtraction.",
    "Constant multiple rule": "A constant factor stays in place while the other factor is differentiated.",
    "Product rule": "For two changing factors, differentiate the first times the second, then add the first times the derivative of the second.",
    "Quotient rule": "Differentiate the top times the bottom, minus the top times the derivative of the bottom, all over the bottom squared.",
    "Chain rule": "Differentiate the outside function, keep the inside unchanged, then multiply by the derivative of the inside.",
    "Exponential rule": "The derivative of e raised to a function is the same exponential multiplied by the derivative of its exponent.",
    "Logarithm rule": "The derivative of ln(u) is u′/u.",
    "Logarithmic differentiation": "Take logarithms of both sides, differentiate implicitly, and multiply by the original function.",
    "Logarithmic product differentiation": "Differentiate the logarithm of the absolute value, add factor logarithmic derivatives, then multiply by the original expression.",
    "Algebraic simplification": "Expand, combine like terms, and factor common factors without changing the expression.",
    "Trigonometric rule": "Use the standard trigonometric derivative, then multiply by the derivative of the inner function when needed.",
    "Inverse trigonometric rule": "Use the inverse-trig derivative formula, then apply the chain rule to its input.",
    "Inverse hyperbolic rule": "Use the inverse-hyperbolic derivative formula, then apply the chain rule to its input.",
    "Implicit differentiation": "Differentiate both sides with respect to x, treating y as a function of x, then solve for dy/dx.",
    "Partial derivative": "Differentiate with respect to the selected variable while treating every other variable as a constant."
  };
  const RULE_FORMULAS = {
    "Constant rule": "\\frac{d}{dx}[c]=0",
    "Power rule": "\\frac{d}{dx}[u^n]=nu^{n-1}u'",
    "Sum rule": "(u+v)'=u'+v'",
    "Difference rule": "(u-v)'=u'-v'",
    "Constant multiple rule": "(cu)'=cu'",
    "Product rule": "(uv)'=u'v+uv'",
    "Quotient rule": "\\left(\\frac{u}{v}\\right)'=\\frac{u'v-uv'}{v^2}",
    "Chain rule": "(f(u))'=f'(u)u'",
    "Exponential rule": "(e^u)'=e^u u'",
    "Logarithm rule": "(\\ln u)'=\\frac{u'}{u}",
    "Logarithmic differentiation": "(f^g)'=f^g\\left(g'\\ln f+g\\frac{f'}{f}\\right)",
    "Logarithmic product differentiation": "(uv)'=uv\\left(\\frac{u'}{u}+\\frac{v'}{v}\\right)",
    "Algebraic simplification": "f(x)=g(x)\\quad\\text{(algebraically equivalent forms)}",
    "Trigonometric rule": "(\\sin u)'=\\cos(u)u'",
    "Inverse trigonometric rule": "(\\arcsin u)'=\\frac{u'}{\\sqrt{1-u^2}}",
    "Inverse hyperbolic rule": "(\\operatorname{asinh}u)'=\\frac{u'}{\\sqrt{u^2+1}}",
    "Implicit differentiation": "\\frac{d}{dx}[F(x,y)]=0,\\quad y=y(x)",
    "Partial derivative": "\\frac{\\partial}{\\partial x}f(x,y),\\quad y\\text{ is constant}",
    "Parametric differentiation": "\\frac{dy}{dx}=\\frac{dy/dt}{dx/dt}"
  };

  function addStep(steps, rule, before, after, formula, generalFormula, customHint) {
    const formulaLatex = generalFormula || RULE_FORMULAS[rule] || "\\frac{d}{dx}[u]=u'";
    const substitutionLatex = formula || "\\left(" + latex(before) + "\\right)'=" + latex(after);
    const resultLatex = latex(after);
    steps.push({
      rule: rule,
      ruleName: rule,
      formula: formulaLatex,
      formulaLatex: formulaLatex,
      substitution: substitutionLatex,
      substitutionLatex: substitutionLatex,
      result: resultLatex,
      resultLatex: resultLatex,
      hint: customHint || RULE_HINTS[rule] || "Apply the stated derivative rule to this expression."
    });
  }

  // Each AST branch below is one documented differentiation-rule implementation.
  function derivative(node, variableName, steps, partial, dependentName) {
    const d = function (child) { return derivative(child, variableName, steps, partial, dependentName); };
    if (node.type === "number") {
      const result = number(0);
      addStep(steps, "Constant rule", node, result);
      return result;
    }
    if (node.type === "variable") {
      if (node.name === variableName) {
        const result = number(1);
        addStep(steps, "Power rule", node, result, "\\frac{d}{d" + variableName + "}[" + latex(node) + "]=1");
        return result;
      }
      if (dependentName && node.name === dependentName) {
        const result = variable("yPrime");
        const formula = "\\frac{d}{d" + variableName + "}" + node.name + "(" + variableName + ")=" + node.name + "'";
        const hint = "Differentiate " + node.name + " as a function of " + variableName + ".";
        addStep(steps, "Implicit differentiation", node, result, "\\frac{d" + node.name + "}{d" + variableName + "}=" + node.name + "'", formula, hint);
        steps[steps.length - 1].result = "\\frac{d" + node.name + "}{d" + variableName + "}";
        steps[steps.length - 1].resultLatex = steps[steps.length - 1].result;
        return result;
      }
      const result = number(0);
      addStep(steps, partial ? "Partial derivative" : "Constant rule", node, result);
      return result;
    }
    if (node.type === "unary") {
      const result = simplify(unary(node.op, d(node.arg)));
      addStep(steps, "Constant multiple rule", node, result);
      return result;
    }
    if (node.type === "binary") {
      if (node.op === "=") throw new Error("Use implicit differentiation to differentiate an equation.");
      const left = node.left;
      const right = node.right;
      if (node.op === "+") {
        const result = simplify(binary("+", d(left), d(right)));
        addStep(steps, "Sum rule", node, result);
        return result;
      }
      if (node.op === "-") {
        const result = simplify(binary("-", d(left), d(right)));
        addStep(steps, "Difference rule", node, result);
        return result;
      }
      if (node.op === "*") {
        const leftDepends = contains(left, variableName) || (dependentName && contains(left, dependentName));
        const rightDepends = contains(right, variableName) || (dependentName && contains(right, dependentName));
        if (!leftDepends) {
          const dr = d(right);
          const result = simplify(binary("*", left, dr));
          addStep(steps, "Constant multiple rule", node, result, "\\frac{d}{d" + variableName + "}\\left(" + latex(left) + latex(right) + "\\right)=" + latex(left) + "\\left(" + latex(dr) + "\\right)");
          return result;
        }
        if (!rightDepends) {
          const dl = d(left);
          const result = simplify(binary("*", dl, right));
          addStep(steps, "Constant multiple rule", node, result, "\\frac{d}{d" + variableName + "}\\left(" + latex(left) + latex(right) + "\\right)=\\left(" + latex(dl) + "\\right)" + latex(right));
          return result;
        }
        const dl = d(left);
        const dr = d(right);
        const result = simplify(binary("+", binary("*", dl, right), binary("*", left, dr)));
        addStep(steps, "Product rule", node, result, "\\frac{d}{d" + variableName + "}(" + latex(left) + latex(right) + ")=(" + latex(dl) + ")" + latex(right) + "+" + latex(left) + "(" + latex(dr) + ")");
        return result;
      }
      if (node.op === "/") {
        const dl = d(left);
        const dr = d(right);
        const result = simplify(binary("/", binary("-", binary("*", dl, right), binary("*", left, dr)), binary("^", right, number(2))));
        addStep(steps, "Quotient rule", node, result, "\\frac{d}{d" + variableName + "}\\left(\\frac{" + latex(left) + "}{" + latex(right) + "}\\right)=\\frac{" + latex(dl) + latex(right) + "-" + latex(left) + latex(dr) + "}{" + latex(right) + "^2}");
        return result;
      }
      if (node.op === "^") {
        const exponent = simplify(right);
        if (exponent.type === "number") {
          const inner = d(left);
          const result = simplify(binary("*", binary("*", exponent, binary("^", left, number(exponent.value - 1))), inner));
          addStep(steps, "Power rule", node, result);
          return result;
        }
        if (left.type === "number") {
          const inner = d(right);
          const result = simplify(binary("*", binary("*", binary("^", left, right), call("ln", left)), inner));
          addStep(steps, "Exponential rule", node, result);
          return result;
        }
        const dl = d(left);
        const dr = d(right);
        const logDerivative = binary("+", binary("*", dr, call("ln", left)), binary("*", right, binary("/", dl, left)));
        const result = simplify(binary("*", node, logDerivative));
        addStep(steps, "Logarithmic differentiation", node, result, "\\frac{d}{d" + variableName + "}(" + latex(left) + "^{" + latex(right) + "})=" + latex(left) + "^{" + latex(right) + "}\\left(" + latex(dr) + "\\ln(" + latex(left) + ")+" + latex(right) + "\\frac{" + latex(dl) + "}{" + latex(left) + "}\\right)");
        return result;
      }
    }
    if (node.type === "call") {
      const u = node.arg;
      const du = d(u);
      const n = node.name;
      let outside;
      let rule = "Trigonometric rule";
      const callFormulas = {
        sin: "(\\sin u)'=\\cos(u)u'", cos: "(\\cos u)'=-\\sin(u)u'",
        tan: "(\\tan u)'=\\sec^2(u)u'", cot: "(\\cot u)'=-\\csc^2(u)u'",
        sec: "(\\sec u)'=\\sec(u)\\tan(u)u'", csc: "(\\csc u)'=-\\csc(u)\\cot(u)u'",
        asin: "(\\arcsin u)'=\\frac{u'}{\\sqrt{1-u^2}}", arcsin: "(\\arcsin u)'=\\frac{u'}{\\sqrt{1-u^2}}",
        acos: "(\\arccos u)'=-\\frac{u'}{\\sqrt{1-u^2}}", arccos: "(\\arccos u)'=-\\frac{u'}{\\sqrt{1-u^2}}",
        atan: "(\\arctan u)'=\\frac{u'}{1+u^2}", arctan: "(\\arctan u)'=\\frac{u'}{1+u^2}",
        acot: "(\\operatorname{arccot}u)'=-\\frac{u'}{1+u^2}", arccot: "(\\operatorname{arccot}u)'=-\\frac{u'}{1+u^2}",
        asec: "(\\operatorname{arcsec}u)'=\\frac{u'}{|u|\\sqrt{u^2-1}}", arcsec: "(\\operatorname{arcsec}u)'=\\frac{u'}{|u|\\sqrt{u^2-1}}",
        acsc: "(\\operatorname{arccsc}u)'=-\\frac{u'}{|u|\\sqrt{u^2-1}}", arccsc: "(\\operatorname{arccsc}u)'=-\\frac{u'}{|u|\\sqrt{u^2-1}}",
        sinh: "(\\sinh u)'=\\cosh(u)u'", cosh: "(\\cosh u)'=\\sinh(u)u'",
        asinh: "(\\operatorname{asinh}u)'=\\frac{u'}{\\sqrt{u^2+1}}",
        acosh: "(\\operatorname{acosh}u)'=\\frac{u'}{\\sqrt{u^2-1}}",
        atanh: "(\\operatorname{atanh}u)'=\\frac{u'}{1-u^2}",
        tanh: "(\\tanh u)'=\\operatorname{sech}^2(u)u'", coth: "(\\coth u)'=-\\operatorname{csch}^2(u)u'",
        sech: "(\\operatorname{sech}u)'=-\\operatorname{sech}(u)\\tanh(u)u'",
        csch: "(\\operatorname{csch}u)'=-\\operatorname{csch}(u)\\coth(u)u'",
        ln: "(\\ln u)'=\\frac{u'}{u}", log: "(\\log_{10}u)'=\\frac{u'}{u\\ln 10}",
        logbase: "(\\log_a u)'=\\frac{u'}{u\\ln a}", exp: "(e^u)'=e^u u'",
        sqrt: "(\\sqrt{u})'=\\frac{u'}{2\\sqrt{u}}", abs: "(|u|)'=\\frac{u}{|u|}u'"
      };
      if (n === "sin") outside = call("cos", u);
      else if (n === "cos") outside = unary("-", call("sin", u));
      else if (n === "tan") outside = binary("^", call("sec", u), number(2));
      else if (n === "sec") outside = binary("*", call("sec", u), call("tan", u));
      else if (n === "csc") outside = unary("-", binary("*", call("csc", u), call("cot", u)));
      else if (n === "cot") outside = unary("-", binary("^", call("csc", u), number(2)));
      else if (n === "asin" || n === "arcsin") { outside = binary("/", number(1), call("sqrt", binary("-", number(1), binary("^", u, number(2))))); rule = "Inverse trigonometric rule"; }
      else if (n === "acos" || n === "arccos") { outside = unary("-", binary("/", number(1), call("sqrt", binary("-", number(1), binary("^", u, number(2)))))); rule = "Inverse trigonometric rule"; }
      else if (n === "atan" || n === "arctan") { outside = binary("/", number(1), binary("+", number(1), binary("^", u, number(2)))); rule = "Inverse trigonometric rule"; }
      else if (n === "acot" || n === "arccot") { outside = unary("-", binary("/", number(1), binary("+", number(1), binary("^", u, number(2))))); rule = "Inverse trigonometric rule"; }
      else if (n === "asec" || n === "arcsec") { outside = binary("/", number(1), binary("*", call("abs", u), call("sqrt", binary("-", binary("^", u, number(2)), number(1))))); rule = "Inverse trigonometric rule"; }
      else if (n === "acsc" || n === "arccsc") { outside = unary("-", binary("/", number(1), binary("*", call("abs", u), call("sqrt", binary("-", binary("^", u, number(2)), number(1)))))); rule = "Inverse trigonometric rule"; }
      else if (n === "sinh") outside = call("cosh", u);
      else if (n === "cosh") outside = call("sinh", u);
      else if (n === "tanh") outside = binary("^", call("sech", u), number(2));
      else if (n === "coth") outside = unary("-", binary("^", call("csch", u), number(2)));
      else if (n === "sech") outside = unary("-", binary("*", call("sech", u), call("tanh", u)));
      else if (n === "csch") outside = unary("-", binary("*", call("csch", u), call("coth", u)));
      else if (n === "asinh") { outside = binary("/", number(1), call("sqrt", binary("+", binary("^", u, number(2)), number(1)))); rule = "Inverse hyperbolic rule"; }
      else if (n === "acosh") { outside = binary("/", number(1), call("sqrt", binary("-", binary("^", u, number(2)), number(1)))); rule = "Inverse hyperbolic rule"; }
      else if (n === "atanh") { outside = binary("/", number(1), binary("-", number(1), binary("^", u, number(2)))); rule = "Inverse hyperbolic rule"; }
      else if (n === "ln") { outside = binary("/", number(1), u); rule = "Logarithm rule"; }
      else if (n === "log") { outside = binary("/", number(1), binary("*", u, call("ln", number(10)))); rule = "Logarithm rule"; }
      else if (n === "logbase") {
        const base = node.base;
        const dBase = d(base);
        if (contains(base, variableName)) {
          outside = binary("/", binary("-", binary("*", binary("/", du, u), call("ln", base)), binary("*", call("ln", u), binary("/", dBase, base))), binary("^", call("ln", base), number(2)));
        } else {
          outside = binary("/", du, binary("*", u, call("ln", base)));
        }
        rule = "Logarithm rule";
      }
      else if (n === "exp") { outside = call("exp", u); rule = "Exponential rule"; }
      else if (n === "sqrt") { outside = binary("/", number(1), binary("*", number(2), call("sqrt", u))); rule = "Chain rule"; }
      else if (n === "abs") { outside = binary("/", u, call("abs", u)); rule = "Chain rule"; }
      else throw new Error("The function “" + n + "” is not supported yet.");
      const result = simplify(n === "logbase" ? outside : binary("*", outside, du));
      addStep(steps, rule, node, result, "\\frac{d}{d" + variableName + "}[" + latex(node) + "]=\\left(" + latex(outside) + "\\right)\\left(" + latex(du) + "\\right)", callFormulas[n]);
      return result;
    }
    throw new Error("This expression contains a form the differentiator does not support yet.");
  }

  function evaluate(node, scope) {
    const values = scope || {};
    if (node.type === "number") return node.value;
    if (node.type === "variable") {
      if (Object.prototype.hasOwnProperty.call(values, node.name)) {
        const value = Number(values[node.name]);
        if (Number.isFinite(value)) return value;
        throw new Error("A finite value for “" + node.name + "” is required.");
      }
      throw new Error("A value for “" + node.name + "” is required.");
    }
    if (node.type === "unary") return -evaluate(node.arg, values);
    if (node.type === "binary") {
      const a = evaluate(node.left, values);
      const b = evaluate(node.right, values);
      if (node.op === "+") return a + b;
      if (node.op === "-") return a - b;
      if (node.op === "*") return a * b;
      if (node.op === "/") {
        if (b === 0) throw new Error("Division by zero is undefined.");
        return a / b;
      }
      if (node.op === "^") return Math.pow(a, b);
      if (node.op === "=") return a - b;
    }
    if (node.type === "call") {
      const value = evaluate(node.arg, values);
      const functions = {
        sin: Math.sin, cos: Math.cos, tan: Math.tan,
        sec: function (x) { return 1 / Math.cos(x); },
        csc: function (x) { return 1 / Math.sin(x); },
        cot: function (x) { return 1 / Math.tan(x); },
        asin: Math.asin, arcsin: Math.asin, acos: Math.acos, arccos: Math.acos,
        atan: Math.atan, arctan: Math.atan,
        acot: function (x) { return Math.atan(1 / x); }, arccot: function (x) { return Math.atan(1 / x); },
        asec: function (x) { return Math.acos(1 / x); }, arcsec: function (x) { return Math.acos(1 / x); },
        acsc: function (x) { return Math.asin(1 / x); }, arccsc: function (x) { return Math.asin(1 / x); },
        sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
        asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
        coth: function (x) { return 1 / Math.tanh(x); },
        sech: function (x) { return 1 / Math.cosh(x); },
        csch: function (x) { return 1 / Math.sinh(x); },
        ln: Math.log, log: function (x) { return Math.log10(x); },
        sqrt: Math.sqrt, exp: Math.exp, abs: Math.abs
      };
      if (node.name === "logbase") return Math.log(value) / Math.log(evaluate(node.base, values));
      if (!functions[node.name]) throw new Error("Cannot numerically evaluate “" + node.name + "”.");
      return functions[node.name](value);
    }
    throw new Error("Cannot numerically evaluate this expression.");
  }

  function simplifyLinear(node, name) {
    if (node.type === "variable" && node.name === name) return { a: number(1), b: number(0) };
    if (node.type === "number" || (node.type === "variable" && node.name !== name) || node.type === "call") {
      if (node.type === "call" && contains(node, name)) throw new Error("This implicit equation is not linear in dy/dx, so the derivative cannot be isolated by this solver.");
      return { a: number(0), b: node };
    }
    if (node.type === "unary") {
      const part = simplifyLinear(node.arg, name);
      return { a: simplify(unary("-", part.a)), b: simplify(unary("-", part.b)) };
    }
    if (node.type === "binary") {
      if (node.op === "+" || node.op === "-") {
        const left = simplifyLinear(node.left, name);
        const right = simplifyLinear(node.right, name);
        return { a: simplify(binary(node.op, left.a, right.a)), b: simplify(binary(node.op, left.b, right.b)) };
      }
      if (node.op === "*") {
        const leftHas = contains(node.left, name);
        const rightHas = contains(node.right, name);
        if (leftHas && rightHas) throw new Error("This implicit equation contains a nonlinear derivative term.");
        if (!leftHas) {
          const right = simplifyLinear(node.right, name);
          return { a: simplify(binary("*", node.left, right.a)), b: simplify(binary("*", node.left, right.b)) };
        }
        const left = simplifyLinear(node.left, name);
        return { a: simplify(binary("*", node.right, left.a)), b: simplify(binary("*", node.right, left.b)) };
      }
      if (node.op === "/") {
        if (contains(node.right, name)) throw new Error("The derivative appears in a denominator; this implicit equation cannot be isolated by the linear solver.");
        const top = simplifyLinear(node.left, name);
        return { a: simplify(binary("/", top.a, node.right)), b: simplify(binary("/", top.b, node.right)) };
      }
      if (contains(node, name)) throw new Error("This implicit equation is not linear in dy/dx.");
      return { a: number(0), b: node };
    }
    return { a: number(0), b: node };
  }

  function contains(node, name) {
    if (!node || typeof node !== "object") return false;
    if (node.type === "variable") return node.name === name;
    if (node.type === "number") return false;
    if (node.type === "unary") return contains(node.arg, name);
    if (node.type === "call") return contains(node.arg, name) || (node.base ? contains(node.base, name) : false);
    return contains(node.left, name) || contains(node.right, name);
  }

  function differentiate(source, options) {
    const settings = options || {};
    const variableName = settings.variable || "x";
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(variableName)) {
      throw new Error("Use a variable name starting with a letter, such as x or t.");
    }
    const order = Math.max(1, Math.min(8, Number(settings.order) || 1));
    const steps = [];
    let tree = parse(source);
    let current;
    let verificationSource = tree;
    for (let i = 0; i < order; i += 1) {
      verificationSource = tree;
      current = simplify(derivative(tree, variableName, steps, Boolean(settings.partial), null));
      tree = current;
    }
    const expanded = simplify(expand(current));
    const simplified = factorCommonTerms(expanded);
    if (!same(current, simplified)) {
      addStep(
        steps,
        "Algebraic simplification",
        current,
        simplified,
        latex(current) + "\\;\\Longrightarrow\\;" + latex(simplified),
        RULE_FORMULAS["Algebraic simplification"]
      );
    }
    const result = {
      ast: simplified,
      latex: latex(simplified),
      text: toText(simplified),
      steps: steps,
      expandedAst: expanded,
      expandedLatex: latex(expanded),
      finalLatex: "\\boxed{" + latex(simplified) + "}"
    };
    result.verification = verifyNumerically(verificationSource, simplified, variableName, settings.verification || {});
    return result;
  }

  function differentiateImplicit(source, independent, dependent) {
    const x = independent || "x";
    const y = dependent || "y";
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(x) || !/^[A-Za-z][A-Za-z0-9_]*$/.test(y) || x === y) {
      throw new Error("Implicit differentiation needs two different valid variable names.");
    }
    const tree = parse(source);
    if (tree.type !== "binary" || tree.op !== "=") throw new Error("For implicit differentiation, enter an equation such as x^2+y^2=25.");
    const steps = [];
    const total = simplify(binary("-", derivative(tree.left, x, steps, false, y), derivative(tree.right, x, steps, false, y)));
    const parts = simplifyLinear(total, "yPrime");
    if (isZero(parts.a)) throw new Error("The equation does not determine d" + y + "/d" + x + " at this point; its derivative coefficient is zero.");
    const result = simplify(binary("/", unary("-", parts.b), parts.a));
    steps.push({
      rule: "Implicit differentiation",
      formula: "\\frac{d}{d" + x + "}[F]=0,\\quad " + y + "=" + y + "(" + x + ")",
      substitution: "\\frac{d}{d" + x + "}[" + latex(tree.left) + "]=\\frac{d}{d" + x + "}[" + latex(tree.right) + "],\\quad \\text{then solve for }\\frac{d" + y + "}{d" + x + "}",
      result: "\\frac{d" + y + "}{d" + x + "}=" + latex(result),
      hint: "Differentiate both sides with respect to " + x + ", treating " + y + " as a function of " + x + ", then solve for d" + y + "/d" + x + "."
    });
    const lastStep = steps[steps.length - 1];
    lastStep.ruleName = lastStep.rule;
    lastStep.formulaLatex = lastStep.formula;
    lastStep.substitutionLatex = lastStep.substitution;
    lastStep.resultLatex = lastStep.result;
    return {
      ast: result,
      latex: latex(result),
      text: toText(result),
      steps: steps,
      expandedAst: expand(result),
      expandedLatex: latex(expand(result)),
      finalLatex: "\\boxed{" + latex(result) + "}",
      verification: { passed: false, required: 5, valid: 0, checks: [], reason: "Numerical verification needs a point on the implicit curve." }
    };
  }

  function differentiateParametric(xSource, ySource, parameter) {
    const t = parameter || "t";
    const xTree = parse(xSource);
    const yTree = parse(ySource);
    const dx = differentiate(xTree, { variable: t });
    const dy = differentiate(yTree, { variable: t });
    if (isZero(dx.ast)) throw new Error("The parametric x(t) derivative is zero, so dy/dx is undefined by this method.");
    const result = simplify(binary("/", dy.ast, dx.ast));
    const steps = dx.steps.concat(dy.steps);
    steps.push({
      rule: "Parametric differentiation",
      formula: RULE_FORMULAS["Parametric differentiation"],
      substitution: "\\frac{dy}{dx}=\\frac{\\frac{d}{d" + t + "}[" + latex(yTree) + "]}{\\frac{d}{d" + t + "}[" + latex(xTree) + "]}",
      result: "\\frac{dy}{dx}=" + latex(result),
      hint: "Differentiate both coordinate functions with respect to the same parameter, then divide dy/dt by dx/dt."
    });
    const resultLatex = latex(result);
    const parametricStep = steps[steps.length - 1];
    parametricStep.ruleName = parametricStep.rule;
    parametricStep.formulaLatex = parametricStep.formula;
    parametricStep.substitutionLatex = parametricStep.substitution;
    parametricStep.resultLatex = parametricStep.result;
    return {
      ast: result,
      latex: resultLatex,
      text: toText(result),
      steps: steps,
      expandedAst: expand(result),
      expandedLatex: latex(expand(result)),
      finalLatex: "\\boxed{" + resultLatex + "}",
      verification: verifyParametricNumerically(xTree, yTree, result, t)
    };
  }

  function makeStep(rule, formula, substitution, result, hint) {
    return {
      rule: rule,
      ruleName: rule,
      formula: formula,
      formulaLatex: formula,
      substitution: substitution,
      substitutionLatex: substitution,
      result: result,
      resultLatex: result,
      hint: hint
    };
  }

  function differentiateParametricSecond(xSource, ySource, parameter) {
    const t = parameter || "t";
    const xTree = parse(xSource);
    const yTree = parse(ySource);
    const dx = differentiate(xTree, { variable: t });
    const dy = differentiate(yTree, { variable: t });
    if (isZero(dx.ast)) throw new Error("The parametric x(t) derivative is zero, so d²y/dx² is undefined by this method.");
    const first = simplify(binary("/", dy.ast, dx.ast));
    const dFirstDt = differentiate(first, { variable: t });
    const second = simplify(binary("/", dFirstDt.ast, dx.ast));
    const steps = dx.steps.concat(dy.steps, dFirstDt.steps);
    steps.push(makeStep(
      "Second parametric derivative",
      "\\frac{d^2y}{dx^2}=\\frac{d}{dt}\\left(\\frac{dy/dt}{dx/dt}\\right)\\bigg/\\frac{dx}{dt}",
      "\\frac{d^2y}{dx^2}=\\frac{d}{d" + t + "}\\left(" + latex(first) + "\\right)\\bigg/\\left(" + latex(dx.ast) + "\\right)",
      "\\frac{d^2y}{dx^2}=" + latex(second),
      "Differentiate dy/dx with respect to the parameter, then divide by dx/dt."
    ));
    return {
      ast: second,
      firstAst: first,
      latex: latex(second),
      text: toText(second),
      steps: steps,
      finalLatex: "\\boxed{" + latex(second) + "}",
      verification: verifyParametricNumerically(xTree, first, second, t)
    };
  }

  function differentiatePolar(radiusSource, angle) {
    const theta = angle || "theta";
    const radius = parse(radiusSource);
    const dr = differentiate(radius, { variable: theta });
    const sine = call("sin", variable(theta));
    const cosine = call("cos", variable(theta));
    const numerator = simplify(binary("+", binary("*", dr.ast, sine), binary("*", radius, cosine)));
    const denominator = simplify(binary("-", binary("*", dr.ast, cosine), binary("*", radius, sine)));
    const result = simplify(binary("/", numerator, denominator));
    const polarX = simplify(binary("*", radius, cosine));
    const polarY = simplify(binary("*", radius, sine));
    const steps = dr.steps.slice();
    steps.push(makeStep(
      "Polar differentiation",
      "\\frac{dy}{dx}=\\frac{r'\\sin\\theta+r\\cos\\theta}{r'\\cos\\theta-r\\sin\\theta}",
      "\\frac{dy}{dx}=\\frac{" + latex(dr.ast) + "\\sin(" + theta + ")+" + latex(radius) + "\\cos(" + theta + ")}{" + latex(dr.ast) + "\\cos(" + theta + ")-" + latex(radius) + "\\sin(" + theta + ")}",
      latex(result),
      "Use x=r cos(theta) and y=r sin(theta), then divide dy/dtheta by dx/dtheta."
    ));
    return {
      ast: result,
      latex: latex(result),
      text: toText(result),
      steps: steps,
      finalLatex: "\\boxed{" + latex(result) + "}",
      verification: verifyParametricNumerically(polarX, polarY, result, theta)
    };
  }

  function binomial(n, k) {
    let result = 1;
    for (let i = 1; i <= k; i += 1) result = result * (n - i + 1) / i;
    return result;
  }

  function differentiateLeibniz(firstSource, secondSource, order, variableName) {
    const variableToUse = variableName || "x";
    const n = Math.max(1, Math.min(8, Math.floor(Number(order) || 1)));
    const firstDerivatives = [parse(firstSource)];
    const secondDerivatives = [parse(secondSource)];
    const steps = [];
    for (let i = 1; i <= n; i += 1) {
      const firstResult = differentiate(firstDerivatives[i - 1], { variable: variableToUse });
      const secondResult = differentiate(secondDerivatives[i - 1], { variable: variableToUse });
      firstDerivatives.push(firstResult.ast);
      secondDerivatives.push(secondResult.ast);
      steps.push.apply(steps, firstResult.steps.concat(secondResult.steps));
    }
    const terms = [];
    for (let k = 0; k <= n; k += 1) {
      const coefficient = number(binomial(n, k));
      const term = simplify(binary("*", coefficient, binary("*", firstDerivatives[k], secondDerivatives[n - k])));
      terms.push(term);
    }
    const result = simplify(terms.reduce(function (sum, term) {
      return sum === null ? term : binary("+", sum, term);
    }, null));
    const priorTerms = [];
    for (let k = 0; k < n - 1; k += 1) {
      priorTerms.push(simplify(binary("*", number(binomial(n - 1, k)),
        binary("*", firstDerivatives[k], secondDerivatives[n - 1 - k]))));
    }
    priorTerms.push(simplify(binary("*", number(binomial(n - 1, n - 1)),
      binary("*", firstDerivatives[n - 1], secondDerivatives[0]))));
    const priorDerivative = simplify(priorTerms.reduce(function (sum, term) {
      return sum === null ? term : binary("+", sum, term);
    }, null));
    const summation = "\\sum_{k=0}^{" + n + "}\\binom{" + n + "}{k}f^{(k)}g^{(" + n + "-k)}";
    steps.push(makeStep(
      "Leibniz rule",
      "(fg)^{(n)}=\\sum_{k=0}^{n}\\binom{n}{k}f^{(k)}g^{(n-k)}",
      "(fg)^{(" + n + ")}=" + summation,
      latex(result),
      "Distribute the nth derivative across both factors using binomial coefficients."
    ));
    return {
      ast: result,
      latex: latex(result),
      text: toText(result),
      steps: steps,
      finalLatex: "\\boxed{" + latex(result) + "}",
      verification: verifyNumerically(priorDerivative, result, variableToUse)
    };
  }

  function differentiatePartial(source, variables) {
    const sequence = Array.isArray(variables) ? variables : [variables || "x"];
    if (!sequence.length || sequence.some(function (name) { return !/^[A-Za-z][A-Za-z0-9_]*$/.test(name); })) {
      throw new Error("Provide one or more valid variable names for partial differentiation.");
    }
    let current = parse(source);
    const steps = [];
    let verificationSource = current;
    let verificationVariable = sequence[0];
    sequence.forEach(function (name) {
      verificationSource = current;
      verificationVariable = name;
      const result = differentiate(current, { variable: name, partial: true });
      current = result.ast;
      steps.push.apply(steps, result.steps);
    });
    return {
      ast: current,
      latex: latex(current),
      text: toText(current),
      steps: steps,
      finalLatex: "\\boxed{" + latex(current) + "}",
      verification: verifyNumerically(verificationSource, current, verificationVariable)
    };
  }

  function differentiateTotal(source, dependencies, independent) {
    const independentName = independent || "x";
    const tree = parse(source);
    const relationSources = Object.assign({}, dependencies || {});
    relationSources[independentName] = independentName;
    const names = Object.keys(relationSources);
    const relations = {};
    names.forEach(function (name) { relations[name] = parse(relationSources[name]); });
    function resolveDependencies(node, exclude) {
      let resolved = node;
      for (let pass = 0; pass < names.length; pass += 1) {
        names.forEach(function (name) {
          if (name !== independentName && name !== exclude) {
            resolved = substituteVariable(resolved, name, relations[name]);
          }
        });
      }
      return resolved;
    }
    let result = number(0);
    const steps = [];
    names.forEach(function (name) {
      if (!contains(tree, name)) return;
      const partial = differentiate(tree, { variable: name, partial: true });
      partial.ast = resolveDependencies(partial.ast, name);
      const rate = name === independentName
        ? { ast: number(1), steps: [] }
        : differentiate(resolveDependencies(relations[name], name), { variable: independentName });
      result = simplify(binary("+", result, binary("*", partial.ast, rate.ast)));
      steps.push.apply(steps, partial.steps.concat(rate.steps));
    });
    steps.push(makeStep(
      "Total derivative",
      "\\frac{df}{dx}=\\sum_i\\frac{\\partial f}{\\partial x_i}\\frac{dx_i}{dx}",
      "\\frac{df}{d" + independentName + "}=" + names.map(function (name) {
        return "\\frac{\\partial f}{\\partial " + name + "}\\frac{d" + name + "}{d" + independentName + "}";
      }).join("+"),
      latex(result),
      "Apply the multivariable chain rule to each variable that depends on the independent variable."
    ));
    return {
      ast: result,
      latex: latex(result),
      text: toText(result),
      steps: steps,
      finalLatex: "\\boxed{" + latex(result) + "}",
      verification: verifyNumerically(resolveDependencies(tree, independentName), result, independentName)
    };
  }

  function differentiateAt(source, variableName, point, scope) {
    const x = variableName || "x";
    const tree = parse(source);
    const derivativeResult = differentiate(tree, { variable: x });
    const values = Object.assign({}, scope || {});
    values[x] = Number(point);
    const yValue = evaluate(tree, values);
    const slope = evaluate(derivativeResult.ast, values);
    if (!Number.isFinite(yValue) || !Number.isFinite(slope)) {
      throw new Error("The function or derivative is not defined at " + x + " = " + point + ".");
    }
    const pointNumber = number(Number(point));
    const functionValue = number(yValue);
    const slopeNode = number(slope);
    const tangent = simplify(binary("+", functionValue, binary("*", slopeNode, binary("-", variable(x), pointNumber))));
    const normal = slope === 0
      ? null
      : simplify(binary("+", pointNumber, binary("*", number(-1 / slope), binary("-", variable("y"), functionValue))));
    const steps = derivativeResult.steps.slice();
    steps.push(makeStep(
      "Tangent line at a point",
      "y-f(a)=f'(a)(" + x + "-a)",
      "y-" + latex(functionValue) + "=" + latex(slopeNode) + "(" + x + "-" + latex(pointNumber) + ")",
      latex(tangent),
      "The tangent line passes through (a,f(a)) and has slope f'(a)."
    ));
    return {
      derivative: derivativeResult.ast,
      derivativeLatex: derivativeResult.latex,
      point: { x: Number(point), variable: x, y: yValue },
      slope: slope,
      tangentAst: tangent,
      tangentLatex: latex(tangent),
      tangentEquationLatex: "y=" + latex(tangent),
      normalLatex: normal ? x + "=" + latex(normal) : x + "=" + latex(pointNumber),
      steps: steps,
      verification: derivativeResult.verification
    };
  }

  function differentiateLogarithmically(source, variableName) {
    const name = variableName || "x";
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) {
      throw new Error("Use a variable name starting with a letter, such as x or t.");
    }
    const tree = parse(source);
    if (tree.type === "binary" && tree.op === "=") {
      throw new Error("Logarithmic differentiation expects a function, not an equation.");
    }
    if (isZero(simplify(tree))) return differentiate(tree, { variable: name });
    const steps = [];
    function logarithmicDerivative(node) {
      if (node.type === "unary" && node.op === "-") return logarithmicDerivative(node.arg);
      if (node.type === "binary" && node.op === "*") {
        return simplify(binary("+", logarithmicDerivative(node.left), logarithmicDerivative(node.right)));
      }
      if (node.type === "binary" && node.op === "/") {
        return simplify(binary("-", logarithmicDerivative(node.left), logarithmicDerivative(node.right)));
      }
      const localSteps = [];
      const atomDerivative = derivative(node, name, localSteps, false, null);
      steps.push.apply(steps, localSteps);
      return simplify(binary("/", atomDerivative, node));
    }
    const logDerivative = logarithmicDerivative(tree);
    const result = simplify(binary("*", tree, logDerivative));
    addStep(
      steps,
      "Logarithmic product differentiation",
      tree,
      result,
      "\\frac{d}{d" + name + "}\\ln|f|=\\sum_i\\frac{f_i'}{f_i},\\quad f'=f\\frac{d}{dx}\\ln|f|",
      "\\frac{d}{dx}\\ln|uv|=\\frac{u'}{u}+\\frac{v'}{v}",
      "This form is valid where the original expression and each logarithmically differentiated factor are nonzero."
    );
    return {
      ast: result,
      latex: latex(result),
      text: toText(result),
      steps: steps,
      expandedAst: expand(result),
      expandedLatex: latex(expand(result)),
      finalLatex: "\\boxed{" + latex(result) + "}",
      domainAssumption: "The original expression and logarithmically differentiated factors must be nonzero.",
      verification: verifyNumerically(tree, result, name)
    };
  }

  function polynomialTerms(node, variableName) {
    if (!contains(node, variableName)) return new Map([[0, node]]);
    if (node.type === "variable" && node.name === variableName) return new Map([[1, number(1)]]);
    if (node.type === "unary") {
      const terms = polynomialTerms(node.arg, variableName);
      terms.forEach(function (coefficient, degree) { terms.set(degree, simplify(unary("-", coefficient))); });
      return terms;
    }
    if (node.type === "binary" && (node.op === "+" || node.op === "-")) {
      const left = polynomialTerms(node.left, variableName);
      const right = polynomialTerms(node.right, variableName);
      right.forEach(function (coefficient, degree) {
        const signed = node.op === "-" ? unary("-", coefficient) : coefficient;
        left.set(degree, left.has(degree) ? simplify(binary("+", left.get(degree), signed)) : simplify(signed));
      });
      return left;
    }
    if (node.type === "binary" && node.op === "*") {
      const left = polynomialTerms(node.left, variableName);
      const right = polynomialTerms(node.right, variableName);
      const product = new Map();
      left.forEach(function (leftCoefficient, leftDegree) {
        right.forEach(function (rightCoefficient, rightDegree) {
          const degree = leftDegree + rightDegree;
          const coefficient = simplify(binary("*", leftCoefficient, rightCoefficient));
          product.set(degree, product.has(degree)
            ? simplify(binary("+", product.get(degree), coefficient))
            : coefficient);
        });
      });
      return product;
    }
    if (node.type === "binary" && node.op === "^" && isNumber(node.right) &&
        Number.isInteger(node.right.value) && node.right.value >= 0 && node.right.value <= 12) {
      let product = new Map([[0, number(1)]]);
      const factor = polynomialTerms(node.left, variableName);
      for (let i = 0; i < node.right.value; i += 1) {
        const next = new Map();
        product.forEach(function (leftCoefficient, leftDegree) {
          factor.forEach(function (rightCoefficient, rightDegree) {
            const degree = leftDegree + rightDegree;
            const coefficient = simplify(binary("*", leftCoefficient, rightCoefficient));
            next.set(degree, next.has(degree)
              ? simplify(binary("+", next.get(degree), coefficient))
              : coefficient);
          });
        });
        product = next;
      }
      return product;
    }
    if (node.type === "binary" && node.op === "/" && !contains(node.right, variableName)) {
      const terms = polynomialTerms(node.left, variableName);
      terms.forEach(function (coefficient, degree) {
        terms.set(degree, simplify(binary("/", coefficient, node.right)));
      });
      return terms;
    }
    throw new Error("First-principles steps are currently supported for polynomial expressions (with variable-independent coefficients).");
  }

  function polynomialLatex(terms, variableName) {
    const pieces = [];
    Array.from(terms.keys()).sort(function (a, b) { return b - a; }).forEach(function (degree) {
      const coefficient = terms.get(degree);
      const power = degree === 0 ? null : (degree === 1 ? variable(variableName) : binary("^", variable(variableName), number(degree)));
      pieces.push(power ? (isOne(coefficient) ? latex(power) :
        (isNumber(coefficient, -1) ? "-" : latex(coefficient)) + latex(power)) : latex(coefficient));
    });
    return pieces.length ? pieces.join("+").replace(/\+\-/g, "-") : "0";
  }

  function expressionSumLatex(terms) {
    return terms.length
      ? terms.map(function (term) { return latex(term); }).join("+").replace(/\+\-/g, "-")
      : "0";
  }

  function substituteVariable(node, name, replacement) {
    if (node.type === "variable") return node.name === name ? replacement : node;
    if (node.type === "number") return node;
    if (node.type === "unary") return unary(node.op, substituteVariable(node.arg, name, replacement));
    if (node.type === "call") {
      return call(node.name, substituteVariable(node.arg, name, replacement),
        node.base ? substituteVariable(node.base, name, replacement) : null);
    }
    return binary(node.op, substituteVariable(node.left, name, replacement), substituteVariable(node.right, name, replacement));
  }

  function differentiateFirstPrinciples(source, variableName) {
    const x = variableName || "x";
    const tree = parse(source);
    const terms = polynomialTerms(tree, x);
    const quotientTerms = [];
    const limitTerms = new Map();
    const shiftedTree = substituteVariable(tree, x, binary("+", variable(x), variable("h")));
    terms.forEach(function (coefficient, degree) {
      for (let k = 1; k <= degree; k += 1) {
        const hDegree = k - 1;
        const factors = [coefficient, number(binomial(degree, k))];
        if (degree - k > 0) factors.push(binary("^", variable(x), number(degree - k)));
        if (hDegree > 0) factors.push(binary("^", variable("h"), number(hDegree)));
        const term = simplify(factors.reduce(function (left, right) { return binary("*", left, right); }));
        if (hDegree === 0) {
          const limitCoefficient = simplify(binary("*", coefficient, number(binomial(degree, k))));
          limitTerms.set(degree - 1, limitTerms.has(degree - 1)
            ? simplify(binary("+", limitTerms.get(degree - 1), limitCoefficient))
            : limitCoefficient);
        }
        quotientTerms.push(term);
      }
    });
    const derivativeResult = differentiate(tree, { variable: x });
    const steps = [
      makeStep(
        "First-principles definition",
        "f'(x)=\\lim_{h\\to 0}\\frac{f(x+h)-f(x)}{h}",
        "f'(x)=\\lim_{h\\to 0}\\frac{f(x+h)-f(x)}{h}",
        derivativeResult.latex,
        "The derivative is the limit of the average rate of change as the interval approaches zero."
      ),
      makeStep(
        "Substitution into the difference quotient",
        "f'(x)=\\lim_{h\\to 0}\\frac{f(x+h)-f(x)}{h}",
        "f'(x)=\\lim_{h\\to 0}\\frac{\\left(" + latex(shiftedTree) + "\\right)-\\left(" + latex(tree) + "\\right)}{h}",
        derivativeResult.latex,
        "Replace the function inputs by x+h and x in the definition."
      ),
      makeStep(
        "Expand and cancel the factor h",
        "\\text{Expand the numerator and cancel the common factor }h",
        "\\frac{f(x+h)-f(x)}{h}=" + expressionSumLatex(quotientTerms),
        derivativeResult.latex,
        "For a polynomial, binomial expansion exposes the terms that vanish as h approaches zero."
      ),
      makeStep(
        "Evaluate the limit",
        "\\lim_{h\\to 0}h^k=0\\quad(k>0)",
        "\\lim_{h\\to 0}\\left(" + expressionSumLatex(quotientTerms) + "\\right)=" + polynomialLatex(limitTerms, x),
        derivativeResult.latex,
        "Only terms independent of h remain in the limit."
      )
    ];
    return {
      ast: derivativeResult.ast,
      latex: derivativeResult.latex,
      text: derivativeResult.text,
      steps: steps,
      finalLatex: "\\boxed{" + derivativeResult.latex + "}",
      verification: derivativeResult.verification
    };
  }

  function numericCheck(expression, derivativeExpression, variableName, x, scope) {
    const h = 1e-5;
    const values = Object.assign({}, scope || {});
    values[variableName] = x;
    const plus = Object.assign({}, values);
    const minus = Object.assign({}, values);
    plus[variableName] = x + h;
    minus[variableName] = x - h;
    const symbolic = evaluate(derivativeExpression, values);
    const finiteDifference = (evaluate(expression, plus) - evaluate(expression, minus)) / (2 * h);
    const error = Math.abs(symbolic - finiteDifference);
    return {
      x: x,
      symbolic: symbolic,
      finiteDifference: finiteDifference,
      absoluteError: error,
      passed: Number.isFinite(symbolic) && Number.isFinite(finiteDifference) && error <= 1e-4 * Math.max(1, Math.abs(symbolic))
    };
  }

  function numericParametricCheck(xExpression, yExpression, derivativeExpression, parameter, value, scope) {
    const h = 1e-5;
    const values = Object.assign({}, scope || {});
    values[parameter] = value;
    const plus = Object.assign({}, values);
    const minus = Object.assign({}, values);
    plus[parameter] = value + h;
    minus[parameter] = value - h;
    const symbolic = evaluate(derivativeExpression, values);
    const deltaX = evaluate(xExpression, plus) - evaluate(xExpression, minus);
    const deltaY = evaluate(yExpression, plus) - evaluate(yExpression, minus);
    const finiteDifference = deltaX === 0 ? NaN : deltaY / deltaX;
    const error = Math.abs(symbolic - finiteDifference);
    return {
      x: value,
      symbolic: symbolic,
      finiteDifference: finiteDifference,
      absoluteError: error,
      passed: Number.isFinite(symbolic) && Number.isFinite(finiteDifference) &&
        error <= 1e-4 * Math.max(1, Math.abs(symbolic))
    };
  }

  function collectVariables(node, names) {
    if (node.type === "variable") names.add(node.name);
    else if (node.type === "unary") collectVariables(node.arg, names);
    else if (node.type === "call") {
      collectVariables(node.arg, names);
      if (node.base) collectVariables(node.base, names);
    } else if (node.type === "binary") {
      collectVariables(node.left, names);
      collectVariables(node.right, names);
    }
    return names;
  }

  function verifyNumerically(expression, derivativeExpression, variableName, options) {
    const settings = options || {};
    const required = Math.max(1, Math.floor(Number(settings.samples) || 5));
    const attemptsLimit = Math.max(required, Math.floor(Number(settings.maxAttempts) || required * 80));
    const range = settings.range || [-2, 2];
    const minimum = Number(range[0]);
    const maximum = Number(range[1]);
    if (!Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum >= maximum) {
      throw new Error("Verification range must contain two finite numbers in increasing order.");
    }
    const random = typeof settings.random === "function" ? settings.random : Math.random;
    const baseScope = Object.assign({}, settings.scope || {});
    const names = collectVariables(expression, new Set());
    const checks = [];
    const skipped = [];
    const seen = new Set();
    let attempts = 0;
    for (let attempt = 0; attempt < attemptsLimit && checks.length < required; attempt += 1) {
      attempts += 1;
      const x = minimum + random() * (maximum - minimum);
      const key = x.toPrecision(12);
      if (seen.has(key)) continue;
      seen.add(key);
      const scope = Object.assign({}, baseScope);
      names.forEach(function (name) {
        if (name !== variableName && !Object.prototype.hasOwnProperty.call(scope, name)) {
          scope[name] = -2 + random() * 4;
        }
      });
      try {
        const check = numericCheck(expression, derivativeExpression, variableName, x, scope);
        if (!Number.isFinite(check.symbolic) || !Number.isFinite(check.finiteDifference)) {
          skipped.push({ x: x, reason: "outside the real-valued domain" });
        } else {
          checks.push(check);
        }
      } catch (error) {
        skipped.push({ x: x, reason: error instanceof Error ? error.message : String(error) });
      }
    }
    const passedCount = checks.filter(function (check) { return check.passed; }).length;
    const enoughPoints = checks.length === required;
    return {
      passed: enoughPoints && passedCount === required,
      required: required,
      valid: checks.length,
      passedCount: passedCount,
      attempts: attempts,
      checks: checks,
      skipped: skipped,
      reason: !enoughPoints
        ? "Could not find " + required + " valid real-domain sample points."
        : (passedCount !== required ? "One or more finite-difference checks did not match." : null)
    };
  }

  function verifyParametricNumerically(xExpression, yExpression, derivativeExpression, parameter, options) {
    const settings = options || {};
    const required = Math.max(1, Math.floor(Number(settings.samples) || 5));
    const attemptsLimit = Math.max(required, Math.floor(Number(settings.maxAttempts) || required * 80));
    const range = settings.range || [-2, 2];
    const minimum = Number(range[0]);
    const maximum = Number(range[1]);
    if (!Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum >= maximum) {
      throw new Error("Verification range must contain two finite numbers in increasing order.");
    }
    const random = typeof settings.random === "function" ? settings.random : Math.random;
    const checks = [];
    const skipped = [];
    const seen = new Set();
    const names = collectVariables(xExpression, collectVariables(yExpression, new Set()));
    const baseScope = Object.assign({}, settings.scope || {});
    let attempts = 0;
    for (let attempt = 0; attempt < attemptsLimit && checks.length < required; attempt += 1) {
      attempts += 1;
      const value = minimum + random() * (maximum - minimum);
      const key = value.toPrecision(12);
      if (seen.has(key)) continue;
      seen.add(key);
      const scope = Object.assign({}, baseScope);
      names.forEach(function (name) {
        if (name !== parameter && !Object.prototype.hasOwnProperty.call(scope, name)) {
          scope[name] = -2 + random() * 4;
        }
      });
      try {
        const check = numericParametricCheck(xExpression, yExpression, derivativeExpression, parameter, value, scope);
        if (!Number.isFinite(check.symbolic) || !Number.isFinite(check.finiteDifference)) {
          skipped.push({ x: value, reason: "outside the real-valued parametric domain or dx/dt is zero" });
        } else {
          checks.push(check);
        }
      } catch (error) {
        skipped.push({ x: value, reason: error instanceof Error ? error.message : String(error) });
      }
    }
    const passedCount = checks.filter(function (check) { return check.passed; }).length;
    const enoughPoints = checks.length === required;
    return {
      passed: enoughPoints && passedCount === required,
      required: required,
      valid: checks.length,
      passedCount: passedCount,
      attempts: attempts,
      checks: checks,
      skipped: skipped,
      reason: !enoughPoints
        ? "Could not find " + required + " valid real parametric sample points."
        : (passedCount !== required ? "One or more finite-difference checks did not match." : null)
    };
  }

  function expand(node) {
    if (node.type === "number" || node.type === "variable") return node;
    if (node.type === "unary") return unary(node.op, expand(node.arg));
    if (node.type === "call") return call(node.name, expand(node.arg), node.base ? expand(node.base) : null);
    const left = expand(node.left);
    const right = expand(node.right);
    if (node.op === "*" && left.type === "binary" && (left.op === "+" || left.op === "-")) {
      return expand(binary(left.op, binary("*", left.left, right), binary("*", left.right, right)));
    }
    if (node.op === "*" && right.type === "binary" && (right.op === "+" || right.op === "-")) {
      return expand(binary(right.op, binary("*", left, right.left), binary("*", left, right.right)));
    }
    return binary(node.op, left, right);
  }

  function factorCommonTerms(node) {
    const terms = [];
    function collectTerms(term, sign) {
      if (term.type === "unary" && term.op === "-") collectTerms(term.arg, -sign);
      else if (term.type === "binary" && term.op === "+") {
        collectTerms(term.left, sign);
        collectTerms(term.right, sign);
      } else if (term.type === "binary" && term.op === "-") {
        collectTerms(term.left, sign);
        collectTerms(term.right, -sign);
      } else terms.push({ node: term, sign: sign });
    }
    collectTerms(node, 1);
    if (terms.length < 2) return node;
    terms.forEach(function (term) {
      term.coefficient = term.sign;
      term.factors = new Map();
      function addFactor(factor) {
        const key = expressionKey(factor);
        const entry = term.factors.get(key);
        term.factors.set(key, { factor: factor, count: (entry ? entry.count : 0) + 1 });
      }
      function collectFactors(factor) {
        if (factor.type === "number") {
          if (factor.value < 0) term.coefficient *= -1;
          term.coefficient *= Math.abs(factor.value);
        } else if (factor.type === "binary" && factor.op === "*") {
          collectFactors(factor.left);
          collectFactors(factor.right);
        } else if (factor.type === "binary" && factor.op === "^" && isNumber(factor.right) &&
            Number.isInteger(factor.right.value) && factor.right.value > 0 && factor.right.value <= 16) {
          for (let i = 0; i < factor.right.value; i += 1) addFactor(factor.left);
        } else addFactor(factor);
      }
      collectFactors(term.node);
    });
    const common = new Map(Array.from(terms[0].factors.entries()).map(function (entry) {
      return [entry[0], { factor: entry[1].factor, count: entry[1].count }];
    }));
    terms.slice(1).forEach(function (term) {
      Array.from(common.keys()).forEach(function (key) {
        const count = term.factors.has(key) ? term.factors.get(key).count : 0;
        if (!count) common.delete(key);
        else common.get(key).count = Math.min(common.get(key).count, count);
      });
    });
    if (!common.size) return node;
    const commonFactors = [];
    common.forEach(function (entry) {
      commonFactors.push(entry.count === 1 ? entry.factor : binary("^", entry.factor, number(entry.count)));
    });
    let inner = null;
    terms.forEach(function (term) {
      const remainder = [];
      term.factors.forEach(function (entry, key) {
        const left = entry.count - (common.has(key) ? common.get(key).count : 0);
        for (let i = 0; i < left; i += 1) remainder.push(entry.factor);
      });
      let expression = remainder.reduce(function (product, factor) {
        return product === null ? factor : binary("*", product, factor);
      }, null);
      if (expression === null) expression = number(1);
      if (term.coefficient !== 1) expression = simplify(binary("*", number(Math.abs(term.coefficient)), expression));
      if (term.coefficient < 0) expression = unary("-", expression);
      inner = inner === null ? expression : binary("+", inner, expression);
    });
    const commonProduct = commonFactors.reduce(function (product, factor) {
      return product === null ? factor : binary("*", product, factor);
    }, null);
    return simplify(binary("*", commonProduct, simplify(inner)));
  }

  function canonicalProduct(node) {
    const factors = [];
    let coefficient = 1;
    function collect(factor) {
      if (factor.type === "unary" && factor.op === "-") {
        coefficient *= -1;
        collect(factor.arg);
      } else if (factor.type === "number") {
        coefficient *= factor.value;
      } else if (factor.type === "binary" && factor.op === "*") {
        collect(factor.left);
        collect(factor.right);
      } else if (factor.type === "binary" && factor.op === "^" && isNumber(factor.right) &&
          Number.isInteger(factor.right.value) && factor.right.value > 0 && factor.right.value <= 16) {
        for (let i = 0; i < factor.right.value; i += 1) collect(factor.left);
      } else {
        factors.push(canonical(factor));
      }
    }
    collect(node);
    factors.push("n:" + Number(coefficient.toPrecision(12)));
    return "product(" + factors.sort().join(",") + ")";
  }

  function canonical(node) {
    const simplified = simplify(expand(node));
    if (simplified.type === "number") return "n:" + Number(simplified.value.toPrecision(12));
    if (simplified.type === "variable") return "v:" + simplified.name;
    if (simplified.type === "unary") return simplified.op === "-" ? canonicalProduct(simplified) : "u:" + canonical(simplified.arg);
    if (simplified.type === "call") return "c:" + simplified.name + "(" + canonical(simplified.arg) + ")" + (simplified.base ? "_" + canonical(simplified.base) : "");
    if (simplified.op === "+" || simplified.op === "-") {
      const terms = [];
      function collectTerms(term, sign) {
        if (term.type === "binary" && term.op === "+") {
          collectTerms(term.left, sign);
          collectTerms(term.right, sign);
        } else if (term.type === "binary" && term.op === "-") {
          collectTerms(term.left, sign);
          collectTerms(term.right, -sign);
        } else if (term.type === "unary" && term.op === "-") {
          collectTerms(term.arg, -sign);
        } else {
          terms.push((sign < 0 ? "-" : "+") + canonical(term));
        }
      }
      collectTerms(simplified, 1);
      return "sum(" + terms.sort().join(",") + ")";
    }
    if (simplified.op === "*") return canonicalProduct(simplified);
    if (simplified.op === "^" && isNumber(simplified.right) && Number.isInteger(simplified.right.value) &&
      simplified.right.value > 0 && simplified.right.value <= 16) {
      return canonicalProduct(simplified);
    }
    return simplified.op + "(" + canonical(simplified.left) + "," + canonical(simplified.right) + ")";
  }

  function equivalent(first, second, variableName) {
    try {
      const a = typeof first === "string" ? parse(first) : first;
      const b = typeof second === "string" ? parse(second) : second;
      return canonical(a) === canonical(b);
    } catch (_error) {
      return false;
    }
  }

  function analyzeFunction(source, variableName, options) {
    const name = variableName || "x";
    const settings = options || {};
    const range = settings.range || [-10, 10];
    const minimum = Number(range[0]);
    const maximum = Number(range[1]);
    const samples = Math.max(50, Math.min(2000, Math.floor(Number(settings.samples) || 400)));
    if (!Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum >= maximum) {
      throw new Error("Analysis range must contain two finite numbers in increasing order.");
    }
    const expression = parse(source);
    const first = differentiate(expression, { variable: name });
    const second = differentiate(first.ast, { variable: name });
    const rows = [];
    function safeValue(ast, x) {
      try {
        const values = Object.assign({}, settings.scope || {});
        values[name] = x;
        const value = evaluate(ast, values);
        return Number.isFinite(value) ? value : null;
      } catch (_error) {
        return null;
      }
    }
    for (let i = 0; i <= samples; i += 1) {
      const x = minimum + (maximum - minimum) * i / samples;
      rows.push({
        x: x,
        value: safeValue(expression, x),
        first: safeValue(first.ast, x),
        second: safeValue(second.ast, x)
      });
    }
    function rootsFor(key) {
      const roots = [];
      function valueAt(x) { return safeValue(key === "first" ? first.ast : second.ast, x); }
      for (let i = 0; i < rows.length - 1; i += 1) {
        const left = rows[i];
        const right = rows[i + 1];
        if (left.value === null || right.value === null || left[key] === null || right[key] === null) continue;
        if (Math.abs(left[key]) < 1e-8) roots.push(left.x);
        if (left[key] * right[key] >= 0) continue;
        let low = left.x;
        let high = right.x;
        let lowValue = left[key];
        for (let iteration = 0; iteration < 50; iteration += 1) {
          const mid = (low + high) / 2;
          const midValue = valueAt(mid);
          if (midValue === null) break;
          if (Math.abs(midValue) < 1e-10) {
            low = mid;
            high = mid;
            break;
          }
          if (lowValue * midValue <= 0) high = mid;
          else {
            low = mid;
            lowValue = midValue;
          }
        }
        roots.push((low + high) / 2);
      }
      if (rows.length && rows[rows.length - 1].value !== null &&
          rows[rows.length - 1][key] !== null && Math.abs(rows[rows.length - 1][key]) < 1e-8) {
        roots.push(rows[rows.length - 1].x);
      }
      return roots.filter(function (root, index) {
        return roots.findIndex(function (other) { return Math.abs(other - root) < 1e-5; }) === index;
      });
    }
    const critical = rootsFor("first").map(function (x) {
      const y = safeValue(expression, x);
      const curvature = safeValue(second.ast, x);
      const delta = Math.max(1e-4, (maximum - minimum) / samples);
      const before = safeValue(first.ast, Math.max(minimum, x - delta));
      const after = safeValue(first.ast, Math.min(maximum, x + delta));
      const firstTest = before !== null && after !== null
        ? (before > 0 && after < 0 ? "local maximum" : (before < 0 && after > 0 ? "local minimum" : "inconclusive"))
        : "inconclusive";
      const secondTest = curvature > 1e-8 ? "local minimum" : (curvature < -1e-8 ? "local maximum" : "inconclusive");
      return { x: x, y: y, firstDerivativeTest: firstTest, secondDerivativeTest: secondTest };
    });
    const inflections = rootsFor("second").map(function (x) {
      return { x: x, y: safeValue(expression, x) };
    });
    const domainIntervals = [];
    let intervalStart = null;
    let previousValid = false;
    rows.forEach(function (row, index) {
      const valid = row.value !== null;
      if (valid && !previousValid) intervalStart = row.x;
      if (!valid && previousValid) domainIntervals.push({ start: intervalStart, end: rows[index - 1].x });
      previousValid = valid;
    });
    if (previousValid) domainIntervals.push({ start: intervalStart, end: maximum });
    const derivativeUndefined = rows.filter(function (row) {
      return row.value !== null && row.first === null;
    }).map(function (row) { return row.x; });
    const breakpoints = [minimum].concat(critical.map(function (item) { return item.x; }), [maximum]);
    const intervals = [];
    for (let i = 0; i < breakpoints.length - 1; i += 1) {
      const start = breakpoints[i];
      const end = breakpoints[i + 1];
      const midpoint = (start + end) / 2;
      const slope = safeValue(first.ast, midpoint);
      intervals.push({
        start: start,
        end: end,
        behavior: slope === null ? "undefined" : (slope > 0 ? "increasing" : (slope < 0 ? "decreasing" : "constant"))
      });
    }
    const result = {
      domain: {
        exact: false,
        sampledIntervals: domainIntervals,
        note: "Numerical domain estimates over the selected range; this is not a symbolic domain proof."
      },
      derivativeUndefined: {
        exact: false,
        sampledPoints: derivativeUndefined,
        note: "Only sampled locations where f is finite and f' is not finite are reported."
      },
      criticalPoints: critical,
      monotonicIntervals: intervals,
      inflectionPoints: inflections,
      range: [minimum, maximum],
      sampleCount: samples,
      note: "Critical points and inflections are numerical estimates; even-multiplicity roots and discontinuities may be missed."
    };
    if (settings.point !== undefined) result.atPoint = differentiateAt(expression, name, settings.point, settings.scope || {});
    return result;
  }

  global.DiffEngine = {
    parse: parse,
    fromMathJSON: fromMathJSON,
    simplify: simplify,
    differentiate: differentiate,
    differentiateImplicit: differentiateImplicit,
    differentiateParametric: differentiateParametric,
    differentiateParametricSecond: differentiateParametricSecond,
    differentiatePolar: differentiatePolar,
    differentiateLeibniz: differentiateLeibniz,
    differentiatePartial: differentiatePartial,
    differentiateTotal: differentiateTotal,
    differentiateAt: differentiateAt,
    differentiateLogarithmically: differentiateLogarithmically,
    differentiateFirstPrinciples: differentiateFirstPrinciples,
    evaluate: evaluate,
    latex: latex,
    toText: toText,
    numericCheck: numericCheck,
    numericParametricCheck: numericParametricCheck,
    verifyNumerically: verifyNumerically,
    verifyParametricNumerically: verifyParametricNumerically,
    analyzeFunction: analyzeFunction,
    equivalent: equivalent
  };
}(window));
