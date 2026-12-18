'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createContext, runInContext } = require('node:vm');

// Load the classroom script and let its event registration run without a browser.
// Each element id gets one reusable stand-in so flow functions can write to it.
function fakeElement() {
  const classes = new Set();
  return {
    addEventListener() {}, focus() {}, scrollIntoView() {},
    innerHTML: '', textContent: '', value: '', style: {}, scrollWidth: 0, clientWidth: 0,
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      contains: (name) => classes.has(name),
    },
    querySelector: () => fakeElement(),
  };
}
const elements = new Map();
function element(id) {
  if (!elements.has(id)) elements.set(id, fakeElement());
  return elements.get(id);
}
const context = createContext({
  window: {},
  document: { getElementById: element, querySelector: () => null },
});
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
function close(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: got ${actual}, expected ${expected}`);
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

console.log(`${checks} model checks passed.`);
