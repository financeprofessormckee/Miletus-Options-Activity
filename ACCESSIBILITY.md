# Accessibility Conformance Report

**Product:** Stars & Straddles: An Ionian Options Strategy Simulator (interactive teaching webtool)
**Version / files:** `index.html`, `styles.css`, `app.js`, `assets/`
**Report date:** 2026-07-09
**Evaluator:** Eric McKee, Paul and Virginia Engler College of Business, West Texas A&M University
**Standards evaluated:**
- **WCAG 2.2 Level AA** (primary; the current W3C Recommendation)
- **WCAG 2.1 Level AA**, including **4.1.1 Parsing** (the standard adopted by the U.S. Department of Justice's 2024 ADA Title II rule)

**Evaluation methods:**
- Manual source-code review of all HTML/CSS/JS against the W3C WCAG 2.1 and 2.2 Recommendations.
- Keyboard-only walkthrough of the full multi-step flow (draw prophecy → size up strategies → optional math drill → choose → reveal → reflect), including tab order, focus visibility, radio operation and the `<details>` drill.
- Programmatic contrast-ratio calculation (WCAG relative-luminance formula) for every text/background and non-text/background pair.
- Screen-reader semantics review of the rendered accessibility tree (landmarks, roles, names, live regions, SVG `role="img"` labels, focus management on the harvest reveal).

**Conformance result:** The webtool **conforms to WCAG 2.2 Level AA** and **conforms to WCAG 2.1 Level AA** (including 4.1.1 Parsing).

Status values: **Supports** = meets the criterion · **Partially Supports** = meets with minor exceptions · **Does Not Support** = fails · **Not Applicable** = no relevant content.

---

## Table 1 — WCAG 2.1 Level A & AA criteria relevant to this tool

| SC | Name | Level | Status | Notes |
|----|------|-------|--------|-------|
| 1.1.1 | Non-text Content | A | Supports | University seal has descriptive `alt`; each inline-SVG payoff diagram carries `role="img"` and a descriptive `aria-label` ("Payoff diagram for …") and is backed by an equivalent read-only payoff data table; the decorative `✦` ornament divider is `aria-hidden="true"`. |
| 1.3.1 | Info and Relationships | A | Supports | Semantic landmarks (`header[role=banner]`, `main#main`, `footer`); logical `h1→h2→h3→h4` order; data tables use `<thead>`/`<th>`; the strategy radios are grouped with `role="radiogroup"` + `aria-labelledby`; every text input and textarea has a programmatic label. |
| 1.3.5 | Identify Input Purpose | AA | Not Applicable | No fields collect personal user information; inputs are numeric payoff practice fields and free-text reasoning boxes. |
| 1.4.1 | Use of Color | A | Supports | Correct/incorrect drill cells are marked with a text answer ("= +32") and ✓/✗ glyphs in addition to color; the results matrix labels the chosen and optimal rows with text tags ("← you", "★ best E"), not color alone. |
| 1.4.3 | Contrast (Minimum) | AA | Supports | All text pairs computed ≥ 4.5:1. Lowest measured: cell-answer green `#4a7c59` on `#f3f9f3` = **4.55:1**; footer `#6e655a` on `#f5efe0` = **4.98:1**; epigraph source `#7a6040` on `#f5efe0` = **5.12:1**. See Appendix A. |
| 1.4.4 | Resize Text | AA | Supports | Fully fluid layout; `rem`/`%` sizing. No loss of content at 200% zoom. |
| 1.4.10 | Reflow | AA | Supports | Single-column responsive layout (`max-width:900px`, viewport meta present); wide data tables use `overflow-x:auto` scroll containers; no horizontal page scroll at 320 CSS px. |
| 1.4.11 | Non-text Contrast | AA | Supports | Interactive `<input>`/`<textarea>` boundaries darkened to `#7a6a45` = **5.07:1** on their field background (≥3:1); correct/incorrect drill borders and the focus ring exceed 3:1. Purely decorative card and table gridlines are exempt. See Appendix A. |
| 2.1.1 | Keyboard | A | Supports | All controls are native (`button`, `radio`, `number`, `textarea`, `<details>`); the entire flow is operable from the keyboard; no custom key handling that could trap. |
| 2.1.2 | No Keyboard Trap | A | Supports | Standard tab order; nothing captures focus. |
| 2.4.1 | Bypass Blocks | A | Supports | ARIA landmarks present **and** a "Skip to main content" link (first focusable element, revealed on focus) targets `#main`. |
| 2.4.3 | Focus Order | A | Supports | DOM order is meaningful and matches the visual step order; on the harvest reveal, focus is moved to the result region so keyboard/AT users are not left on the spent "Reveal" button. |
| 2.4.6 | Headings and Labels | AA | Supports | Descriptive step headings ("Step 1 — Size Up the Three Strategies", etc.) and labelled controls throughout. |
| 2.4.7 | Focus Visible | AA | Supports | Added `:focus-visible { outline: 3px solid #5C0025; outline-offset: 2px }`, a high-contrast maroon ring on all interactive elements (previously the tool relied on the browser default only). |
| 3.1.1 | Language of Page | A | Supports | `<html lang="en">`. |
| 3.2.1 / 3.2.2 | On Focus / On Input | A | Supports | No context change on focus; revealing later steps happens only on explicit button activation, never on input. |
| 3.3.1 / 3.3.2 | Error Identification / Labels or Instructions | A | Supports | The optional math drill identifies wrong cells in text and shows the correct value; inputs carry labels and instructions; the reasoning textareas are free-form with no validation. |
| 4.1.1 | Parsing | A | Supports | Valid HTML5, unique `id`s, well-formed nesting. Per the W3C 2.1 erratum this SC "should be considered as always satisfied for any content using HTML or XML." Retained here because WCAG 2.1 includes it. |
| 4.1.2 | Name, Role, Value | A | Supports | Native controls expose name/role/value; the radio group exposes `radiogroup` role with an accessible name; numeric drill inputs use `aria-label`. |
| 4.1.3 | Status Messages | AA | Supports | The payoff-check, expected-payoff, and choice feedback boxes and the copy-status line are `aria-live="polite"` (copy status also `role="status"`), announcing results without moving focus; the harvest reveal moves focus to a labelled result region. |

---

## Table 2 — New in WCAG 2.2 (delta over 2.1)

| SC | Name | Level | Status | Notes |
|----|------|-------|--------|-------|
| 2.4.11 | Focus Not Obscured (Minimum) | AA | Supports | No sticky/overlapping UI; a focused element is never hidden by author content. |
| 2.4.12 | Focus Not Obscured (Enhanced) | AAA | Supports | (Beyond AA target) — same basis as 2.4.11. |
| 2.4.13 | Focus Appearance | AAA | Supports | (Beyond AA target) — 3px solid ring with 2px offset around the whole control. |
| 2.5.7 | Dragging Movements | AA | Supports | No dragging-based operation exists; every action is a single click/tap or key press. |
| 2.5.8 | Target Size (Minimum) | AA | Supports | Buttons and radio labels (full-width block labels) exceed 24×24 CSS px; native number inputs meet the user-agent-control exception. |
| 3.2.6 | Consistent Help | A | Not Applicable | Single-page tool with no help/contact mechanism to keep consistent across pages. |
| 3.3.7 | Redundant Entry | A | Not Applicable | No information is auto-required to be re-entered; the optional practice fields are not a multi-step submission. |
| 3.3.8 | Accessible Authentication (Minimum) | AA | Not Applicable | No login or authentication; all state is in-memory only. |
| 3.3.9 | Accessible Authentication (Enhanced) | AAA | Not Applicable | No authentication. |
| 4.1.1 | Parsing | — | *Removed in 2.2* | Removed from WCAG 2.2. Still evaluated above for WCAG 2.1 (Supports). |

---

## Remediation applied in this audit

1. **Focus visible (2.4.7).** Added a `:focus-visible` maroon ring (3px, 2px offset); the tool previously had no author focus style.
2. **Skip link (2.4.1).** Added a "Skip to main content" anchor as the first focusable element, with `id="main"` on `<main>` and a focus-revealed style.
3. **Non-text contrast (1.4.11).** Darkened interactive `<input>`/`<textarea>` borders from `#c8b99a` (1.9:1) to `#7a6a45` (5.07:1).
4. **Grouping (1.3.1).** Gave the strategy-choice radios `role="radiogroup"` with `aria-labelledby` pointing at the prompt.
5. **Status messages (4.1.3).** Made the three feedback boxes and the copy-status line `aria-live="polite"`, and moved focus to the labelled harvest-result region after a reveal.
6. **Decorative ornament (1.1.1).** Added `aria-hidden="true"` to the `✦` divider.

No changes were made to the tool's option math, quotes, layout, or institutional branding.

---

## ADA statement

The U.S. Department of Justice's April 2024 final rule under **ADA Title II** adopts **WCAG 2.1 Level AA** as the technical standard for web content of state and local government entities. This webtool meets WCAG 2.1 Level AA and the current **WCAG 2.2 Level AA** superset, and therefore satisfies that technical standard. This report may be retained as the accessibility compliance record for the tool.

## Appendix A — Measured contrast ratios (AA threshold 4.5:1 text, 3:1 non-text)

| Element | Foreground | Background | Ratio | Result |
|---------|-----------|-----------|-------|--------|
| Body text | `#2c2416` | `#f5efe0` | 13.35 | Pass |
| Heading (h1) | `#1e1609` | `#f5efe0` | 15.59 | Pass |
| Intro paragraph | `#3a2e1c` | `#f5efe0` | 11.53 | Pass |
| `.small` note (on card) | `#5a4a30` | `#fdfaf4` | 8.20 | Pass |
| Epigraph | `#5a4a30` | `#f5efe0` | 7.45 | Pass |
| Epigraph source | `#7a6040` | `#f5efe0` | 5.12 | Pass |
| Button text | `#f5efe0` | `#5C0025` | 12.35 | Pass |
| Ghost button label | `#5C0025` | `#fdfaf4` | 13.60 | Pass |
| Table header | `#1e1609` | `#efe6d2` | 14.41 | Pass |
| Feedback (good) | `#1e3d28` | `#eaf2ea` | 10.49 | Pass |
| Feedback (partial) | `#5a3e00` | `#f9f0dc` | 8.72 | Pass |
| Feedback (info) | `#1e2d3d` | `#ecf0f5` | 12.25 | Pass |
| Drill answer (green) | `#4a7c59` | `#f3f9f3` | 4.55 | Pass |
| Payoff loss (red) | `#8b2020` | `#fdfaf4` | 8.67 | Pass |
| Footer (11px) | `#6e655a` | `#f5efe0` | 4.98 | Pass |
| Input/textarea border (non-text) | `#7a6a45` | `#fffdf8` | 5.07 | Pass (≥3:1) |
| Focus ring (non-text) | `#5C0025` | `#f5efe0` | 12.35 | Pass (≥3:1) |
