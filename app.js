/* Stars & Straddles: An Ionian Options Strategy Simulator
   All state is in-memory only. No identifiers, no storage, no submission.
   The page teaches and generates a copyable summary; the LMS handles identity. */

/* ----------------------------- Model ----------------------------- */

// Harvest outcomes (order matters: probabilities are listed in this order).
const OUTCOMES = [
  { key: "poor",    label: "Poor harvest",    ST: 60  },
  { key: "average", label: "Average harvest", ST: 120 },
  { key: "strong",  label: "Strong harvest",  ST: 160 },
  { key: "bumper",  label: "Bumper harvest",  ST: 200 },
];

// Net payoff (intrinsic value minus premium) for each strategy at a given S_T.
const STRATEGIES = [
  {
    key: "call",
    label: "Simple Call",
    payoff: (S) => Math.max(S - 120, 0) - 12,
  },
  {
    key: "spread",
    label: "Bull Call Spread",
    payoff: (S) => Math.max(S - 120, 0) - Math.max(S - 160, 0) - 8,
  },
  {
    key: "straddle",
    label: "Straddle",
    payoff: (S) => Math.max(S - 120, 0) + Math.max(120 - S, 0) - 22,
  },
];

function strategyByKey(k) { return STRATEGIES.find((s) => s.key === k); }

// Prophecy cards. probs align with OUTCOMES order: [poor, average, strong, bumper].
const PROPHECIES = [
  {
    key: "A",
    title: "A Bountiful Omen",
    flavor:
      "The stars over Miletus burn bright and steady. Thales reads a great surge in the olive crop — " +
      "if the harvest comes, it may come in a flood.",
    probs: [0.10, 0.20, 0.20, 0.50],
    best: "call",
    rationale:
      "A large rally is the most likely single outcome. The uncapped Simple Call captures the full upside " +
      "of a bumper harvest, while the Bull Call Spread caps out at S_T = 160 and the Straddle wastes premium " +
      "on a downside that probably won't happen. This is a directional (bullish) bet.",
  },
  {
    key: "B",
    title: "A Year of Turmoil",
    flavor:
      "Conflicting signs trouble Thales: drought one week, heavy rains the next. The harvest could fail badly " +
      "or surge — but a quiet, ordinary year seems unlikely.",
    probs: [0.45, 0.10, 0.10, 0.35],
    best: "straddle",
    rationale:
      "Probability sits in both tails (poor and bumper) with little mass in the middle. The Straddle profits " +
      "from a large move in EITHER direction, so it has the highest expected payoff. This is a volatility bet, " +
      "not a directional one.",
  },
  {
    key: "C",
    title: "A Modest, Steady Plenty",
    flavor:
      "Thales foresees a good — but not miraculous — season. A solid harvest is near-certain; a blowout is " +
      "remote, and an outright failure is unlikely.",
    probs: [0.10, 0.15, 0.70, 0.05],
    best: "spread",
    rationale:
      "A strong-but-not-spectacular harvest (S_T = 160) is overwhelmingly likely. The Bull Call Spread captures " +
      "full value there at a lower premium than the naked call — whose extra cost only pays off in a blowout " +
      "that probably won't happen — and the Straddle has no big move to profit from. The cheaper, capped spread " +
      "wins, with a positive expected payoff.",
  },
];

/* ----------------------------- State ----------------------------- */

const state = {
  selectedProphecy: null,
  studentExpectedPayoffs: { call: null, spread: null, straddle: null },
  chosenStrategy: null,
  studentJustification: "",
  harvestResult: null, // { outcome, ST, payoffs:{...} }
  studentReflection: "",
  runs: [], // one record per completed harvest reveal (supports replay)
};

/* --------------------------- Utilities --------------------------- */

const $ = (id) => document.getElementById(id);
function show(id) { $(id).classList.remove("hidden"); }

// Fire an anonymous, aggregate GoatCounter event. Never throws — analytics must
// not break the activity, and it silently no-ops if the script is blocked/absent.
function trackEvent(path, title) {
  try {
    if (window.goatcounter && typeof window.goatcounter.count === 'function') {
      window.goatcounter.count({ path, title, event: true });
    }
  } catch (e) {
    /* analytics must never break the activity */
  }
}
function fmt(n) { return (n >= 0 ? "+" : "") + n; }       // signed integer drachmas
function fmt1(n) { return (Math.round(n * 10) / 10).toFixed(1); }

function expectedPayoff(strategyKey, probs) {
  const s = strategyByKey(strategyKey);
  return OUTCOMES.reduce((acc, o, i) => acc + probs[i] * s.payoff(o.ST), 0);
}

// The expected-payoff-maximizing strategy under a belief distribution.
// Computed dynamically so the UI can never disagree with the math it shows.
function optimalStrategy(probs) {
  return STRATEGIES.reduce(
    (best, s) => {
      const ev = expectedPayoff(s.key, probs);
      return ev > best.ev ? { key: s.key, label: s.label, ev } : best;
    },
    { key: null, label: null, ev: -Infinity }
  );
}

function pct(p) { return Math.round(p * 100) + "%"; }

/* --------------------------- Rendering --------------------------- */

function renderProphecyCard(p) {
  const probRows = OUTCOMES.map(
    (o, i) => `<tr><td>${o.label} (S<sub>T</sub> = ${o.ST})</td><td>${pct(p.probs[i])}</td></tr>`
  ).join("");
  $("prophecyCard").innerHTML = `
    <div class="prophecy">
      <p class="prophecy-title">${p.title}</p>
      <p class="prophecy-flavor">${p.flavor}</p>
      <table class="data-table">
        <thead><tr><th>Harvest outcome</th><th>Probability</th></tr></thead>
        <tbody>${probRows}</tbody>
      </table>
    </div>`;
}

function renderOutcomeTable() {
  $("outcomeTable").querySelector("tbody").innerHTML = OUTCOMES.map(
    (o) => `<tr><td>${o.label}</td><td>${o.ST}</td></tr>`
  ).join("");
}

function renderPayoffInputTable() {
  const body = $("payoffInputTable").querySelector("tbody");
  body.innerHTML = OUTCOMES.map((o) => {
    const cells = STRATEGIES.map(
      (s) =>
        `<td data-strategy="${s.key}" data-outcome="${o.key}">
           <input type="number" step="1" id="pay-${s.key}-${o.key}" aria-label="${s.label} payoff at ${o.label}" />
           <span class="cell-answer hidden"></span>
         </td>`
    ).join("");
    return `<tr><td>${o.label} (${o.ST})</td>${cells}</tr>`;
  }).join("");
}

// Read-only payoff table shown before the choice (so the decision is informed
// without requiring the student to compute anything).
function renderPayoffStaticTable() {
  const body = $("payoffStaticTable").querySelector("tbody");
  body.innerHTML = OUTCOMES.map((o) => {
    const cells = STRATEGIES.map((s) => `<td>${fmt(s.payoff(o.ST))}</td>`).join("");
    return `<tr><td>${o.label} (${o.ST})</td>${cells}</tr>`;
  }).join("");
}

// One small inline-SVG payoff-vs-S_T diagram per strategy, on a shared y-scale.
function renderPayoffDiagrams() {
  const xmin = 40, xmax = 220;
  const samples = [];
  for (let S = xmin; S <= xmax; S += 2) samples.push(S);

  let ymin = Infinity, ymax = -Infinity;
  STRATEGIES.forEach((s) =>
    samples.forEach((S) => {
      const v = s.payoff(S);
      if (v < ymin) ymin = v;
      if (v > ymax) ymax = v;
    })
  );
  const padY = (ymax - ymin) * 0.12;
  ymin -= padY;
  ymax += padY;

  $("payoffDiagrams").innerHTML = STRATEGIES.map((s) =>
    payoffDiagramSVG(s, xmin, xmax, ymin, ymax, samples)
  ).join("");
}

function payoffDiagramSVG(s, xmin, xmax, ymin, ymax, samples) {
  const W = 300, H = 200, padL = 30, padR = 14, padT = 22, padB = 32;
  const xScale = (S) => padL + ((S - xmin) / (xmax - xmin)) * (W - padL - padR);
  const yScale = (v) => padT + ((ymax - v) / (ymax - ymin)) * (H - padT - padB);

  const line = samples
    .map((S, i) => `${i ? "L" : "M"}${xScale(S).toFixed(1)},${yScale(s.payoff(S)).toFixed(1)}`)
    .join(" ");
  const zeroY = yScale(0).toFixed(1);

  const grid = OUTCOMES.map(
    (o) =>
      `<line x1="${xScale(o.ST).toFixed(1)}" y1="${padT}" x2="${xScale(o.ST).toFixed(1)}" y2="${H - padB}" class="diag-grid"/>` +
      `<text x="${xScale(o.ST).toFixed(1)}" y="${H - padB + 14}" class="diag-tick">${o.ST}</text>`
  ).join("");

  const dots = OUTCOMES.map((o) => {
    const v = s.payoff(o.ST);
    const x = xScale(o.ST).toFixed(1);
    const y = yScale(v);
    const labelY = (v >= 0 ? y - 7 : y + 13).toFixed(1);
    return `<circle cx="${x}" cy="${y.toFixed(1)}" r="3.5" class="diag-dot"/>` +
      `<text x="${x}" y="${labelY}" class="diag-val">${fmt(v)}</text>`;
  }).join("");

  return `
    <figure class="diagram">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Payoff diagram for ${s.label}">
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" class="diag-axis"/>
        <line x1="${padL}" y1="${zeroY}" x2="${W - padR}" y2="${zeroY}" class="diag-zero"/>
        ${grid}
        <path d="${line}" class="diag-line"/>
        ${dots}
        <text x="${padL - 4}" y="${(Number(zeroY) + 3).toFixed(1)}" class="diag-tick" text-anchor="end">0</text>
        <text x="${(W + padL - padR) / 2}" y="${H - 4}" class="diag-axis-title" text-anchor="middle">S_T</text>
      </svg>
      <figcaption>${s.label}</figcaption>
    </figure>`;
}

function renderExpectedInputs() {
  $("expectedInputs").innerHTML = STRATEGIES.map(
    (s) => `
      <div class="ev-input-card">
        <h4>${s.label}</h4>
        <label class="small">E[payoff] =
          <input type="number" step="0.1" id="ev-${s.key}" aria-label="Expected payoff for ${s.label}" />
        </label>
        <div class="ev-result" id="ev-result-${s.key}"></div>
      </div>`
  ).join("");
}

function renderProbReminder() {
  const p = state.selectedProphecy;
  const parts = OUTCOMES.map((o, i) => `${o.label} ${pct(p.probs[i])}`).join(" &middot; ");
  $("expectedProbReminder").innerHTML =
    `<strong>Your prophecy &ldquo;${p.title}&rdquo;:</strong> ${parts}`;
}

/* ----------------------------- Flow ----------------------------- */

// excludeKey: on a replay, the card just played, so "Try Another Prophecy"
// always deals a different one. The first draw picks from all cards.
function drawProphecyCard(excludeKey) {
  const deck = PROPHECIES.filter((p) => p.key !== excludeKey);
  const idx = Math.floor(Math.random() * deck.length);
  state.selectedProphecy = deck[idx];

  renderProphecyCard(state.selectedProphecy);
  renderOutcomeTable();
  renderPayoffStaticTable();
  renderPayoffDiagrams();
  renderPayoffInputTable();
  renderExpectedInputs();
  renderProbReminder();

  show("sec-prophecy");
  show("sec-quotes");
  $("sec-prophecy").scrollIntoView({ behavior: "smooth", block: "start" });
}

function checkPayoffTable() {
  let allCorrect = true;
  let filled = 0;
  const total = OUTCOMES.length * STRATEGIES.length;

  OUTCOMES.forEach((o) => {
    STRATEGIES.forEach((s) => {
      const input = $(`pay-${s.key}-${o.key}`);
      const cell = input.closest("td");
      const ans = input.closest("td").querySelector(".cell-answer");
      const correct = s.payoff(o.ST);
      const raw = input.value.trim();

      cell.classList.remove("cell-correct", "cell-wrong");
      ans.classList.remove("bad");

      if (raw === "") {
        allCorrect = false;
        ans.classList.add("hidden");
        return;
      }
      filled++;
      const val = Number(raw);
      if (val === correct) {
        cell.classList.add("cell-correct");
        ans.classList.add("hidden");
      } else {
        cell.classList.add("cell-wrong");
        allCorrect = false;
        ans.classList.remove("hidden");
        ans.classList.add("bad");
        ans.textContent = `= ${fmt(correct)}`;
      }
    });
  });

  const fb = $("payoffFeedback");
  if (allCorrect) {
    fb.innerHTML =
      `<div class="feedback-box feedback-good"><strong>All correct.</strong> ` +
      `Notice how the Bull Call Spread is capped at +32 once S<sub>T</sub> reaches 160, ` +
      `while the Simple Call keeps climbing — and how the Straddle pays off on a big move in either direction.</div>`;
  } else if (filled < total) {
    fb.innerHTML =
      `<div class="feedback-box feedback-partial">Fill in every cell, then check again. ` +
      `Net payoff = intrinsic value &minus; premium (it can be negative).</div>`;
  } else {
    fb.innerHTML =
      `<div class="feedback-box feedback-partial">Some cells are off — the correct values are shown in red. ` +
      `Recompute those and check again.</div>`;
  }
}

function checkExpectedPayoffs() {
  const p = state.selectedProphecy;
  let allCorrect = true;
  let anyFilled = false;
  const TOL = 0.1;

  STRATEGIES.forEach((s) => {
    const input = $(`ev-${s.key}`);
    const res = $(`ev-result-${s.key}`);
    const correct = expectedPayoff(s.key, p.probs);
    const raw = input.value.trim();

    res.classList.remove("ok", "bad");

    if (raw === "") {
      allCorrect = false;
      res.textContent = "";
      state.studentExpectedPayoffs[s.key] = null;
      return;
    }
    anyFilled = true;
    const val = Number(raw);
    state.studentExpectedPayoffs[s.key] = val;
    if (Math.abs(val - correct) <= TOL) {
      res.classList.add("ok");
      res.textContent = `✓ Correct (${fmt1(correct)})`;
    } else {
      res.classList.add("bad");
      res.textContent = `✗ Correct value: ${fmt1(correct)}`;
      allCorrect = false;
    }
  });

  const fb = $("expectedFeedback");
  // Always reveal correct EVs and the best strategy after a submission.
  if (anyFilled) {
    const best = optimalStrategy(p.probs);
    const evLine = STRATEGIES.map(
      (s) => `${s.label}: ${fmt1(expectedPayoff(s.key, p.probs))}`
    ).join(" &nbsp;|&nbsp; ");
    const cls = allCorrect ? "feedback-good" : "feedback-info";
    const lead = allCorrect ? "<strong>All correct.</strong> " : "<strong>Here are the correct expected payoffs.</strong> ";
    fb.innerHTML =
      `<div class="feedback-box ${cls}">${lead}` +
      `<br>${evLine}.<br>Under &ldquo;${p.title},&rdquo; the highest expected payoff belongs to the ` +
      `<strong>${best.label}</strong>. Keep this in mind for your choice — but decide for yourself.</div>`;
  } else {
    fb.innerHTML =
      `<div class="feedback-box feedback-partial">Enter an expected payoff for each strategy, then check.</div>`;
  }
}

function submitChoice() {
  const sel = document.querySelector('input[name="strategy"]:checked');
  const fb = $("choiceFeedback");
  if (!sel) {
    fb.innerHTML = `<div class="feedback-box feedback-partial">Select a strategy first.</div>`;
    return;
  }
  state.chosenStrategy = sel.value;
  state.studentJustification = $("justification").value.trim();

  const p = state.selectedProphecy;
  const best = optimalStrategy(p.probs);
  const chosen = strategyByKey(state.chosenStrategy);
  const matched = state.chosenStrategy === best.key;

  trackEvent('choose-' + state.chosenStrategy, 'Chose ' + chosen.label);

  const cls = matched ? "feedback-good" : "feedback-info";
  const verdict = matched
    ? `Your choice of the <strong>${chosen.label}</strong> matches the expected-payoff-maximizing strategy under this prophecy.`
    : `You chose the <strong>${chosen.label}</strong>. Under this prophecy the expected-payoff-maximizing strategy is the <strong>${best.label}</strong>.`;

  fb.innerHTML =
    `<div class="feedback-box ${cls}">${verdict}<br><br>${p.rationale}</div>`;
  show("toReveal");
}

function revealHarvest() {
  const p = state.selectedProphecy;
  // Weighted random draw over OUTCOMES using prophecy probabilities.
  const r = Math.random();
  let cum = 0;
  let outcome = OUTCOMES[OUTCOMES.length - 1];
  for (let i = 0; i < OUTCOMES.length; i++) {
    cum += p.probs[i];
    if (r <= cum) { outcome = OUTCOMES[i]; break; }
  }

  const payoffs = {};
  STRATEGIES.forEach((s) => { payoffs[s.key] = s.payoff(outcome.ST); });
  state.harvestResult = { outcome, ST: outcome.ST, payoffs };

  trackEvent('reveal-' + outcome.key, 'Harvest revealed: ' + outcome.label);

  const chosen = strategyByKey(state.chosenStrategy);
  const myPayoff = payoffs[state.chosenStrategy];
  const myClass = myPayoff >= 0 ? "payoff-highlight" : "payoff-loss";

  // Ex post: what each strategy actually paid this harvest.
  const bestExPost = Math.max(...STRATEGIES.map((s) => payoffs[s.key]));
  const regret = bestExPost - myPayoff;
  const bestExPostLabels = STRATEGIES.filter((s) => payoffs[s.key] === bestExPost)
    .map((s) => s.label)
    .join(" or ");

  // Ex ante: expected payoff of each strategy and the optimal decision.
  const evs = {};
  STRATEGIES.forEach((s) => { evs[s.key] = expectedPayoff(s.key, p.probs); });
  const opt = optimalStrategy(p.probs);
  const chosenEV = evs[state.chosenStrategy];

  const decisionGood = state.chosenStrategy === opt.key;
  const outcomeGood = myPayoff >= 0;

  // Record this run for the (possibly multi-run) discussion summary.
  state.runs.push({
    prophecyTitle: p.title,
    chosenLabel: chosen.label,
    justification: state.studentJustification,
    optimalLabel: opt.label,
    optimalEV: opt.ev,
    chosenEV,
    outcomeLabel: outcome.label,
    ST: outcome.ST,
    myPayoff,
    payoffs: { ...payoffs },
    regret,
    decisionGood,
    outcomeGood,
  });

  // --- Counterfactual matrix: rows = strategies, columns = outcomes (with
  // probabilities), realized column highlighted, E[payoff] column on the right. ---
  const head =
    `<tr><th>Strategy</th>` +
    OUTCOMES.map((o, i) => {
      const cls = o.key === outcome.key ? ' class="col-realized"' : "";
      return `<th${cls}>${o.label}<br><span class="prob">${pct(p.probs[i])}</span></th>`;
    }).join("") +
    `<th>E[payoff]</th></tr>`;

  const body = STRATEGIES.map((s) => {
    const rowCls = s.key === state.chosenStrategy ? ' class="row-chosen"' : "";
    const cells = OUTCOMES.map((o) => {
      const cls = o.key === outcome.key ? ' class="col-realized"' : "";
      return `<td${cls}>${fmt(s.payoff(o.ST))}</td>`;
    }).join("");
    const chMark = s.key === state.chosenStrategy ? ' <span class="tag-you">&larr; you</span>' : "";
    const optMark = s.key === opt.key ? ' <span class="tag-opt">&#9733; best E</span>' : "";
    const evCls = s.key === opt.key ? ' class="ev-best"' : "";
    return `<tr${rowCls}><td>${s.label}${chMark}${optMark}</td>${cells}<td${evCls}>${fmt1(evs[s.key])}</td></tr>`;
  }).join("");

  // --- Two-axis verdict. ---
  const decisionLine = decisionGood
    ? `<strong>Sound decision.</strong> You chose the <strong>${chosen.label}</strong>, which had the highest expected payoff (${fmt1(opt.ev)} drachmas) under &ldquo;${p.title}.&rdquo; That is the best you could justify before the harvest was known.`
    : `<strong>Not the expected-payoff-maximizing choice.</strong> You chose the <strong>${chosen.label}</strong> (E = ${fmt1(chosenEV)}). Under &ldquo;${p.title}&rdquo; the <strong>${opt.label}</strong> had the highest expected payoff (E = ${fmt1(opt.ev)}).`;

  let outcomeLine;
  if (myPayoff === bestExPost) {
    outcomeLine = `<strong>Best possible outcome.</strong> Your ${chosen.label} returned <span class="${myClass}">${fmt(myPayoff)}</span> &mdash; no strategy did better in a ${outcome.label.toLowerCase()}.`;
  } else if (outcomeGood) {
    outcomeLine = `<strong>Profitable, but not the best.</strong> Your ${chosen.label} returned <span class="${myClass}">${fmt(myPayoff)}</span>. The ${bestExPostLabels} would have returned ${fmt(bestExPost)} this harvest (regret of ${fmt1(regret)}).`;
  } else {
    outcomeLine = `<strong>A loss this time.</strong> Your ${chosen.label} returned <span class="${myClass}">${fmt(myPayoff)}</span>. The ${bestExPostLabels} would have returned ${fmt(bestExPost)} this harvest (regret of ${fmt1(regret)}).`;
  }

  let synthesis;
  if (decisionGood && outcomeGood) {
    synthesis = "Sound reasoning and a kind harvest. Just remember: it was the right call even on the harvests where it would have lost.";
  } else if (decisionGood && !outcomeGood) {
    synthesis = "This is the central lesson. A sound <em>ex ante</em> decision can still lose <em>ex post</em>: the harvest simply drew an unfavorable outcome. That does not make the choice wrong &mdash; you maximized expected payoff with the information you had.";
  } else if (!decisionGood && outcomeGood) {
    synthesis = "You made money, but partly on luck: another strategy was better in expectation. Good outcomes can flatter weak decisions &mdash; judge the decision by the odds you faced, not the harvest you drew.";
  } else {
    synthesis = "Both the decision and the draw went against you. Revisit how the prophecy's odds map onto each strategy's payoff shape, then try another prophecy.";
  }

  $("revealResult").innerHTML = `
    <p class="reveal-headline">The harvest is: ${outcome.label}.</p>
    <p class="small">Realized spring press-rental value <em>S<sub>T</sub></em> = <strong>${outcome.ST}</strong> drachmas.</p>
    <p>Payoff from your chosen strategy (<strong>${chosen.label}</strong>):
       <span class="${myClass}">${fmt(myPayoff)} drachmas</span></p>

    <h3>The full picture</h3>
    <p class="small">
      Each row is a strategy; each column an outcome with its probability. The highlighted column is the
      harvest that actually occurred (your <em>ex post</em> result); the right-hand column is the expected
      payoff under your prophecy (the <em>ex ante</em> view that should have driven your choice).
    </p>
    <div class="table-scroll">
      <table class="data-table results-matrix">
        <thead>${head}</thead>
        <tbody>${body}</tbody>
      </table>
    </div>
    <p class="scroll-hint">Tip: scroll the table sideways to see every column.</p>

    <div class="verdict">
      <div class="verdict-axis"><span class="verdict-tag">Decision (ex ante)</span>${decisionLine}</div>
      <div class="verdict-axis"><span class="verdict-tag">Outcome (ex post)</span>${outcomeLine}</div>
      <p class="verdict-synthesis">${synthesis}</p>
    </div>`;

  // Only hint at sideways scrolling when the matrix actually overflows (narrow screens).
  const scroller = $("revealResult").querySelector(".table-scroll");
  const matrix = $("revealResult").querySelector(".results-matrix");
  const hint = $("revealResult").querySelector(".scroll-hint");
  if (matrix.scrollWidth <= scroller.clientWidth + 2) hint.style.display = "none";

  show("revealReminder");
  show("revealActions");

  // Move focus to the result region so keyboard and screen-reader users land on
  // the harvest outcome instead of staying on the (now spent) Reveal button.
  const rr = $("revealResult");
  rr.focus({ preventScroll: true });
}

// Clear the per-run state and UI, then draw a fresh prophecy. Completed runs
// remain in state.runs so the discussion summary can span multiple attempts.
function resetForReplay() {
  trackEvent('play-again', 'Drew another prophecy');
  const previousKey = state.selectedProphecy ? state.selectedProphecy.key : null;
  state.selectedProphecy = null;
  state.studentExpectedPayoffs = { call: null, spread: null, straddle: null };
  state.chosenStrategy = null;
  state.studentJustification = "";
  state.harvestResult = null;

  const sel = document.querySelector('input[name="strategy"]:checked');
  if (sel) sel.checked = false;
  $("justification").value = "";
  $("choiceFeedback").innerHTML = "";
  $("payoffFeedback").innerHTML = "";
  $("expectedFeedback").innerHTML = "";
  $("revealResult").innerHTML = "";

  ["sec-choice", "sec-reveal"].forEach((id) => $(id).classList.add("hidden"));
  $("toReveal").classList.add("hidden");
  $("revealReminder").classList.add("hidden");
  $("revealActions").classList.add("hidden");
  $("mathDrill").open = false;

  drawProphecyCard(previousKey); // re-renders tables, diagrams, inputs and a different prophecy
  show("sec-reason");
}

/* ------------------------- Takeaways ------------------------- */

// The view each instrument expresses — used to personalize the lead takeaway.
const STRATEGY_VIEW = {
  call: "a directional bet that prices rise",
  spread: "a bounded directional bet — cheaper, but capped on the upside",
  straddle: "a volatility bet that prices move sharply in either direction",
};

// Four core options-economics lessons, shown to every student (Thales / Aristotle).
const UNIVERSAL_TAKEAWAYS = [
  {
    title: "Optionality is asymmetric, and that asymmetry is the whole point.",
    body:
      "An option is the right, not the obligation, to act. Thales locked in the presses cheaply and " +
      "exercised only when the harvest came good. Your downside is capped at the premium you pay; your " +
      "upside stays open. You are buying a shape, not a forecast.",
  },
  {
    title: "Match the instrument to your view.",
    body:
      "A simple call is a directional bet that prices rise. A straddle is a volatility bet — it pays off " +
      "when prices move sharply in EITHER direction. A bull call spread is a bounded directional bet: " +
      "cheaper than the naked call, but it gives up the blow-out upside.",
  },
  {
    title: "The premium is the price of the payoff shape.",
    body:
      "A strategy that pays off in more states of the world costs more. The straddle's premium tops the " +
      "single call's because it collects on both tails. There is no free optionality — you pay up front " +
      "for every state you want to be paid in.",
  },
  {
    title: "Judge the decision, not the draw.",
    body:
      "Under uncertainty the right rule is to maximize expected payoff given your probabilities. A single " +
      "harvest is one noisy draw: a sound choice can still lose, and a weak choice can still win. Separate " +
      "the skill in the decision from the luck in the outcome.",
  },
];

// Personalized lead takeaway, keyed on the same two axes the reveal synthesis uses
// (decisionGood x outcomeGood) and refined by the instrument the student chose.
function selectTakeaway(run) {
  const view = STRATEGY_VIEW[strategyKeyFromLabel(run.chosenLabel)] || "a view about the harvest";
  const instrument = `You played the <strong>${run.chosenLabel}</strong> — ${view}.`;

  if (run.decisionGood && run.outcomeGood) {
    return {
      title: "Right call, kind harvest.",
      body:
        `${instrument} It had the highest expected payoff under your prophecy, and the draw rewarded it. ` +
        `Just remember it was the right call even on the harvests where it would have lost — the odds, not ` +
        `the outcome, are what made it right.`,
    };
  }
  if (run.decisionGood && !run.outcomeGood) {
    return {
      title: "The central lesson: a sound ex-ante choice can still lose ex post.",
      body:
        `${instrument} It carried the highest expected payoff under your prophecy — you maximized expected ` +
        `payoff with the information you had. The harvest simply drew an unfavorable outcome. That does not ` +
        `make the choice wrong.`,
    };
  }
  if (!run.decisionGood && run.outcomeGood) {
    return {
      title: "Profit on luck — judge by the odds you faced.",
      body:
        `${instrument} You made money, but another strategy had a higher expected payoff under your ` +
        `prophecy. Good outcomes flatter weak decisions. Judge the choice by the odds you faced, not the ` +
        `single harvest you happened to draw.`,
    };
  }
  return {
    title: "Both the odds and the draw went against you.",
    body:
      `${instrument} A different strategy had a higher expected payoff, and the harvest went against you ` +
      `too. Revisit how the prophecy's probabilities map onto each strategy's payoff shape, then try ` +
      `another prophecy.`,
  };
}

function strategyKeyFromLabel(label) {
  const s = STRATEGIES.find((x) => x.label === label);
  return s ? s.key : null;
}

// Fill the on-screen scorecard and takeaways from the completed runs.
function renderResultsScreen() {
  const scorecard = $("resultsScorecard");
  const takeawaysEl = $("takeaways");
  if (!state.runs.length) {
    scorecard.innerHTML = "";
    takeawaysEl.innerHTML = "";
    return;
  }

  const last = state.runs[state.runs.length - 1];
  const payoffCls = last.myPayoff >= 0 ? "payoff-highlight" : "payoff-loss";

  const cells = [
    { label: "Strategy", value: last.chosenLabel },
    {
      label: "Payoff (ex post)",
      value: `<span class="${payoffCls}">${fmt(last.myPayoff)} dr.</span>`,
    },
    {
      label: "Decision (ex ante)",
      value: last.decisionGood
        ? `<span class="payoff-highlight">Sound</span>`
        : `<span class="payoff-loss">Not EV-max</span>`,
    },
    {
      label: "Outcome (ex post)",
      value: last.outcomeGood
        ? `<span class="payoff-highlight">Profit</span>`
        : `<span class="payoff-loss">Loss</span>`,
    },
  ];

  // Across replays, add a cumulative cell so multi-run sessions read at a glance.
  if (state.runs.length > 1) {
    const totalPayoff = state.runs.reduce((acc, r) => acc + r.myPayoff, 0);
    const soundCount = state.runs.filter((r) => r.decisionGood).length;
    const totalCls = totalPayoff >= 0 ? "payoff-highlight" : "payoff-loss";
    cells.push({
      label: `Across ${state.runs.length} runs`,
      value:
        `<span class="${totalCls}">${fmt(totalPayoff)} dr.</span> total · ` +
        `${soundCount}/${state.runs.length} sound calls`,
    });
  }

  scorecard.innerHTML = cells
    .map(
      (c) =>
        `<div class="final-stat"><div class="final-stat-label">${c.label}</div>` +
        `<div class="final-stat-value">${c.value}</div></div>`
    )
    .join("");

  const lead = selectTakeaway(last);
  const leadHtml =
    `<div class="takeaway lead">` +
    `<div class="takeaway-tag">Your run</div>` +
    `<h4 class="takeaway-title">${lead.title}</h4><p>${lead.body}</p></div>`;

  const universalHtml = UNIVERSAL_TAKEAWAYS.map(
    (t) =>
      `<div class="takeaway"><h4 class="takeaway-title">${t.title}</h4><p>${t.body}</p></div>`
  ).join("");

  takeawaysEl.innerHTML =
    `<h3>Takeaways</h3>` + leadHtml + universalHtml;
}

/* --------------------------- Summary --------------------------- */

function outcomeWord(key) {
  const o = OUTCOMES.find((x) => x.key === key);
  return o ? o.label : key;
}

function buildDiscussionSummary() {
  let runsBlock = "No runs completed yet.";
  if (state.runs.length) {
    runsBlock = state.runs
      .map((run, i) => {
        const takeaway = selectTakeaway(run);
        return `-- RUN ${i + 1} --
Prophecy: ${run.prophecyTitle}
Strategy chosen: ${run.chosenLabel}
Realized harvest: ${run.outcomeLabel} (S_T = ${run.ST})
Payoff: ${fmt(run.myPayoff)} drachmas (regret vs. best: ${fmt1(run.regret)})
Decision (ex ante): ${run.decisionGood ? "Sound" : "Not EV-maximizing"}
Outcome (ex post): ${run.outcomeGood ? "Profit" : "Loss"}
Key takeaway: "${stripTags(takeaway.title)}"`;
      })
      .join("\n\n");
  }

  return `STARS & STRADDLES — OPTIONS STRATEGY SIMULATOR
Discussion Summary

${runsBlock}

One lesson from the activity:
${state.studentReflection || "[No reflection entered]"}`.trim();
}

// Takeaway titles are plain text today, but strip any markup defensively so the
// copied, discussion-board-ready text never leaks HTML.
function stripTags(s) {
  return s.replace(/<[^>]*>/g, "");
}

function refreshSummary() {
  state.studentReflection = $("reflection").value.trim();
  $("summary").textContent = buildDiscussionSummary();
}

// Briefly flash the copy button to "Copied!" as immediate, tactile confirmation.
function flashCopied() {
  const btn = $("copyBtn");
  if (!btn || btn.dataset.flashing) return;
  const original = btn.textContent;
  btn.dataset.flashing = "1";
  btn.textContent = "Copied!";
  setTimeout(() => {
    btn.textContent = original;
    delete btn.dataset.flashing;
  }, 1500);
}

async function copySummary() {
  trackEvent('copy-summary', 'Copied discussion summary');
  refreshSummary();
  const text = $("summary").textContent;
  const status = $("copyStatus");
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = "Summary copied. Paste it into the discussion board.";
    flashCopied();
  } catch (e) {
    // Fallback: select the visible <pre> contents for manual copy.
    status.textContent =
      "Clipboard access was blocked. The summary is shown below — select it and copy manually (Ctrl/Cmd+C).";
    const range = document.createRange();
    range.selectNodeContents($("summary"));
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }
}

/* ----------------------------- Wiring ----------------------------- */

function wire() {
  $("drawBtn").addEventListener("click", () => {
    trackEvent('start', 'Activity started');
    drawProphecyCard();
  });

  $("toReason").addEventListener("click", () => {
    // From here the round keeps its card, and "Try Another Prophecy" deals the next one. Hiding
    // the Draw button on its own click instead would drop keyboard focus.
    $("drawBtn").classList.add("hidden");
    show("sec-reason");
    $("sec-reason").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  $("checkPayoff").addEventListener("click", checkPayoffTable);
  $("checkExpected").addEventListener("click", checkExpectedPayoffs);

  $("toChoice").addEventListener("click", () => {
    show("sec-choice");
    $("sec-choice").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  $("submitChoice").addEventListener("click", submitChoice);

  $("toReveal").addEventListener("click", () => {
    show("sec-reveal");
    $("sec-reveal").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  $("revealBtn").addEventListener("click", () => {
    if (state.harvestResult) return; // draw once per run
    revealHarvest();
  });

  $("replayBtn").addEventListener("click", resetForReplay);

  $("toReflect").addEventListener("click", () => {
    show("sec-reflect");
    renderResultsScreen();
    refreshSummary();
    $("sec-reflect").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  $("reflection").addEventListener("input", refreshSummary);
  $("copyBtn").addEventListener("click", copySummary);
  $("printBtn").addEventListener("click", () => { refreshSummary(); window.print(); });
}

wire();
