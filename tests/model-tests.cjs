'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createContext, runInContext } = require('node:vm');

// Load the classroom script and let its event registration run without a browser.
// Each element id gets one reusable stand-in so flow functions can write to it.
// It keeps its event handlers, and the elements found near it, so that a test can
// press its button or read the table cell around it.
let attention = null; // the element the page last scrolled to or focused
function fakeElement() {
  const classes = new Set();
  const handlers = {};
  const nearby = new Map();
  const find = (selector) => {
    if (!nearby.has(selector)) nearby.set(selector, fakeElement());
    return nearby.get(selector);
  };
  return {
    addEventListener: (type, handler) => { handlers[type] = handler; },
    fire: (type) => handlers[type](),
    focus() { attention = this; }, scrollIntoView() { attention = this; },
    innerHTML: '', textContent: '', value: '', style: {}, dataset: {}, scrollWidth: 0, clientWidth: 0,
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      contains: (name) => classes.has(name),
    },
    querySelector: find, closest: find,
  };
}
const elements = new Map();
function element(id) {
  if (!elements.has(id)) elements.set(id, fakeElement());
  return elements.get(id);
}
const radio = { value: '', checked: false }; // the strategy a student has picked
const pickedRadio = (selector) => (selector === 'input[name="strategy"]:checked' && radio.checked ? radio : null);
const timers = [];
const context = createContext({
  window: {}, navigator: {},
  document: { getElementById: element, querySelector: pickedRadio },
  setTimeout: (callback) => timers.push(callback),
});
const page = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
const appPath = join(__dirname, '..', 'app.js');
runInContext(readFileSync(appPath, 'utf8'), context, { filename: appPath });
const { OUTCOMES, PROPHECIES, strategyByKey, expectedPayoff, optimalStrategy } =
  runInContext('({ OUTCOMES, PROPHECIES, strategyByKey, expectedPayoff, optimalStrategy })', context);
const { state, revealHarvest, checkExpectedPayoffs: checkDrill, buildDiscussionSummary, selectTakeaway } =
  runInContext('({ state, revealHarvest, checkExpectedPayoffs, buildDiscussionSummary, selectTakeaway })', context);

// Replace the activity's random draw with a fixed value for the next harvest.
function setRandom(value) {
  context.__nextRandom = value;
  runInContext('Math.random = () => __nextRandom', context);
}
function prophecy(card) {
  return PROPHECIES.find(({ key }) => key === card);
}

let checks = 0;
function equal(actual, expected, message) {
  assert.deepEqual(actual, expected, message);
  checks++;
}
function close(actual, expected, message, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${message}: got ${actual}, expected ${expected}`);
  checks++;
}

const strategyKeys = ['call', 'spread', 'straddle'];

// Hand-calculated net payoffs from the activity's quotes, in drachmas per press.
// Include both strikes, all break-evens, and prices beyond the spread's cap.
const payoffCases = [
  // Rental value, call, spread, straddle
  [   0, -12, -8,  98],
  [  60, -12, -8,  38],
  [  98, -12, -8,   0],
  [ 119, -12, -8, -21],
  [ 120, -12, -8, -22],
  [ 121, -11, -7, -21],
  [ 128,  -4,  0, -14],
  [ 132,   0,  4, -10],
  [ 142,  10, 14,   0],
  [ 159,  27, 31,  17],
  [ 160,  28, 32,  18],
  [ 161,  29, 32,  19],
  [ 200,  68, 32,  58],
  [1000, 868, 32, 858],
];
for (const [price, ...payoffs] of payoffCases) {
  for (const [index, key] of strategyKeys.entries()) {
    equal(strategyByKey(key).payoff(price), payoffs[index], `${key} net payoff at rental value ${price}`);
  }
}

equal(Array.from(OUTCOMES, ({ key, ST }) => [key, ST]), [
  ['poor', 60], ['average', 120], ['strong', 160], ['bumper', 200],
], 'Prophecy probabilities follow the harvest outcome order');

function checkExpectedPayoffs(scenario, probabilities, payoffs, winner) {
  for (const [index, key] of strategyKeys.entries()) {
    close(expectedPayoff(key, probabilities), payoffs[index], `${scenario}: ${key} expected payoff`);
  }
  const optimal = optimalStrategy(probabilities);
  equal(optimal.key, winner, `${scenario}: highest expected payoff strategy`);
  close(optimal.ev, payoffs[strategyKeys.indexOf(winner)], `${scenario}: winning expected payoff`);
}

// Weight the four hand-calculated harvest payoffs by each card's stated odds.
// For example, the call on card A pays -1.2 - 2.4 + 5.6 + 34 = 36 in expectation.
const prophecyCases = [
  ['A', [36, 20, 32], 'call'],
  ['B', [20, 10, 37], 'straddle'],
  ['C', [20, 22, 16], 'spread'],
];
for (const [card, payoffs, winner] of prophecyCases) {
  const { probs } = PROPHECIES.find(({ key }) => key === card);
  checkExpectedPayoffs(`Prophecy ${card}`, probs, payoffs, winner);
}

// The best choice can still lose money when every payoff is negative.
checkExpectedPayoffs('Certain average harvest', [0, 1, 0, 0], [-12, -8, -22], 'spread');

// The harvest draw walks the card's cumulative odds: on card A (10/20/20/50),
// a draw up to 0.10 is poor, up to 0.30 average, up to 0.50 strong, and above that bumper.
const drawCases = [
  [0, 'poor'], [0.1, 'poor'], [0.1001, 'average'], [0.29, 'average'],
  [0.31, 'strong'], [0.49, 'strong'], [0.51, 'bumper'], [0.999, 'bumper'],
];
for (const [draw, expected] of drawCases) {
  state.selectedProphecy = prophecy('A');
  state.chosenStrategy = 'call';
  state.runs = [];
  setRandom(draw);
  revealHarvest();
  equal(state.harvestResult.outcome.key, expected, `Card A draw of ${draw} gives a ${expected} harvest`);
}

// One run in each decision/outcome quadrant. Regret is the best realized payoff
// minus the chosen one, taken from the hand-calculated payoff table above.
state.runs = [];
const runCases = [
  // Card, strategy, draw, harvest, rental value, own payoff, regret, sound decision, profit, takeaway
  ['A', 'call',     0.2,  'Average harvest', 120, -12,  4, true,  false,
    'The central lesson: a sound ex-ante choice can still lose ex post.'],
  ['C', 'straddle', 0.05, 'Poor harvest',     60,  38,  0, false, true,
    'Profit on luck — judge by the odds you faced.'],
  ['B', 'straddle', 0.9,  'Bumper harvest',  200,  58, 10, true,  true,
    'Right call, kind harvest.'],
  ['C', 'call',     0.2,  'Average harvest', 120, -12,  4, false, false,
    'Both the odds and the draw went against you.'],
];
for (const [index, [card, key, draw, harvest, price, payoff, regret, sound, profit, takeaway]]
  of runCases.entries()) {
  state.selectedProphecy = prophecy(card);
  state.chosenStrategy = key;
  state.studentJustification = `Run ${index + 1} reasoning`;
  state.harvestResult = null;
  setRandom(draw);
  revealHarvest();
  const run = state.runs[index];
  const scenario = `Card ${card}, ${key}, ${harvest.toLowerCase()}`;
  equal(state.runs.length, index + 1, `${scenario}: reveal records one run`);
  equal([run.outcomeLabel, run.ST], [harvest, price], `${scenario}: recorded harvest`);
  equal(run.myPayoff, payoff, `${scenario}: recorded payoff`);
  equal(run.regret, regret, `${scenario}: regret against the best realized payoff`);
  equal(run.decisionGood, sound, `${scenario}: decision judged on expected payoff`);
  equal(run.outcomeGood, profit, `${scenario}: outcome judged on realized payoff`);
  equal(run.justification, `Run ${index + 1} reasoning`, `${scenario}: justification kept`);
  equal(selectTakeaway(run).title, takeaway, `${scenario}: lead takeaway`);
}

// Card C: the straddle expects 16 against the spread's 22.
close(state.runs[1].chosenEV, 16, 'Card C straddle run records its expected payoff');
close(state.runs[1].optimalEV, 22, 'Card C straddle run records the best expected payoff');
equal(state.runs[1].optimalLabel, 'Bull Call Spread', 'Card C straddle run names the spread as best');

// The copied summary lists every run in order with the figures above.
state.studentReflection = '';
const summary = buildDiscussionSummary();
for (const line of [
  '-- RUN 1 --',
  'Realized harvest: Average harvest (S_T = 120)',
  'Payoff: -12 drachmas (regret vs. best: 4.0)',
  'Decision (ex ante): Sound',
  'Outcome (ex post): Loss',
  '-- RUN 2 --',
  'Payoff: +38 drachmas (regret vs. best: 0.0)',
  'Decision (ex ante): Not EV-maximizing',
  'Outcome (ex post): Profit',
  'Key takeaway: "Profit on luck — judge by the odds you faced."',
  '-- RUN 4 --',
  '[No reflection entered]',
]) {
  equal(summary.includes(line), true, `Discussion summary includes "${line}"`);
}
equal(summary.includes('-- RUN 5 --'), false, 'Discussion summary has no extra runs');
equal(summary.includes('<'), false, 'Discussion summary contains no markup');

// The expected-payoff drill accepts answers within 0.1 drachma and records blanks as missing.
// Card A expects 36 for the call and 20 for the spread.
state.selectedProphecy = prophecy('A');
element('ev-call').value = '36.05';
element('ev-spread').value = '20.2';
element('ev-straddle').value = '';
checkDrill();
equal(element('ev-result-call').textContent, '✓ Correct (36.0)', 'Drill accepts 36.05 for an expected 36');
equal(element('ev-result-spread').textContent, '✗ Correct value: 20.0', 'Drill rejects 20.2 for an expected 20');
equal(element('ev-result-straddle').textContent, '', 'Drill leaves a blank answer unmarked');
equal({ ...state.studentExpectedPayoffs }, { call: 36.05, spread: 20.2, straddle: null },
  'Drill records the entered answers');
equal(element('expectedFeedback').innerHTML.includes('<strong>Simple Call</strong>'), true,
  'Drill feedback names the Simple Call as best on card A');

// "Try Another Prophecy" never deals the card just played (issue #3), and over
// the range of random draws it can reach every other card.
const { resetForReplay } = runInContext('({ resetForReplay })', context);
for (const previous of PROPHECIES) {
  const dealt = new Set();
  for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
    state.selectedProphecy = previous;
    setRandom(r);
    resetForReplay();
    equal(state.selectedProphecy.key !== previous.key, true,
      `Replay after "${previous.title}" with random ${r} deals a different card`);
    dealt.add(state.selectedProphecy.key);
  }
  equal(dealt.size, PROPHECIES.length - 1,
    `Replay after "${previous.title}" can deal each of the other cards`);
}

// The checks from here on press the page's buttons and read what a student sees. Markup is read as plain
// text, with symbols such as the arrow beside "you" as spaces, and tables as rows of cell text.
const press = (id) => element(id).fire('click');
const text = (html) => html.replace(/&minus;/g, '-').replace(/<br>|&[^;\s]+;/g, ' ')
  .replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const tableRows = (html) => html.split('</tr>').slice(0, -1).map((row) =>
  [...row.matchAll(/<t[dh]\b[^>]*>(.*?)<\/t[dh]>/gs)].map(([, cell]) => text(cell)));
// The names and figures a passage states, in order. The wording around them can change freely.
const facts = (html) => text(html).match(new RegExp('Simple Call|Bull Call Spread|Straddle|' +
  'A Bountiful Omen|A Year of Turmoil|A Modest, Steady Plenty|' +
  '([Pp]oor|[Aa]verage|[Ss]trong|[Bb]umper) harvest|[+-]?\\d+(\\.\\d)?%?', 'g')) || [];
const strategyLabels = ['Simple Call', 'Bull Call Spread', 'Straddle'];

// The hand-calculated payoffs above, as the page prints them. Regret is the best payoff in a row minus
// the strategy's own: in a poor harvest, 38 - -12 = 50 for the call and 38 - -8 = 46 for the spread.
const harvestCases = [
  // Key, harvest, rental value, payoffs (call, spread, straddle), best in hindsight, regrets
  ['poor',    'Poor harvest',     60, ['-12',  '-8', '+38'], 'Straddle',         ['50.0', '46.0',  '0.0']],
  ['average', 'Average harvest', 120, ['-12',  '-8', '-22'], 'Bull Call Spread', [ '4.0',  '0.0', '14.0']],
  ['strong',  'Strong harvest',  160, ['+28', '+32', '+18'], 'Bull Call Spread', [ '4.0',  '0.0', '14.0']],
  ['bumper',  'Bumper harvest',  200, ['+68', '+32', '+58'], 'Simple Call',      [ '0.0', '36.0', '10.0']],
];
// The odds on each card and the expected payoffs above, as printed. For example, the straddle on card B
// expects 0.45 x 38 - 0.10 x 22 + 0.10 x 18 + 0.35 x 58 = 17.1 - 2.2 + 1.8 + 20.3 = 37.
const cardCases = [
  // Card, title, odds in percent (poor to bumper), expected payoffs, best choice
  ['A', 'A Bountiful Omen',        [10, 20, 20, 50], ['36.0', '20.0', '32.0'], 'Simple Call'],
  ['B', 'A Year of Turmoil',       [45, 10, 10, 35], ['20.0', '10.0', '37.0'], 'Straddle'],
  ['C', 'A Modest, Steady Plenty', [10, 15, 70,  5], ['20.0', '22.0', '16.0'], 'Bull Call Spread'],
];

// index.html prints the quotes and formulas separately from the payoffs in app.js. The quoted legs and
// the printed formula must both give the hand-calculated payoffs: at 200, the spread's two legs pay
// (200 - 120 - 12) - (200 - 160 - 4) = 68 - 36 = 32.
const prices = payoffCases.map(([price]) => price);
const quoteSheet = page.slice(page.indexOf('Option quotes'), page.indexOf('id="toReason"'));
const formulas = [...quoteSheet.matchAll(/<li>(.*?)<\/li>/g)].map(([, line]) => text(line).split(': '));
for (const [index, [label, construction, premium]] of tableRows(quoteSheet).slice(1).entries()) {
  const byHand = payoffCases.map((row) => row[index + 1]);
  const legs = [...construction.matchAll(/(buy|sell) (?:1 )?(call|put),? K = (\d+)(?: \(\w+ (\d+)\))?/gi)];
  const fromLegs = (price) => legs.reduce((total, [, side, type, strike, quote = premium]) => {
    const profit = Math.max(type === 'call' ? price - strike : strike - price, 0) - quote;
    return total + (side.toLowerCase() === 'buy' ? profit : -profit);
  }, 0);
  const [name, formula] = formulas[index];
  const fromFormula = new Function('ST', 'max', `return ${formula}`);
  equal([label, name], [strategyLabels[index], strategyLabels[index]], `Quote ${index + 1} names its strategy`);
  equal(prices.map(fromLegs), byHand, `${label}: payoffs from the quoted legs`);
  equal(prices.map((price) => fromFormula(price, Math.max)), byHand,
    `${label}: payoffs from the printed formula`);
  // At 120 every option expires worthless, so the loss is the net premium.
  equal(-Number(premium), byHand[prices.indexOf(120)], `${label}: quoted net premium`);
}
equal([...page.matchAll(/name="strategy" value="(\w+)" \/> ([^<]+)</g)].map(([, ...choice]) => choice),
  strategyKeys.map((key, index) => [key, strategyLabels[index]]), 'Each choice submits the strategy it names');

state.chosenStrategy = 'call';
for (const [index, [card, title, odds, , best]] of cardCases.entries()) {
  // The first draw gives each card one third of the range.
  for (const draw of [index / 3 + 0.001, (index + 1) / 3 - 0.001]) {
    state.selectedProphecy = null;
    setRandom(draw);
    press('drawBtn');
    equal(state.selectedProphecy.key, card, `First draw of ${draw.toFixed(3)} deals card ${card}`);
  }
  const { flavor, rationale, best: stored } = prophecy(card);
  const printed = element('prophecyCard').innerHTML;
  equal(text(printed).startsWith(`${title} ${text(flavor)}`), true, `Card ${card} shows its title and story`);
  equal(tableRows(printed).slice(1),
    harvestCases.map(([, harvest, price], i) => [`${harvest} (ST = ${price})`, `${odds[i]}%`]),
    `Card ${card} shows its odds`);
  equal(facts(element('expectedProbReminder').innerHTML),
    [title, ...harvestCases.flatMap(([, harvest], i) => [harvest, `${odds[i]}%`])],
    `The drill repeats card ${card}'s odds`);
  // Each explanation first names the strategy it argues for. That has to be the best one on the card.
  equal([strategyByKey(stored).label, facts(rationale).find((fact) => strategyLabels.includes(fact))],
    [best, best], `Card ${card} argues for its best strategy`);
  // Of 100 evenly spaced draws, each harvest comes up as many times as its percentage.
  const counts = [0, 0, 0, 0];
  for (let draw = 0.5; draw < 100; draw++) {
    setRandom(draw / 100);
    revealHarvest();
    counts[harvestCases.findIndex(([key]) => key === state.harvestResult.outcome.key)]++;
  }
  equal(counts, odds, `Card ${card}: harvests in 100 draws`);
}

// The tables a student reads before choosing, under the headings in index.html.
const body = (table) => element(table).querySelector('tbody').innerHTML;
const rowNames = harvestCases.map(([, harvest, price]) => `${harvest} (${price})`);
equal(tableRows(body('outcomeTable')), harvestCases.map(([, harvest, price]) => [harvest, `${price}`]),
  'Quote sheet lists each rental value');
equal(tableRows(body('payoffStaticTable')), harvestCases.map(([, , , payoffs], i) => [rowNames[i], ...payoffs]),
  'Payoff table');
equal(tableRows(body('payoffInputTable')).map(([name]) => name), rowNames, 'Practice table rows');
const practiceCell = /id="pay-(\w+)-(\w+)" aria-label="(.*?)"/g;
equal([...body('payoffInputTable').matchAll(practiceCell)].map(([, ...names]) => names),
  harvestCases.flatMap(([key, harvest]) => strategyKeys.map((strategy, index) =>
    [strategy, key, `${strategyLabels[index]} payoff at ${harvest}`])), 'Practice table cells, in reading order');
for (const table of ['payoffStaticTable', 'payoffInputTable']) {
  equal(tableRows(page.slice(page.indexOf(`id="${table}"`)))[0], ['Outcome (ST)', ...strategyLabels],
    `${table} headings`);
}
const expectedBox =
  /<h4>(.*?)<\/h4>.*?id="ev-(\w+)" aria-label="Expected payoff for (.*?)".*?id="ev-result-(\w+)"/gs;
equal([...element('expectedInputs').innerHTML.matchAll(expectedBox)].map(([, ...names]) => names),
  strategyKeys.map((key, index) => [strategyLabels[index], key, strategyLabels[index], key]),
  'Expected-payoff boxes');

// Read each payoff diagram back into drachmas. The dots at 60 and 200 set the horizontal scale. The zero
// line and the call's +68 dot set the vertical scale, which all three diagrams must share so that
// students can compare them. Rounding to 0.1 pixel moves a point by less than a quarter drachma.
const numbers = (svg, pattern) => [...svg.matchAll(pattern)].map(([, ...found]) => found.map(Number));
// A gridline's top and bottom, then the position and text of its label. A dot's center, then the same.
const gridline = /x1="([\d.]+)" y1="\d+" x2="([\d.]+)" y2="\d+" class="diag-grid"\/><text x="([\d.]+)"[^>]*>(\d+)/g;
const dot = /cx="([\d.]+)" cy="([\d.]+)"[^>]*\/><text x="([\d.]+)" y="([\d.]+)"[^>]*>([+-]\d+)/g;
const diagrams = element('payoffDiagrams').innerHTML.split('</figure>').slice(0, -1).map((svg) => ({
  names: [svg.match(/aria-label="Payoff diagram for (.*?)"/)[1], svg.match(/<figcaption>(.*?)</)[1]],
  axis: numbers(svg, /y1="(\d+)" x2="\d+" y2="(\d+)" class="diag-axis"/g)[0],
  zeroLine: numbers(svg, /x1="(\d+)" y1="([\d.]+)" x2="(\d+)" y2="([\d.]+)" class="diag-zero"/g)[0],
  grid: numbers(svg, gridline),
  dots: numbers(svg, dot),
  path: numbers(svg.match(/ d="(M[^ML]+(L[^ML]+)+)"/)[1], /([\d.]+),([\d.]+)/g),
}));
const [{ zeroLine: [left, zero, right], dots: [[x60], , , [x200, y68]] }] = diagrams;
const toDrachmas = ([x, y]) => [60 + (x - x60) * 140 / (x200 - x60), (zero - y) * 68 / (zero - y68)];
equal([x200 > x60, y68 < zero], [true, true], 'Higher rental values are drawn to the right, and gains upward');
for (const [index, { names, axis: [top, bottom], zeroLine, grid, dots, path }] of diagrams.entries()) {
  const label = strategyLabels[index];
  equal(names, [label, label], `${label} diagram names its strategy`);
  equal(zeroLine, [left, zero, right, zero], `${label} diagram has the shared zero line`);
  equal(grid, harvestCases.map(([, , price], i) => [dots[i][0], dots[i][0], dots[i][0], price]),
    `${label} diagram: labeled gridlines run through the dots`);
  for (const [i, [x, y, labelX, labelY, printed]] of dots.entries()) {
    const [, harvest, price, payoffs] = harvestCases[i];
    const [atPrice, atPayoff] = toDrachmas([x, y]);
    const place = `${label} diagram, ${harvest.toLowerCase()} dot`;
    equal([printed, labelX, Math.abs(labelY - y) < 15], [Number(payoffs[index]), x, true],
      `${place}: payoff printed beside it`);
    close(atPrice, price, `${place}: rental value`, 0.25);
    close(atPayoff, printed, `${place}: height`, 0.25);
  }
  // The curve passes through every payoff above from 60 to 200: both strikes and all break-evens.
  const curve = path.map(toDrachmas);
  for (const [price, ...payoffs] of payoffCases.filter(([value]) => value >= 60 && value <= 200)) {
    const end = curve.findIndex(([at]) => at >= price);
    const [[x0, y0], [x1, y1]] = [curve[end - 1], curve[end]];
    close(y0 + (y1 - y0) * (price - x0) / (x1 - x0), payoffs[index], `${label} curve at ${price}`, 0.25);
  }
  equal(path.every(([x, y]) => x >= left && x <= right && y >= top && y <= bottom), true,
    `${label} curve stays inside its frame`);
}

// Fill in the payoff drill with the hand-calculated payoffs, apart from any answers given here, and
// check it. Returns how the page marks each cell that is not simply correct.
function markPayoffDrill(answers) {
  const cells = harvestCases.flatMap(([harvest, , , payoffs]) => strategyKeys.map((strategy, index) => {
    const name = `${strategy}-${harvest}`;
    const input = element(`pay-${name}`);
    input.value = answers[name] ?? `${Number(payoffs[index])}`;
    return [name, input.closest('td')];
  }));
  press('checkPayoff');
  return Object.fromEntries(cells.map(([name, cell]) => {
    const answer = cell.querySelector('.cell-answer');
    const marks = ['correct', 'wrong'].filter((mark) => cell.classList.contains(`cell-${mark}`));
    if (!answer.classList.contains('hidden')) marks.push(answer.textContent);
    return [name, marks.join(' ')];
  }).filter(([, marks]) => marks !== 'correct'));
}
const drillSays = (words) => text(element('payoffFeedback').innerHTML).includes(words);
equal(markPayoffDrill({}), {}, 'Drill accepts all 12 hand-calculated payoffs');
equal(drillSays('All correct.'), true, 'Drill says that all 12 are right');
equal(drillSays('capped at +32 once ST reaches 160'), true, 'Drill states the spread cap, 160 - 120 - 8 = 32');
// Three common slips: the call's loss without its minus sign, the call without its premium (160 - 120 =
// 40, less 12 is 28), and the spread without the call it sold (200 - 120 - 8 = 72, less 200 - 160 is 32).
equal(markPayoffDrill({ 'call-poor': '12', 'call-strong': '40', 'spread-bumper': '72' }),
  { 'call-poor': 'wrong = -12', 'call-strong': 'wrong = +28', 'spread-bumper': 'wrong = +32' },
  'Drill corrects the three slips and nothing else');
equal(drillSays('Some cells are off'), true, 'Drill asks for the wrong cells again');
equal(markPayoffDrill({ 'call-strong': '' }), { 'call-strong': '' },
  'Drill clears old marks and leaves a blank unmarked');
equal(drillSays('Fill in every cell'), true, 'Drill asks for the blank cell');

// Fill in the expected-payoff drill on a card, check it, and return what the page says. Leaving out the
// premium makes card A's call 36 + 12 = 48.
function markExpectedDrill(card, answers) {
  state.selectedProphecy = prophecy(card);
  strategyKeys.forEach((key, index) => { element(`ev-${key}`).value = answers[index]; });
  press('checkExpected');
  return element('expectedFeedback').innerHTML;
}
for (const [card, title, , expected, best] of cardCases) {
  const feedback = markExpectedDrill(card, expected);
  equal(text(feedback).startsWith('All correct.'), true, `Drill accepts card ${card}'s expected payoffs`);
  equal(facts(feedback), [...strategyLabels.flatMap((label, index) => [label, expected[index]]), title, best],
    `Drill lists card ${card}'s expected payoffs, then the best strategy`);
}
for (const answers of [['48', '20', '32'], ['36', '20', '']]) {
  equal(text(markExpectedDrill('A', answers)).startsWith('All correct.'), false,
    `Drill does not pass "${answers}" on card A`);
}
equal(facts(markExpectedDrill('A', ['', '', ''])), [], 'A blank drill gives no answers away');
equal(strategyKeys.map((key) => element(`ev-result-${key}`).textContent), ['', '', ''],
  'A blank drill marks nothing');

// Play a round on a given card by pressing the page's buttons. The draw falls in the middle of the
// wanted harvest's share of the odds.
function play(card, strategy, harvest, reasoning = '') {
  if (state.harvestResult) press('replayBtn');
  state.selectedProphecy = prophecy(card);
  Object.assign(radio, { value: strategy, checked: true });
  element('justification').value = reasoning;
  press('submitChoice');
  const [, , odds] = cardCases.find(([key]) => key === card);
  const before = odds.slice(0, harvest).reduce((sum, percent) => sum + percent, 0);
  setRandom((before + odds[harvest] / 2) / 100);
  press('revealBtn');
}
// Each verdict on the reveal: what it judges, its heading, then the names and figures it states.
const verdicts = (html) => [...html.matchAll(/verdict-tag">(.*?)<\/span><strong>(.*?)<\/strong>(.*?)<\/div>/g)]
  .map(([, judged, heading, rest]) => [judged, heading, ...facts(rest)]);
const scorecard = () => element('resultsScorecard').innerHTML;
const score = /stat-label">(.*?)<\/div><div class="final-stat-value">(.*?)<\/div>/g;
const scores = () => [...scorecard().matchAll(score)].map(([, label, value]) => `${label}: ${text(value)}`);
const styles = (html) => [...html.matchAll(/class="payoff-(highlight|loss)"/g)].map(([, style]) => style);
const bets = { call: /a directional bet/, spread: /a bounded directional bet/, straddle: /a volatility bet/ };

// Every card, harvest and strategy: 36 rounds. The usage counter fails each time it is called, because a
// blocked counter must never stop the activity.
context.window.goatcounter = { count() { throw new Error('blocked'); } };
Object.assign(state, { runs: [], harvestResult: null, studentReflection: '' });
for (const [card, title, odds, expected, best] of cardCases) {
  for (const [h, [, harvest, price, payoffs, hindsight, regrets]] of harvestCases.entries()) {
    for (const [s, label] of strategyLabels.entries()) {
      play(card, strategyKeys[s], h);
      press('toReflect');
      const round = `Card ${card}, ${harvest.toLowerCase()}, ${label}`;
      const sound = label === best;
      const profit = payoffs[s].startsWith('+');

      const [choice, explanation] = element('choiceFeedback').innerHTML.split('<br><br>');
      equal(facts(choice), sound ? [label] : [label, best], `${round}: feedback on the choice`);
      equal(text(explanation), text(prophecy(card).rationale), `${round}: explanation for this card`);

      const reveal = element('revealResult').innerHTML;
      equal(facts(reveal.split('<h3>')[0]), [harvest, `${price}`, label, payoffs[s]],
        `${round}: harvest and payoff`);
      equal(tableRows(reveal), [
        ['Strategy', ...harvestCases.map(([, name], i) => `${name} ${odds[i]}%`), 'E[payoff]'],
        ...strategyLabels.map((name, i) => [
          `${name}${name === label ? ' you' : ''}${name === best ? ' best E' : ''}`,
          ...harvestCases.map(([, , , row]) => row[i]), expected[i],
        ]),
      ], `${round}: table of every payoff`);
      const highlighted = reveal.split('</tr>').slice(0, 4).map((row) =>
        row.split(/<\/t[dh]>/).findIndex((cell) => cell.includes('col-realized')));
      equal(highlighted, Array(4).fill(h + 1), `${round}: highlighted harvest`);

      const decision = sound
        ? ['Sound decision.', label, expected[s], title]
        : ['Not the expected-payoff-maximizing choice.', label, expected[s], title,
          best, expected[strategyLabels.indexOf(best)]];
      const outcome = label === hindsight
        ? ['Best possible outcome.', label, payoffs[s], harvest.toLowerCase()]
        : [profit ? 'Profitable, but not the best.' : 'A loss this time.', label, payoffs[s],
          hindsight, payoffs[strategyLabels.indexOf(hindsight)], regrets[s]];
      equal(verdicts(reveal), [['Decision (ex ante)', ...decision], ['Outcome (ex post)', ...outcome]],
        `${round}: verdicts`);

      // The reveal and the results screen draw the same lesson, and the takeaway names the kind of bet.
      const lesson = sound ? (profit ? /kind harvest/ : /central lesson/) : (profit ? /luck/ : /went against you/);
      const [lead] = element('takeaways').innerHTML.split('</p></div>');
      equal([lesson.test(reveal), lesson.test(lead)], [true, true], `${round}: lesson`);
      equal([facts(lead)[0], bets[strategyKeys[s]].test(lead)], [label, true], `${round}: kind of bet`);
      equal(scores().slice(0, 4), [
        `Strategy: ${label}`, `Payoff (ex post): ${payoffs[s]} dr.`,
        `Decision (ex ante): ${sound ? 'Sound' : 'Not EV-max'}`,
        `Outcome (ex post): ${profit ? 'Profit' : 'Loss'}`,
      ], `${round}: scorecard`);
      equal(styles(reveal + scorecard()).slice(0, 5),
        [profit, profit, profit, sound, profit].map((good) => (good ? 'highlight' : 'loss')),
        `${round}: gains in green, losses in red`);
      equal(element('summary').textContent.split('\n\n').at(-2).split('\n').slice(0, 7), [
        `-- RUN ${state.runs.length} --`, `Prophecy: ${title}`, `Strategy chosen: ${label}`,
        `Realized harvest: ${harvest} (S_T = ${price})`,
        `Payoff: ${payoffs[s]} drachmas (regret vs. best: ${regrets[s]})`,
        `Decision (ex ante): ${sound ? 'Sound' : 'Not EV-maximizing'}`,
        `Outcome (ex post): ${profit ? 'Profit' : 'Loss'}`,
      ], `${round}: discussion summary`);
    }
  }
}
// The 12 payoffs add up to 18 - 42 + 78 + 158 = 212, once for each card: 3 x 212 = 636. One strategy in
// three is sound on each card, so 12 of the 36 choices are.
equal(scores()[4], 'Across 36 runs: +636 dr. total · 12/36 sound calls', 'Scorecard totals every round');
equal(styles(scorecard())[3], 'highlight', 'A winning total is styled as a gain');
const lessons = runInContext('UNIVERSAL_TAKEAWAYS', context);
const takeaways = element('takeaways').innerHTML;
equal(lessons.every(({ title, body: lesson }) => takeaways.includes(`${title}</h4><p>${lesson}</p>`)), true,
  'Results screen shows every general takeaway');

// "Draw My Prophecy Card and Begin" deals the first card, and "Try Another Prophecy" deals the rest. Play two
// rounds and go back to Draw at each step, as long as the page still shows it, with draws that would deal each
// of the three cards. The card, the choice and the harvest must stay as they were.
const drawShown = () => !element('drawBtn').classList.contains('hidden');
function goBackToDraw(step) {
  const round = () => [state.selectedProphecy.title, element('prophecyCard').innerHTML, state.chosenStrategy,
    element('revealResult').innerHTML, state.runs.length];
  const before = round();
  for (const draw of [0.1, 0.5, 0.9]) {
    setRandom(draw);
    if (drawShown()) press('drawBtn');
    equal(round(), before, `Going back to Draw ${step}, with a draw of ${draw}, leaves the round alone`);
  }
}
Object.assign(state, { runs: [], selectedProphecy: null, harvestResult: null });
element('drawBtn').classList.remove('hidden');
setRandom(0.5);
press('drawBtn');
equal(drawShown(), true, 'Draw stays on the page while it has keyboard focus');
press('toReason');
for (const strategy of ['straddle', 'call']) {
  goBackToDraw(`before choosing the ${strategy}`);
  Object.assign(radio, { value: strategy, checked: true });
  press('submitChoice');
  goBackToDraw(`after choosing the ${strategy}`);
  setRandom(0.999);
  press('revealBtn');
  goBackToDraw(`after the ${strategy}'s harvest`);
  setRandom(0.1);
  press('replayBtn'); // after card B, this deals card A
}
equal(Array.from(state.runs, (run) => [run.prophecyTitle, run.chosenLabel, run.decisionGood]),
  [['A Year of Turmoil', 'Straddle', true], ['A Bountiful Omen', 'Simple Call', true]],
  'Each choice is judged on the card it was made for');

// One session from the first screen. Each press opens the next step, and nothing else, and takes the
// student to it.
const steps = ['sec-prophecy', 'sec-quotes', 'sec-reason', 'sec-choice', 'toReveal', 'sec-reveal',
  'revealReminder', 'revealActions', 'sec-reflect'];
const hidden = (id) => element(id).classList.contains('hidden');
for (const id of steps) {
  const [tag] = page.match(new RegExp(`<[^>]* id="${id}"[^>]*>`));
  equal(/ class="[^"]*\bhidden\b/.test(tag), true, `${id} starts hidden`);
  element(id).classList.add('hidden');
}
function opens(button, opened, destination) {
  const closed = steps.filter(hidden);
  attention = null;
  press(button);
  equal(closed.filter((id) => !hidden(id)), opened, `Steps opened by ${button}`);
  equal(attention === (destination ? element(destination) : null), true, `Where ${button} takes the student`);
}
const events = [];
context.window.goatcounter.count = (event) => events.push(event);
Object.assign(state, { runs: [], selectedProphecy: null, harvestResult: null });
radio.checked = false;
setRandom(0.5);
opens('drawBtn', ['sec-prophecy', 'sec-quotes'], 'sec-prophecy');
opens('toReason', ['sec-reason'], 'sec-reason');
opens('toChoice', ['sec-choice'], 'sec-choice');
opens('submitChoice', []);
equal(text(element('choiceFeedback').innerHTML), 'Select a strategy first.',
  'Submitting nothing asks for a strategy');
Object.assign(radio, { value: 'straddle', checked: true });
element('justification').value = '  Big moves either way.  ';
opens('submitChoice', ['toReveal']);
opens('toReveal', ['sec-reveal'], 'sec-reveal');
opens('revealBtn', ['revealReminder', 'revealActions'], 'revealResult');

// Card B's straddle lost 22 in an average harvest. Pressing Reveal again when the next draw would be a
// bumper harvest, or changing the choice afterwards, must not alter the recorded round.
setRandom(0.999);
press('revealBtn');
radio.value = 'call';
press('submitChoice');
equal(Array.from(state.runs, (run) => [run.prophecyTitle, run.chosenLabel, run.outcomeLabel, run.myPayoff]),
  [['A Year of Turmoil', 'Straddle', 'Average harvest', -22]], 'A round is drawn and recorded once');
opens('toReflect', ['sec-reflect'], 'sec-reflect');
equal(scores(), ['Strategy: Straddle', 'Payoff (ex post): -22 dr.', 'Decision (ex ante): Sound',
  'Outcome (ex post): Loss'], 'Scorecard after one round has no running total');
element('reflection').value = '  The straddle bets on volatility.  ';
element('reflection').fire('input');
equal(element('summary').textContent.endsWith('\nThe straddle bets on volatility.'), true,
  'Summary follows the reflection as it is typed');

// Another prophecy clears the finished round but keeps its record. Card A's spread then loses 8 in an
// average harvest, so the two rounds total -22 - 8 = -30, and only the first choice was sound.
element('mathDrill').open = true;
setRandom(0);
press('replayBtn');
equal(steps.slice(3, 8).filter((id) => !hidden(id)), [], 'Replay closes the choice and the reveal');
const cleared = ['choiceFeedback', 'payoffFeedback', 'expectedFeedback', 'revealResult'];
equal(cleared.filter((id) => element(id).innerHTML), [], 'Replay clears the last round from the page');
equal([radio.checked, element('justification').value, element('mathDrill').open], [false, '', false],
  'Replay clears the choice and its reasoning, and closes the drill');
play('A', 'spread', 1, 'Cheaper than the call.');
equal(Array.from(state.runs, (run) => [run.chosenLabel, run.myPayoff, run.justification]),
  [['Straddle', -22, 'Big moves either way.'], ['Bull Call Spread', -8, 'Cheaper than the call.']],
  'Replay adds a round, each with its own reasoning');
press('toReflect');
equal(scores()[4], 'Across 2 runs: -30 dr. total · 1/2 sound calls', 'Scorecard shows the running total');
equal(styles(scorecard())[3], 'loss', 'A losing total is styled as a loss');

// Copying and printing bring the summary up to date first: here, with a round played since it was shown.
async function checkSharing() {
  const button = element('copyBtn');
  const summary = element('summary');
  const status = element('copyStatus');
  const finishFlash = () => timers.splice(0).forEach((callback) => callback());
  button.textContent = 'Copy to Discussion Board';
  let shared = '';
  context.navigator.clipboard = { writeText: async (copy) => { shared = copy; } };
  play('C', 'call', 3);
  await press('copyBtn');
  equal([shared.includes('-- RUN 3 --'), shared === summary.textContent], [true, true],
    'Copy sends the current summary');
  equal(status.textContent.startsWith('Summary copied.'), true, 'Copy reports success');
  await press('copyBtn');
  equal(button.textContent, 'Copied!', 'Copy button confirms');
  finishFlash();
  equal(button.textContent, 'Copy to Discussion Board', 'Copy button gets its label back after two quick clicks');
  await press('copyBtn');
  equal(button.textContent, 'Copied!', 'Copy button confirms a later copy too');
  finishFlash();

  context.window.print = () => { shared = summary.textContent; };
  play('C', 'spread', 3);
  press('printBtn');
  equal(shared.includes('-- RUN 4 --'), true, 'Print includes the latest round');

  // When the browser refuses to copy, the page says so and selects the summary for copying by hand.
  let selection = ['something else'];
  context.navigator.clipboard.writeText = async () => { throw new Error('blocked'); };
  context.document.createRange = () => ({ selectNodeContents(node) { this.node = node; } });
  context.window.getSelection = () => ({
    removeAllRanges() { selection = []; }, addRange({ node }) { selection.push(node); },
  });
  await press('copyBtn');
  equal([status.textContent.startsWith('Clipboard access was blocked.'), button.textContent],
    [true, 'Copy to Discussion Board'], 'A refused copy is not reported as copied');
  equal([selection.length, selection[0] === summary], [1, true], 'A refused copy selects the summary');
}

checkSharing().then(() => {
  // The page promises to store nothing about the student. Usage counts name the button, the strategy
  // or the harvest, and never carry typed text.
  equal([...new Set(events.map(({ path }) => path))], ['start', 'choose-straddle', 'reveal-average', 'choose-call',
    'play-again', 'choose-spread', 'reveal-bumper', 'copy-summary'], 'Usage counts');
  equal(/Big moves|Cheaper than|volatility/.test(JSON.stringify(events)), false,
    'Usage counts carry no typed text');
  // The stand-ins answer to any id, so check that the page really has every element used above.
  const markup = page + body('payoffInputTable') + element('expectedInputs').innerHTML;
  equal([...elements.keys()].filter((id) => !markup.includes(` id="${id}"`)), [],
    'The page has every element used');

  console.log(`${checks} model checks passed.`);
});
