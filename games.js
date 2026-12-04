(function () {
  "use strict";

  const $ = function (selector) { return document.querySelector(selector); };
  const $$ = function (selector) { return Array.from(document.querySelectorAll(selector)); };
  const QUIZ_SECONDS = 60;
  const QUIZ_EXPRESSIONS = {
    1: [
      { expression: "x^2", prompt: "x^2" },
      { expression: "x^3", prompt: "x^3" },
      { expression: "5x", prompt: "5x" },
      { expression: "sin(x)", prompt: "\\sin(x)" },
      { expression: "cos(x)", prompt: "\\cos(x)" },
      { expression: "ln(x)", prompt: "\\ln(x)" },
      { expression: "x^4+3x", prompt: "x^4+3x" },
      { expression: "e^x", prompt: "e^x" }
    ],
    2: [
      { expression: "x*sin(x)", prompt: "x\\sin(x)" },
      { expression: "x^2*e^x", prompt: "x^2e^x" },
      { expression: "x/(x+1)", prompt: "\\frac{x}{x+1}" },
      { expression: "ln(x^2+1)", prompt: "\\ln(x^2+1)" },
      { expression: "tan(2x)", prompt: "\\tan(2x)" },
      { expression: "sqrt(x)", prompt: "\\sqrt{x}" },
      { expression: "x^3+sin(x)", prompt: "x^3+\\sin(x)" }
    ],
    3: [
      { expression: "x^x", prompt: "x^x" },
      { expression: "asin(x)", prompt: "\\arcsin(x)" },
      { expression: "x^2/(x+1)", prompt: "\\frac{x^2}{x+1}" },
      { expression: "sin(x^2)", prompt: "\\sin(x^2)" },
      { expression: "ln(sin(x))", prompt: "\\ln(\\sin(x))" },
      { expression: "e^(x^2)", prompt: "e^{x^2}" },
      { expression: "cos(3x)", prompt: "\\cos(3x)" }
    ]
  };

  const MATCH_PAIRS = [
    { expression: "x^2", prompt: "x^2" },
    { expression: "sin(x)", prompt: "\\sin(x)" },
    { expression: "ln(x)", prompt: "\\ln(x)" },
    { expression: "x^3+2x", prompt: "x^3+2x" },
    { expression: "e^x", prompt: "e^x" },
    { expression: "cos(2x)", prompt: "\\cos(2x)" }
  ];

  const MISTAKES = [
    {
      expression: "x^2*sin(x)",
      display: "x^2\\sin(x)",
      work: "2x\\cos(x)+\\sin(x)",
      correct: "2x\\sin(x)+x^2\\cos(x)",
      options: ["The product rule was applied incorrectly.", "The power rule was applied incorrectly.", "The derivative of sine was applied incorrectly.", "No mistake; the result is correct."],
      answer: 0,
      explanation: "Use (fg)′ = f′g + fg′: (x²)′sin(x) + x²(sin(x))′ = 2x sin(x) + x² cos(x)."
    },
    {
      expression: "sin(3x)",
      display: "\\sin(3x)",
      work: "\\cos(3x)",
      correct: "3\\cos(3x)",
      options: ["The chain rule's inner derivative is missing.", "The derivative of cosine has the wrong sign.", "The power rule should be used instead.", "No mistake; the result is correct."],
      answer: 0,
      explanation: "The outer derivative is cos(3x), and the inner derivative is (3x)′ = 3, so the result is 3cos(3x)."
    },
    {
      expression: "x^3-4x",
      display: "x^3-4x",
      work: "3x^2+4",
      correct: "3x^2-4",
      options: ["The constant multiple was differentiated incorrectly.", "The minus sign was lost when differentiating the second term.", "The power rule was applied incorrectly to x^3.", "No mistake; the result is correct."],
      answer: 1,
      explanation: "Differentiate the terms separately: (x³)′ − (4x)′ = 3x² − 4."
    },
    {
      expression: "x/(x+1)",
      display: "\\frac{x}{x+1}",
      work: "\\frac{(x+1)-x}{x+1}",
      correct: "\\frac{1}{(x+1)^2}",
      options: ["The denominator should be squared.", "The numerator terms are in the wrong order.", "The quotient rule should use a product.", "No mistake; the result is correct."],
      answer: 0,
      explanation: "The quotient rule gives [1·(x+1) − x·1]/(x+1)² = 1/(x+1)²."
    }
  ];

  const RULE_QUESTIONS = [
    { expression: "x^5", prompt: "x^5", rule: "Power rule" },
    { expression: "x*sin(x)", prompt: "x\\sin(x)", rule: "Product rule" },
    { expression: "(x^2+1)/(x+2)", prompt: "\\frac{x^2+1}{x+2}", rule: "Quotient rule" },
    { expression: "sin(x^2)", prompt: "\\sin(x^2)", rule: "Chain rule" },
    { expression: "ln(3x+1)", prompt: "\\ln(3x+1)", rule: "Chain rule" },
    { expression: "x^3-4x", prompt: "x^3-4x", rule: "Sum and difference rules" },
    { expression: "e^(2x)", prompt: "e^{2x}", rule: "Chain rule" }
  ];

  let score = 0;
  let streak = 0;
  let timeLeft = QUIZ_SECONDS;
  let timer = null;
  let quizActive = false;
  let currentQuiz = null;
  let selectedMatch = null;
  let matchedCount = 0;
  let mistakeIndex = -1;
  let ruleIndex = -1;

  function renderMath(node, latex) {
    node.replaceChildren();
    if (globalThis.katex) globalThis.katex.render(latex, node, { throwOnError: false, displayMode: false, strict: "ignore" });
    else node.textContent = latex;
  }

  function randomize(items) {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const temporary = result[i];
      result[i] = result[j];
      result[j] = temporary;
    }
    return result;
  }

  function chooseOne(items, previousIndex) {
    if (items.length < 2) return 0;
    let index = Math.floor(Math.random() * items.length);
    if (index === previousIndex) index = (index + 1) % items.length;
    return index;
  }

  function makeMathButton(latex, className) {
    const button = document.createElement("button");
    const content = document.createElement("span");
    button.type = "button";
    button.className = className || "answer-button";
    content.className = "math-output";
    renderMath(content, latex);
    button.appendChild(content);
    return button;
  }

  function setFeedback(selector, message, good) {
    const node = $(selector);
    node.textContent = message;
    node.style.color = good ? "var(--green)" : "";
  }

  function buildQuizBank(level) {
    return QUIZ_EXPRESSIONS[level].map(function (item) {
      const parsed = DiffEngine.parse(item.expression);
      return {
        expression: item.expression,
        prompt: item.prompt,
        answer: DiffEngine.differentiate(parsed).ast,
        answerLatex: DiffEngine.differentiate(parsed).latex
      };
    });
  }

  function pickDistractors(correct, bank, correctExpression) {
    const candidates = [];
    bank.forEach(function (item) {
      if (item.expression !== correctExpression && !DiffEngine.equivalent(item.answer, correct)) candidates.push(item.answer);
    });
    return randomize(candidates).slice(0, 3);
  }

  function askQuizQuestion() {
    if (!quizActive) return;
    const level = Number($("#quiz-level").value);
    const bank = buildQuizBank(level);
    const item = bank[Math.floor(Math.random() * bank.length)];
    currentQuiz = item;
    const options = randomize([item.answer].concat(pickDistractors(item.answer, bank, item.expression)));
    const question = $("#quiz-question");
    question.replaceChildren();
    question.append("Differentiate ");
    const math = document.createElement("span");
    math.className = "math-output";
    renderMath(math, item.prompt);
    question.appendChild(math);
    const answers = $("#quiz-answers");
    answers.replaceChildren();
    options.forEach(function (candidate) {
      const button = makeMathButton(DiffEngine.latex(candidate));
      button.diffAnswer = candidate;
      button.addEventListener("click", function () { answerQuiz(button, candidate, item.answer, level); });
      answers.appendChild(button);
    });
    $("#quiz-feedback").textContent = "";
  }

  function answerQuiz(button, answer, expected, level) {
    if (!quizActive) return;
    $$("#quiz-answers button").forEach(function (option) { option.disabled = true; });
    const isCorrect = DiffEngine.equivalent(answer, expected);
    if (isCorrect) {
      streak += 1;
      score += 10 * level + Math.min(streak - 1, 5) * 2;
      button.classList.add("is-correct");
      setFeedback("#quiz-feedback", "Correct! The expressions are mathematically equivalent.", true);
    } else {
      streak = 0;
      button.classList.add("is-wrong");
      setFeedback("#quiz-feedback", "Not quite. The correct derivative is shown in green.", false);
      $$("#quiz-answers button").forEach(function (option) {
        if (option.diffAnswer && DiffEngine.equivalent(option.diffAnswer, expected)) option.classList.add("is-correct");
      });
    }
    $("#quiz-score").textContent = String(score);
    $("#quiz-streak").textContent = String(streak);
    window.setTimeout(askQuizQuestion, 900);
  }

  function updateLeaderboard() {
    let entries;
    try {
      entries = JSON.parse(localStorage.getItem("diffmaster-leaderboard") || "[]");
      if (!Array.isArray(entries)) entries = [];
    } catch (error) {
      console.warn("Unable to read the local leaderboard.", error);
      entries = [];
    }
    const list = $("#leaderboard-list");
    list.replaceChildren();
    if (!entries.length) {
      const empty = document.createElement("li");
      empty.textContent = "Play a round to add your score.";
      list.appendChild(empty);
      return;
    }
    entries.slice(0, 5).forEach(function (entry) {
      const item = document.createElement("li");
      item.textContent = entry.score + " points · level " + entry.level + " · " + new Date(entry.date).toLocaleDateString();
      list.appendChild(item);
    });
  }

  function saveScore() {
    if (score <= 0) return;
    let entries;
    try {
      entries = JSON.parse(localStorage.getItem("diffmaster-leaderboard") || "[]");
      if (!Array.isArray(entries)) entries = [];
      entries.push({ score: score, level: Number($("#quiz-level").value), date: Date.now() });
      entries.sort(function (a, b) { return b.score - a.score || a.date - b.date; });
      localStorage.setItem("diffmaster-leaderboard", JSON.stringify(entries.slice(0, 5)));
    } catch (error) {
      console.warn("Unable to save the local leaderboard.", error);
      setFeedback("#quiz-feedback", "Round finished, but this browser could not save the leaderboard.", false);
    }
    updateLeaderboard();
  }

  function endQuiz() {
    if (!quizActive) return;
    quizActive = false;
    window.clearInterval(timer);
    timer = null;
    $("#quiz-time").textContent = "0";
    $("#quiz-start-button").textContent = "Play again";
    $("#quiz-answers").replaceChildren();
    $("#quiz-question").textContent = "Time's up! Final score: " + score + " points.";
    setFeedback("#quiz-feedback", "Your score has been added to the local leaderboard.", true);
    saveScore();
  }

  function startQuiz() {
    if (timer) window.clearInterval(timer);
    score = 0;
    streak = 0;
    timeLeft = QUIZ_SECONDS;
    quizActive = true;
    $("#quiz-score").textContent = "0";
    $("#quiz-streak").textContent = "0";
    $("#quiz-time").textContent = String(timeLeft);
    $("#quiz-start-button").textContent = "Quiz in progress…";
    $("#quiz-start-button").disabled = true;
    $("#quiz-feedback").textContent = "";
    askQuizQuestion();
    timer = window.setInterval(function () {
      timeLeft -= 1;
      $("#quiz-time").textContent = String(timeLeft);
      if (timeLeft <= 0) {
        endQuiz();
        $("#quiz-start-button").disabled = false;
      }
    }, 1000);
  }

  function showGame(name) {
    $$(".game-tab").forEach(function (tab) {
      const active = tab.dataset.game === name;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    $$("[data-game-panel]").forEach(function (panel) {
      panel.hidden = panel.dataset.gamePanel !== name;
    });
  }

  function startMatchRound() {
    selectedMatch = null;
    matchedCount = 0;
    $("#match-feedback").textContent = "";
    const functionCards = MATCH_PAIRS.map(function (pair, index) {
      return { kind: "function", index: index, latex: pair.prompt };
    });
    const derivativeCards = MATCH_PAIRS.map(function (pair, index) {
      const derivative = DiffEngine.differentiate(pair.expression);
      return { kind: "derivative", index: index, latex: derivative.latex, ast: derivative.ast };
    });
    const cards = randomize(functionCards.concat(derivativeCards));
    const board = $("#match-board");
    board.replaceChildren();
    cards.forEach(function (card) {
      const button = makeMathButton(card.latex, "match-card");
      button.dataset.kind = card.kind;
      button.dataset.index = String(card.index);
      button.setAttribute("aria-label", card.kind === "function" ? "Function card" : "Derivative card");
      button.addEventListener("click", function () { selectMatchCard(button, card); });
      board.appendChild(button);
    });
  }

  function selectMatchCard(button, card) {
    if (button.disabled || button.classList.contains("is-matched")) return;
    if (!selectedMatch) {
      selectedMatch = { button: button, card: card };
      button.classList.add("is-selected");
      return;
    }
    if (selectedMatch.button === button) {
      button.classList.remove("is-selected");
      selectedMatch = null;
      return;
    }
    const first = selectedMatch;
    first.button.classList.remove("is-selected");
    selectedMatch = null;
    if (first.card.kind === card.kind) {
      button.classList.add("is-selected");
      selectedMatch = { button: button, card: card };
      setFeedback("#match-feedback", "Pick one function card and one derivative card.", false);
      return;
    }
    const functionCard = first.card.kind === "function" ? first.card : card;
    const derivativeCard = first.card.kind === "derivative" ? first.card : card;
    const expected = DiffEngine.differentiate(MATCH_PAIRS[functionCard.index].expression).ast;
    const isMatch = DiffEngine.equivalent(derivativeCard.ast, expected);
    if (isMatch) {
      first.button.classList.add("is-matched");
      button.classList.add("is-matched");
      first.button.disabled = true;
      button.disabled = true;
      matchedCount += 1;
      setFeedback("#match-feedback", matchedCount === MATCH_PAIRS.length ? "All pairs matched! Great work." : "Correct match.", true);
    } else {
      first.button.classList.add("is-wrong");
      button.classList.add("is-wrong");
      setFeedback("#match-feedback", "Those aren't a function and its derivative. Try another pair.", false);
      window.setTimeout(function () {
        first.button.classList.remove("is-wrong");
        button.classList.remove("is-wrong");
      }, 650);
    }
  }

  function askMistake() {
    mistakeIndex = chooseOne(MISTAKES, mistakeIndex);
    const item = MISTAKES[mistakeIndex];
    const prompt = $("#mistake-prompt");
    prompt.replaceChildren();
    const line1 = document.createElement("div");
    const line2 = document.createElement("div");
    const line3 = document.createElement("p");
    line1.className = "math-output";
    line2.className = "math-output";
    line3.textContent = "Which statement best identifies the mistake?";
    renderMath(line1, "\\frac{d}{dx}\\left[" + item.display + "\\right]=");
    renderMath(line2, item.work);
    prompt.append(line1, line2, line3);
    const options = $("#mistake-options");
    options.replaceChildren();
    item.options.forEach(function (option, index) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "answer-button";
      button.textContent = option;
      button.addEventListener("click", function () {
        $$("#mistake-options button").forEach(function (entry) { entry.disabled = true; });
        if (index === item.answer) {
          button.classList.add("is-correct");
          const derivative = DiffEngine.differentiate(item.expression);
          setFeedback("#mistake-feedback", item.explanation + " Correct derivative: ", true);
          const answer = document.createElement("span");
          answer.className = "math-output";
          renderMath(answer, derivative.latex);
          $("#mistake-feedback").appendChild(answer);
        } else {
          button.classList.add("is-wrong");
          setFeedback("#mistake-feedback", "Not this one. " + item.explanation, false);
          options.children[item.answer].classList.add("is-correct");
        }
      });
      options.appendChild(button);
    });
    $("#mistake-feedback").textContent = "";
  }

  function askRuleQuestion() {
    ruleIndex = chooseOne(RULE_QUESTIONS, ruleIndex);
    const item = RULE_QUESTIONS[ruleIndex];
    const prompt = $("#rule-prompt");
    prompt.replaceChildren();
    prompt.append("Which main rule is most useful for differentiating ");
    const math = document.createElement("span");
    math.className = "math-output";
    renderMath(math, item.prompt);
    prompt.append(math, "?");
    const rules = ["Power rule", "Product rule", "Quotient rule", "Chain rule", "Sum and difference rules"];
    const options = randomize(rules);
    const container = $("#rule-options");
    container.replaceChildren();
    options.forEach(function (rule) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "answer-button";
      button.textContent = rule;
      button.addEventListener("click", function () {
        $$("#rule-options button").forEach(function (entry) { entry.disabled = true; });
        if (rule === item.rule) {
          button.classList.add("is-correct");
          const derivative = DiffEngine.differentiate(item.expression);
          setFeedback("#rule-feedback", "Correct: the derivative is " + derivative.text + ".", true);
        } else {
          button.classList.add("is-wrong");
          setFeedback("#rule-feedback", "The best choice here is " + item.rule + ".", false);
          Array.from(container.children).forEach(function (entry) {
            if (entry.textContent === item.rule) entry.classList.add("is-correct");
          });
        }
      });
      container.appendChild(button);
    });
    $("#rule-feedback").textContent = "";
  }

  function initialize() {
    $$(".game-tab").forEach(function (tab) {
      tab.addEventListener("click", function () { showGame(tab.dataset.game); });
    });
    $("#quiz-start-button").addEventListener("click", startQuiz);
    $("#quiz-level").addEventListener("change", function () {
      if (quizActive) askQuizQuestion();
    });
    $("#match-new-button").addEventListener("click", startMatchRound);
    $("#mistake-next-button").addEventListener("click", askMistake);
    $("#rule-next-button").addEventListener("click", askRuleQuestion);
    updateLeaderboard();
    startMatchRound();
    askMistake();
    askRuleQuestion();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize);
  else initialize();
}());
