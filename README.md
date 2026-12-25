# Stars & Straddles: An Ionian Options Strategy Simulator

**[Click Here to Launch the Interactive Activity](https://financeprofessormckee.github.io/Miletus-Options-Activity/)**

Welcome! This repository hosts an interactive web-based teaching tool set in ancient
Miletus, where students step into the role of Thales weighing olive-press options
contracts. Each round draws a "prophecy" describing market conditions, presents a set of
candidate options strategies (calls, spreads, straddles), offers an optional payoff math
drill, and reveals the harvest outcome against the student's chosen strategy.

## Educator Guide: Classroom Integration

This simulation is designed as a supplementary tool for teaching **options strategies and
payoff diagrams** — calls, spreads, and straddles — and how expected value should drive
strategy selection under uncertainty.

### The Financial Model

To help students understand the underlying math, the tool relies on the following mechanics:
* **Payoff diagrams:** Each candidate strategy is shown with its payoff diagram across the
  range of harvest outcomes.
* **Payoff math drill:** An optional practice step asks students to compute a strategy's
  payoff at a given underlying price before seeing the harvest reveal.
* **Reveal & scoring:** Each strategy's realized payoff is computed against the simulated
  harvest outcome and compared to the strategy with the best expected value.

### Model tests

Run `node tests/model-tests.cjs` from the repository root to check strategy payoffs,
expected payoffs, the best strategy for each prophecy card, the quote sheet, the payoff tables
and diagrams, the harvest draw, both practice drills, the reveal and its verdicts, the results
screen, replays, and the recorded runs and discussion summary. The tests use Node.js
built-ins and require no installation beyond Node.js.

### Accessibility

This activity has been audited against WCAG 2.2 Level AA, and against WCAG 2.1 Level AA including 4.1.1 Parsing. It conforms to both. The full conformance report, with measured contrast ratios and the ADA Title II statement, is in [ACCESSIBILITY.md](ACCESSIBILITY.md).

### License and Citation

The source code for this web application is licensed under the [MIT License](LICENSE). You
are free to use, modify, and distribute the software.

The pedagogical framing, narrative text, and specific simulation parameters (the "Stars &
Straddles" scenario) are the intellectual property of Eric McKee. If you use or adapt this
simulation for your own courses, please cite this repository.

---
*Created by [Eric McKee](https://github.com/financeprofessormckee).*
