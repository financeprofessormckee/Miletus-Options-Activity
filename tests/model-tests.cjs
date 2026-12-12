'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createContext, runInContext } = require('node:vm');

// Load the classroom script and let its event registration run without a browser.
const context = createContext({
  document: { getElementById: () => ({ addEventListener() {} }) },
});
const appPath = join(__dirname, '..', 'app.js');
runInContext(readFileSync(appPath, 'utf8'), context, { filename: appPath });
const { OUTCOMES, PROPHECIES, strategyByKey, expectedPayoff, optimalStrategy } =
  runInContext('({ OUTCOMES, PROPHECIES, strategyByKey, expectedPayoff, optimalStrategy })', context);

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

console.log(`${checks} model checks passed.`);
